import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { QueryCatalogService } from '../data-query/query-catalog.service';
import { ACCESS_POLICY, type AccessPolicy } from '../identity/access-policy';
import { ActorContextService } from '../identity/actor-context.service';
import type { Capability } from '../identity/capabilities';
import { PrismaService } from '../prisma.service';
import { workflowProducts } from '../workflows/workflow-products';
import { outputNames } from '../workflows/workflow-rules';
import type { PortWorkflowDto, WorkflowPortSpecDto } from './data-products.dto';

/** The workflow output a port shares, and what that workflow made so far. */
export interface PortWorkflow {
  workflowId: string;
  /** For messages; null for people who may not see workflows. */
  name: string | null;
  output: string;
  /** The result to share; null before the first run. */
  resultAssetId: string | null;
  publishAs: string | null;
}

type Link = Pick<PortWorkflow, 'workflowId' | 'output'>;

type LinkedPort = {
  workflowId: string | null;
  workflowOutput: string | null;
  backingAssetId: string | null;
};

/** What is stored of it. With a result there is no first run to wait for. */
export const workflowFields = (workflow: PortWorkflow | null) => ({
  workflowId: workflow?.workflowId ?? null,
  workflowOutput: workflow?.output ?? null,
  publishAs: workflow?.resultAssetId ? null : (workflow?.publishAs ?? null),
  publishHeld: null,
});

export const sameLink = (
  port: Pick<LinkedPort, 'workflowId' | 'workflowOutput'> | null,
  workflow: Link | null,
): boolean =>
  (port?.workflowId ?? null) === (workflow?.workflowId ?? null) &&
  (port?.workflowOutput ?? null) === (workflow?.output ?? null);

const resultKey = (sourceId: string, output: string) => `${sourceId}/${output}`;

const theWorkflow = (name: string | null) =>
  name === null ? 'The workflow behind this table' : `The workflow "${name}"`;

/**
 * Output ports whose table a workflow builds (docs/prd/DP-data-products.md).
 * A workflow builds one Data Product: its owners answer for all it makes, and
 * others read that product. The table says which workflow it is, however a
 * port was asked for, so naming only the table is no way around the rule.
 */
