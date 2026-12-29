import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import {
  Prisma,
  RunnerStatus,
  TriggerType,
  WorkflowRunKind,
  WorkflowRunStatus,
  type Workflow,
  type WorkflowRun,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { Transform, type Readable } from 'stream';
import { ClsService } from 'nestjs-cls';
import { CliRunnerService } from '../cli-runner/cli-runner.service';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import {
  announcedBytes,
  MAX_EXPORT_BYTES,
  QueryRunService,
  UPLOAD_LINK_SECONDS,
  workflowTableBytes,
} from '../data-query/query-run.service';
import {
  outputsOf,
  readsOf,
  type WorkflowOutputFile,
  type WorkflowRead,
} from '../data-query/workflow-results';
import { userRef } from '../identity/actor-ref';
import { MaskedConfigCryptoService } from '../masked-config-crypto.service';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';
import { NamespacePauseService } from '../namespace/namespace-pause.service';
import { NamespaceRegistryService } from '../registry/namespace-registry.service';
import {
  NotificationsService,
  type NotifyInput,
} from '../notifications/notifications.service';
import { PrismaService } from '../prisma.service';
import {
  NotificationEvent,
  NotificationType,
} from '../types/notification.types';
import { CONSENT_GIVEN } from '../data-products/data-product-consent-rules';
import { isCallbackToken, newCallbackToken } from '../utils/callback-token';
import { previousCronOccurrence } from '../scheduler/cron-window';
import {
  TEST_ROWS,
  outputProblem,
  workflowDefinition,
  type WorkflowDefinition,
} from './workflow-rules';
import { DomainEventsService } from '../events/domain-events.service';
import { failedRunsInARow, SCHEDULER_REF } from './failed-runs';
import { StorageAccessService } from '../storage/storage-access.service';
import { StorageProblem } from '../storage/storage-errors';
import { placedKey, STORAGE_FOLDER } from '../storage/storage.service';
import {
  runPrefix,
  WorkflowPublisher,
  type RunError,
  type StoredRun,
} from './workflow-publisher.service';
import { WorkflowEnginesService } from './workflow-engines.service';
import {
  WorkflowIdentityService,
  WorkflowRefused,
} from './workflow-identity.service';
import {
  UploadRefused,
  WorkflowResultStore,
  type UploadTarget,
} from './workflow-result.store';

/** Statuses in which the job may still read, stage and answer. */
const SCHEDULER = { ref: SCHEDULER_REF, kind: 'system' } as const;
const LIVE: WorkflowRunStatus[] = ['PENDING', 'RUNNING'];
const ACTIVE: WorkflowRunStatus[] = [...LIVE, 'CHECKING'];

/** Runs of cells and tests say what happened while somebody edits, then go. */
const KEEP_TRIES_MS = 7 * 24 * 60 * 60 * 1000;
/** A run without a job this long after its start never got one. */
const START_GRACE_MS = 2 * 60 * 1000;
/** How long one question about a read is held open. */
const READ_WAIT_MS = 20_000;
/** A signed link to the rows of one read. */
const READ_LINK_SECONDS = 60 * 60;
/**
 * An upload that began before a run ended may arrive after its files were
 * deleted. They are deleted once more this long after, when no link works any
 * more, and again every minute until that succeeded.
 */
const LATE_FILES_MS = UPLOAD_LINK_SECONDS * 1500;
/** Runs cleaned per tick: after an upgrade there can be many. */
const CLEAN_AT_ONCE = 100;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const OUTPUT_META_COLUMNS = 2000;

const RUNNER_DONE: RunnerStatus[] = [
  RunnerStatus.COMPLETED,
  RunnerStatus.WARNING,
  RunnerStatus.ERROR,
  RunnerStatus.STOPPED,
];

/** Runs that build results, and those of somebody editing, wait separately. */
const KIND_GROUPS: WorkflowRunKind[][] = [['RUN'], ['CELL', 'TEST']];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const json = (value: unknown) => value as Prisma.InputJsonValue;

export function timeoutSeconds(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.WORKFLOW_TIMEOUT_SECONDS);
  return Number.isFinite(value) && value >= 60 ? Math.trunc(value) : 3600;
}

/**
 * How many workflow jobs go on at once, for each of {@link KIND_GROUPS}: in
 * the whole installation, and in one workspace. 0 is no limit.
 */
export function workflowLimits(env: NodeJS.ProcessEnv = process.env): {
  installation: number;
  workspace: number;
} {
  const read = (name: string, otherwise: number) => {
    const value = Number(env[name]?.trim() || otherwise);
    return Number.isInteger(value) && value >= 0 ? value : otherwise;
  };
  return {
    installation: read('MAX_CONCURRENT_WORKFLOWS', 2),
    workspace: read('MAX_CONCURRENT_WORKFLOWS_PER_WORKSPACE', 0),
  };
}

/**
 * Runs of workflows (docs/prd/WF-workflows.md §5): start the job, serve its
 * reads with the owner's rights, stage what it writes, have that scanned, and
 * only then let readers see it (workflow-publisher.service.ts).
 *
 * The job answers the API itself. Whatever this process was doing when it
 * restarted is picked up by {@link tick}, from the rows alone.
 */
