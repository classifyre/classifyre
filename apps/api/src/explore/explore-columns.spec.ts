import { ExploreService } from './explore.service';
import {
  EXPLORE_COLUMN_EDGE_LIMIT,
  exploreColumnsOf,
  toColumnEdge,
  toFieldMapping,
  type FieldEdgeRow,
} from './explore-columns';

const label = (urn: string) => `ext:${urn}`;

function row(overrides: Partial<FieldEdgeRow> = {}): FieldEdgeRow {
  return {
    id: 'e1',
    from_type: 'asset',
    from_id: 'orders',
    to_id: 'large_orders',
    field_mappings: [
      { downstream: 'total', upstreams: ['total'], type: 'IDENTITY' },
    ],
    method: 'SQL_PARSED',
    confidence: '0.80',
    evidence: { sql: 'SELECT total FROM orders' },
    ...overrides,
  };
}

describe('exploreColumnsOf', () => {
  it('reads names, types, keys and nullability, once per name', () => {
    expect(
      exploreColumnsOf({
        columns: [
          {
            name: 'id',
            type: 'integer',
            is_primary_key: true,
            nullable: false,
          },
          { name: 'note', type: '' },
          'loose',
          { name: 'ID', type: 'integer' },
          { type: 'nameless' },
          42,
        ],
      }),
    ).toEqual([
      { name: 'id', type: 'integer', isPrimaryKey: true, nullable: false },
      { name: 'note' },
      { name: 'loose' },
    ]);
  });

  it('answers nothing for an asset without columns', () => {
    expect(exploreColumnsOf(null)).toEqual([]);
    expect(exploreColumnsOf({ columns: 'id' })).toEqual([]);
  });
});

describe('toFieldMapping', () => {
  it('reads a mapping without a downstream as indirect', () => {
    expect(
      toFieldMapping({
        downstream: null,
        upstreams: ['placed_on'],
        type: 'IDENTITY',
      }),
    ).toEqual({
      downstream: null,
      upstreams: ['placed_on'],
      transform: null,
      steps: [],
      type: 'INDIRECT',
    });
  });

  it('reads an unknown type as transformed and drops empty mappings', () => {
    expect(
      toFieldMapping({
        downstream: 'x',
        upstreams: ['a', 3],
        type: 'WEIRD',
        steps: ['LOWER'],
      }),
    ).toMatchObject({
      type: 'TRANSFORMED',
      upstreams: ['a'],
      steps: ['LOWER'],
    });
    expect(toFieldMapping({ downstream: null, upstreams: [] })).toBeNull();
    expect(toFieldMapping('nope')).toBeNull();
  });
});

describe('toColumnEdge', () => {
  it('keeps the edge id, the method, the confidence and the SQL', () => {
    const names: Record<string, string> = {
      orders: 'sales.orders',
      large_orders: 'sales.large_orders',
    };
    expect(toColumnEdge(row(), label, (id) => names[id])).toEqual({
      id: 'e1',
      fromId: 'orders',
      fromType: 'asset',
      fromLabel: 'sales.orders',
      toId: 'large_orders',
      toLabel: 'sales.large_orders',
      method: 'SQL_PARSED',
      confidence: 0.8,
      mappings: [
        {
          downstream: 'total',
          upstreams: ['total'],
          transform: null,
          steps: [],
          type: 'IDENTITY',
        },
      ],
      sql: 'SELECT total FROM orders',
    });
  });

  it('names an upstream nothing has scanned yet', () => {
    const edge = toColumnEdge(
      row({ from_type: 'external', from_id: 'postgres://db/sales/orders' }),
      label,
    );
    expect(edge).toMatchObject({
      fromType: 'external',
      fromLabel: 'ext:postgres://db/sales/orders',
    });
  });

  it('drops an edge that maps no column', () => {
    expect(toColumnEdge(row({ field_mappings: [] }), label)).toBeNull();
    expect(toColumnEdge(row({ field_mappings: null }), label)).toBeNull();
  });
});

describe('ExploreService.columns', () => {
  function harness(edges: FieldEdgeRow[]) {
    const prisma = {
      asset: {
        findMany: jest.fn(() =>
          Promise.resolve([
            {
              id: 'orders',
              name: 'sales.orders',
              metadata: { columns: [{ name: 'total', type: 'numeric' }] },
            },
            { id: 'notes', name: 'notes.txt', metadata: {} },
          ]),
        ),
      },
      $queryRaw: jest.fn(() => Promise.resolve(edges)),
    };
    const service = new ExploreService(
      prisma as never,
      {} as never,
      {} as never,
    );
    return { service, prisma };
  }

  it('answers columns per table and the field edges touching them', async () => {
    const h = harness([row()]);
    const out = await h.service.columns({
      assetIds: ['orders', 'notes', 'orders'],
    });
    expect(out.assets).toEqual([
      { assetId: 'orders', columns: [{ name: 'total', type: 'numeric' }] },
    ]);
    expect(out.edges.map((e) => [e.id, e.fromLabel])).toEqual([
      ['e1', 'sales.orders'],
    ]);
    expect(out.truncated).toBe(false);
    const [{ where }] = h.prisma.asset.findMany.mock.calls[0] as unknown as [
      { where: { id: { in: string[] } } },
    ];
    expect(where.id.in).toEqual(['orders', 'notes']);
  });

  it('says when more edges existed than were read', async () => {
    const many = Array.from({ length: EXPLORE_COLUMN_EDGE_LIMIT + 1 }, (_, i) =>
      row({ id: `e${i}` }),
    );
    const out = await harness(many).service.columns({ assetIds: ['orders'] });
    expect(out.truncated).toBe(true);
    expect(out.edges).toHaveLength(EXPLORE_COLUMN_EDGE_LIMIT);
  });

  it('reads nothing for no assets', async () => {
    const h = harness([]);
    expect(await h.service.columns({ assetIds: [] })).toEqual({
      assets: [],
      edges: [],
      truncated: false,
    });
    expect(h.prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
