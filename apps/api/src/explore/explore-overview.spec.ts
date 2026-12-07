import {
  CLUSTER_SPLIT,
  bucketOf,
  chooseDefaultExpansion,
  overviewKey,
  parseOverviewKey,
  toOverviewResponse,
} from './explore-overview';

describe('overview keys', () => {
  it('round-trips each kind of node', () => {
    const cases = [
      overviewKey.source('s1'),
      overviewKey.schema('s1', 'sales'),
      overviewKey.schema('s1', null),
      overviewKey.bucket('s1', 'raw/01', 'o'),
      overviewKey.asset('a1'),
    ];
    expect(cases).toEqual([
      's:s1',
      'g:s1/sales',
      'g:s1/',
      'b:s1/raw/01/o',
      'a:a1',
    ]);
    expect(cases.map(parseOverviewKey)).toEqual([
      {
        kind: 'source',
        sourceId: 's1',
        schema: null,
        bucket: null,
        assetId: null,
      },
      {
        kind: 'schema',
        sourceId: 's1',
        schema: 'sales',
        bucket: null,
        assetId: null,
      },
      {
        kind: 'schema',
        sourceId: 's1',
        schema: null,
        bucket: null,
        assetId: null,
      },
      {
        kind: 'bucket',
        sourceId: 's1',
        schema: 'raw/01',
        bucket: 'o',
        assetId: null,
      },
      {
        kind: 'asset',
        sourceId: null,
        schema: null,
        bucket: null,
        assetId: 'a1',
      },
    ]);
  });

  it('rejects what is not a key', () => {
    expect(parseOverviewKey('x:1')).toBeNull();
    expect(parseOverviewKey('g:no-slash')).toBeNull();
  });
});

describe('bucketOf', () => {
  it('buckets a table by its own name, not its schema-qualified one', () => {
    expect(bucketOf('scale.raw_01.Orders_0001', 'raw_01')).toBe('o');
    expect(bucketOf('docs/2024/report.pdf', null)).toBe('r');
    expect(bucketOf('scale.raw_01.0042_x', 'raw_01')).toBe('0-9');
    expect(bucketOf('scale.raw_01._tmp', 'raw_01')).toBe('#');
  });
});

describe('chooseDefaultExpansion', () => {
  const group = (sourceId: string, schema: string | null, total: number) => ({
    sourceId,
    schema,
    total,
  });

  it('opens everything for a small workspace', () => {
    expect(
      chooseDefaultExpansion([group('s1', 'a', 200), group('s2', null, 100)]),
    ).toEqual(['s:s1', 'g:s1/a', 's:s2', 'g:s2/']);
  });

  it('opens the sources down to their schemas when the schemas fit', () => {
    const groups = Array.from({ length: 200 }, (_, i) =>
      group(`s${i % 20}`, `schema_${i}`, 200),
    );
    const opened = chooseDefaultExpansion(groups);
    expect(opened.filter((k) => k.startsWith('s:'))).toHaveLength(20);
    expect(opened.filter((k) => k.startsWith('g:'))).toHaveLength(0);
  });

  it('shows the sources alone when the schemas are too many', () => {
    const groups = Array.from({ length: 2000 }, (_, i) =>
      group(`s${i % 40}`, `schema_${i}`, 20),
    );
    expect(chooseDefaultExpansion(groups)).toEqual([]);
  });

  it('opens a single source whatever it holds', () => {
    const groups = Array.from({ length: 2000 }, (_, i) =>
      group('only', `schema_${i}`, 20),
    );
    expect(chooseDefaultExpansion(groups)).toEqual(['s:only']);
  });

  it('keeps a schema above the split shut even in a small workspace', () => {
    expect(
      chooseDefaultExpansion([group('s1', 'big', CLUSTER_SPLIT + 1)]),
    ).toEqual(['s:s1']);
  });
});

describe('toOverviewResponse', () => {
  it('names each node and drops lineage inside one node', () => {
    const response = toOverviewResponse({
      total: 3,
      ranked: false,
      expanded: ['s:s1'],
      nodeRows: [
        {
          k: 'g:s1/sales',
          name: null,
          asset_type: null,
          total: 2,
          connected: 2,
          findings: 1,
        },
        {
          k: 'a:a9',
          name: 'x.y.z',
          asset_type: 'table',
          total: 1,
          connected: 1,
          findings: 0,
          source_id: 's2',
          schema_name: 'y',
        },
      ],
      edgeRows: [
        { from_key: 'g:s1/sales', to_key: 'a:a9', count: 4 },
        { from_key: 'g:s1/sales', to_key: 'g:s1/sales', count: 1 },
      ],
    });
    expect(response.nodes).toEqual([
      {
        key: 'g:s1/sales',
        kind: 'schema',
        label: 'sales',
        sourceId: 's1',
        schema: 'sales',
        bucket: null,
        assetId: null,
        assetType: null,
        total: 2,
        connected: 2,
        findings: 1,
      },
      {
        key: 'a:a9',
        kind: 'asset',
        label: 'x.y.z',
        sourceId: 's2',
        schema: 'y',
        bucket: null,
        assetId: 'a9',
        assetType: 'table',
        total: 1,
        connected: 1,
        findings: 0,
      },
    ]);
    expect(response.edges).toEqual([
      { from: 'g:s1/sales', to: 'a:a9', count: 4 },
    ]);
  });
});