@Injectable()
export class WorkflowRunsService {
  private readonly logger = new Logger(WorkflowRunsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly who: WorkflowIdentityService,
    private readonly cliRunner: CliRunnerService,
    private readonly queries: QueryRunService,
    private readonly catalog: QueryCatalogService,
    private readonly store: WorkflowResultStore,
    private readonly publisher: WorkflowPublisher,
    private readonly crypto: MaskedConfigCryptoService,
    private readonly notifications: NotificationsService,
    private readonly pause: NamespacePauseService,
    private readonly engines: WorkflowEnginesService,
    private readonly registry: NamespaceRegistryService,
    private readonly storage: StorageAccessService,
    @Optional() private readonly events?: DomainEventsService,
  ) {}

  // -- starting --------------------------------------------------------------

  /**
   * Record a run and start its job, or leave it `PENDING` until there is a
   * free place. The caller has been checked.
   */
  async start(
    workflow: Workflow,
    input: {
      kind: WorkflowRunKind;
      triggeredBy: string | null;
      targetCellId?: string;
      /** Code not saved yet, for cells and tests. */
      draft?: WorkflowDefinition;
    },
  ): Promise<WorkflowRun> {
    const { kind } = input;
    const definition =
      input.draft && kind !== 'RUN'
        ? input.draft
        : workflowDefinition(workflow);
    const { storagePlaceId } = definition;
    if (
      kind === 'RUN' &&
      definition.outputs.length &&
      !this.store.canKeep(storagePlaceId)
    ) {
      throw new BadRequestException(
        'Choose where the results are kept first. Cells and test runs work without it.',
      );
    }
    if (
      kind === 'CELL' &&
      !definition.cells.some((cell) => cell.id === input.targetCellId)
    ) {
      throw new BadRequestException('There is no such cell.');
    }
    const active = await this.prisma.workflowRun.findFirst({
      where: { workflowId: workflow.id, kind, status: { in: ACTIVE } },
      select: { id: true },
    });
    const taken = () =>
      new ConflictException(
        kind === 'RUN'
          ? 'This workflow is running already.'
          : 'The last one is still going. Wait for it or stop it.',
      );
    if (active) throw taken();
    const run = await this.prisma.workflowRun
      .create({
        data: {
          workflowId: workflow.id,
          kind,
          revision: workflow.revision,
          snapshot: json(definition),
          targetCellId: kind === 'CELL' ? input.targetCellId : null,
          runAs: userRef(workflow.ownerSub),
          triggeredBy: input.triggeredBy,
          storagePlaceId,
        },
      })
      .catch((error: unknown) => {
        // Two at the same moment: the index on active runs lets one through.
        throw (error as { code?: string }).code === 'P2002' ? taken() : error;
      });
    await this.launch(workflow, run).catch((error: unknown) =>
      // It waits, and the tick asks again.
      this.logger.warn(`Workflow run ${run.id}: ${String(error)}`),
    );
    return run;
  }

  /** Start a waiting run's job; false when every place is taken. */
  private async launch(workflow: Workflow, run: WorkflowRun): Promise<boolean> {
    const { token, hash } = newCallbackToken();
    // Counted and taken in one go: at 6:00 every workspace asks at once.
    const mine = await this.registry.exclusively('workflow-slots', async () => {
      if (!(await this.hasRoom(run.kind))) return false;
      const { count } = await this.prisma.workflowRun.updateMany({
        where: { id: run.id, status: 'PENDING' },
        data: { status: 'RUNNING', startedAt: new Date(), tokenHash: hash },
      });
      return count > 0;
    });
    if (mine) void this.execute(workflow, run, token);
    return mine;
  }

  private async hasRoom(kind: WorkflowRunKind): Promise<boolean> {
    const kinds = KIND_GROUPS.find((group) => group.includes(kind))!;
    const { installation, workspace } = workflowLimits();
    if (
      workspace &&
      (await this.prisma.workflowRun.count({
        where: { status: 'RUNNING', kind: { in: kinds } },
      })) >= workspace
    ) {
      return false;
    }
    return (
      !installation ||
      (await this.registry.countRowsAcrossNamespaces(
        'workflow_runs',
        `status = 'RUNNING' AND kind IN (${kinds.map((one) => `'${one}'`).join(', ')})`,
      )) < installation
    );
  }

  /** Start what waits in this workspace, as far as there is room. */
  private async launchWaiting(): Promise<void> {
    if (await this.pause.isPaused()) return;
    for (const kinds of KIND_GROUPS) {
      const waiting = await this.prisma.workflowRun.findMany({
        where: { status: 'PENDING', kind: { in: kinds } },
        orderBy: { createdAt: 'asc' },
        include: { workflow: true },
      });
      const scheduled = (run: WorkflowRun) => run.triggeredBy === SCHEDULER_REF;
      // Somebody looks at the ones started by hand.
      for (const { workflow, ...run } of [
        ...waiting.filter((one) => !scheduled(one)),
        ...waiting.filter(scheduled),
      ]) {
        if (!(await this.launch(workflow, run))) break;
      }
    }
  }

  /** A job ended, so another one may start. */
  private freed(): void {
    void this.launchWaiting().catch((error: unknown) =>
      this.logger.warn(`Waiting workflow runs: ${String(error)}`),
    );
  }

