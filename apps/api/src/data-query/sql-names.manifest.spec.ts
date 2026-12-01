/**
 * The `x-query` declaration drives what the API names and offers for SQL
 * (docs/prd/QC-query-connectors.md §5.1). The CLI's twin is
 * apps/cli/tests/test_query_manifest.py; together they keep the catalog and
 * the query job agreeing on which tables can be read.
 */
import {
  QUERYABLE_SOURCE_TYPES,
  SHARED_DATASET_SOURCE_TYPE,
  TABLE_SHAPED_ASSET_KINDS,
  isTableShaped,
  joinsDatabasesInSchema,
  offeredAddress,
  queryDeclarations,
  queriesEnabled,
  tableAddress,
} from './sql-names';

const UNQUERYABLE = 'Sources of this type cannot be queried with SQL yet.';

/** Metadata a scan records, enough for every address strategy to locate a table. */
const LOCATED = {
  database: 'sales',
  catalog: 'sales',
  schema: 'raw',
  table_name: 'orders',
  qualified_name: '"raw"."orders"',
  object_key: 'lake/orders',
  table_format: 'delta',
  mime_type: 'application/parquet',
  // Connector tables: the scan's recorded columns, the index or label.
  columns: [{ name: 'id', type: 'BIGINT' }],
  index_name: 'orders',
  label: 'Order',
  relationship_type: 'PLACED',
  // CRM objects, lists, saved views, reports.
  object_name: 'Account',
  entity_set_name: 'accounts',
  parent_object: 'contacts',
  list_id: '42',
  list_name: 'Enterprise Leads',
  view_id: '00000000-0000-0000-0000-000000000001',
  view_name: 'Active Accounts',
  report_id: '00O000000000001',
  report_name: 'Q4 Pipeline',
  // A notebook's table: declared by tables(), read by scan().
  query: 'scan',
};

