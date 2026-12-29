import { QueryCatalogService } from './query-catalog.service';

/**
 * A table the newest full scan did not find (`absentUnderScope` set) is kept
 * as an asset for its findings, but the current settings cannot reach it. It
 * must neither be listed for SQL nor move the names of the tables that can be:
 * after a source moved from SQL Server database `erp` to PostgreSQL database
 * `austria_erp`, the old tables stayed listed and, being a second database,
 * renamed the new ones to `austria_erp.austria_erp_erp.<table>`.
 */
type Row = {
  id: string;
  name: string;
  sourceId: string;
  assetType: string;
  metadata: Record<string, unknown>;
  absentUnderScope: string | null;
};

function table(id: string, database: string, absent: string | null): Row {
  return {
    id,
    name: `${database}.erp.customers`,
    sourceId: 'src',
    assetType: 'table',
    metadata: {
      database,
      schema: 'erp',
      table_name: 'customers',
      columns: [{ name: 'id', type: 'integer' }],
    },
    absentUnderScope: absent,
  };
}

function catalog(rows: Row[]) {
  const prisma = {
    source: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'src',
          type: 'POSTGRESQL',
          name: 'Austria ERP',
          sqlName: 'austria_erp',
        },
      ]),
    },
    asset: {
      // Applies the absentUnderScope filter the way PostgreSQL would.
      findMany: jest.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(
          rows.filter(
            (row) =>
              !('absentUnderScope' in where) ||
              row.absentUnderScope === where.absentUnderScope,
          ),
        ),
      ),
    },
    assetForeignKey: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const service = Object.create(
    QueryCatalogService.prototype,
  ) as QueryCatalogService;
  Object.assign(service, {
    prisma,
    cache: new Map(),
    schema: () => 'ns_test',
    assignSourceNames: () => Promise.resolve(),
    loadForeignKeyRelations: () => Promise.resolve([]),
  });
  return service;
}

describe('tables the newest full scan did not reach', () => {
  it('are not listed and do not change the names of reachable tables', async () => {
    const { tables } = await catalog([
      table('new', 'austria_erp', null),
      table('old', 'erp', 'fingerprint-of-current-scope'),
    ]).tables();

    expect(tables.map((t) => [t.assetId, t.sqlName])).toEqual([
      ['new', 'austria_erp.erp.customers'],
    ]);
  });

  it('still join the database into the schema when two are reachable', async () => {
    const { tables } = await catalog([
      table('a', 'austria_erp', null),
      table('b', 'erp', null),
    ]).tables();

    expect(tables.map((t) => t.sqlName).sort()).toEqual([
      'austria_erp.austria_erp_erp.customers',
      'austria_erp.erp_erp.customers',
    ]);
  });
});