  /**
   * A Data Product built on a result shares the inputs with its readers, so
   * their owners were asked. One that came later has to be asked for first.
   */
  private async assertAgreed(
    workflow: Workflow,
    definition: WorkflowDefinition,
  ): Promise<void> {
    const products = await this.prisma.dataProduct.findMany({
      where: {
        inputPorts: { some: { sourceAsset: { sourceId: workflow.sourceId } } },
        // Nobody reads a retired one any more.
        lifecycleStatus: { not: 'retired' },
      },
      select: {
        name: true,
        inputPorts: { select: { sourceAssetId: true } },
        inputConsents: {
          select: { assetId: true, status: true, expiresAt: true },
        },
      },
    });
    const now = new Date();
    for (const product of products) {
      const open = new Set(
        product.inputConsents
          .filter(
            (c) =>
              c.status === 'pending' ||
              c.status === 'rejected' ||
              // An approval that ended is asked for again.
              (CONSENT_GIVEN.includes(c.status) &&
                c.expiresAt !== null &&
                c.expiresAt <= now),
          )
          .map((c) => c.assetId),
      );
      const agreed = new Set(
        product.inputPorts
          .map((port) => port.sourceAssetId)
          .filter((id) => id !== null && !open.has(id)),
      );
      const missing = definition.inputs.filter(
        (entry) => !agreed.has(entry.assetId),
      );
      if (missing.length) {
        throw new WorkflowRefused(
          `The Data Product "${product.name}" is built on a result of this workflow, and it was not approved for ${missing.map((entry) => entry.name).join(', ')}. Publish a new version of the Data Product first: it asks the owners.`,
        );
      }
    }
  }

  private async execute(
    workflow: Workflow,
    run: WorkflowRun,
    token: string,
  ): Promise<void> {
    const definition = run.snapshot as unknown as WorkflowDefinition;
    try {
      if (run.kind === 'RUN') await this.assertAgreed(workflow, definition);
      // Said now rather than by the first read: a run that may not start
      // should not install packages first. Last of the checks, since it
      // records that the sign-in was handed out.
      const { engineSourceId, storagePlaceId } = definition;
      const spark = await this.who.asOwner(workflow, async () => {
        if (
          storagePlaceId &&
          (await this.writesTo(storagePlaceId, run.kind, definition))
        ) {
          await this.storage
            .openForWorkflow(storagePlaceId, workflow)
            .catch((error: unknown) => {
              throw error instanceof StorageProblem
                ? new WorkflowRefused(error.message)
                : error;
            });
        }
        return engineSourceId
          ? this.engines.connection(engineSourceId, workflow)
          : null;
      });
      const namespaceId = this.cls.get<string>(CLS_NAMESPACE_ID);
      const seconds = timeoutSeconds();
      const request = {
        recipe: {},
        scope: 'workflow',
        mode: run.kind === 'CELL' ? 'cell' : 'all',
        executionId: run.id,
        revision: run.revision,
        targetCellId: run.targetCellId,
        maxOutputBytes: MAX_OUTPUT_BYTES,
        workflow: {
          kind: run.kind.toLowerCase(),
          cells: definition.cells,
          inputs: definition.inputs.map((entry) => entry.name),
          outputs: definition.outputs.map((entry) => entry.name),
          variables: definition.variables,
          secrets: this.secretsOf(workflow),
          packages: definition.packages,
          ...(spark ? { spark } : {}),
          limits: {
            timeout_seconds: seconds,
            max_table_bytes: workflowTableBytes(),
          },
          callbackUrl: `${this.cliRunner.queryCallbackBaseUrl(namespaceId)}/workflow-runs/${run.id}`,
          callbackToken: token,
        },
      };
      // Stopped while this was prepared.
      const still = await this.prisma.workflowRun.findUnique({
        where: { id: run.id },
        select: { status: true },
      });
      if (still?.status !== 'RUNNING') return;
      const ended = await this.cliRunner.runWorkflowExecution({
        runId: run.id,
        request,
        timeoutSeconds: seconds,
        onJobCreated: async ({ jobName, namespace }) => {
          await this.prisma.workflowRun.update({
            where: { id: run.id },
            data: { jobName, jobNamespace: namespace },
          });
        },
      });
      // Usually the job has answered by now and these find nothing to do.
      if (ended.payload) {
        await this.finish(run.id, ended.payload);
      } else {
        await this.fail(run.id, {
          code: 'no_result',
          message: /OOMKilled/.test(ended.output)
            ? 'The workflow ran out of memory. Filter or aggregate in ctx.sql, so less data is loaded.'
            : `The workflow stopped without a result (exit code ${ended.exitCode}).`,
        });
      }
    } catch (error) {
      if (!(error instanceof WorkflowRefused)) {
        this.logger.warn(`Workflow run ${run.id}: ${String(error)}`);
        // The job may be going on (a lost watch, a slow cluster): the tick
        // tells, and until then its answer counts.
        const now = await this.prisma.workflowRun.findUnique({
          where: { id: run.id },
          select: { id: true, jobName: true, jobNamespace: true },
        });
        if (
          now?.jobName &&
          (await this.cliRunner.isWorkflowExecutionActive(now))
        )
          return;
      }
      await this.fail(run.id, {
        code: error instanceof WorkflowRefused ? 'refused' : 'not_started',
        message: error instanceof Error ? error.message : String(error),
      }).catch((inner: unknown) =>
        this.logger.error(`Workflow run ${run.id}: ${String(inner)}`),
      );
    }
  }

  /**
   * Whether a run leaves anything in this storage: its outputs, or the masked
   * rows of a read where jobs are sent files ({@link read}). A cell of an
   * unsaved draft can do the second in a place nobody checked before.
   */
  private async writesTo(
    storagePlaceId: string,
    kind: WorkflowRunKind,
    { outputs }: WorkflowDefinition,
  ): Promise<boolean> {
    if (kind === 'TEST') return false;
    return (
      (kind === 'RUN' && outputs.length > 0) ||
      (await this.storage.sendsFiles(storagePlaceId))
    );
  }

