import { Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma, type Workflow, type WorkflowRun } from '@prisma/client';
import { ClsService } from 'nestjs-cls';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import { DataProductsService } from '../data-products/data-products.service';
import { outputsOf, readsOf } from '../data-query/workflow-results';
import { subOf } from '../identity/actor-ref';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';
import { PrismaService } from '../prisma.service';
import { placedKey } from '../storage/storage.service';
import type { WorkflowDefinition } from './workflow-rules';
import { WorkflowResultStore } from './workflow-result.store';

/** Published versions whose files stay, for queries still reading them. */
const KEEP_VERSIONS = 3;
const KEEP_RUNS = 100;

export interface RunError {
  code: string;
  message: string;
  cellId?: string | null;
  line?: number | null;
}

const json = (value: unknown) => value as Prisma.InputJsonValue;

export type StoredRun = Pick<
  WorkflowRun,
  'id' | 'workflowId' | 'storagePlaceId'
>;

/** Where the files of one run are, within the result store. */
export function runPrefix(cls: ClsService, run: StoredRun): string {
  return placedKey(
    run.storagePlaceId,
    `${cls.get<string>(CLS_NAMESPACE_ID)}/${run.workflowId}/${run.id}`,
  );
}

/**
 * Lets readers see a run whose results were checked, writes down what they
 * were made from, and removes versions nobody reads any more
 * (docs/prd/WF-workflows.md §5).
 */
@Injectable()
export class WorkflowPublisher {
  private readonly logger = new Logger(WorkflowPublisher.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly catalog: QueryCatalogService,
    private readonly store: WorkflowResultStore,
    @Optional() private readonly products?: DataProductsService,
  ) {}

  /** Resolves with what went wrong, or null when readers see it. */
  async publish(
    run: WorkflowRun & { workflow: Workflow },
  ): Promise<RunError | null> {
    this.catalog.invalidate();
    const assets = await this.prisma.asset.findMany({
      where: {
        sourceId: run.workflow.sourceId,
        assetType: 'file',
        status: { not: 'DELETED' },
      },
      select: { id: true, metadata: true },
    });
    const assetOf = new Map(
      assets.map((asset) => [
        (asset.metadata as { object_key?: string } | null)?.object_key,
        asset.id,
      ]),
    );
    const files = outputsOf(run);
    const lost = files.filter((file) => !assetOf.has(file.name));
    if (lost.length) {
      return {
        code: 'check_failed',
        message: `The check did not see ${lost.map((file) => file.name).join(', ')}, so nothing was published.`,
      };
    }
    const classes = await this.catalog.classificationsOf(
      [...assetOf.values()],
      true,
    );
    const outputs = files.map((file) => ({
      ...file,
      classes: Object.fromEntries(classes.get(assetOf.get(file.name)!) ?? []),
    }));
    const now = new Date();
    const ranAs = subOf(run.runAs);
    const published = await this.prisma.$transaction(async (tx) => {
      const mine = await tx.workflowRun.updateMany({
        where: { id: run.id, status: 'CHECKING' },
        data: {
          status: 'SUCCESS',
          outputs: json(outputs),
          publishedAt: now,
          finishedAt: now,
        },
      });
      if (!mine.count) return false;
      // Taken over while it ran: these rows are the former owner's to see.
      if (!ranAs) return false;
      const same = await tx.workflow.updateMany({
        where: { id: run.workflowId, ownerSub: ranAs },
        data: { publishedRunId: run.id },
      });
      return same.count > 0;
    });
    this.catalog.invalidate();
    if (!published) return null;
    await this.writeLineage(run, assetOf);
    await this.describeOutputs(run, assetOf);
    await this.products?.fillWaitingPorts(run.workflowId).catch((error) => {
      // The run is done; the hourly check fills them then.
      this.logger.warn(`Data Products of a workflow: ${String(error)}`);
    });
    await this.store.show(run.workflowId, outputs).catch((error: unknown) =>
      // Readers in Classifyre have the new rows; the view follows with the
      // next run.
      this.logger.warn(`Views of workflow ${run.workflowId}: ${String(error)}`),
    );
    await this.prune(run);
    return null;
  }

