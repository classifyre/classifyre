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
  type WorkflowVersion,
} from '@prisma/client';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import { outputsOf } from '../data-query/workflow-results';
import { ActorDirectoryService } from '../identity/actor-directory.service';
import { AuditTrailService } from '../identity/audit-trail.service';
import { personOf, userRef } from '../identity/actor-ref';
import { MaskedConfigCryptoService } from '../masked-config-crypto.service';
import { NotificationsService } from '../notifications/notifications.service';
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
  WorkflowDataProductDto,
  WorkflowProductDto,
  WorkflowDetailDto,
  WorkflowDraftDto,
  WorkflowDto,
  WorkflowOwnerDto,
  WorkflowResultTableDto,
  WorkflowRunDetailDto,
  WorkflowRunDto,
  WorkflowStateDto,
  WorkflowVersionDetailDto,
  WorkflowVersionDto,
} from './workflows.dto';
import {
  outputNames,
  workflowDefinition,
  workflowName,
  workflowSettings,
  type WorkflowCell,
  type WorkflowDefinition,
  type WorkflowInput,
  type WorkflowOutput,
} from './workflow-rules';
import {
  changesBetween,
  describeChanges,
  snapshotOf,
  type WorkflowChange,
  type WorkflowSnapshot,
} from './workflow-versions';
import { StorageAccessService } from '../storage/storage-access.service';
import { workflowProducts } from './workflow-products';
import { WorkflowEnginesService } from './workflow-engines.service';
import { WorkflowIdentityService } from './workflow-identity.service';
import { WorkflowResultStore } from './workflow-result.store';
import type { RunError } from './workflow-publisher.service';
import { WorkflowRunsService } from './workflow-runs.service';
import { resultScanConfig } from './workflow-scan.service';
import { WorkflowsWorker } from './workflows.worker';

