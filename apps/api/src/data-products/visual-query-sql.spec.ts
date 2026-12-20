import {
  VISUAL_QUERY_MAX_SOURCES,
  VISUAL_QUERY_MAX_TABLES,
  VisualQuerySpecSchema,
  generateVisualQuerySql,
  quoteSqlIdent,
  resultTypeFits,
  selectItemName,
  visualQueryOutputs,
  suggestTableAlias,
  type VisualQuerySpec,
  type VisualQueryTable,
  type VisualQueryTableMeta,
} from '@workspace/schemas/visual-query';
import { precheckSql } from '../data-query/sql-precheck';

function table(
  overrides: Partial<VisualQueryTable> &
    Pick<VisualQueryTable, 'id' | 'sqlName' | 'alias'>,
): VisualQueryTable {
  return {
    assetId: `asset-${overrides.id}`,
    x: 0,
    y: 0,
    keep: ['id'],
    filters: [],
    ...overrides,
  };
}

function spec(partial: Partial<VisualQuerySpec>): VisualQuerySpec {
  return {
    tables: [],
    joins: [],
    groups: [],
    ...partial,
  };
}

describe('quoteSqlIdent & suggestTableAlias', () => {
  it('leaves plain lowercase identifiers unquoted and quotes mixed case or reserved words', () => {
    expect(quoteSqlIdent('customer_id')).toBe('customer_id');
    expect(quoteSqlIdent('_internal2')).toBe('_internal2');
    expect(quoteSqlIdent('CustomerId')).toBe('"CustomerId"');
    expect(quoteSqlIdent('order')).toBe('"order"');
    expect(quoteSqlIdent('user')).toBe('"user"');
    expect(quoteSqlIdent('first name')).toBe('"first name"');
    expect(quoteSqlIdent('a"b')).toBe('"a""b"');
  });

  it('suggests deterministic non-colliding table aliases', () => {
    const taken = new Set<string>();
    expect(suggestTableAlias('lake.crm.customers', taken)).toBe('c');
    taken.add('c');
    expect(suggestTableAlias('lake.crm.contacts', taken)).toBe('contacts');
    taken.add('contacts');
    expect(suggestTableAlias('lake.crm.contacts', taken)).toBe('c2');
  });
});