  /** Every input read made every output: code does not say more than that. */
  private async writeLineage(
    run: WorkflowRun & { workflow: Workflow },
    assetOf: Map<string | undefined, string>,
  ): Promise<void> {
    const { inputs } = run.snapshot as unknown as WorkflowDefinition;
    const readIds = new Set(
      readsOf(run).flatMap((read) => read.rules.map((rule) => rule.assetId)),
    );
    const columnsOf = new Map(
      readsOf(run).flatMap((read) =>
        read.rules.map((rule) => [rule.assetId, rule.columns] as const),
      ),
    );
    const from = [
      ...new Set(
        inputs.map((entry) => entry.assetId).filter((id) => readIds.has(id)),
      ),
    ];
    const edges = outputsOf(run).flatMap((file) =>
      from.map((inputId) => {
        const upstream = new Map(
          (columnsOf.get(inputId) ?? []).map((name) => [
            name.toLowerCase(),
            name,
          ]),
        );
        const fields = file.columns.flatMap(({ name }) => {
          const same = upstream.get(name.toLowerCase());
          return same
            ? [{ downstream: name, upstreams: [same], type: 'IDENTITY' }]
            : [];
        });
        return {
          fromType: 'asset',
          fromId: inputId,
          toType: 'asset',
          toId: assetOf.get(file.name)!,
          relationType: 'TRANSFORM',
          relationClass: 'FLOW' as const,
          granularity: fields.length
            ? ('FIELD' as const)
            : ('DATASET' as const),
          method: 'SYSTEM_CATALOG' as const,
          origin: 'SOURCE_DERIVED' as const,
          // Same name, most likely the same column: the code is not read.
          confidence: fields.length ? 0.7 : 1,
          ...(fields.length ? { fieldMappings: json(fields) } : {}),
          viaType: 'workflow',
          viaId: run.workflowId,
          assertedBySourceId: run.workflow.sourceId,
        };
      }),
    );
    await this.prisma.$transaction([
      this.prisma.edge.deleteMany({
        where: {
          assertedBySourceId: run.workflow.sourceId,
          viaType: 'workflow',
        },
      }),
      this.prisma.edge.createMany({ data: edges, skipDuplicates: true }),
    ]);
  }

  /** What the author wrote about an output, where nobody wrote anything yet. */
  private async describeOutputs(
    run: WorkflowRun,
    assetOf: Map<string | undefined, string>,
  ): Promise<void> {
    const { outputs } = run.snapshot as unknown as WorkflowDefinition;
    await this.prisma.assetGovernance.createMany({
      data: outputs.flatMap(({ name, description }) =>
        description
          ? [
              {
                assetId: assetOf.get(name)!,
                description,
                updatedBy: run.runAs,
              },
            ]
          : [],
      ),
      skipDuplicates: true,
    });
  }

  private async prune({
    workflowId,
    storagePlaceId,
  }: StoredRun): Promise<void> {
    const published = await this.prisma.workflowRun.findMany({
      where: { workflowId, publishedAt: { not: null }, filesDeletedAt: null },
      orderBy: { publishedAt: 'desc' },
      select: { id: true, workflowId: true, storagePlaceId: true },
    });
    // Where it kept results before, only the one just replaced stays, for
    // queries still reading it: whoever has that storage wants it back.
    const old = published.filter(
      (one, index) =>
        index >= KEEP_VERSIONS ||
        (index > 1 && one.storagePlaceId !== storagePlaceId),
    );
    const gone: string[] = [];
    for (const one of old) {
      await this.store
        .deletePrefix(runPrefix(this.cls, one))
        .then(() => gone.push(one.id))
        // Asked again after the next run.
        .catch(() => undefined);
    }
    if (gone.length) {
      await this.prisma.workflowRun.updateMany({
        where: { id: { in: gone } },
        data: { filesDeletedAt: new Date(), storagePlaceId: null },
      });
    }
    const [last] = await this.prisma.workflowRun.findMany({
      where: { workflowId, kind: 'RUN', finishedAt: { not: null } },
      orderBy: { createdAt: 'desc' },
      skip: KEEP_RUNS,
      take: 1,
      select: { createdAt: true },
    });
    if (!last) return;
    const older = {
      workflowId,
      kind: 'RUN' as const,
      finishedAt: { not: null },
      createdAt: { lte: last.createdAt },
    };
    // Only once its files are gone: the row says where they are.
    await this.prisma.workflowRun.deleteMany({
      where: { ...older, publishedAt: null, copiesDeletedAt: { not: null } },
    });
    // What was published stays on record, without what its cells printed.
    await this.prisma.workflowRun.updateMany({
      where: { ...older, result: { not: Prisma.DbNull } },
      data: { result: Prisma.DbNull },
    });
  }
}