const json = (value: unknown) => value as Prisma.InputJsonValue;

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
    private readonly audit: AuditTrailService,
    private readonly engines: WorkflowEnginesService,
    private readonly storage: StorageAccessService,
  ) {}

  // -- reading ---------------------------------------------------------------

  /** All of them, or those on one Spark source, or the one behind a source. */
  async list(
    on: { engineSourceId?: string; sourceId?: string } = {},
  ): Promise<WorkflowDto[]> {
    const workflows = await this.prisma.workflow.findMany({
      where: {
        ...(on.engineSourceId ? { engineSourceId: on.engineSourceId } : {}),
        ...(on.sourceId ? { sourceId: on.sourceId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
    const ids = workflows.map((workflow) => workflow.id);
    const [last, published, builds] = await Promise.all([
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
      this.builds(ids),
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
        builds: builds.get(workflow.id) ?? null,
      }),
    );
  }

  async get(id: string): Promise<WorkflowDetailDto> {
    const workflow = await this.byId(id);
    const [lastRun, published, results, engine, storage, products, builds] =
      await Promise.all([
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
        this.engines.find(workflow.engineSourceId),
        this.storage.find(workflow.storagePlaceId),
        this.catalog
          .requestPrincipal()
          .then(({ capabilities }) =>
            capabilities.has('data_product.view')
              ? this.products(workflow)
              : [],
          ),
        this.builds([id]),
      ]);
    const people = await this.people([
      userRef(workflow.ownerSub),
      ...(lastRun ? [lastRun.runAs] : []),
    ]);
    return {
      ...this.toDto(workflow, people, {
        lastRun,
        publishedAt: published?.publishedAt ?? null,
        builds: builds.get(id) ?? null,
      }),
      outputs: workflow.outputs as unknown as WorkflowDetailDto['outputs'],
      revision: workflow.revision,
      cells: workflow.cells as unknown as WorkflowCell[],
      packages: workflow.packages as unknown as string[],
      variables: workflow.variables as Record<string, string>,
      secretNames: Object.keys(workflow.secrets as object).sort(),
      results,
      dataProducts: products,
      canKeepResults: this.store.canKeep(workflow.storagePlaceId),
      agentAccess: workflow.agentAccess,
      engineName: engine?.name ?? null,
      storage,
    };
  }

  /** The Data Product each builds, named to who may see Data Products. */
  private async builds(
    ids: readonly string[],
  ): Promise<Map<string, WorkflowProductDto>> {
    const [products, { capabilities }] = await Promise.all([
      workflowProducts(this.prisma, ids),
      this.catalog.requestPrincipal(),
    ]);
    const named = capabilities.has('data_product.view');
    return new Map(
      [...products].map(([workflow, { id, name }]) => [
        workflow,
        { id, name: named ? name : null },
      ]),
    );
  }

  /** The Data Products in use whose ports share or read what it builds. */
  private async products(
    workflow: Pick<Workflow, 'id' | 'sourceId'>,
    db: Pick<PrismaService, 'dataProductOutputPort'> = this.prisma,
  ): Promise<WorkflowDataProductDto[]> {
    const ports = await db.dataProductOutputPort.findMany({
      where: {
        // The port itself, not the copies that serve earlier versions.
        versionId: null,
        dataProduct: { lifecycleStatus: { not: 'retired' } },
        OR: [
          { workflowId: workflow.id },
          {
            inputPorts: {
              some: { sourceAsset: { sourceId: workflow.sourceId } },
            },
          },
        ],
      },
      select: {
        portName: true,
        workflowId: true,
        workflowOutput: true,
        backingAssetId: true,
        publishAs: true,
        dataProduct: {
          select: { id: true, name: true, slug: true, lifecycleStatus: true },
        },
      },
      orderBy: [{ dataProduct: { name: 'asc' } }, { portName: 'asc' }],
    });
    return ports.map((port) => ({
      ...port.dataProduct,
      portName: port.portName,
      output: port.workflowId === workflow.id ? port.workflowOutput : null,
      published: port.backingAssetId !== null,
      publishOnFirstRun: port.publishAs !== null,
    }));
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

  /** What an open page asks for every few seconds, to notice other hands. */
  async state(id: string): Promise<WorkflowStateDto> {
    const [workflow, version, run] = await Promise.all([
      this.byId(id),
      this.prisma.workflowVersion.findFirst({
        where: { workflowId: id },
        orderBy: { revision: 'desc' },
        omit: { snapshot: true },
      }),
      this.prisma.workflowRun.findFirst({
        where: { workflowId: id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          kind: true,
          status: true,
          triggeredBy: true,
          createdAt: true,
        },
      }),
    ]);
    return {
      revision: workflow.revision,
      agentAccess: workflow.agentAccess,
      version: version ? toVersionDto(version) : null,
      latestRun: run,
    };
  }

  /** Every saved version, newest first, without the code of each. */
  async listVersions(id: string): Promise<WorkflowVersionDto[]> {
    await this.byId(id);
    const versions = await this.prisma.workflowVersion.findMany({
      where: { workflowId: id },
      orderBy: { revision: 'desc' },
      omit: { snapshot: true },
    });
    return versions.map(toVersionDto);
  }

  /** One version, and the one before it to compare with. */
  async getVersion(
    id: string,
    revision: number,
  ): Promise<WorkflowVersionDetailDto> {
    const [version, before] = await this.prisma.workflowVersion.findMany({
      where: { workflowId: id, revision: { lte: revision } },
      orderBy: { revision: 'desc' },
      take: 2,
    });
    if (version?.revision !== revision) {
      throw new NotFoundException('There is no such version.');
    }
    return {
      ...toVersionDto(version),
      snapshot: version.snapshot as unknown as WorkflowSnapshot,
      previous: (before?.snapshot ?? null) as unknown as WorkflowSnapshot,
    };
  }

  // -- changing --------------------------------------------------------------

  async create(
    dto: CreateWorkflowDto,
    { agentAccess = false } = {},
  ): Promise<WorkflowDetailDto> {
    const ownerSub = this.who.callerSubOrThrow();
    const ref = userRef(ownerSub);
    const name = workflowName(dto.name);
    const created = await this.prisma.$transaction(async (tx) => {
      const source = await tx.source.create({
        data: {
          name,
          description: 'Results of a workflow.',
          type: AssetType.WORKFLOW,
          config: resultScanConfig(),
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
      const workflow = await tx.workflow.create({
        data: {
          name,
          description: dto.description?.trim() || null,
          ownerSub,
          sourceId: source.id,
          cells: json([STARTER_CELL]),
          agentAccess,
          createdBy: ref,
        },
      });
      await this.keepVersion(tx, workflow, []);
      return workflow;
    });
    this.audit.describe(created.id, { entityName: name });
    await this.notifications.followOwn(ref, 'workflow', created.id);
    await this.worker.startTicking();
    this.catalog.invalidate();
    return this.get(created.id);
  }

  async update(id: string, dto: UpdateWorkflowDto): Promise<WorkflowDetailDto> {
    const workflow = await this.owned(id);
    const definition = this.merged(workflow, dto);
    const { engineSourceId, storagePlaceId } = definition;
    // Only a new choice is checked here: every run checks it anyway, and
    // somebody who lost access must still be able to change the rest.
    if (engineSourceId && engineSourceId !== workflow.engineSourceId) {
      await this.engines.assertUsable(engineSourceId);
    }
    if (storagePlaceId && storagePlaceId !== workflow.storagePlaceId) {
      await this.storage.assertUsable(storagePlaceId, 'workflows');
    }
    const secrets = { ...(workflow.secrets as Record<string, string>) };
    const replaced: WorkflowChange[] = [];
    for (const [name, value] of Object.entries(dto.secrets ?? {})) {
      if (value === null) delete secrets[name];
      else {
        workflowSettings({ [name]: value }, 'secrets');
        if (name in secrets) {
          replaced.push({ what: 'secret', change: 'changed', name });
        }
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
    return this.saveNext(workflow, {
      revision: dto.revision,
      note: dto.note,
      alsoChanged: replaced,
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
        engineSourceId,
        storagePlaceId,
        secrets: json(secrets),
        ...this.schedule(workflow, dto),
      },
    });
  }

  /**
   * Put back an earlier version, as a new one: nothing in between is lost.
   * Its schedule and secrets are left as they are now, since both act on
   * their own (a schedule runs, a secret opens something). So is where it
   * runs and keeps its results, when that is gone or closed to the owner by
   * now. For an agent, which may set none of them, `keepSettings` leaves
   * variables, engine and storage alone.
   */
  async restore(
    id: string,
    revision: number,
    dto: { revision: number },
    { keepSettings = false } = {},
  ): Promise<WorkflowDetailDto> {
    const workflow = await this.owned(id);
    const { snapshot } = await this.getVersion(id, revision);
    const definition = workflowDefinition({
      ...snapshot,
      ...(keepSettings ? { variables: workflow.variables } : {}),
    });
    const place = definition.engineSourceId;
    const engineSourceId =
      keepSettings || (place && !(await this.engines.isUsable(place)))
        ? workflow.engineSourceId
        : place;
    // A version from before storage was chosen must not take the choice away.
    const kept = definition.storagePlaceId;
    const possible = kept
      ? await this.storage.isUsable(kept)
      : this.store.canKeep(null);
    const storagePlaceId =
      keepSettings || !possible ? workflow.storagePlaceId : kept;
    const secrets = workflow.secrets as Record<string, string>;
    const both = Object.keys(definition.variables).filter(
      (name) => name in secrets,
    );
    if (both.length) {
      throw new BadRequestException(
        `${both.join(', ')} was a variable then and is a secret now. Remove the secret first.`,
      );
    }
    return this.saveNext(workflow, {
      revision: dto.revision,
      restoredFrom: revision,
      data: {
        name: workflowName(snapshot.name),
        description: snapshot.description,
        cells: json(definition.cells),
        inputs: json(definition.inputs),
        outputs: json(definition.outputs),
        packages: json(definition.packages),
        variables: json(definition.variables),
        engineSourceId,
        storagePlaceId,
      },
    });
  }

  /** Save as the next version, if the caller saw the latest one. */
  private async saveNext(
    workflow: Workflow,
    {
      revision,
      note,
      restoredFrom,
      alsoChanged = [],
      data,
    }: {
      revision: number;
      note?: string;
      restoredFrom?: number;
      alsoChanged?: WorkflowChange[];
      data: Omit<Prisma.WorkflowUncheckedUpdateManyInput, 'name'> & {
        name: string;
      };
    },
  ): Promise<WorkflowDetailDto> {
    const { id } = workflow;
    const after = { ...workflow, ...data } as Workflow;
    const [was, is] = [snapshotOf(workflow), snapshotOf(after)];
    const changes = [...changesBetween(was, is), ...alsoChanged];
    // A schedule that is off is in neither, but its new time is a change.
    if ('scheduleSetAt' in data && !was.schedule && !is.schedule) {
      changes.push({ what: 'schedule', change: 'changed' });
    }
    if (revision === workflow.revision && !changes.length) return this.get(id);
    await this.prisma.$transaction(async (tx) => {
      const saved = await tx.workflow.updateMany({
        where: { id, revision, ownerSub: workflow.ownerSub },
        data: { ...data, revision: { increment: 1 } },
      });
      // Read a moment ago and saved since, or never seen by the caller.
      if (!saved.count || revision !== workflow.revision) {
        throw new ConflictException(
          'This workflow was changed somewhere else. Reload it before saving.',
        );
      }
      // Saved first, which locks it: a Data Product that takes one of these
      // outputs at the same moment is seen here, or sees them as they are now.
      await this.assertOutputsStay(tx, workflow, after);
      await this.keepVersion(
        tx,
        { ...after, revision: revision + 1 },
        changes,
        { note, restoredFrom },
      );
    });
    this.audit.describe(id, {
      entityName: data.name,
      changes: [
        {
          field: 'version',
          from: String(revision),
          to: String(revision + 1),
        },
        ...(restoredFrom
          ? [{ field: 'restored version', to: String(restoredFrom) }]
          : []),
        ...(changes.length
          ? [{ field: 'changed', to: describeChanges(changes) }]
          : []),
        ...(note?.trim() ? [{ field: 'note', to: note.trim() }] : []),
      ],
    });
    const { name } = data;
    if (name !== workflow.name) {
      await this.prisma.source.update({
        where: { id: workflow.sourceId },
        data: { name },
      });
      this.catalog.invalidate();
    }
    const actorRef = this.who.callerRef();
    await this.notifications.notify({
      // Only its owner changes it, so this is for who follows it.
      to: [{ ref: userRef(workflow.ownerSub), reason: 'owner' }],
      type: NotificationType.GOVERNANCE,
      event: NotificationEvent.WORKFLOW_CHANGED,
      title: `Workflow changed: ${name}`,
      message: 'Open it to see what is different in its new version.',
      actionUrl: `/workflows/${id}`,
      subject: { type: 'workflow', id, name },
      actorRef,
      once: {
        key: `workflow.changed|${id}|${personOf(actorRef) ?? actorRef}`,
        minutes: 30,
      },
      metadata: { workflowId: id, version: revision + 1 },
    });
    return this.get(id);
  }

  /** An output a Data Product shares stays, under its name. */
  private async assertOutputsStay(
    tx: Prisma.TransactionClient,
    was: Workflow,
    next: Workflow,
  ): Promise<void> {
    const kept = new Set(outputNames(next.outputs));
    const gone = outputNames(was.outputs).filter((name) => !kept.has(name));
    if (!gone.length) return;
    const sharing = (await this.products(was, tx)).filter(
      ({ output }) => output !== null && gone.includes(output),
    );
    if (!sharing.length) return;
    throw new ConflictException(
      `${productNames(sharing)} shares ${[
        ...new Set(sharing.map(({ output }) => `"${output}"`)),
      ].join(
        ', ',
      )}, so it cannot be removed or renamed. Change that Data Product first.`,
    );
  }

  private async keepVersion(
    tx: Prisma.TransactionClient,
    workflow: Workflow,
    changes: WorkflowChange[],
    { note, restoredFrom }: { note?: string; restoredFrom?: number } = {},
  ): Promise<void> {
    await tx.workflowVersion.create({
      data: {
        workflowId: workflow.id,
        revision: workflow.revision,
        actor: this.who.callerRef(),
        note: note?.trim() || null,
        snapshot: json(snapshotOf(workflow)),
        changes: json(changes),
        restoredFrom: restoredFrom ?? null,
      },
    });
  }

  /** Say afterwards what a version was for. */
  async annotate(
    id: string,
    revision: number,
    note: string,
  ): Promise<WorkflowVersionDto> {
    const { name } = await this.owned(id);
    const text = note.trim() || null;
    const { count } = await this.prisma.workflowVersion.updateMany({
      where: { workflowId: id, revision },
      data: { note: text },
    });
    if (!count) throw new NotFoundException('There is no such version.');
    this.audit.describe(id, {
      entityName: name,
      changes: [{ field: `note of version ${revision}`, to: text }],
    });
    const version = await this.prisma.workflowVersion.findUniqueOrThrow({
      where: { workflowId_revision: { workflowId: id, revision } },
      omit: { snapshot: true },
    });
    return toVersionDto(version);
  }

  /**
   * Let agents connected over MCP change and run it, or stop them. Their code
   * would run with the owner's rights and secrets, so only the owner decides,
   * in the app, for one workflow at a time.
   */
  async setAgentAccess(
    id: string,
    enabled: boolean,
  ): Promise<WorkflowDetailDto> {
    const workflow = await this.owned(id);
    await this.prisma.workflow.updateMany({
      where: { id, ownerSub: workflow.ownerSub },
      data: { agentAccess: enabled },
    });
    this.audit.describe(id, {
      entityName: workflow.name,
      changes: [
        {
          field: 'agent access',
          from: workflow.agentAccess ? 'on' : 'off',
          to: enabled ? 'on' : 'off',
        },
      ],
    });
    return this.get(id);
  }

  private schedule(
    workflow: Workflow,
    dto: UpdateWorkflowDto,
  ): Pick<
    Prisma.WorkflowUpdateManyMutationInput,
    'scheduleEnabled' | 'scheduleCron' | 'scheduleTimezone' | 'scheduleSetAt'
  > {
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
      zone === (workflow.scheduleTimezone ?? DEFAULT_SCHEDULE_TIMEZONE);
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
      engineSourceId:
        draft.engineSourceId === undefined
          ? workflow.engineSourceId
          : draft.engineSourceId,
      storagePlaceId:
        draft.storagePlaceId === undefined
          ? workflow.storagePlaceId
          : draft.storagePlaceId,
    });
  }

  async start(id: string, dto: StartWorkflowRunDto): Promise<WorkflowRunDto> {
    const workflow = await this.owned(id);
    const ref = userRef(workflow.ownerSub);
    const draft = dto.draft && this.merged(workflow, dto.draft);
    // As when it is saved. The run asks once more, before it writes there.
    if (
      draft?.storagePlaceId &&
      draft.storagePlaceId !== workflow.storagePlaceId
    ) {
      await this.storage.assertUsable(draft.storagePlaceId, 'workflows');
    }
    const run = await this.runs.start(workflow, {
      kind: dto.kind,
      triggeredBy: this.who.callerRef(),
      targetCellId: dto.targetCellId,
      ...(draft ? { draft } : {}),
    });
    this.audit.describe(id, { entityName: workflow.name });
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
          agentAccess: false,
          revision: { increment: 1 },
        },
      });
      if (!taken.count) {
        throw new ConflictException('Somebody else took it over just now.');
      }
      const next = await tx.workflow.findUnique({ where: { id } });
      if (next) {
        await this.keepVersion(tx, next, [
          { what: 'owner', change: 'changed' },
          ...changesBetween(snapshotOf(workflow), snapshotOf(next)),
        ]);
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
    this.audit.describe(id, {
      entityName: workflow.name,
      changes: [{ field: 'owner', from: former, to: ref }],
    });
    this.catalog.invalidate();
    await this.notifications.notify({
      to: [{ ref: former, reason: 'named' }],
      type: NotificationType.GOVERNANCE,
      event: NotificationEvent.WORKFLOW_TAKEN_OVER,
      severity: 'LOW',
      title: `Workflow taken over: ${workflow.name}`,
      message:
        'It runs with somebody else’s rights now. Its schedule is off, its secrets were removed, and its result stays closed until the next run.',
      actionUrl: `/workflows/${id}`,
      subject: { type: 'workflow', id, name: workflow.name },
      actorRef: ref,
      metadata: { workflowId: id },
    });
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    const workflow = await this.owned(id);
    const products = await this.products(workflow);
    if (products.length) {
      throw new ConflictException(
        `${productNames(products)} is built on this workflow. Change or retire that Data Product first.`,
      );
    }
    await this.runs.cancelAll(id);
    await this.runs.deleteFiles(id);
    await this.prisma.governanceRole.deleteMany({
      where: { scopeType: 'SOURCE', scopeId: workflow.sourceId },
    });
    // The workflow and its runs go with their source.
    await this.sources.removeSource({ id: workflow.sourceId });
    this.audit.describe(id, { entityName: workflow.name });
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
    more: Pick<WorkflowDto, 'publishedAt' | 'builds'> & {
      lastRun: RunRow | null;
    },
  ): WorkflowDto {
    const ref = userRef(workflow.ownerSub);
    return {
      id: workflow.id,
      name: workflow.name,
      description: workflow.description,
      owner: people.get(ref) ?? { ref, displayName: 'Former member' },
      mine: this.isPerson(ref),
      inputs: workflow.inputs as unknown as WorkflowInput[],
      // The canvas is sent with one workflow only: a list would be heavy.
      outputs: (workflow.outputs as unknown as WorkflowOutput[]).map(
        ({ design: _canvas, ...output }) => output,
      ),
      engineSourceId: workflow.engineSourceId,
      storagePlaceId: workflow.storagePlaceId,
      sourceId: workflow.sourceId,
      scheduleEnabled: workflow.scheduleEnabled,
      scheduleCron: workflow.scheduleCron,
      scheduleTimezone: workflow.scheduleTimezone,
      lastRun: more.lastRun
        ? this.toRunDto(more.lastRun, workflow, people)
        : null,
      publishedAt: more.publishedAt,
      builds: more.builds,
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
      targetCellId: run.targetCellId,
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

/** "Orders", "Revenue": each product once. */
const productNames = (products: readonly { name: string }[]): string =>
  `Data Product ${[...new Set(products.map(({ name }) => `"${name}"`))].join(', ')}`;

type RunRow = Omit<WorkflowRun, 'result' | 'reads' | 'snapshot'>;

function toVersionDto(
  version: Omit<WorkflowVersion, 'snapshot'>,
): WorkflowVersionDto {
  return {
    revision: version.revision,
    actor: version.actor,
    note: version.note,
    changes: version.changes as unknown as WorkflowChange[],
    restoredFrom: version.restoredFrom,
    createdAt: version.createdAt,
  };
}
