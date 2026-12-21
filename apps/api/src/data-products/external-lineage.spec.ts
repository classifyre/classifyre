import {
  contractDrift,
  externalPortSql,
  grownLineage,
  parseExternalPortSql,
  traceLineage,
  type LineageEdgeRow,
} from './external-lineage';

/** A lineage graph as edges into each asset. */
function graph(edges: LineageEdgeRow[]) {
  return (ids: string[]) =>
    Promise.resolve(edges.filter((e) => ids.includes(e.toId)));
}

const field = (
  fromId: string,
  toId: string,
  fieldMappings: unknown[],
): LineageEdgeRow => ({ fromId, toId, granularity: 'FIELD', fieldMappings });

describe('traceLineage', () => {
  it('follows column mappings over several hops', async () => {
    const traced = await traceLineage({
      targetAssetId: 'mart',
      columns: ['customer_key', 'total'],
      edgesInto: graph([
        field('view', 'mart', [
          { downstream: 'CUSTOMER_KEY', upstreams: ['svnr'] },
          { downstream: 'total', upstreams: ['amount'] },
        ]),
        field('customers', 'view', [
          { downstream: 'svnr', upstreams: ['svnr'] },
        ]),
        field('orders', 'view', [
          { downstream: 'amount', upstreams: ['amount'] },
        ]),
      ]),
    });
    expect(traced.coverage).toBe('column');
    expect(traced.assetIds).toEqual(['view', 'customers', 'orders']);
    expect(traced.upstreamsOf.get('customer_key')).toEqual([
      { assetId: 'view', column: 'svnr' },
      { assetId: 'customers', column: 'svnr' },
    ]);
    expect(traced.upstreamsOf.get('total')).toEqual([
      { assetId: 'view', column: 'amount' },
      { assetId: 'orders', column: 'amount' },
    ]);
  });

  it('reports columns that only shaped the rows', async () => {
    const traced = await traceLineage({
      targetAssetId: 'mart',
      columns: ['total'],
      edgesInto: graph([
        field('customers', 'mart', [
          { downstream: 'total', upstreams: ['amount'] },
          { downstream: null, upstreams: ['SVNR'], type: 'INDIRECT' },
        ]),
      ]),
    });
    expect(traced.indirect).toEqual([{ assetId: 'customers', column: 'svnr' }]);
  });

  it('falls back to whole tables when edges carry no column mappings', async () => {
    const traced = await traceLineage({
      targetAssetId: 'mart',
      columns: ['total'],
      edgesInto: graph([
        {
          fromId: 'staging',
          toId: 'mart',
          granularity: 'DATASET',
          fieldMappings: null,
        },
        {
          fromId: 'raw',
          toId: 'staging',
          granularity: 'DATASET',
          fieldMappings: null,
        },
      ]),
    });
    expect(traced.coverage).toBe('table');
    expect(traced.assetIds).toEqual(['staging', 'raw']);
    expect(traced.upstreamsOf.size).toBe(0);
  });

  it('says table, not column, when field mappings explain only some columns', async () => {
    const traced = await traceLineage({
      targetAssetId: 'mart',
      columns: ['id', 'ssn_hash'],
      edgesInto: graph([
        field('people', 'mart', [{ downstream: 'id', upstreams: ['id'] }]),
      ]),
    });
    expect(traced.coverage).toBe('table');
    expect(traced.upstreamsOf.has('ssn_hash')).toBe(false);
  });

  it('knows nothing without edges', async () => {
    const traced = await traceLineage({
      targetAssetId: 'mart',
      columns: ['total'],
      edgesInto: graph([]),
    });
    expect(traced).toMatchObject({ coverage: 'none', assetIds: [] });
  });

  it('stops at the depth limit and survives cycles', async () => {
    const traced = await traceLineage({
      targetAssetId: 'a',
      columns: ['x'],
      maxDepth: 2,
      edgesInto: graph([
        field('b', 'a', [{ downstream: 'x', upstreams: ['x'] }]),
        field('a', 'b', [{ downstream: 'x', upstreams: ['x'] }]),
        field('c', 'b', [{ downstream: 'x', upstreams: ['x'] }]),
        field('d', 'c', [{ downstream: 'x', upstreams: ['x'] }]),
      ]),
    });
    expect(traced.assetIds).toEqual(['b', 'c']);
  });
});