  private secretsOf(workflow: Workflow): Record<string, string> {
    return Object.fromEntries(
      Object.entries((workflow.secrets ?? {}) as Record<string, string>).map(
        ([name, value]) => [name, this.crypto.decryptString(value)],
      ),
    );
  }

  // -- the job's side --------------------------------------------------------

  /** The run a job's token opens, while it is going on. */
  async authenticate(
    runId: string,
    token: string | undefined,
  ): Promise<WorkflowRun & { workflow: Workflow }> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
      include: { workflow: true },
    });
    if (
      !run ||
      !isCallbackToken(run.tokenHash, token) ||
      !LIVE.includes(run.status)
    ) {
      throw new UnauthorizedException('This run has ended.');
    }
    return run;
  }

  async read(
    run: WorkflowRun & { workflow: Workflow },
    body: { input?: unknown; sql?: unknown },
  ): Promise<{ id: string }> {
    const { inputs } = run.snapshot as unknown as WorkflowDefinition;
    const read =
      typeof body?.sql === 'string'
        ? { sql: body.sql }
        : { input: typeof body?.input === 'string' ? body.input : '' };
    if ('input' in read && !inputs.some(({ name }) => name === read.input)) {
      throw new BadRequestException(
        `"${read.input}" is not an input of this workflow.`,
      );
    }
    // Rows for the job come as a file where storage takes one. Through a
    // database they come as an answer of the API, up to the export limit.
    const delivered =
      run.kind !== 'TEST' && (await this.store.takesFiles(run.storagePlaceId));
    const started = await this.refusable(() =>
      this.who.asOwner(run.workflow, () =>
        this.queries.createForWorkflow({
          read,
          inputs,
          // A sample is small, and must work without object storage too.
          ...(run.kind === 'TEST'
            ? { limit: TEST_ROWS }
            : delivered
              ? { deliverTo: `${this.prefixOf(run)}/reads` }
              : {}),
        }),
      ),
    );
    if ('refused' in started) {
      if (started.refused.code === 'busy') {
        throw new ConflictException(started.refused.message);
      }
      throw new BadRequestException(started.refused.message);
    }
    const entry: WorkflowRead = {
      queryRunId: started.runId,
      rules: started.rules,
    };
    // Appended in the database: code may read from several threads.
    await this.prisma.$executeRaw`
      UPDATE workflow_runs
         SET reads = reads || ${JSON.stringify([entry])}::jsonb
       WHERE id = ${run.id}`;
    return { id: started.runId };
  }

  /** How a read is going; held open until it is done, or for a while. */
  async readState(
    run: WorkflowRun,
    readId: string,
  ): Promise<{ status: string; message?: string; file?: string }> {
    this.assertOwnRead(run, readId);
    const until = Date.now() + READ_WAIT_MS;
    for (;;) {
      const read = await this.prisma.queryRun.findUnique({
        where: { id: readId },
        select: {
          status: true,
          error: true,
          truncated: true,
          truncatedReason: true,
          rowCount: true,
          resultKey: true,
        },
      });
      if (!read) return { status: 'ERROR', message: 'The read is gone.' };
      if (read.status === 'SUCCESS') {
        if (read.resultKey) {
          return {
            status: 'SUCCESS',
            file: await this.store.link(read.resultKey, READ_LINK_SECONDS),
          };
        }
        // Never cut quietly (rule 8): a total over part of the rows is wrong
        // and looks right.
        return read.truncated && run.kind !== 'TEST'
          ? {
              status: 'ERROR',
              message:
                read.truncatedReason === 'bytes'
                  ? `This read is larger than ${MAX_EXPORT_BYTES / 1024 / 1024} MB, the most one read may be while results are not kept in files. Filter or aggregate it with ctx.sql, or keep the results in an S3 source.`
                  : `This read is over the workspace's limit (${(read.rowCount ?? 0).toLocaleString('en-US')} rows). Filter or aggregate it with ctx.sql.`,
            }
          : { status: 'SUCCESS' };
      }
      if (read.status !== 'PENDING' && read.status !== 'RUNNING') {
        const error = read.error as { code?: string; message?: string } | null;
        return {
          // Every job of the workspace is taken: the code asks again.
          status: error?.code === 'busy' ? 'BUSY' : 'ERROR',
          message: error?.message ?? 'The read did not finish.',
        };
      }
      if (Date.now() > until) return { status: read.status };
      await sleep(400);
    }
  }

  async readResult(run: WorkflowRun, readId: string): Promise<Buffer> {
    this.assertOwnRead(run, readId);
    const read = await this.prisma.queryRun.findUnique({
      where: { id: readId },
      select: { result: true, truncated: true },
    });
    if (!read?.result || (read.truncated && run.kind !== 'TEST')) {
      throw new NotFoundException('This read has no result.');
    }
    return Buffer.from(read.result);
  }

  private assertOwnRead(run: WorkflowRun, readId: string): void {
    if (!readsOf(run).some((read) => read.queryRunId === readId)) {
      throw new NotFoundException('This run made no such read.');
    }
  }

  private prefixOf(run: StoredRun): string {
    return runPrefix(this.cls, run);
  }

  private assertOutput(run: WorkflowRun, name: string): void {
    const { outputs } = run.snapshot as unknown as WorkflowDefinition;
    if (run.kind !== 'RUN' || !outputs.some((entry) => entry.name === name)) {
      throw new BadRequestException(
        `"${name}" is not an output of this workflow run.`,
      );
    }
  }

  /**
   * Where the job puts one output. The author's code can use this link too,
   * also after the check for personal data, so it never leads to where
   * readers look: {@link stage} moves the file away from it.
   */
  async outputTarget(
    run: WorkflowRun,
    name: string,
    body: Record<string, unknown> | undefined,
  ): Promise<UploadTarget> {
    this.assertOutput(run, name);
    return this.taken(name, () =>
      this.store.outputTarget(
        this.incoming(run, name),
        {
          bytes: announcedBytes(body?.bytes),
          columns: outputShape(body).columns,
        },
        UPLOAD_LINK_SECONDS,
      ),
    );
  }

  /** The rows of an output that is kept in a database, as the job sends them. */
  async receiveRows(
    run: WorkflowRun,
    name: string,
    rows: Readable,
  ): Promise<void> {
    this.assertOutput(run, name);
    await this.taken(name, () =>
      this.store.receive(this.incoming(run, name), limited(rows)),
    );
  }

  private incoming(run: StoredRun, name: string): string {
    return `${this.prefixOf(run)}/incoming/${name}.parquet`;
  }

  /** What the author can do something about is told once, and not retried. */
  private async taken<T>(name: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      throw error instanceof UploadRefused
        ? new BadRequestException(`${name}: ${error.message}`)
        : error;
    }
  }

  /** Take in one uploaded output until it is checked. Nobody can read it yet. */
  async stage(
    run: WorkflowRun & { workflow: Workflow },
    name: string,
    body: Record<string, unknown> | undefined,
  ): Promise<void> {
    this.assertOutput(run, name);
    const file: WorkflowOutputFile = {
      name,
      // A key of its own for every file taken in. Code can end its run while
      // another call still moves a file: that one must not land where the
      // check for personal data has been.
      key: `${this.prefixOf(run)}/${name}-${randomUUID()}.parquet`,
      bytes: announcedBytes(body?.bytes),
      ...outputShape(body),
    };
    try {
      await this.store.accept(this.incoming(run, name), file.key, file.bytes);
    } catch (error) {
      if (error instanceof UploadRefused) {
        // Taken in already: the job asks again when an answer got lost.
        const taken = outputsOf(run).find((output) => output.name === name);
        if (taken?.bytes === file.bytes) return;
        throw new BadRequestException(`${name}: ${error.message}`);
      }
      throw error;
    }
    // Replaces what an earlier try of the same call stored; nothing counts
    // once the run has ended.
    const [recorded] = await this.prisma.$queryRaw<{ before: unknown }[]>`
      WITH old AS (
        SELECT id, outputs FROM workflow_runs WHERE id = ${run.id} FOR UPDATE
      )
      UPDATE workflow_runs r
         SET outputs = COALESCE(
               (SELECT jsonb_agg(o) FROM jsonb_array_elements(old.outputs) o
                 WHERE o->>'name' <> ${name}), '[]'::jsonb)
               || ${JSON.stringify([file])}::jsonb
        FROM old
       WHERE r.id = old.id AND r.status::text IN ('PENDING', 'RUNNING')
      RETURNING old.outputs AS before`;
    // Nothing names these files any more. Code could otherwise fill the
    // storage by handing in the same output again and again.
    const unused = recorded
      ? outputsOf({ outputs: recorded.before as Prisma.JsonValue })
          .filter((output) => output.name === name)
          .map((output) => output.key)
      : [file.key];
    for (const key of unused) {
      await this.store
        .delete(key)
        .catch((error: unknown) =>
          this.logger.warn(`Replaced file of run ${run.id}: ${String(error)}`),
        );
    }
    if (!recorded) throw new BadRequestException('This run has ended.');
  }

  // -- settling --------------------------------------------------------------

  /** What the notebook answered. Only the first answer of a run counts. */
  async finish(runId: string, payload: Record<string, unknown>): Promise<void> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
    });
    if (!run || !LIVE.includes(run.status)) return;
    const error = errorOf(payload);
    if (error) return this.fail(runId, error, payload);
    const { outputs } = run.snapshot as unknown as WorkflowDefinition;
    if (run.kind === 'RUN') {
      const staged = new Set(outputsOf(run).map((file) => file.name));
      const missing = outputs.filter((entry) => !staged.has(entry.name));
      if (missing.length) {
        return this.fail(
          runId,
          {
            code: 'missing_output',
            message: `The workflow never wrote ${missing.map((entry) => entry.name).join(', ')}.`,
          },
          payload,
        );
      }
    }
    // Also of a test: better to hear of it before the run that publishes.
    const mismatch = outputProblem(
      outputs,
      run.kind === 'RUN' ? outputsOf(run) : writtenIn(payload),
    );
    if (mismatch) {
      return this.fail(
        runId,
        { code: 'schema_mismatch', message: mismatch },
        payload,
      );
    }
    // Nothing to check or publish, unless tables of before have to go.
    const publishes =
      run.kind === 'RUN' &&
      (outputs.length > 0 || (await this.hasPublished(run.workflowId)));
    const settled = await this.prisma.workflowRun.updateMany({
      where: { id: runId, status: { in: LIVE } },
      data: {
        status: publishes ? 'CHECKING' : 'SUCCESS',
        result: json(payload),
        tokenHash: null,
        ...(publishes ? {} : { finishedAt: new Date() }),
      },
    });
    if (!settled.count) return;
    this.freed();
    await this.forgetReads(run);
    if (publishes) void this.followCheck(runId);
    else await this.tellRecovered(runId);
  }

  private async hasPublished(workflowId: string): Promise<boolean> {
    const workflow = await this.prisma.workflow.findUnique({
      where: { id: workflowId },
      select: { publishedRunId: true },
    });
    const run =
      workflow?.publishedRunId &&
      (await this.prisma.workflowRun.findUnique({
        where: { id: workflow.publishedRunId },
        select: { outputs: true },
      }));
    return Boolean(run) && outputsOf(run as WorkflowRun).length > 0;
  }

  async fail(
    runId: string,
    error: RunError,
    payload?: Record<string, unknown>,
  ): Promise<void> {
    const settled = await this.prisma.workflowRun.updateMany({
      where: { id: runId, status: { in: ACTIVE } },
      data: {
        status: 'ERROR',
        error: json(error),
        tokenHash: null,
        finishedAt: new Date(),
        ...(payload ? { result: json(payload) } : {}),
      },
    });
    if (!settled.count) return;
    this.freed();
    await this.discard(runId);
    await this.tellFailed(runId);
  }

  /** The rows it was sent, and files nobody will ever see. */
  private async discard(runId: string): Promise<void> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
    });
    if (!run) return;
    await this.forgetReads(run);
    // Also without a recorded output: one may have been on its way.
    // What stays is deleted again by the tick, until that worked.
    if (run.kind === 'RUN') await this.deleteOf(run);
  }

  private async forgetReads(run: WorkflowRun): Promise<void> {
    await this.queries
      .dropWorkflowResults(readsOf(run).map((read) => read.queryRunId))
      .catch(() => undefined);
    await this.deleteCopies(run);
  }

  /** The masked rows it was sent, and uploads nobody took in. */
  private async deleteCopies(run: StoredRun): Promise<boolean> {
    const reads = await this.deleteOf(run, '/reads');
    return (await this.deleteOf(run, '/incoming')) && reads;
  }

  /** Whether nothing is left there. */
  private async deleteOf(run: StoredRun, folder = ''): Promise<boolean> {
    // Never had any.
    if (!this.store.canKeep(run.storagePlaceId)) return true;
    try {
      await this.store.deletePrefix(`${this.prefixOf(run)}${folder}`);
      return true;
    } catch (error) {
      this.logger.warn(`Files of run ${run.id}: ${String(error)}`);
      return false;
    }
  }

  /**
   * Nobody watches a scheduled run: its owner hears when it begins to fail,
   * and when it works again, however often it failed in between.
   */
  private async tellFailed(runId: string): Promise<void> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
      include: { workflow: true },
    });
    if (!run || run.triggeredBy !== SCHEDULER_REF) return;
    // Every one of them, for incidents and webhooks: a count, never the error.
    await this.events?.record({
      type: 'workflow.failed',
      actor: SCHEDULER,
      subject: { id: run.workflowId, name: run.workflow.name },
      data: {
        runId: run.id,
        consecutiveFailures: await failedRunsInARow(
          this.prisma,
          run.workflowId,
        ),
      },
    });
    if (await this.wasToldFailing(run.workflowId)) return;
    const error = run.error as unknown as RunError | null;
    const kept = 'Readers keep the previous result.';
    await this.tell(run, {
      event: NotificationEvent.WORKFLOW_FAILED,
      severity: 'MEDIUM',
      title: `Workflow failed: ${run.workflow.name}`,
      message: `${error?.message ?? 'It ended with an error.'}\n\n${kept}`,
      // Its code writes the error: it may hold anything it read.
      emailMessage: `Open the workflow to see the error. ${kept}`,
    });
  }

  private async tellRecovered(runId: string): Promise<void> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
      include: { workflow: true },
    });
    if (run?.kind !== 'RUN' || run.status !== 'SUCCESS') return;
    if (await this.failedBefore(run)) {
      await this.events?.record({
        type: 'workflow.recovered',
        actor: SCHEDULER,
        subject: { id: run.workflowId, name: run.workflow.name },
        data: { runId: run.id },
      });
    }
    if (!(await this.wasToldFailing(run.workflowId))) return;
    await this.tell(run, {
      event: NotificationEvent.WORKFLOW_RECOVERED,
      title: `Workflow works again: ${run.workflow.name}`,
      message: 'Readers have its new result.',
    });
  }

  /** Whether a scheduled run failed between this good run and the one before. */
  private async failedBefore(run: WorkflowRun): Promise<boolean> {
    const last = await this.prisma.workflowRun.findFirst({
      where: {
        workflowId: run.workflowId,
        kind: 'RUN',
        id: { not: run.id },
        createdAt: { lte: run.createdAt },
        OR: [
          { status: 'SUCCESS' },
          { status: 'ERROR', triggeredBy: SCHEDULER_REF },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: { status: true },
    });
    return last?.status === 'ERROR';
  }

  /** Whether the last thing people heard is that it fails. */
  private async wasToldFailing(workflowId: string): Promise<boolean> {
    const last = await this.prisma.notification.findFirst({
      where: {
        subjectType: 'workflow',
        subjectId: workflowId,
        event: {
          in: [
            NotificationEvent.WORKFLOW_FAILED,
            NotificationEvent.WORKFLOW_RECOVERED,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      select: { event: true },
    });
    return last?.event === NotificationEvent.WORKFLOW_FAILED;
  }

  private async tell(
    run: WorkflowRun & { workflow: { name: string } },
    note: Pick<
      NotifyInput,
      'event' | 'severity' | 'title' | 'message' | 'emailMessage'
    >,
  ): Promise<void> {
    await this.notifications.notify({
      ...note,
      to: [{ ref: run.runAs, reason: 'owner' }],
      type: NotificationType.GOVERNANCE,
      actionUrl: `/workflows/${run.workflowId}`,
      subject: {
        type: 'workflow',
        id: run.workflowId,
        name: run.workflow.name,
      },
      actorRef: run.triggeredBy,
      metadata: { workflowId: run.workflowId, runId: run.id },
    });
  }

  // -- checking and publishing -----------------------------------------------

  private async followCheck(runId: string): Promise<void> {
    try {
      while (await this.advanceCheck(runId)) await sleep(3000);
    } catch (error) {
      this.logger.warn(`Checking run ${runId}: ${String(error)}`);
    }
  }

  /** One step of a check; false once there is nothing left to wait for. */
  async advanceCheck(runId: string): Promise<boolean> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
      include: { workflow: true },
    });
    if (run?.status !== 'CHECKING') return false;
    if (!run.runnerId) {
      try {
        // Writes the scan's id on this run, together with the scan.
        await this.cliRunner.startRun(
          run.workflow.sourceId,
          run.triggeredBy === SCHEDULER_REF
            ? TriggerType.SCHEDULED
            : TriggerType.MANUAL,
          run.triggeredBy ?? undefined,
          false,
          { checksRunId: runId },
        );
      } catch (error) {
        // An earlier scan of the same results is going on, or the workspace
        // is paused: the next step asks again.
        if (error instanceof ConflictException) return true;
        await this.fail(runId, {
          code: 'check_failed',
          message: `The result could not be checked for personal data: ${error instanceof Error ? error.message : String(error)}`,
        });
        return false;
      }
      return true;
    }
    const runner = await this.prisma.runner.findUnique({
      where: { id: run.runnerId },
      select: { status: true, errorMessage: true },
    });
    if (runner && !RUNNER_DONE.includes(runner.status)) return true;
    if (runner?.status !== RunnerStatus.COMPLETED) {
      await this.fail(runId, {
        code: 'check_failed',
        message:
          `The result was not published: its check for personal data ${runner?.status === RunnerStatus.WARNING ? 'was incomplete' : 'did not finish'}.` +
          (runner?.errorMessage ? ` ${runner.errorMessage}` : ''),
      });
      return false;
    }
    const problem = await this.publisher.publish(run);
    if (problem) await this.fail(runId, problem);
    else await this.tellRecovered(runId);
    return false;
  }

  // -- stopping --------------------------------------------------------------

  async cancel(run: WorkflowRun): Promise<void> {
    // Cancelled first: the job's end must not be recorded as a failure.
    const settled = await this.prisma.workflowRun.updateMany({
      where: { id: run.id, status: { in: ACTIVE } },
      data: {
        status: 'CANCELLED',
        tokenHash: null,
        finishedAt: new Date(),
      },
    });
    if (!settled.count) return;
    this.freed();
    await this.cliRunner.cancelWorkflowExecution(run);
    for (const read of readsOf(run)) {
      await this.queries.cancelConnectionRun(read.queryRunId);
    }
    if (run.runnerId) {
      await this.cliRunner.stopRunner(run.runnerId).catch(() => undefined);
    }
    await this.discard(run.id);
  }

  async cancelAll(workflowId: string): Promise<void> {
    const runs = await this.prisma.workflowRun.findMany({
      where: { workflowId, status: { in: ACTIVE } },
    });
    for (const run of runs) await this.cancel(run);
  }

  /** Everything it ever kept, also where it kept results before. */
  async deleteFiles(workflowId: string): Promise<void> {
    const places = await this.prisma.workflowRun.findMany({
      where: { workflowId },
      distinct: ['storagePlaceId'],
      select: { storagePlaceId: true },
    });
    const folder = `${this.cls.get<string>(CLS_NAMESPACE_ID)}/${workflowId}`;
    for (const { storagePlaceId } of places) {
      await this.store
        .deletePrefix(placedKey(storagePlaceId, folder))
        .catch((error: unknown) => {
          if (!storagePlaceId) throw error;
          // Somebody else's storage that does not answer: the workflow goes.
          this.logger.warn(
            `Files of workflow ${workflowId} stayed under ${STORAGE_FOLDER}workflows/${folder}: ${String(error)}`,
          );
        });
    }
  }

  // -- every minute ----------------------------------------------------------

  /**
   * What no process may be watching any more: runs whose job ended without
   * an answer, checks to move on, schedules that are due.
   */
  async tick(now: Date = new Date()): Promise<void> {
    const active = await this.prisma.workflowRun.findMany({
      where: { status: { in: ACTIVE } },
    });
    for (const run of active) {
      if (run.status === 'CHECKING') {
        await this.advanceCheck(run.id);
        continue;
      }
      // Waits for a free place, below.
      if (run.status === 'PENDING') continue;
      const begun = run.startedAt ?? run.createdAt;
      if (now.getTime() - begun.getTime() < START_GRACE_MS) continue;
      if (await this.cliRunner.isWorkflowExecutionActive(run)) continue;
      await this.fail(run.id, {
        code: 'lost',
        message: 'The workflow’s job ended without an answer. Run it again.',
      });
    }
    await this.deleteLateCopies(now);
    await this.prisma.workflowRun.deleteMany({
      where: {
        kind: { not: 'RUN' },
        status: { notIn: ACTIVE },
        createdAt: { lt: new Date(now.getTime() - KEEP_TRIES_MS) },
        copiesDeletedAt: { not: null },
      },
    });
    await this.launchWaiting();
    if (!(await this.pause.isPaused())) await this.startDue(now);
  }

  private async deleteLateCopies(now: Date): Promise<void> {
    const ended = await this.prisma.workflowRun.findMany({
      where: {
        finishedAt: { lt: new Date(now.getTime() - LATE_FILES_MS) },
        copiesDeletedAt: null,
      },
      orderBy: { finishedAt: 'desc' },
      take: CLEAN_AT_ONCE,
      select: {
        id: true,
        workflowId: true,
        storagePlaceId: true,
        publishedAt: true,
      },
    });
    const gone: string[] = [];
    for (const { publishedAt, ...run } of ended) {
      // Of a run nobody ever read, everything goes: also tables that failed
      // their check for personal data and could not be deleted then.
      const cleaned = publishedAt
        ? await this.deleteCopies(run)
        : await this.deleteOf(run);
      if (cleaned) gone.push(run.id);
    }
    if (gone.length) {
      await this.prisma.workflowRun.updateMany({
        where: { id: { in: gone } },
        data: { copiesDeletedAt: now },
      });
      // Only a published run still has files: its storage is free of the rest.
      await this.prisma.workflowRun.updateMany({
        where: { id: { in: gone }, publishedAt: null },
        data: { storagePlaceId: null },
      });
    }
  }

  /** One run per workflow whose last window passed, also one that was missed. */
  private async startDue(now: Date): Promise<void> {
    const scheduled = await this.prisma.workflow.findMany({
      where: { scheduleEnabled: true, scheduleCron: { not: null } },
    });
    for (const workflow of scheduled) {
      const due = previousCronOccurrence(
        workflow.scheduleCron!,
        workflow.scheduleTimezone ?? 'UTC',
        now,
      );
      // Not for a window from before the schedule was set.
      if (!due || due < (workflow.scheduleSetAt ?? workflow.createdAt))
        continue;
      const served = await this.prisma.workflowRun.findFirst({
        where: {
          workflowId: workflow.id,
          triggeredBy: SCHEDULER_REF,
          createdAt: { gte: due },
        },
        select: { id: true },
      });
      if (served) continue;
      await this.start(workflow, {
        kind: 'RUN',
        triggeredBy: SCHEDULER_REF,
      }).catch((error: unknown) => {
        if (!(error instanceof ConflictException)) {
          this.logger.warn(
            `Scheduled workflow ${workflow.id} did not start: ${String(error)}`,
          );
        }
      });
    }
  }

  private async refusable<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof WorkflowRefused) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}

