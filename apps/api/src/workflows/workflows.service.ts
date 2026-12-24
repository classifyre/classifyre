import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssetType,
  Prisma,
  type Workflow,
  type WorkflowRun,
} from '@prisma/client';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import { outputsOf } from '../data-query/workflow-results';
import { ActorDirectoryService } from '../identity/actor-directory.service';
import { userRef } from '../identity/actor-ref';
import { MaskedConfigCryptoService } from '../masked-config-crypto.service';
import { NotificationsService } from '../notifications.service';
import { PrismaService } from '../prisma.service';
import {
  DEFAULT_SCHEDULE_TIMEZONE,
  requireEnabledCron,
} from '../scheduler/schedule-input';
import { SourceService } from '../source.service';
import {
  NotificationEvent,
  NotificationType,
} from '../types/notification.types';
import type {
  CreateWorkflowDto,
  StartWorkflowRunDto,
  UpdateWorkflowDto,
  WorkflowDetailDto,
  WorkflowDraftDto,
  WorkflowDto,
  WorkflowOwnerDto,
  WorkflowResultTableDto,
  WorkflowRunDetailDto,
  WorkflowRunDto,
} from './workflows.dto';
import {
  workflowDefinition,
  workflowName,
  workflowSettings,
  type WorkflowCell,
  type WorkflowDefinition,
  type WorkflowInput,
  type WorkflowOutput,
} from './workflow-rules';
import { WorkflowIdentityService } from './workflow-identity.service';
import { WorkflowResultStore } from './workflow-result.store';
import type { RunError } from './workflow-publisher.service';
import { WorkflowRunsService } from './workflow-runs.service';
import { WorkflowsWorker } from './workflows.worker';

const json = (value: unknown) => value as Prisma.InputJsonValue;

/**
 * How a result is checked. The rows are taken from a random place in it: the
 * detectors read a row at a time, so all of a large result would take days.
 */
const SOURCE_CONFIG = {
  type: 'WORKFLOW',
  required: {},
  sampling: { strategy: 'RANDOM', rows_per_page: 200 },
  detectors: [
    { type: 'PII', enabled: true },
    { type: 'SECRETS', enabled: true },
  ],
};

const STARTER_CELL: WorkflowCell = {
  id: 'main',
  type: 'code',
  source: [
    '# Read a table you added under Inputs, and write one named under Outputs.',
    '# orders = ctx.read("orders")',
    '# totals = ctx.sql("SELECT country, count(*) AS orders FROM orders GROUP BY country")',
    '# ctx.write("orders_by_country", totals)',
    '',
  ].join('\n'),
};

