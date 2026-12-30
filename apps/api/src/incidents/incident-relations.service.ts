import { Injectable } from '@nestjs/common';
import { AssetType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import {
  subjectKey,
  type IncidentSubjectType,
  type SubjectRef,
} from './incident-rules';
import {
  builtOn,
  connectedTo,
  linksBetween,
  type Dependent,
  type SubjectLink,
} from './incident-graph';

type Db = Prisma.TransactionClient;

/** Steps back from an affected object: enough for any chain people build. */
const MAX_DEPTH = 6;

/** Asset ids in a workflow's stored inputs (`[{ name, assetId }]`). */
function inputAssets(inputs: Prisma.JsonValue): string[] {
  if (!Array.isArray(inputs)) return [];
  return inputs.flatMap((input) => {
    const id = (input as { assetId?: unknown } | null)?.assetId;
    return typeof id === 'string' && id ? [id] : [];
  });
}

/**
 * What sources, workflows and Data Products are built on, read from the
 * columns that already say so. Used to put related failures in one incident
 * and to draw the lines between them on its canvas.
 */
@Injectable()
export class IncidentRelationsService {
  constructor(private readonly prisma: PrismaService) {}

  /** How these objects feed each other. */
  async links(
    subjects: readonly SubjectRef[],
    db: Db = this.prisma,
  ): Promise<SubjectLink[]> {
    if (subjects.length < 2) return [];
    const upstream = new Map<string, SubjectRef[]>();
    let level = [...subjects];
    for (let depth = 0; level.length && depth < MAX_DEPTH; depth++) {
      const fresh = level.filter((s) => !upstream.has(subjectKey(s)));
      for (const s of fresh) upstream.set(subjectKey(s), []);
      const found = await this.directUpstream(fresh, db);
      for (const [key, refs] of found) upstream.set(key, refs);
      level = [...found.values()].flat();
    }
    return linksBetween(subjects, upstream);
  }

  /** Which of `others` this object is built on, or that are built on it. */
  async connected(
    subject: SubjectRef,
    others: readonly SubjectRef[],
    db: Db = this.prisma,
  ): Promise<Set<string>> {
    return connectedTo(subject, await this.links([subject, ...others], db));
  }

  /**
   * The workflows and Data Products built on these objects, the nearest first:
   * what suffers next. Those on their way in or out of use are left out.
   */
  async dependents(
    subjects: readonly SubjectRef[],
    db: Db = this.prisma,
  ): Promise<Array<Dependent & { name: string; health: string | null }>> {
    if (!subjects.length) return [];
    const [workflows, products] = await Promise.all([
      db.workflow.findMany({ select: { id: true, name: true } }),
      db.dataProduct.findMany({
        where: { lifecycleStatus: { in: ['active', 'deprecated'] } },
        select: { id: true, name: true, healthStatus: true },
      }),
    ]);
    const all = new Map<
      string,
      { ref: SubjectRef; name: string; health: string | null }
    >();
    for (const { id, name } of workflows)
      all.set(subjectKey({ type: 'workflow', id }), {
        ref: { type: 'workflow', id },
        name,
        health: null,
      });
    for (const { id, name, healthStatus } of products)
      all.set(subjectKey({ type: 'data_product', id }), {
        ref: { type: 'data_product', id },
        name,
        health: healthStatus,
      });
    const upstream = await this.directUpstream(
      [...all.values()].map(({ ref }) => ref),
      db,
    );
    return builtOn(subjects, upstream).flatMap((dependent) => {
      const known = all.get(subjectKey(dependent.ref));
      return known ? [{ ...known, ...dependent }] : [];
    });
  }

  /** The source, workflow or Data Product each asset belongs to. */
  async ownersOfAssets(
    assetIds: readonly string[],
    db: Db = this.prisma,
  ): Promise<Map<string, SubjectRef>> {
    const ids = [...new Set(assetIds)];
    if (!ids.length) return new Map();
    const assets = await db.asset.findMany({
      where: { id: { in: ids } },
      select: { id: true, sourceId: true, sourceType: true },
    });
    const of = (type: AssetType) => assets.filter((a) => a.sourceType === type);
    const [workflows, ports] = await Promise.all([
      db.workflow.findMany({
        where: { sourceId: { in: of('WORKFLOW').map((a) => a.sourceId) } },
        select: { id: true, sourceId: true },
      }),
      db.dataProductOutputPort.findMany({
        where: { backingAssetId: { in: of('DATA_PRODUCT').map((a) => a.id) } },
        select: { dataProductId: true, backingAssetId: true },
      }),
    ]);
    const workflowOf = new Map(workflows.map((w) => [w.sourceId, w.id]));
    const productOf = new Map(
      ports.map((p) => [p.backingAssetId, p.dataProductId]),
    );
    const owners = new Map<string, SubjectRef>();
    for (const asset of assets) {
      const [type, id]: [IncidentSubjectType, string | undefined] =
        asset.sourceType === 'WORKFLOW'
          ? ['workflow', workflowOf.get(asset.sourceId)]
          : asset.sourceType === 'DATA_PRODUCT'
            ? ['data_product', productOf.get(asset.id)]
            : ['source', asset.sourceId];
      if (id) owners.set(asset.id, { type, id });
    }
    return owners;
  }

  private async directUpstream(
    subjects: readonly SubjectRef[],
    db: Db,
  ): Promise<Map<string, SubjectRef[]>> {
    const idsOf = (type: IncidentSubjectType) =>
      subjects.filter((s) => s.type === type).map((s) => s.id);
    const productIds = idsOf('data_product');
    const workflowIds = idsOf('workflow');
    const assets = new Map<string, string[]>();
    const refs = new Map<string, SubjectRef[]>();
    const add = <T>(map: Map<string, T[]>, key: string, values: T[]) =>
      map.set(key, [...(map.get(key) ?? []), ...values]);

    if (productIds.length) {
      const [outputs, inputs] = await Promise.all([
        db.dataProductOutputPort.findMany({
          where: { dataProductId: { in: productIds } },
          select: {
            dataProductId: true,
            workflowId: true,
            targetAssetId: true,
            inputs: true,
            lineageInputs: true,
          },
        }),
        db.dataProductInputPort.findMany({
          where: { dataProductId: { in: productIds } },
          select: {
            dataProductId: true,
            sourceAssetId: true,
            upstreamOutputPort: { select: { dataProductId: true } },
          },
        }),
      ]);
      for (const port of outputs) {
        const key = subjectKey({
          type: 'data_product',
          id: port.dataProductId,
        });
        add(
          assets,
          key,
          [port.targetAssetId, ...port.inputs, ...port.lineageInputs].filter(
            (id): id is string => Boolean(id),
          ),
        );
        if (port.workflowId)
          add(refs, key, [{ type: 'workflow', id: port.workflowId }]);
      }
      for (const port of inputs) {
        const key = subjectKey({
          type: 'data_product',
          id: port.dataProductId,
        });
        if (port.sourceAssetId) add(assets, key, [port.sourceAssetId]);
        if (port.upstreamOutputPort) {
          add(refs, key, [
            {
              type: 'data_product',
              id: port.upstreamOutputPort.dataProductId,
            },
          ]);
        }
      }
    }
    if (workflowIds.length) {
      const workflows = await db.workflow.findMany({
        where: { id: { in: workflowIds } },
        select: {
          id: true,
          inputs: true,
          engineSourceId: true,
          // Where it keeps its results: a run fails when that is away.
          storagePlace: { select: { sourceId: true } },
        },
      });
      for (const workflow of workflows) {
        const key = subjectKey({ type: 'workflow', id: workflow.id });
        add(assets, key, inputAssets(workflow.inputs));
        if (workflow.engineSourceId)
          add(refs, key, [{ type: 'source', id: workflow.engineSourceId }]);
        if (workflow.storagePlace)
          add(refs, key, [
            { type: 'source', id: workflow.storagePlace.sourceId },
          ]);
      }
    }

    const owners = await this.ownersOfAssets([...assets.values()].flat(), db);
    const upstream = new Map<string, SubjectRef[]>();
    for (const subject of subjects) {
      const key = subjectKey(subject);
      const found = new Map<string, SubjectRef>();
      const owned = (assets.get(key) ?? []).map((id) => owners.get(id));
      for (const ref of [...(refs.get(key) ?? []), ...owned]) {
        if (ref && subjectKey(ref) !== key) found.set(subjectKey(ref), ref);
      }
      upstream.set(key, [...found.values()]);
    }
    return upstream;
  }
}