describe('external port SQL', () => {
  it('names every column and quotes it', () => {
    expect(externalPortSql('crm.public.mart', ['id', 'say "hi"'])).toBe(
      'SELECT "id", "say ""hi""" FROM crm.public.mart',
    );
  });

  it('reads back only SQL of that one shape', () => {
    const sql = externalPortSql('crm.public.mart', ['id', 'a, b', 'q"x']);
    expect(parseExternalPortSql(sql, 'crm.public.mart')).toEqual([
      'id',
      'a, b',
      'q"x',
    ]);
    for (const other of [
      'SELECT * FROM crm.public.mart',
      'SELECT "id" FROM crm.public.mart WHERE svnr = 1',
      'SELECT "id" FROM crm.public.other',
      'SELECT "id", svnr FROM crm.public.mart',
      'SELECT  FROM crm.public.mart',
    ]) {
      expect(parseExternalPortSql(other, 'crm.public.mart')).toBeNull();
    }
  });
});

describe('contractDrift', () => {
  it('finds dropped and retyped columns, case aside', () => {
    expect(
      contractDrift(
        [
          { name: 'ID', type: 'integer' },
          { name: 'total', type: 'numeric(10,2)' },
          { name: 'gone', type: 'text' },
        ],
        [
          { name: 'id', type: 'INTEGER' },
          { name: 'total', type: 'text' },
        ],
      ),
    ).toEqual({ missing: ['gone'], retyped: ['total'] });
  });

  it('compares names only when a type is not known', () => {
    expect(
      contractDrift(
        [{ name: 'id', type: null }],
        [{ name: 'id', type: 'int' }],
      ),
    ).toEqual({ missing: [], retyped: [] });
  });
});

describe('grownLineage', () => {
  const traced = (
    upstreamsOf: [string, { assetId: string; column: string }[]][],
    assetIds: string[],
    coverage: 'column' | 'table' | 'none',
  ) => ({ upstreamsOf: new Map(upstreamsOf), assetIds, coverage });

  it('keeps what a rescan no longer shows: lineage never takes a mask away', () => {
    const grown = grownLineage(
      { lineageInputs: ['crm'], lineageCoverage: 'column' },
      [
        {
          name: 'email_hash',
          upstreams: [
            { assetId: 'mart', column: 'email_hash' },
            { assetId: 'crm', column: 'email' },
          ],
        },
      ],
      traced([], [], 'none'),
    );
    expect(grown.columns[0].upstreams).toEqual([
      { assetId: 'mart', column: 'email_hash' },
      { assetId: 'crm', column: 'email' },
    ]);
    expect(grown.inputs).toEqual(['crm']);
    expect(grown.coverage).toBe('column');
  });

  it('adds lineage found later, once', () => {
    const grown = grownLineage(
      { lineageInputs: [], lineageCoverage: 'none' },
      [{ name: 'Email', upstreams: [{ assetId: 'mart', column: 'Email' }] }],
      traced(
        [['email', [{ assetId: 'crm', column: 'email' }]]],
        ['crm'],
        'column',
      ),
    );
    expect(grown.columns[0].upstreams).toEqual([
      { assetId: 'mart', column: 'Email' },
      { assetId: 'crm', column: 'email' },
    ]);
    expect(grown).toMatchObject({ inputs: ['crm'], coverage: 'column' });
    const again = grownLineage(
      { lineageInputs: grown.inputs, lineageCoverage: grown.coverage },
      grown.columns,
      traced(
        [['email', [{ assetId: 'crm', column: 'email' }]]],
        ['crm'],
        'column',
      ),
    );
    expect(again.columns).toEqual(grown.columns);
  });
});
