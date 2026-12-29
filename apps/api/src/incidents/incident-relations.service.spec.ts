import { IncidentRelationsService } from './incident-relations.service';
import type { SubjectRef } from './incident-rules';

const assets = [
  { id: 'orders', sourceId: 'shop', sourceType: 'POSTGRESQL' },
  { id: 'clean', sourceId: 'hidden', sourceType: 'WORKFLOW' },
  { id: 'port', sourceId: 'products', sourceType: 'DATA_PRODUCT' },
];
type In = { where: Record<string, { in: string[] }> };

/** Shop DB → cleaning workflow → Orders product → Revenue product. */
function relations() {
  const within = <T>(rows: T[], key: keyof T & string) => ({
    findMany: jest.fn(({ where }: In) =>
      Promise.resolve(
        rows.filter((r) => where[key]?.in.includes(String(r[key]))),
      ),
    ),
  });
  const outputs = [
    {
      dataProductId: 'orders-dp',
      backingAssetId: 'port',
      workflowId: null,
      targetAssetId: null,
      inputs: ['clean'],
      lineageInputs: [],
    },
  ];
  const prisma = {
    asset: within(assets, 'id'),
    workflow: {
      findMany: jest.fn(({ where }: In) =>
        Promise.resolve(
          where.sourceId?.in.includes('hidden') || where.id?.in.includes('wf')
            ? [
                {
                  id: 'wf',
                  sourceId: 'hidden',
                  engineSourceId: 'spark',
                  inputs: [{ name: 'orders', assetId: 'orders' }, null],
                },
              ]
            : [],
        ),
      ),
    },
    dataProductOutputPort: {
      findMany: jest.fn(({ where }: In) =>
        Promise.resolve(
          outputs.filter(
            (o) =>
              where.dataProductId?.in.includes(o.dataProductId) ||
              where.backingAssetId?.in.includes(o.backingAssetId),
          ),
        ),
      ),
    },
    dataProductInputPort: within(
      [
        {
          dataProductId: 'revenue-dp',
          sourceAssetId: 'port',
          upstreamOutputPort: null,
        },
      ],
      'dataProductId',
    ),
  };
  return new IncidentRelationsService(prisma as never);
}

const source: SubjectRef = { type: 'source', id: 'shop' };
const workflow: SubjectRef = { type: 'workflow', id: 'wf' };
const orders: SubjectRef = { type: 'data_product', id: 'orders-dp' };
const revenue: SubjectRef = { type: 'data_product', id: 'revenue-dp' };

describe('IncidentRelationsService', () => {
  it('names whose table it is, never the hidden source behind it', async () => {
    const owners = await relations().ownersOfAssets([
      'orders',
      'clean',
      'port',
    ]);
    expect(Object.fromEntries(owners)).toEqual({
      orders: source,
      clean: workflow,
      port: orders,
    });
  });

  it('follows a chain from a source to the last Data Product', async () => {
    const links = await relations().links([revenue, orders, workflow, source]);
    expect(links.map((l) => `${l.from.id}>${l.to.id}`).sort()).toEqual([
      'orders-dp>revenue-dp',
      'shop>wf',
      'wf>orders-dp',
    ]);
  });

  it('connects a product to the source three steps back', async () => {
    expect(await relations().connected(revenue, [source])).toEqual(
      new Set(['source:shop']),
    );
    const elsewhere: SubjectRef = { type: 'source', id: 'other' };
    expect(await relations().connected(revenue, [elsewhere])).toEqual(
      new Set(),
    );
  });
});
