import { QueryCatalogService } from './query-catalog.service';

/**
 * Verifies that Snowflake, BigQuery, and Redshift tables are listed as
 * queryable with connector locations by default in the real catalog.
 */
function catalog() {
  const metadata = {
    database: 'SALES',
    schema: 'PUBLIC',
    table_name: 'ORDERS',
    columns: [{ name: 'ID', type: 'NUMBER' }],
  };
  const source = (id: string, type: string) => ({
    id,
    type,
    name: id,
    sqlName: id,
  });
  const prisma = {
    source: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          source('snow', 'SNOWFLAKE'),
          source('bq', 'BIGQUERY'),
          source('rs', 'REDSHIFT'),
        ]),
    },
    asset: {
      findMany: jest.fn().mockResolvedValue(
        ['snow', 'bq', 'rs'].map((sourceId) => ({
          id: `a-${sourceId}`,
          name: 'ORDERS',
          sourceId,
          assetType: 'table',
          metadata,
        })),
      ),
    },
  };
  const service = Object.create(
    QueryCatalogService.prototype,
  ) as QueryCatalogService;
  Object.assign(service, {
    prisma,
    cache: new Map(),
    schema: () => 'ns_test',
    assignSourceNames: () => Promise.resolve(),
  });
  return service;
}

describe('cloud warehouse source types in the query catalog', () => {
  it.each([
    ['snow', 'SNOWFLAKE'],
    ['bq', 'BIGQUERY'],
    ['rs', 'REDSHIFT'],
  ])('lists %s (%s) tables as queryable by default', async (id) => {
    const { sources, tables } = await catalog().tables();
    const table = tables.find((t) => t.sourceId === id);
    expect(table).toMatchObject({
      queryable: true,
      location: { kind: 'connector', database: 'SALES', table: 'ORDERS' },
    });
    expect(sources.find((s) => s.id === id)?.queryable).toBe(true);
  });
});