describe('generateVisualQuerySql', () => {
  it('writes unquoted 3-part table names, quotes mixed-case & reserved columns, and formats deterministically', () => {
    const s = spec({
      tables: [
        table({
          id: 't1',
          sqlName: 'lake.crm.customers',
          alias: 'c',
          keep: ['id', 'CustomerName', 'order', 'user'],
        }),
      ],
    });
    const first = generateVisualQuerySql(s);
    const second = generateVisualQuerySql(s);

    expect(first.diagnostics).toEqual([]);
    expect(first.sql).toBe(second.sql);
    expect(first.sql).toBe(
      [
        'SELECT',
        '  c.id,',
        '  c."CustomerName",',
        '  c."order",',
        '  c."user"',
        'FROM lake.crm.customers c',
      ].join('\n'),
    );
    expect(first.sql).not.toContain('"lake"');
    expect(first.sql).not.toContain('"crm"');
    expect(first.sql).not.toContain('"customers"');
  });

  it('orders joins by BFS from spec.tables[0] and puts visited side on left of ON', () => {
    const s = spec({
      tables: [
        table({
          id: 'a',
          sqlName: 'lake.crm.accounts',
          alias: 'a',
          keep: ['account_id'],
        }),
        table({
          id: 'b',
          sqlName: 'lake.crm.orders',
          alias: 'b',
          keep: ['order_id'],
        }),
        table({
          id: 'c',
          sqlName: 'lake.crm.invoices',
          alias: 'c',
          keep: ['invoice_id'],
        }),
        table({
          id: 'd',
          sqlName: 'lake.crm.line_items',
          alias: 'd',
          keep: ['item_id'],
        }),
      ],
      joins: [
        // d connects to b (depth 2) — listed first to verify BFS still visits b & c before d
        {
          id: 'j-bd',
          left: { tableId: 'd', column: 'order_id' },
          right: { tableId: 'b', column: 'order_id' },
          type: 'INNER',
        },
        {
          id: 'j-ab',
          left: { tableId: 'b', column: 'account_id' },
          right: { tableId: 'a', column: 'account_id' },
          type: 'INNER',
        },
        {
          id: 'j-ac',
          left: { tableId: 'a', column: 'account_id' },
          right: { tableId: 'c', column: 'account_id' },
          type: 'LEFT',
        },
      ],
    });

    const result = generateVisualQuerySql(s);
    expect(result.diagnostics).toEqual([]);
    expect(result.sql).toBe(
      [
        'SELECT',
        '  a.account_id,',
        '  b.order_id,',
        '  c.invoice_id,',
        '  d.item_id',
        'FROM lake.crm.accounts a',
        'INNER JOIN lake.crm.orders b',
        '  ON a.account_id = b.account_id',
        'LEFT JOIN lake.crm.invoices c',
        '  ON a.account_id = c.account_id',
        'INNER JOIN lake.crm.line_items d',
        '  ON b.order_id = d.order_id',
      ].join('\n'),
    );
  });

  it('combines multiple joins between the same pair into a single ON ... AND ... and supports LEFT join', () => {
    const s = spec({
      tables: [
        table({
          id: 'o',
          sqlName: 'lake.sales.orders',
          alias: 'o',
          keep: ['tenant_id'],
        }),
        table({
          id: 'c',
          sqlName: 'lake.sales.customers',
          alias: 'c',
          keep: ['name'],
        }),
      ],
      joins: [
        {
          id: 'j1',
          left: { tableId: 'o', column: 'tenant_id' },
          right: { tableId: 'c', column: 'tenant_id' },
          type: 'LEFT',
        },
        {
          id: 'j2',
          left: { tableId: 'o', column: 'customer_id' },
          right: { tableId: 'c', column: 'id' },
          type: 'LEFT',
        },
      ],
    });

    const result = generateVisualQuerySql(s);
    expect(result.diagnostics).toEqual([]);
    expect(result.sql).toBe(
      [
        'SELECT',
        '  o.tenant_id,',
        '  c.name',
        'FROM lake.sales.orders o',
        'LEFT JOIN lake.sales.customers c',
        '  ON o.tenant_id = c.tenant_id',
        '  AND o.customer_id = c.id',
      ].join('\n'),
    );
  });

  it('refuses a disconnected table with an error and empty SQL', () => {
    const s = spec({
      tables: [
        table({
          id: 't1',
          sqlName: 'lake.crm.customers',
          alias: 'c',
          keep: ['id'],
        }),
        table({
          id: 't2',
          sqlName: 'lake.crm.orders',
          alias: 'o',
          keep: ['total'],
        }),
      ],
      joins: [],
    });

    const result = generateVisualQuerySql(s);
    expect(result.sql).toBe('');
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        level: 'error',
        code: 'disconnected_table',
        tableId: 't2',
      }),
    );
  });

  it('errors when more than 12 tables are placed', () => {
    const tables = Array.from({ length: VISUAL_QUERY_MAX_TABLES + 1 }, (_, i) =>
      table({
        id: `t${i}`,
        sqlName: `lake.crm.tbl_${i}`,
        alias: `t${i}`,
        keep: ['id'],
      }),
    );
    const joins = tables.slice(1).map((t, idx) => ({
      id: `j${idx}`,
      left: { tableId: 't0', column: 'id' },
      right: { tableId: t.id, column: 'id' },
      type: 'INNER' as const,
    }));

    const result = generateVisualQuerySql(spec({ tables, joins }));
    expect(result.sql).toBe('');
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        level: 'error',
        code: 'too_many_tables',
      }),
    );
  });

  it('errors when more than 8 distinct sources are referenced', () => {
    const tables = Array.from(
      { length: VISUAL_QUERY_MAX_SOURCES + 1 },
      (_, i) =>
        table({
          id: `t${i}`,
          sqlName: `src_${i}.public.tbl`,
          alias: `s${i}`,
          keep: ['id'],
        }),
    );
    const joins = tables.slice(1).map((t, idx) => ({
      id: `j${idx}`,
      left: { tableId: 't0', column: 'id' },
      right: { tableId: t.id, column: 'id' },
      type: 'INNER' as const,
    }));

    const result = generateVisualQuerySql(spec({ tables, joins }));
    expect(result.sql).toBe('');
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        level: 'error',
        code: 'too_many_sources',
      }),
    );
  });

  it('formats filters: string escaping, numeric coercion, booleans, IN, and IS NULL', () => {
    const lookup: Record<string, VisualQueryTableMeta> = {
      'asset-c': {
        sqlName: 'lake.crm.customers',
        exists: true,
        columns: [
          { name: 'id', type: 'INTEGER' },
          { name: 'last_name', type: 'VARCHAR' },
          { name: 'score', type: 'DOUBLE' },
          { name: 'is_active', type: 'BOOLEAN' },
          { name: 'country', type: 'VARCHAR' },
          { name: 'deleted_at', type: 'TIMESTAMP' },
        ],
      },
    };
    const s = spec({
      tables: [
        table({
          id: 'c',
          sqlName: 'lake.crm.customers',
          alias: 'c',
          keep: ['id', 'last_name'],
          filters: [
            { column: 'last_name', op: '=', value: "O'Brien" },
            { column: 'score', op: '>=', value: '42.5' },
            { column: 'id', op: '>', value: 10 },
            { column: 'is_active', op: '=', value: true },
            { column: 'country', op: 'IN', values: ['DE', "Côte d'Ivoire"] },
            { column: 'deleted_at', op: 'IS NULL' },
          ],
        }),
      ],
    });

    const result = generateVisualQuerySql(s, lookup);
    expect(result.diagnostics).toEqual([]);
    expect(result.sql).toBe(
      [
        'SELECT',
        '  c.id,',
        '  c.last_name',
        'FROM lake.crm.customers c',
        'WHERE',
        "  c.last_name = 'O''Brien'",
        '  AND c.score >= 42.5',
        '  AND c.id > 10',
        '  AND c.is_active = TRUE',
        "  AND c.country IN ('DE', 'Côte d''Ivoire')",
        '  AND c.deleted_at IS NULL',
      ].join('\n'),
    );
  });

  it('errors on invalid numeric filter value and returns empty SQL', () => {
    const lookup: Record<string, VisualQueryTableMeta> = {
      'asset-c': {
        sqlName: 'lake.crm.customers',
        exists: true,
        columns: [{ name: 'amount', type: 'DECIMAL(10,2)' }],
      },
    };
    const s = spec({
      tables: [
        table({
          id: 'c',
          sqlName: 'lake.crm.customers',
          alias: 'c',
          keep: ['amount'],
          filters: [{ column: 'amount', op: '>', value: 'not-a-number' }],
        }),
      ],
    });

    const result = generateVisualQuerySql(s, lookup);
    expect(result.sql).toBe('');
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        level: 'error',
        code: 'invalid_filter_value',
        tableId: 'c',
        column: 'amount',
      }),
    );
  });

  it('disambiguates colliding output column names with <alias>_<col>', () => {
    const s = spec({
      tables: [
        table({
          id: 'c',
          sqlName: 'lake.crm.customers',
          alias: 'c',
          keep: ['id', 'email', 'UpdatedAt'],
        }),
        table({
          id: 'o',
          sqlName: 'lake.crm.orders',
          alias: 'o',
          keep: ['id', 'total', 'UpdatedAt'],
        }),
      ],
      joins: [
        {
          id: 'j1',
          left: { tableId: 'c', column: 'id' },
          right: { tableId: 'o', column: 'customer_id' },
          type: 'INNER',
        },
      ],
    });

    const result = generateVisualQuerySql(s);
    expect(result.diagnostics).toEqual([]);
    expect(result.sql).toContain('  c.id AS c_id,');
    expect(result.sql).toContain('  c.email,');
    expect(result.sql).toContain('  c."UpdatedAt" AS "c_UpdatedAt",');
    expect(result.sql).toContain('  o.id AS o_id,');
    expect(result.sql).toContain('  o.total,');
    expect(result.sql).toContain('  o."UpdatedAt" AS "o_UpdatedAt"');
  });

  it('reports table_missing when a table is absent or marked exists: false in lookup', () => {
    const lookup = new Map<string, VisualQueryTableMeta>([
      ['asset-t1', { sqlName: 'lake.crm.customers', exists: false }],
    ]);
    const s = spec({
      tables: [
        table({
          id: 't1',
          sqlName: 'lake.crm.customers',
          alias: 'c',
          keep: ['id'],
        }),
        table({
          id: 't2',
          sqlName: 'lake.crm.orders',
          alias: 'o',
          keep: ['id'],
        }),
      ],
      joins: [
        {
          id: 'j1',
          left: { tableId: 't1', column: 'id' },
          right: { tableId: 't2', column: 'customer_id' },
          type: 'INNER',
        },
      ],
    });

    const result = generateVisualQuerySql(s, lookup);
    expect(result.sql).toBe('');
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          level: 'error',
          code: 'table_missing',
          tableId: 't1',
        }),
        expect.objectContaining({
          level: 'error',
          code: 'table_missing',
          tableId: 't2',
        }),
      ]),
    );
  });

  it('round-trips generated SQL through precheckSql with no refusal', () => {
    const s = spec({
      tables: [
        table({
          id: 'c',
          sqlName: 'lake.crm.customers',
          alias: 'c',
          keep: ['id', 'CustomerName', 'order'],
          filters: [{ column: 'CustomerName', op: 'ILIKE', value: "O'Brien%" }],
        }),
        table({
          id: 'o',
          sqlName: 'lake.crm.orders',
          alias: 'o',
          keep: ['id', 'total'],
          filters: [{ column: 'total', op: '>=', value: 100 }],
        }),
      ],
      joins: [
        {
          id: 'j1',
          left: { tableId: 'c', column: 'id' },
          right: { tableId: 'o', column: 'customer_id' },
          type: 'LEFT',
        },
      ],
    });

    const lookup: Record<string, VisualQueryTableMeta> = {
      'asset-c': {
        sqlName: 'lake.crm.customers',
        exists: true,
        columns: [
          { name: 'id', type: 'INTEGER' },
          { name: 'CustomerName', type: 'VARCHAR' },
          { name: 'order', type: 'INTEGER' },
        ],
      },
      'asset-o': {
        sqlName: 'lake.crm.orders',
        exists: true,
        columns: [
          { name: 'id', type: 'INTEGER' },
          { name: 'customer_id', type: 'INTEGER' },
          { name: 'total', type: 'NUMERIC' },
        ],
      },
    };

    const { sql, diagnostics } = generateVisualQuerySql(s, lookup);
    expect(diagnostics).toEqual([]);
    expect(sql).not.toBe('');

    const allowed = new Set(['lake.crm.customers', 'lake.crm.orders']);
    const sources = new Set(['lake']);
    expect(precheckSql(sql, allowed, sources)).toBeNull();
  });

  it('drops unknown keys, such as the comment pins of older canvases, and defaults groups to []', () => {
    expect(
      VisualQuerySpecSchema.parse({ tables: [], joins: [], pins: [{ x: 1 }] }),
    ).toEqual({ tables: [], joins: [], groups: [] });

    const parsed = VisualQuerySpecSchema.parse({
      tables: [],
      joins: [],
    });
    expect(parsed.groups).toEqual([]);
  });

  it('parses v1 specs without visual fields and ignores visual fields in generated SQL', () => {
    const baseSpec = VisualQuerySpecSchema.parse({
      tables: [
        {
          id: 'c',
          assetId: 'asset-c',
          sqlName: 'lake.crm.customers',
          alias: 'c',
          x: 0,
          y: 0,
          keep: ['id', 'email'],
        },
        {
          id: 'o',
          assetId: 'asset-o',
          sqlName: 'lake.crm.orders',
          alias: 'o',
          x: 320,
          y: 0,
          keep: ['total'],
        },
      ],
      joins: [
        {
          id: 'j1',
          left: { tableId: 'c', column: 'id' },
          right: { tableId: 'o', column: 'customer_id' },
        },
      ],
    });

    const visualSpec = VisualQuerySpecSchema.parse({
      ...baseSpec,
      tables: [
        {
          ...baseSpec.tables[0],
          color: 'amber',
          height: 360,
          collapsed: true,
          hidden: true,
        },
        {
          ...baseSpec.tables[1],
          color: 'violet',
          height: 240,
        },
      ],
      joins: [
        {
          ...baseSpec.joins[0],
          cardinality: '1-N',
          constraintName: 'fk_orders_customer',
          origin: 'fk',
        },
      ],
      groups: [
        {
          id: 'g1',
          label: 'Billing',
          x: -20,
          y: -40,
          w: 680,
          h: 420,
          color: 'green',
        },
      ],
    });

    expect(generateVisualQuerySql(visualSpec)).toEqual(
      generateVisualQuerySql(baseSpec),
    );
  });

  it('emits RIGHT JOIN and FULL OUTER JOIN deterministically and passes precheckSql', () => {
    const s = spec({
      tables: [
        table({
          id: 'a',
          sqlName: 'lake.crm.accounts',
          alias: 'a',
          keep: ['id'],
        }),
        table({
          id: 'b',
          sqlName: 'lake.crm.orders',
          alias: 'b',
          keep: ['total'],
        }),
        table({
          id: 'c',
          sqlName: 'lake.crm.invoices',
          alias: 'c',
          keep: ['amount'],
        }),
      ],
      joins: [
        {
          id: 'j1',
          left: { tableId: 'a', column: 'id' },
          right: { tableId: 'b', column: 'account_id' },
          type: 'RIGHT',
          cardinality: '1-N',
          origin: 'fk',
        },
        {
          id: 'j2',
          left: { tableId: 'b', column: 'id' },
          right: { tableId: 'c', column: 'order_id' },
          type: 'FULL',
          cardinality: '1-1',
          origin: 'manual',
        },
      ],
    });

    const result = generateVisualQuerySql(s);
    expect(result.diagnostics).toEqual([]);
    expect(result.sql).toBe(
      [
        'SELECT',
        '  a.id,',
        '  b.total,',
        '  c.amount',
        'FROM lake.crm.accounts a',
        'RIGHT JOIN lake.crm.orders b',
        '  ON a.id = b.account_id',
        'FULL OUTER JOIN lake.crm.invoices c',
        '  ON b.id = c.order_id',
      ].join('\n'),
    );
    expect(
      precheckSql(
        result.sql,
        new Set(['lake.crm.accounts', 'lake.crm.orders', 'lake.crm.invoices']),
        new Set(['lake']),
      ),
    ).toBeNull();
  });
});