describe('x-query declaration', () => {
  const declared = queryDeclarations();

  it('declares the ten source types DQ built, the connectors and notebooks', () => {
    expect([...declared.keys()].sort()).toEqual(
      [
        'ATTIO',
        'AZURE_BLOB_STORAGE',
        'BIGQUERY',
        'CUSTOM',
        'DATABRICKS',
        'DUCKLAKE',
        'DYNAMICS_365',
        'GOOGLE_CLOUD_STORAGE',
        'HUBSPOT',
        'ICEBERG_REST',
        'LOCAL_FOLDER',
        'MEILISEARCH',
        'MSSQL',
        'MYSQL',
        'NEO4J',
        'ODBC',
        'POSTGRESQL',
        'REDSHIFT',
        'S3_COMPATIBLE_STORAGE',
        'SALESFORCE',
        'SNOWFLAKE',
      ].sort(),
    );
  });

  it('makes exactly the declared types queryable, plus shared datasets', () => {
    expect(new Set(QUERYABLE_SOURCE_TYPES)).toEqual(
      new Set([...declared.keys(), SHARED_DATASET_SOURCE_TYPE]),
    );
  });

  it.each([...queryDeclarations().entries()])(
    '%s: every declared kind is table-shaped and located',
    (type, declaration) => {
      expect(declaration.assetKinds.length).toBeGreaterThan(0);
      for (const kind of declaration.assetKinds) {
        expect(TABLE_SHAPED_ASSET_KINDS).toContain(kind);
        expect(isTableShaped(type, kind, LOCATED, 'orders.parquet')).toBe(true);
        const address = tableAddress(type, kind, 'orders.parquet', LOCATED);
        expect(address.reason).not.toBe(UNQUERYABLE);
        expect(address.location).not.toBeNull();
      }
    },
  );

  it('still lists the tables of an undeclared source, locked', () => {
    expect(isTableShaped('TRINO', 'table', {}, 'orders')).toBe(true);
    expect(isTableShaped('TRINO', 'file', {}, 'orders.csv')).toBe(false);
    expect(tableAddress('TRINO', 'table', 'orders', {}).reason).toBe(
      UNQUERYABLE,
    );
  });

  it('joins the database into the schema only for catalog-per-database sources', () => {
    expect(joinsDatabasesInSchema('POSTGRESQL')).toBe(true);
    expect(joinsDatabasesInSchema('DATABRICKS')).toBe(true);
    expect(joinsDatabasesInSchema('ODBC')).toBe(true);
    expect(joinsDatabasesInSchema('MSSQL')).toBe(true);
    expect(joinsDatabasesInSchema('MYSQL')).toBe(false);
    expect(joinsDatabasesInSchema('S3_COMPATIBLE_STORAGE')).toBe(false);
  });

  it('locates a warehouse table by database, schema and table, with its recorded columns', () => {
    const columns = [{ name: 'Id', type: 'int' }];
    const metadata = {
      database: 'Sales',
      schema: 'dbo',
      table_name: 'Orders',
      columns,
    };
    expect(tableAddress('MSSQL', 'table', 'x', metadata)).toEqual({
      schema: 'dbo',
      table: 'Orders',
      location: {
        kind: 'connector',
        database: 'Sales',
        schema: 'dbo',
        table: 'Orders',
        columns,
      },
    });
    expect(tableAddress('MSSQL', 'table', 'x', metadata, true).schema).toBe(
      'Sales_dbo',
    );
    // The name in SQL may join the database; the location never does.
    expect(
      tableAddress('MSSQL', 'table', 'x', metadata, true).location,
    ).toMatchObject({ database: 'Sales', schema: 'dbo' });
  });

  it.each(['database', 'schema', 'columns'])(
    'asks for a new scan when a warehouse table has no recorded %s',
    (missing) => {
      const metadata: Record<string, unknown> = {
        database: 'Sales',
        schema: 'dbo',
        table_name: 'Orders',
        columns: [{ name: 'Id', type: 'int' }],
      };
      delete metadata[missing];
      const address = tableAddress('MSSQL', 'table', 'Orders', metadata);
      expect(address.location).toBeNull();
      expect(address.reason).toMatch(/^Scan the source again/);
    },
  );

  describe('preview sources', () => {
    const ENV = 'CLASSIFYRE_QUERY_PREVIEW_SOURCES';
    const before = process.env[ENV];
    afterEach(() => {
      if (before === undefined) delete process.env[ENV];
      else process.env[ENV] = before;
    });
    const located = () =>
      tableAddress('SNOWFLAKE', 'table', 'ORDERS', {
        database: 'SALES',
        schema: 'PUBLIC',
        table_name: 'ORDERS',
        columns: [{ name: 'ID', type: 'NUMBER' }],
      });

    it.each([undefined, '', ' ', 'BIGQUERY', 'SNOW', 'true', '*'])(
      'keeps Snowflake off for %p: named, but nowhere to read it',
      (value) => {
        if (value === undefined) delete process.env[ENV];
        else process.env[ENV] = value;
        expect(queriesEnabled('SNOWFLAKE')).toBe(false);
        expect(offeredAddress('SNOWFLAKE', located())).toEqual({
          schema: 'PUBLIC',
          table: 'ORDERS',
          location: null,
          reason: expect.stringContaining('not turned on') as string,
        });
      },
    );

    it.each(['SNOWFLAKE', 'snowflake', ' BIGQUERY , Snowflake '])(
      'turns on only the types %p names',
      (value) => {
        process.env[ENV] = value;
        expect(queriesEnabled('SNOWFLAKE')).toBe(true);
        expect(offeredAddress('SNOWFLAKE', located())).toEqual(located());
      },
    );

    it('never switches off a type that is not a preview', () => {
      delete process.env[ENV];
      for (const [type, declaration] of queryDeclarations()) {
        expect(queriesEnabled(type)).toBe(!declaration.preview);
      }
      expect(queriesEnabled(SHARED_DATASET_SOURCE_TYPE)).toBe(true);
      expect(queriesEnabled('TRINO')).toBe(false);
    });
  });

  it('names a Meilisearch index <source>.indexes.<uid> and sends its recorded columns', () => {
    const columns = [
      { name: 'id', type: 'BIGINT' },
      { name: 'studio', type: 'JSON' },
    ];
    expect(isTableShaped('MEILISEARCH', 'index', {}, 'movies')).toBe(true);
    expect(
      tableAddress('MEILISEARCH', 'index', 'movies', {
        index_name: 'Movies-2024',
        columns,
      }),
    ).toEqual({
      schema: 'indexes',
      table: 'Movies-2024',
      location: {
        kind: 'connector',
        schema: 'indexes',
        table: 'Movies-2024',
        columns,
      },
    });
  });

  it('names a notebook table <source>.<schema>.<table> from what tables() declared', () => {
    const columns = [
      { name: 'fnr', type: 'VARCHAR' },
      { name: 'registered_on', type: 'DATE' },
    ];
    expect(
      tableAddress('CUSTOM', 'table', 'companies', {
        table_name: 'companies',
        schema: 'main',
        query: 'scan',
        columns,
      }),
    ).toEqual({
      schema: 'main',
      table: 'companies',
      location: {
        kind: 'connector',
        schema: 'main',
        table: 'companies',
        columns,
      },
    });
  });

  it('keeps a notebook table that scan() does not read locked, saying why', () => {
    const address = tableAddress('CUSTOM', 'table', 'export.csv', {
      columns: [{ name: 'a', type: 'VARCHAR' }],
    });
    expect(address.location).toBeNull();
    expect(address.reason).toBe(
      'Only tables the notebook declares in tables() and reads in scan() can be queried.',
    );
  });

  it('asks for a new scan of an index whose columns were never recorded', () => {
    const address = tableAddress('MEILISEARCH', 'index', 'movies', {
      index_name: 'movies',
    });
    expect(address.location).toBeNull();
    expect(address.reason).toBe('Scan the source again to record its columns.');
  });

  it('names Neo4j labels <source>.nodes.<label> and relationship types <source>.relationships.<type>', () => {
    const columns = [{ name: 'element_id', type: 'VARCHAR' }];
    expect(
      tableAddress('NEO4J', 'label', 'neo4j:Person', {
        label: 'Person',
        database: 'neo4j',
        columns,
      }),
    ).toEqual({
      schema: 'nodes',
      table: 'Person',
      location: {
        kind: 'connector',
        schema: 'nodes',
        table: 'Person',
        database: 'neo4j',
        columns,
      },
    });
    expect(
      tableAddress('NEO4J', 'relationship', 'neo4j:[RATED]', {
        relationship_type: 'RATED',
        database: 'neo4j',
        columns,
      }).location,
    ).toEqual({
      kind: 'connector',
      schema: 'relationships',
      table: 'RATED',
      database: 'neo4j',
      columns,
    });
    expect(TABLE_SHAPED_ASSET_KINDS).toEqual(
      expect.arrayContaining([
        'label',
        'relationship',
        'index',
        'object',
        'list',
        'view',
        'report',
      ]),
    );
  });

  it('names CRM objects, lists, saved views, and reports with their remote API targets', () => {
    const columns = [
      { name: 'Id', type: 'VARCHAR' },
      { name: 'Amount', type: 'DOUBLE' },
    ];
    expect(
      tableAddress('SALESFORCE', 'object', 'Opportunity', {
        object_name: 'Opportunity',
        columns,
      }),
    ).toEqual({
      schema: 'objects',
      table: 'Opportunity',
      location: {
        kind: 'connector',
        schema: 'objects',
        table: 'Opportunity',
        columns,
      },
    });
    expect(
      tableAddress('SALESFORCE', 'report', 'Q4 Pipeline', {
        report_id: '00O000000000001',
        report_name: 'Q4 Pipeline',
        parent_object: 'Opportunity',
        columns,
      }),
    ).toEqual({
      schema: 'reports',
      table: 'Q4 Pipeline',
      location: {
        kind: 'connector',
        schema: 'reports',
        table: '00O000000000001',
        database: 'Opportunity',
        columns,
      },
    });
    expect(
      tableAddress('DYNAMICS_365', 'object', 'account', {
        object_name: 'account',
        entity_set_name: 'accounts',
        columns,
      }),
    ).toEqual({
      schema: 'objects',
      table: 'account',
      location: {
        kind: 'connector',
        schema: 'objects',
        table: 'accounts',
        columns,
      },
    });
    expect(
      tableAddress('DYNAMICS_365', 'view', 'Active Accounts', {
        view_id: '11111111-1111-1111-1111-111111111111',
        view_name: 'Active Accounts',
        parent_object: 'account',
        entity_set_name: 'accounts',
        columns,
      }),
    ).toEqual({
      schema: 'views',
      table: 'Active Accounts',
      location: {
        kind: 'connector',
        schema: 'views',
        table: '11111111-1111-1111-1111-111111111111',
        database: 'accounts',
        columns,
      },
    });
    expect(
      tableAddress('HUBSPOT', 'list', 'VIP Contacts', {
        list_id: '42',
        list_name: 'VIP Contacts',
        parent_object: 'contacts',
        columns,
      }),
    ).toEqual({
      schema: 'lists',
      table: 'VIP Contacts',
      location: {
        kind: 'connector',
        schema: 'lists',
        table: '42',
        database: 'contacts',
        columns,
      },
    });
    expect(tableAddress('ATTIO', 'note', 'notes', { columns })).toEqual({
      schema: 'notes',
      table: 'notes',
      location: {
        kind: 'connector',
        schema: 'notes',
        table: 'notes',
        columns,
      },
    });
    expect(
      tableAddress('ATTIO', 'list', 'Sales Pipeline', {
        list_id: 'uuid-1',
        list_name: 'Sales Pipeline',
        api_slug: 'sales_pipeline',
        parent_object: 'companies',
        columns,
      }),
    ).toEqual({
      schema: 'lists',
      table: 'sales_pipeline',
      location: {
        kind: 'connector',
        schema: 'lists',
        table: 'sales_pipeline',
        database: 'companies',
        columns,
      },
    });
  });
});
