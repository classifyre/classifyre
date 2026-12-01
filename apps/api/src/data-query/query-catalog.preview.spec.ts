import { QueryCatalogService } from './query-catalog.service';

/**
 * Preview source types in the real catalog: what every way of reading a table
 * takes its location from (docs/prd/QC-query-connectors.md, QC5).
 */
const ENV = 'CLASSIFYRE_QUERY_PREVIEW_SOURCES';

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
          source('erp', 'MSSQL'),
        ]),
    },
    asset: {
      findMany: jest.fn().mockResolvedValue(
        ['snow', 'erp'].map((sourceId) => ({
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

describe('preview source types in the catalog', () => {
  const before = process.env[ENV];
  afterEach(() => {
    if (before === undefined) delete process.env[ENV];
    else process.env[ENV] = before;
  });

  it('lists a preview table with its reason and no location until it is on', async () => {
    delete process.env[ENV];
    const { sources, tables } = await catalog().tables();
    const snow = tables.find((t) => t.sourceId === 'snow');
    expect(snow).toMatchObject({ queryable: false, location: null });
    expect(snow?.reason).toContain('not turned on');
    expect(sources.find((s) => s.id === 'snow')?.queryable).toBe(false);
    const erp = tables.find((t) => t.sourceId === 'erp');
    expect(erp).toMatchObject({ queryable: true });
    expect(erp?.location).not.toBeNull();
  });

  it('offers it once an operator names the type', async () => {
    process.env[ENV] = 'SNOWFLAKE';
    const { sources, tables } = await catalog().tables();
    const snow = tables.find((t) => t.sourceId === 'snow');
    expect(snow).toMatchObject({
      queryable: true,
      location: { kind: 'connector', database: 'SALES', table: 'ORDERS' },
    });
    expect(sources.find((s) => s.id === 'snow')?.queryable).toBe(true);
  });
});