/** Workflows of a workspace (docs/prd/WF-workflows.md). */
@Injectable()
export class WorkflowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly who: WorkflowIdentityService,
    private readonly runs: WorkflowRunsService,
    private readonly catalog: QueryCatalogService,
    private readonly directory: ActorDirectoryService,
    private readonly crypto: MaskedConfigCryptoService,
    private readonly sources: SourceService,
    private readonly store: WorkflowResultStore,
    private readonly notifications: NotificationsService,
    private readonly worker: WorkflowsWorker,
  ) {}

  // -- reading ---------------------------------------------------------------

  async list(): Promise<WorkflowDto[]> {
    const workflows = await this.prisma.workflow.findMany({
      orderBy: { updatedAt: 'desc' },
    });
    const ids = workflows.map((workflow) => workflow.id);
    const [last, published] = await Promise.all([
      this.prisma.workflowRun.findMany({
        where: { workflowId: { in: ids }, kind: 'RUN' },
        orderBy: { createdAt: 'desc' },
        distinct: ['workflowId'],
        omit: { result: true, reads: true, snapshot: true },
      }),
      this.prisma.workflowRun.findMany({
        where: {
          id: { in: workflows.flatMap((w) => w.publishedRunId ?? []) },
        },
        select: { id: true, publishedAt: true },
      }),
    ]);
    const people = await this.people([
      ...workflows.map((workflow) => userRef(workflow.ownerSub)),
      ...last.map((run) => run.runAs),
    ]);
    const lastOf = new Map(last.map((run) => [run.workflowId, run]));
    const publishedAt = new Map(
      published.map((run) => [run.id, run.publishedAt]),
    );
    return workflows.map((workflow) =>
      this.toDto(workflow, people, {
        lastRun: lastOf.get(workflow.id) ?? null,
        publishedAt: publishedAt.get(workflow.publishedRunId ?? '') ?? null,
      }),
    );
  }

  async get(id: string): Promise<WorkflowDetailDto> {
    const workflow = await this.byId(id);
    const [lastRun, published, results] = await Promise.all([
      this.prisma.workflowRun.findFirst({
        where: { workflowId: id, kind: 'RUN' },
        orderBy: { createdAt: 'desc' },
        omit: { result: true, reads: true, snapshot: true },
      }),
      workflow.publishedRunId
        ? this.prisma.workflowRun.findUnique({
            where: { id: workflow.publishedRunId },
            select: { publishedAt: true },
          })
        : null,
      this.results(workflow),
    ]);
    const people = await this.people([
      userRef(workflow.ownerSub),
      ...(lastRun ? [lastRun.runAs] : []),
    ]);
    return {
      ...this.toDto(workflow, people, {
        lastRun,
        publishedAt: published?.publishedAt ?? null,
      }),
      sourceId: workflow.sourceId,
      revision: workflow.revision,
      cells: workflow.cells as unknown as WorkflowCell[],
      packages: workflow.packages as unknown as string[],
      variables: workflow.variables as Record<string, string>,
      secretNames: Object.keys(workflow.secrets as object).sort(),
      results,
      canKeepResults: this.store.enabled,
    };
  }

  /** The published tables, as the person asking may use them. */
  private async results(workflow: Workflow): Promise<WorkflowResultTableDto[]> {
    if (!workflow.publishedRunId) return [];
    const catalog = await this.catalog.catalog(
      await this.catalog.requestPrincipal(),
    );
    const source = catalog.sources.find((s) => s.id === workflow.sourceId);
    return (source?.tables ?? [])
      .filter((table) => table.location)
      .map((table) => ({
        name: table.table,
        assetId: table.assetId,
        sqlName: table.sqlName,
        reason: table.canQuery ? null : (table.reason ?? null),
      }));
  }

  async listRuns(id: string): Promise<WorkflowRunDto[]> {
    const workflow = await this.byId(id);
    const runs = await this.prisma.workflowRun.findMany({
      where: { workflowId: id, kind: 'RUN' },
      orderBy: { createdAt: 'desc' },
      take: 100,
      omit: { result: true, reads: true, snapshot: true },
    });
    const people = await this.people(runs.map((run) => run.runAs));
    return runs.map((run) => this.toRunDto(run, workflow, people));
  }

  async getRun(runId: string): Promise<WorkflowRunDetailDto> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
      include: { workflow: true },
    });
    if (!run) throw new NotFoundException('There is no such run.');
    const people = await this.people([run.runAs]);
    return {
      ...this.toRunDto(run, run.workflow, people),
      // What cells print can be rows the owner may see and others may not.
      result: this.isPerson(run.runAs)
        ? (run.result as Record<string, unknown> | null)
        : null,
    };
  }

  // -- changing --------------------------------------------------------------

  async create(dto: CreateWorkflowDto): Promise<WorkflowDetailDto> {
    const ownerSub = this.who.callerSubOrThrow();
    const ref = userRef(ownerSub);
    const name = workflowName(dto.name);
    const created = await this.prisma.$transaction(async (tx) => {
      const source = await tx.source.create({
        data: {
          name,
          description: 'Results of a workflow.',
          type: AssetType.WORKFLOW,
          config: SOURCE_CONFIG,
        },
      });
      // Its owner answers for its results: reads them, and decides who may.
      await tx.governanceRole.create({
        data: {
          scopeType: 'SOURCE',
          scopeId: source.id,
          role: 'OWNER',
          principalRef: ref,
          assignedBy: ref,
        },
      });
      return tx.workflow.create({
        data: {
          name,
          description: dto.description?.trim() || null,
          ownerSub,
          sourceId: source.id,
          cells: json([STARTER_CELL]),
          createdBy: ref,
        },
      });
    });
    await this.worker.startTicking();
    this.catalog.invalidate();
    return this.get(created.id);
  }

  async update(id: string, dto: UpdateWorkflowDto): Promise<WorkflowDetailDto> {
    const workflow = await this.owned(id);
    const definition = this.merged(workflow, dto);
    const secrets = { ...(workflow.secrets as Record<string, string>) };
    for (const [name, value] of Object.entries(dto.secrets ?? {})) {
      if (value === null) delete secrets[name];
      else {
        workflowSettings({ [name]: value }, 'secrets');
        secrets[name] = this.crypto.encryptString(value);
      }
    }
    const both = Object.keys(secrets).filter(
      (name) => name in definition.variables,
    );
    if (both.length) {
      throw new BadRequestException(
        `${both.join(', ')} is both a variable and a secret.`,
      );
    }
    const name =
      dto.name === undefined ? workflow.name : workflowName(dto.name);
    const schedule = this.schedule(workflow, dto);
    const saved = await this.prisma.workflow.updateMany({
      where: { id, revision: dto.revision, ownerSub: workflow.ownerSub },
      data: {
        name,
        ...(dto.description === undefined
          ? {}
          : { description: dto.description?.trim() || null }),
        cells: json(definition.cells),
        inputs: json(definition.inputs),
        outputs: json(definition.outputs),
        packages: json(definition.packages),
        variables: json(definition.variables),
        secrets: json(secrets),
        ...schedule,
        revision: { increment: 1 },
      },
    });
    if (!saved.count) {
      throw new ConflictException(
        'This workflow was changed somewhere else. Reload it before saving.',
      );
    }
    if (name !== workflow.name) {
      await this.prisma.source.update({
        where: { id: workflow.sourceId },
        data: { name },
      });
      this.catalog.invalidate();
    }
    return this.get(id);
  }

  private schedule(
    workflow: Workflow,
    dto: UpdateWorkflowDto,
  ): Prisma.WorkflowUpdateManyMutationInput {
    if (
      dto.scheduleEnabled === undefined &&
      dto.scheduleCron === undefined &&
      dto.scheduleTimezone === undefined
    ) {
      return {};
    }
    const enabled = dto.scheduleEnabled ?? workflow.scheduleEnabled;
    const raw =
      dto.scheduleCron === undefined ? workflow.scheduleCron : dto.scheduleCron;
    const cron = enabled
      ? requireEnabledCron(raw ?? undefined)
      : raw?.trim() || null;
    const zone =
      (dto.scheduleTimezone === undefined
        ? workflow.scheduleTimezone
        : dto.scheduleTimezone
      )?.trim() || DEFAULT_SCHEDULE_TIMEZONE;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone });
    } catch {
      throw new BadRequestException(`"${zone}" is not a time zone.`);
    }
    const same =
      enabled === workflow.scheduleEnabled &&
      cron === workflow.scheduleCron &&
      zone === workflow.scheduleTimezone;
    return same
      ? {}
      : {
          scheduleEnabled: enabled,
          scheduleCron: cron,
          scheduleTimezone: zone,
          scheduleSetAt: new Date(),
        };
  }

  /** The stored definition with a request's parts in place, checked. */
  private merged(
    workflow: Workflow,
    draft: WorkflowDraftDto,
  ): WorkflowDefinition {
    return workflowDefinition({
      cells: draft.cells ?? workflow.cells,
      inputs: draft.inputs ?? workflow.inputs,
      outputs: draft.outputs ?? workflow.outputs,
      packages: draft.packages ?? workflow.packages,
      variables: draft.variables ?? workflow.variables,
    });
  }

  async start(id: string, dto: StartWorkflowRunDto): Promise<WorkflowRunDto> {
    const workflow = await this.owned(id);
    const ref = userRef(workflow.ownerSub);
    const run = await this.runs.start(workflow, {
      kind: dto.kind,
      triggeredBy: ref,
      targetCellId: dto.targetCellId,
      ...(dto.draft ? { draft: this.merged(workflow, dto.draft) } : {}),
    });
    return this.toRunDto(run, workflow, await this.people([ref]));
  }

  async cancel(runId: string): Promise<WorkflowRunDetailDto> {
    const run = await this.prisma.workflowRun.findUnique({
      where: { id: runId },
    });
    if (!run) throw new NotFoundException('There is no such run.');
    await this.owned(run.workflowId);
    await this.runs.cancel(run);
    return this.getRun(runId);
  }

  /**
   * Become the owner (rule 2). It runs with the new owner's rights from now
   * on, so what the former owner's rights and secrets gave it ends here: the
   * published result closes until the next run, and secrets are entered anew.
   */
  async takeOver(id: string): Promise<WorkflowDetailDto> {
    const sub = this.who.callerSubOrThrow();
    const workflow = await this.byId(id);
    if (workflow.ownerSub === sub) return this.get(id);
    const ref = userRef(sub);
    const former = userRef(workflow.ownerSub);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const taken = await tx.workflow.updateMany({
        where: { id, ownerSub: workflow.ownerSub },
        data: {
          ownerSub: sub,
          secrets: {},
          scheduleEnabled: false,
          scheduleSetAt: now,
          publishedRunId: null,
          revision: { increment: 1 },
        },
      });
      if (!taken.count) {
        throw new ConflictException('Somebody else took it over just now.');
      }
      const role = {
        scopeType: 'SOURCE' as const,
        scopeId: workflow.sourceId,
      };
      await tx.governanceRole.updateMany({
        where: { ...role, principalRef: former, dateOut: null },
        data: { dateOut: now },
      });
      await tx.governanceRole.create({
        data: { ...role, role: 'OWNER', principalRef: ref, assignedBy: ref },
      });
    });
    await this.runs.cancelAll(id);
    this.catalog.invalidate();
    await this.notifications
      .createFor(
        {
          type: NotificationType.GOVERNANCE,
          event: NotificationEvent.WORKFLOW_TAKEN_OVER,
          severity: 'LOW',
          title: `Workflow taken over: ${workflow.name}`,
          message:
            'It runs with somebody else’s rights now. Its schedule is off, your secrets were removed, and its result stays closed until the next run.',
          actionUrl: `/workflows/${id}`,
          triggeredBy: ref,
          metadata: { workflowId: id },
        },
        { personRefs: [former] },
      )
      .catch(() => undefined);
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    const workflow = await this.owned(id);
    const used = await this.prisma.dataProductInputPort.findMany({
      where: {
        sourceAsset: { sourceId: workflow.sourceId },
        // Nobody reads a retired one any more.
        dataProduct: { lifecycleStatus: { not: 'retired' } },
      },
      select: { id: true },
      take: 1,
    });
    if (used.length) {
      throw new ConflictException(
        'A Data Product is built on a result of this workflow. Change that Data Product first.',
      );
    }
    await this.runs.cancelAll(id);
    await this.runs.deleteFiles(id);
    await this.prisma.governanceRole.deleteMany({
      where: { scopeType: 'SOURCE', scopeId: workflow.sourceId },
    });
    // The workflow and its runs go with their source.
    await this.sources.removeSource({ id: workflow.sourceId });
    this.catalog.invalidate();
  }

  // -- helpers ---------------------------------------------------------------

  private async byId(id: string): Promise<Workflow> {
    const workflow = await this.prisma.workflow.findUnique({ where: { id } });
    if (!workflow) throw new NotFoundException('There is no such workflow.');
    return workflow;
  }

  /** Rule 2: an editor would otherwise use the owner's rights. */
  private async owned(id: string): Promise<Workflow> {
    const sub = this.who.callerSubOrThrow();
    const workflow = await this.byId(id);
    if (workflow.ownerSub !== sub) {
      throw new ForbiddenException(
        'Only its owner edits or runs a workflow, since it runs with their rights. You can take it over.',
      );
    }
    return workflow;
  }

  private isPerson(ref: string): boolean {
    const sub = this.who.callerSub();
    return sub !== null && userRef(sub) === ref;
  }

  private async people(
    refs: readonly string[],
  ): Promise<Map<string, WorkflowOwnerDto>> {
    const resolved = await this.directory.resolve([...new Set(refs)]);
    return new Map(
      resolved.map(({ ref, displayName }) => [ref, { ref, displayName }]),
    );
  }

  private toDto(
    workflow: Workflow,
    people: Map<string, WorkflowOwnerDto>,
    runs: { lastRun: RunRow | null; publishedAt: Date | null },
  ): WorkflowDto {
    const ref = userRef(workflow.ownerSub);
    return {
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      owner: people.get(ref) ?? { ref, displayName: 'Former member' },
      mine: this.isPerson(ref),
      inputs: workflow.inputs as unknown as WorkflowInput[],
      outputs: workflow.outputs as unknown as WorkflowOutput[],
      scheduleEnabled: workflow.scheduleEnabled,
      scheduleCron: workflow.scheduleCron,
      scheduleTimezone: workflow.scheduleTimezone,
      lastRun: runs.lastRun
        ? this.toRunDto(runs.lastRun, workflow, people)
        : null,
      publishedAt: runs.publishedAt,
      updatedAt: workflow.updatedAt,
    };
  }

  private toRunDto(
    run: RunRow,
    workflow: Workflow,
    people: Map<string, WorkflowOwnerDto>,
  ): WorkflowRunDto {
    const error = run.error as unknown as RunError | null;
    return {
      id: run.id,
      workflowId: run.workflowId,
      kind: run.kind,
      status: run.status,
      revision: run.revision,
      runAs: people.get(run.runAs) ?? {
        ref: run.runAs,
        displayName: 'Former member',
      },
      triggeredBy: run.triggeredBy,
      outputs: outputsOf(run).map(({ name, rowCount, bytes }) => ({
        name,
        rowCount,
        bytes,
      })),
      // An exception's text can quote a value of the data.
      error:
        error && !this.isPerson(run.runAs)
          ? { code: error.code, message: 'Its owner sees the details.' }
          : error,
      runnerId: run.runnerId,
      published: workflow.publishedRunId === run.id,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      createdAt: run.createdAt,
    };
  }
}

type RunRow = Omit<WorkflowRun, 'result' | 'reads' | 'snapshot'>;