@Injectable()
export class WorkflowPortsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: QueryCatalogService,
    private readonly actors: ActorContextService,
    @Inject(ACCESS_POLICY) private readonly policy: AccessPolicy,
  ) {}

  private async can(capability: Capability): Promise<boolean> {
    return (await this.policy.check(this.actors.current(), capability)).allow;
  }

  /** The output somebody names, if there is such a one and they may see it. */
  async named(
    spec: WorkflowPortSpecDto,
    publishAs: string | null,
  ): Promise<PortWorkflow> {
    const workflow = (await this.can('workflow.view'))
      ? await this.prisma.workflow.findUnique({
          where: { id: spec.workflowId },
          select: { id: true, name: true, sourceId: true, outputs: true },
        })
      : null;
    if (!workflow) {
      throw new BadRequestException(
        'There is no such workflow, or you may not see it.',
      );
    }
    const output = spec.output.trim();
    if (!outputNames(workflow.outputs).includes(output)) {
      throw new BadRequestException(
        `The workflow "${workflow.name}" has no output "${output}".`,
      );
    }
    return {
      workflowId: workflow.id,
      name: workflow.name,
      output,
      resultAssetId: await this.resultOf(workflow.sourceId, output),
      publishAs: spec.publishOnFirstRun ? publishAs : null,
    };
  }

  /**
   * The workflow that made a table; null when something else did, undefined
   * when the table is not known (any more).
   */
  async behind(assetId: string): Promise<PortWorkflow | null | undefined> {
    const asset = await this.prisma.asset.findUnique({
      where: { id: assetId },
      select: { sourceId: true, metadata: true },
    });
    if (!asset) return undefined;
    const workflow = await this.prisma.workflow.findUnique({
      where: { sourceId: asset.sourceId },
      select: { id: true, name: true },
    });
    const output = (asset.metadata as { object_key?: string } | null)
      ?.object_key;
    if (!workflow || !output) return null;
    return {
      workflowId: workflow.id,
      name: (await this.can('workflow.view')) ? workflow.name : null,
      output,
      resultAssetId: assetId,
      publishAs: null,
    };
  }

  /** Why this product may not share it, or null. */
  async takenProblem(
    { workflowId, name }: Pick<PortWorkflow, 'workflowId' | 'name'>,
    productId: string | undefined,
  ): Promise<string | null> {
    const holder = (await workflowProducts(this.prisma, [workflowId])).get(
      workflowId,
    );
    return holder && holder.id !== productId
      ? this.takenBy(name, holder)
      : null;
  }

  private async takenBy(
    workflow: string | null,
    product: { name: string },
  ): Promise<string> {
    const other = (await this.can('data_product.view'))
      ? `the Data Product "${product.name}"`
      : 'another Data Product';
    return `${theWorkflow(workflow)} already builds ${other}. Read that product instead, or build a workflow of your own.`;
  }

  async assertFree(
    workflow: Pick<PortWorkflow, 'workflowId' | 'name'>,
    productId: string | undefined,
  ): Promise<void> {
    const problem = await this.takenProblem(workflow, productId);
    if (problem) throw new ConflictException(problem);
  }

  /**
   * Take workflows for a product, in the transaction that writes it. The row
   * of each stays locked until then: of two products that want one, the
   * second sees the first, and an output cannot be renamed in between.
   */
  async claim(
    tx: Prisma.TransactionClient,
    productId: string,
    links: readonly { workflowId: string; output?: string }[],
  ): Promise<void> {
    const ids = [...new Set(links.map((link) => link.workflowId))].sort();
    if (!ids.length) return;
    const rows = await tx.$queryRaw<
      { id: string; name: string; outputs: Prisma.JsonValue }[]
    >`SELECT id, name, outputs FROM workflows
       WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR NO KEY UPDATE`;
    const holders = await workflowProducts(tx, ids);
    for (const { workflowId, output } of links) {
      const row = rows.find(({ id }) => id === workflowId);
      const holder = holders.get(workflowId);
      const taken = holder && holder.id !== productId;
      const gone =
        output !== undefined &&
        !outputNames(row?.outputs ?? null).includes(output);
      if (!taken && !gone) continue;
      // Asked only now: the rows are locked, and this takes a connection.
      const name = (await this.can('workflow.view'))
        ? (row?.name ?? null)
        : null;
      throw new ConflictException(
        taken
          ? await this.takenBy(name, holder)
          : `${theWorkflow(name)} no longer makes "${output}". Choose another table.`,
      );
    }
  }

  /**
   * A published port keeps its table, and so does any port of a product built
   * by workflows: its page names the workflow and output behind it.
   */
  assertSameTable(
    buildKind: string,
    port: LinkedPort,
    workflow: Link | null | undefined,
  ): void {
    if (!port.workflowId) return;
    if (port.backingAssetId === null && buildKind !== 'workflow') return;
    if (workflow && sameLink(port, workflow)) return;
    throw new BadRequestException(
      'This Output Port shares what its workflow builds. Another table needs another port.',
    );
  }

  /** The published result of one output, by the source of its workflow. */
  async resultOf(sourceId: string, output: string): Promise<string | null> {
    return (
      (await this.results([sourceId])).get(resultKey(sourceId, output)) ?? null
    );
  }

  /** The published results of workflows: {@link resultKey} → asset. */
  private async results(
    sourceIds: readonly string[],
  ): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (!sourceIds.length) return out;
    const { published } = await this.catalog.tables();
    const assets = await this.prisma.asset.findMany({
      where: {
        sourceId: { in: [...sourceIds] },
        assetType: 'file',
        status: { not: 'DELETED' },
      },
      select: { id: true, sourceId: true, metadata: true },
    });
    for (const asset of assets) {
      const name = (asset.metadata as { object_key?: string } | null)
        ?.object_key;
      if (name && published.get(asset.sourceId)?.outputs.has(name)) {
        out.set(resultKey(asset.sourceId, name), asset.id);
      }
    }
    return out;
  }

  /** Ports with the workflow behind each and its result, where there is one. */
  async withResults<T extends LinkedPort>(
    ports: readonly T[],
  ): Promise<
    { port: T; workflow: { id: string; name: string }; assetId: string }[]
  > {
    const workflows = new Map(
      (
        await this.prisma.workflow.findMany({
          where: { id: { in: ports.flatMap((p) => p.workflowId ?? []) } },
          select: { id: true, name: true, sourceId: true },
        })
      ).map((workflow) => [workflow.id, workflow]),
    );
    this.catalog.invalidate();
    const results = await this.results(
      [...workflows.values()].map((workflow) => workflow.sourceId),
    );
    return ports.flatMap((port) => {
      const workflow = workflows.get(port.workflowId!);
      const assetId =
        workflow &&
        results.get(resultKey(workflow.sourceId, port.workflowOutput!));
      return assetId ? [{ port, workflow, assetId }] : [];
    });
  }

  /** What a port says about the workflow behind it, for this reader. */
  async views(
    ports: readonly (LinkedPort & {
      id: string;
      publishAs: string | null;
      publishHeld: string | null;
    })[],
  ): Promise<Map<string, PortWorkflowDto>> {
    const ids = [...new Set(ports.flatMap((op) => op.workflowId ?? []))];
    if (!ids.length) return new Map();
    const workflows = new Map(
      (
        await this.prisma.workflow.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            name: true,
            sourceId: true,
            engineSourceId: true,
            runs: {
              where: { kind: 'RUN' },
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { status: true, createdAt: true },
            },
          },
        })
      ).map((workflow) => [workflow.id, workflow]),
    );
    const engines = new Map(
      (
        await this.prisma.source.findMany({
          where: {
            id: {
              in: [...workflows.values()].flatMap(
                (w) => w.engineSourceId ?? [],
              ),
            },
          },
          select: { id: true, name: true },
        })
      ).map((source) => [source.id, source.name]),
    );
    const [seen, results] = await Promise.all([
      this.can('workflow.view'),
      this.results([...workflows.values()].map((w) => w.sourceId)),
    ]);
    return new Map(
      ports.flatMap((op) => {
        if (!op.workflowId || !op.workflowOutput) return [];
        const workflow = workflows.get(op.workflowId);
        const last = workflow?.runs[0];
        return [
          [
            op.id,
            {
              id: seen ? op.workflowId : null,
              name: seen ? (workflow?.name ?? null) : null,
              output: op.workflowOutput,
              engineName: seen
                ? (engines.get(workflow?.engineSourceId ?? '') ?? null)
                : null,
              hasResult: Boolean(
                workflow &&
                results.has(resultKey(workflow.sourceId, op.workflowOutput)),
              ),
              lastRunStatus: last?.status ?? null,
              lastRunAt: last?.createdAt ?? null,
              publishOnFirstRun: op.publishAs !== null,
              heldBecause: op.publishHeld,
            },
          ] as const,
        ];
      }),
    );
  }
}