describe('result columns', () => {
  const orders = (keep: string[]) =>
    table({ id: 'o', sqlName: 'lake.shop.orders', alias: 'o', keep });
  const customers = (keep: string[]) =>
    table({ id: 'c', sqlName: 'lake.shop.customers', alias: 'c', keep });
  const join = {
    id: 'j1',
    left: { tableId: 'o', column: 'customer_id' },
    right: { tableId: 'c', column: 'id' },
    type: 'INNER' as const,
  };
  const selectList = (sql: string) =>
    sql
      .split('\nFROM')[0]
      .replace(/^SELECT\n/, '')
      .split(',\n')
      .map((l) => l.trim());

  it('orders the SELECT by the result columns', () => {
    const out = generateVisualQuerySql(
      spec({
        tables: [orders(['id', 'total']), customers(['name'])],
        joins: [join],
        result: {
          columns: [{ name: 'name' }, { name: 'total' }, { name: 'id' }],
        },
      }),
    );
    expect(selectList(out.sql)).toEqual(['c.name', 'o.total', 'o.id']);
  });

  it('keeps outputs the result does not name, after the named ones', () => {
    const out = generateVisualQuerySql(
      spec({
        tables: [orders(['id', 'total']), customers(['name'])],
        joins: [join],
        result: { columns: [{ name: 'name' }] },
      }),
    );
    expect(selectList(out.sql)).toEqual(['c.name', 'o.id', 'o.total']);
  });

  it('orders calculated columns by their output name', () => {
    const out = generateVisualQuerySql(
      spec({
        tables: [orders(['region'])],
        extras: { select: ['sum(o.total) AS revenue'], groupByKept: true },
        result: { columns: [{ name: 'revenue' }, { name: 'region' }] },
      }),
    );
    expect(selectList(out.sql)).toEqual([
      'sum(o.total) AS revenue',
      'o.region',
    ]);
    expect(out.sql).toContain('GROUP BY o.region');
  });

  it('warns about declared columns that nothing feeds and leaves them out', () => {
    const out = generateVisualQuerySql(
      spec({
        tables: [orders(['id'])],
        result: {
          columns: [{ name: 'id' }, { name: 'margin_pct', declared: true }],
        },
      }),
    );
    expect(out.diagnostics).toEqual([
      expect.objectContaining({
        level: 'warning',
        code: 'unlinked_result_column',
        column: 'margin_pct',
      }),
    ]);
    expect(out.sql).not.toContain('margin_pct');
    expect(selectList(out.sql)).toEqual(['o.id']);
  });

  it('without a result the SQL is unchanged', () => {
    const s = spec({
      tables: [orders(['id', 'total']), customers(['id', 'name'])],
      joins: [join],
      extras: { select: ['count(*) AS n'], tail: 'ORDER BY n DESC' },
    });
    expect(generateVisualQuerySql(s).sql).toBe(
      [
        'SELECT',
        '  o.id AS o_id,',
        '  o.total,',
        '  c.id AS c_id,',
        '  c.name,',
        '  count(*) AS n',
        'FROM lake.shop.orders o',
        'INNER JOIN lake.shop.customers c',
        '  ON o.customer_id = c.id',
        'ORDER BY n DESC',
      ].join('\n'),
    );
  });

  it('lists the outputs with their names', () => {
    const outputs = visualQueryOutputs(
      spec({
        tables: [
          orders(['id', 'total']),
          { ...customers(['id', 'name']), names: { name: 'Customer' } },
        ],
        joins: [join],
        extras: { select: ['count(*)', 'sum(o.total) AS revenue'] },
      }),
    );
    expect(outputs.map((o) => o.name)).toEqual([
      'o_id',
      'total',
      'c_id',
      'Customer',
      'count(*)',
      'revenue',
    ]);
    expect(outputs[3].source).toEqual({
      kind: 'column',
      tableId: 'c',
      column: 'name',
    });
    expect(outputs[5].source).toEqual({
      kind: 'expression',
      text: 'sum(o.total) AS revenue',
    });
  });

  it('reads output names', () => {
    expect(selectItemName('sum(o.total) AS revenue')).toBe('revenue');
    expect(selectItemName('o.total AS "Order Total"')).toBe('Order Total');
    expect(selectItemName('o.total as "say ""hi"""')).toBe('say "hi"');
    expect(selectItemName('count(*)')).toBeNull();
    expect(selectItemName('x AS Region')).toBe('region');
  });

  it('knows which types fit an expected type', () => {
    expect(resultTypeFits('integer', 'BIGINT')).toBe(true);
    expect(resultTypeFits('decimal', 'INTEGER')).toBe(true);
    expect(resultTypeFits('integer', 'NUMERIC(10,2)')).toBe(false);
    expect(resultTypeFits('text', 'VARCHAR')).toBe(true);
    expect(resultTypeFits('date', 'TIMESTAMP')).toBe(false);
    expect(resultTypeFits('timestamp', 'TIMESTAMP WITH TIME ZONE')).toBe(true);
    expect(resultTypeFits('boolean', 'BOOLEAN')).toBe(true);
    expect(resultTypeFits('any', 'BLOB')).toBe(true);
    expect(resultTypeFits(undefined, 'BLOB')).toBe(true);
    expect(resultTypeFits('decimal', null)).toBe(true);
    expect(resultTypeFits('text', 'INTEGER')).toBe(false);
  });

  it('the spec schema keeps the result and its limits', () => {
    const parsed = VisualQuerySpecSchema.parse({
      tables: [],
      result: { columns: [{ name: 'a', declared: true, type: 'decimal' }] },
    });
    expect(parsed.result?.columns[0]).toEqual({
      name: 'a',
      declared: true,
      type: 'decimal',
    });
    expect(
      VisualQuerySpecSchema.safeParse({
        result: {
          columns: [{ name: 'a', examples: ['1', '2', '3', '4', '5', '6'] }],
        },
      }).success,
    ).toBe(false);
  });
});