/**
 * The rows a job sends, up to `most` bytes: as text they are larger than the
 * file they were announced as. A job that goes away ends them with an error,
 * so that half a table is never taken for a whole one. Whatever refuses them
 * midway, the rest is still read: the job only hears why after it has sent it.
 */
export function limited(
  rows: Readable,
  most: number = workflowTableBytes(),
): Readable {
  let sent = 0;
  const out = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      sent += chunk.length;
      if (sent <= most) return done(null, chunk);
      done(
        new UploadRefused(
          `The table is larger than ${Math.floor(most / 1e6)} MB as text, the most one output may be. Write fewer rows or columns, or split it.`,
        ),
      );
    },
  });
  const cut = () => {
    if (!rows.readableEnded) {
      out.destroy(new UploadRefused('The rows were cut short.'));
    }
  };
  rows.once('error', cut).once('close', cut);
  // Whoever reads them hears of an error; one after that must not end the process.
  out.on('error', () => undefined).once('close', () => rows.resume());
  return rows.pipe(out);
}

function outputShape(
  meta: { rowCount?: unknown; columns?: unknown } | undefined,
): Pick<WorkflowOutputFile, 'rowCount' | 'columns'> {
  const columns = (Array.isArray(meta?.columns) ? meta.columns : []).flatMap(
    (column: unknown) => {
      const { name, type } = (column ?? {}) as Record<string, unknown>;
      return typeof name === 'string' && name
        ? [{ name, type: typeof type === 'string' ? type : '' }]
        : [];
    },
  );
  if (!columns.length || columns.length > OUTPUT_META_COLUMNS) {
    throw new BadRequestException(
      `A result needs between 1 and ${OUTPUT_META_COLUMNS} columns.`,
    );
  }
  return {
    columns,
    rowCount:
      typeof meta?.rowCount === 'number' && Number.isFinite(meta.rowCount)
        ? Math.max(0, Math.trunc(meta.rowCount))
        : 0,
  };
}

/** What a test or a cell would have written, by the columns it told of. */
function writtenIn(
  payload: Record<string, unknown>,
): Pick<WorkflowOutputFile, 'name' | 'columns'>[] {
  const { outputs } = (payload.result ?? {}) as { outputs?: unknown };
  return (Array.isArray(outputs) ? outputs : []).filter(
    (entry): entry is Pick<WorkflowOutputFile, 'name' | 'columns'> =>
      typeof (entry as WorkflowOutputFile | null)?.name === 'string' &&
      Array.isArray((entry as WorkflowOutputFile).columns),
  );
}

/** The error a notebook answered with, as runs keep it; null when it went well. */
export function errorOf(payload: Record<string, unknown>): RunError | null {
  if (payload.status === 'success') return null;
  const error = (payload.error ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value : null);
  return {
    code: text(error.type) ?? 'error',
    message: text(error.message) ?? 'The workflow failed.',
    cellId: text(error.cellId) ?? text(payload.failedCellId),
    line: typeof error.line === 'number' ? error.line : null,
  };
}
