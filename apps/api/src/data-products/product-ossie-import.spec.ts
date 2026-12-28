import { conceptNames, toOntology } from '../glossary/glossary-ossie';
import {
  readOssieFile,
  type ReadMapping,
  type ReadModel,
} from '../standards/ossie-read';
import { serializeOssie, toOssie011 } from '../standards/ossie';
import {
  buildOssieMapping,
  buildOssieModel,
  heldTables,
  meantProperties,
} from './product-ossie';
import {
  metricNameFor,
  planImport,
  simpleCalculation,
  type ImportInput,
} from './product-ossie-import';
import { COMMERCE, example, ORDERS } from './product-ossie.fixture';
import {
  EMPTY_SEMANTICS,
  parseSemantics,
  problemsOf,
  readDraftSemantics,
  type ProductSemantics,
} from './product-semantics';

const MODEL = example('orders.semantic_model.yaml') as ReadModel;
const MAPPING = example('orders.mapping.yaml') as ReadMapping;
const PORTS = ORDERS.ports.map((port) => ({
  ...port,
  sqlName: port.sqlName.join('.'),
}));
const names = conceptNames(COMMERCE);

const plan = (more: Partial<ImportInput> = {}) =>
  planImport({
    model: MODEL,
    mapping: MAPPING,
    ports: PORTS,
    draft: EMPTY_SEMANTICS,
    objects: ORDERS.objects,
    concepts: new Map([...names].map(([id, name]) => [name, id])),
    terms: new Map([['net-revenue', 't-revenue']]),
    existing: 'keep',
    ...more,
  });
const shown = ({ items }: ReturnType<typeof plan>) =>
  items.map(
    ({ what, name, action, notes }) =>
      `${what} ${name}: ${action}${notes.map((n) => ` (${n.code} ${n.detail})`).join('')}`,
  );
/** What the check adds: the SQL of every metric. */
const checked = (semantics: ProductSemantics) =>
  parseSemantics({
    ...semantics,
    metrics: semantics.metrics.map((metric) => {
      const same = ORDERS.semantics.metrics.find((m) => m.name === metric.name);
      return { ...metric, sql: same?.sql, uses: same?.uses };
    }),
  });

it('makes the draft of a file, and the same file again', () => {
  const result = plan();
  expect(shown(result)).toEqual([
    'object Customer: new',
    'object Order line: new',
    'table order_lines: new',
    'table returns: new',
    'table customers: new',
    'link order_lines → customers: new',
    'link returns → customers: new',
    'metric Net revenue: new',
    'metric Returned amount: new',
    'metric Return rate: new',
  ]);
  const { metrics, tables } = result.semantics;
  expect(metrics[0].calculation).toEqual({
    kind: 'simple',
    aggregation: 'sum',
    column: 'net_amount',
    where: [],
  });
  expect(tables).toEqual(ORDERS.semantics.tables);

  const semantics = checked(readDraftSemantics(result.semantics));
  // The returned amount has no description; the file has none either.
  expect(problemsOf(semantics, ORDERS.ports).map((p) => p.code)).toEqual([
    'description_missing',
  ]);
  const product = { ...ORDERS, semantics };
  const { document } = buildOssieModel(product);
  expect(document).toEqual(MODEL);
  const held = heldTables(product);
  const { document: ontology } = toOntology({
    name: 'commerce',
    model: COMMERCE,
    names,
    wanted: held
      .map(({ object }) => object.term)
      .sort((a, b) => a.term.localeCompare(b.term)),
    isMeant: meantProperties(held, product.objects),
  });
  expect(
    buildOssieMapping({
      slug: 'orders',
      held,
      objects: product.objects,
      ontology: ontology!,
      conceptOf: names,
      ontologyFile: './commerce.ontology.yaml',
      modelFile: './orders.semantic_model.yaml',
    }).document,
  ).toEqual(MAPPING);
});

it('reads a calculation only DuckDB knows back as it was', () => {
  const semantics = structuredClone(ORDERS.semantics);
  const metric = semantics.metrics[0];
  const sql = 'QUANTILE_CONT(net_amount, 0.5)';
  Object.assign(metric, { calculation: { kind: 'formula', sql }, sql });
  const { document } = buildOssieModel({ ...ORDERS, semantics });
  const file = readOssieFile(serializeOssie('semantic_model', document!));
  const read = plan({
    draft: semantics,
    model: file.document as ReadModel,
    mapping: null,
  });
  expect(JSON.stringify(document)).toContain('DUCKDB');
  expect(shown(read)).toContain(`metric ${metric.label}: equal`);
});

it('says that everything is there already', () => {
  const result = plan({ draft: ORDERS.semantics, existing: 'replace' });
  expect(result.items.map(({ action }) => action)).toEqual(
    result.items.map(() => 'equal'),
  );
  expect(result.semantics).toEqual(ORDERS.semantics);
  const own = readOssieFile(
    serializeOssie(
      'semantic_model',
      toOssie011(buildOssieModel(ORDERS).document!),
    ),
  );
  expect(
    shown(
      plan({
        draft: ORDERS.semantics,
        model: own.document as ReadModel,
        mapping: null,
      }),
    ),
  ).toEqual([
    'table order_lines: equal',
    'table returns: equal',
    'table customers: equal',
    'link order_lines → customers: equal',
    'link returns → customers: equal',
    'metric Net revenue: equal',
    'metric Returned amount: equal',
    // 0.1.1 has no metrics built on metrics: it is written out there.
    'metric Return rate: kept',
  ]);
});

describe('with metrics that are there already', () => {
  const model = structuredClone(MODEL);
  model.datasets[0].metrics![0].expression.sql = 'AVG(net_amount)';
  model.datasets[0].primary_key = ['customer_id'];
  model.relationships![0].cardinality = 'OneToOne';

  it('keeps them, or replaces them in the draft', () => {
    const kept = plan({ model, draft: ORDERS.semantics });
    expect(shown(kept).filter((line) => !line.includes('equal'))).toEqual([
      'table order_lines: kept',
      'link order_lines → customers: kept',
      'metric Net revenue: kept',
    ]);
    expect(kept.semantics).toEqual(ORDERS.semantics);

    const { semantics, items } = plan({
      model,
      draft: ORDERS.semantics,
      existing: 'replace',
    });
    expect(items.filter(({ action }) => action === 'changed')).toHaveLength(3);
    expect(semantics.metrics[0]).toMatchObject({
      id: 'net_revenue',
      calculation: { aggregation: 'avg' },
      unit: 'EUR',
    });
    expect(semantics.tables.lines.key).toEqual(['customer_id']);
    expect(semantics.links[0].cardinality).toBe('one_to_one');
  });

  it('fills in what was missing', () => {
    const { semantics } = plan({
      draft: parseSemantics({
        tables: {
          lines: {
            key: ['customer_id'],
            columns: { order_date: { label: 'Day' } },
          },
        },
      }),
    });
    expect(semantics.tables.lines).toMatchObject({
      key: ['customer_id'],
      timeColumn: 'order_date',
      columns: { order_date: { label: 'Day' } },
    });
  });
});

describe('files of other tools', () => {
  const foreign: ReadModel = {
    name: 'shop',
    datasets: [
      {
        name: 'Orders',
        source: 'warehouse.public.fct_orders',
        primary_key: ['id'],
        unique_keys: [['id', 'day']],
        fields: [
          { name: 'id', expression: { sql: 'order_line_id' } },
          { name: 'revenue', expression: { sql: 'source.net_amount' } },
          {
            name: 'day',
            expression: { sql: 'order_date' },
            dimension: { is_time: true },
          },
          {
            name: 'doubled',
            expression: { sql: 'net_amount * 2' },
          },
          { name: 'tax', expression: { sql: 'vat' } },
        ],
        metrics: [
          { name: 'TotalRevenue', expression: { sql: 'SUM(revenue)' } },
          { name: 'twice', expression: { sql: 'SUM(doubled)' } },
          {
            name: 'per_day',
            expression: { sql: 'SUM(revenue) / COUNT(DISTINCT "DAY")' },
          },
          {
            name: 'snow',
            expression: {
              nonportable_dialects: [
                { dialect: 'SNOWFLAKE', expression: 'ZEROIFNULL(SUM(x))' },
              ],
            },
            nonportable_extensions: [
              { vendor_name: 'SNOWFLAKE', data: { tags: ['a'] } },
            ],
          },
          { name: 'broken', expression: { sql: 'AGG(nothing) * 2' } },
        ],
      },
      {
        name: 'suppliers',
        source: 'warehouse.public.suppliers',
        metrics: [{ name: 'count', expression: { sql: 'COUNT(*)' } }],
      },
    ],
    relationships: [
      {
        name: 'x',
        from: 'Orders',
        to: 'suppliers',
        from_columns: ['id'],
        to_columns: ['id'],
      },
    ],
    metrics: [
      {
        name: 'share',
        expression: { sql: 'AGG(Orders.TotalRevenue) / SUM(Orders.doubled)' },
      },
      { name: 'sup', expression: { sql: 'SUM(suppliers.x)' } },
    ],
  };
  const run = (choices?: ImportInput['choices']) =>
    plan({ model: foreign, mapping: null, ...(choices ? { choices } : {}) });

  it('asks for the table when nothing matches, and makes none', () => {
    const { tables, items, semantics } = run();
    expect(tables).toEqual([
      {
        name: 'Orders',
        source: 'warehouse.public.fct_orders',
        portId: null,
        matchedBy: null,
      },
      {
        name: 'suppliers',
        source: 'warehouse.public.suppliers',
        portId: null,
        matchedBy: null,
      },
    ]);
    expect(new Set(items.map(({ action }) => action))).toEqual(
      new Set(['left_out']),
    );
    expect(semantics).toEqual(EMPTY_SEMANTICS);
  });

  it('writes calculations with the columns of the table somebody chose', () => {
    const result = run({ Orders: 'lines', suppliers: null });
    expect(result.tables.map(({ matchedBy }) => matchedBy)).toEqual([
      'choice',
      'choice',
    ]);
    expect(shown(result)).toEqual([
      'table order_lines: new (column_missing tax) (calculated_fields doubled) (not_kept unique_keys)',
      'table suppliers: left_out (table_left_out warehouse.public.suppliers)',
      'link x: left_out (table_left_out suppliers)',
      'metric TotalRevenue: new (renamed total_revenue)',
      'metric Twice: new',
      'metric Per day: new',
      'metric Snow: rewrite (other_dialect SNOWFLAKE: ZEROIFNULL(SUM(x)))',
      'metric Broken: left_out (metric_missing AGG(nothing))',
      'metric Count: left_out (table_left_out suppliers)',
      'metric Share: new',
      'metric Sup: left_out (table_left_out suppliers)',
    ]);
    const { metrics, tables } = result.semantics;
    // Somebody writes the formula from what the file says.
    const snow = metrics.find(({ label }) => label === 'Snow')!;
    const foreignFormula = {
      dialect: 'SNOWFLAKE',
      expression: 'ZEROIFNULL(SUM(x))',
    };
    expect(snow).toMatchObject({
      calculation: { kind: 'formula', sql: '' },
      foreignFormula,
    });
    const again = (calculation: unknown) =>
      readDraftSemantics({ metrics: [{ ...snow, calculation }] }).metrics[0];
    expect(again(snow.calculation).foreignFormula).toEqual(foreignFormula);
    expect(
      again({ kind: 'formula', sql: 'COALESCE(SUM(x), 0)' }).foreignFormula,
    ).toBeUndefined();
    expect(tables.lines).toMatchObject({
      key: ['order_line_id'],
      timeColumn: 'order_date',
    });
    expect(
      metrics.map(({ calculation }) =>
        calculation.kind === 'formula' ? calculation.sql : calculation.column,
      ),
    ).toEqual([
      'net_amount',
      'SUM((net_amount * 2))',
      'SUM(net_amount) / COUNT(DISTINCT order_date)',
      '',
      'AGG(order_lines.total_revenue) / SUM((order_lines.net_amount * 2))',
    ]);
    // Nobody can publish it before somebody has written it.
    expect(
      problemsOf(readDraftSemantics(result.semantics), ORDERS.ports).map(
        ({ code }) => code,
      ),
    ).toContain('formula_missing');
  });

  it('gives a metric next to the tables the one table it reads', () => {
    const metrics = [
      { name: 'units', expression: { sql: 'SUM(Orders.revenue)' } },
      {
        name: 'per_day',
        expression: { sql: '(SUM(Orders.revenue)) / COUNT(Orders.day)' },
      },
      { name: 'both', expression: { sql: 'AGG(Orders.TotalRevenue) * 2' } },
    ];
    const dbt: ReadModel = {
      ...foreign,
      relationships: [],
      metrics,
    };
    const first = plan({
      model: dbt,
      mapping: null,
      choices: { Orders: 'lines', suppliers: null },
    }).semantics.metrics;
    const of = (name: string) => first.find((one) => one.name === name)!;
    expect(of('units')).toMatchObject({
      table: 'lines',
      calculation: { kind: 'simple', aggregation: 'sum', column: 'net_amount' },
    });
    expect(first.at(-2)).toMatchObject({
      table: 'lines',
      calculation: {
        kind: 'formula',
        sql: '(SUM(net_amount)) / COUNT(order_date)',
      },
    });
    expect(of('both').table).toBeNull();
  });

  it('keeps what other tools said, for those who see every column', () => {
    const { semantics } = run({ Orders: 'lines' });
    const metrics = parseSemantics({
      ...semantics,
      metrics: semantics.metrics.map((m) => ({ ...m, sql: 'SUM(net_amount)' })),
    });
    const written = (sees: (port: string, column: string) => boolean) =>
      JSON.stringify(
        buildOssieModel({ ...ORDERS, semantics: metrics, sees }).document,
      );
    expect(written(() => true)).toContain('SNOWFLAKE');
    expect(written((_, column) => column !== 'region')).not.toContain(
      'SNOWFLAKE',
    );
  });
});

it('gives two metrics of one name the name of their table', () => {
  const model = structuredClone(MODEL);
  model.datasets[1].metrics![0].name = 'net_revenue';
  const { semantics } = plan({ model, mapping: null });
  expect(semantics.metrics.map(({ name }) => name)).toEqual([
    'order_lines_net_revenue',
    'returns_net_revenue',
  ]);
});

it('leaves out what the glossary does not know', () => {
  const lines = shown(
    plan({
      concepts: new Map([['OrderLine', 'order-line']]),
      terms: new Map(),
    }),
  );
  expect(lines).toContain(
    'object Customer: left_out (object_unknown Customer)',
  );
  expect(lines).toContain('metric Net revenue: new (term_unknown net-revenue)');
});

it.each([
  ['Net revenue', 'net_revenue'],
  ['totalRevenue', 'total_revenue'],
  ['7-day average', 'm_7_day_average'],
  ['net_revenue', 'net_revenue'],
])('calls %s %s', (name, wanted) => {
  expect(metricNameFor(name)).toBe(wanted);
});

describe('calculations made of choices', () => {
  const port = ORDERS.ports[0];
  const where = (sql: string) => {
    const found = simpleCalculation(
      `SUM(net_amount) FILTER(WHERE ${sql})`,
      port,
    );
    return found?.kind === 'simple' ? found.where : null;
  };

  it.each([
    ['COUNT(*)', 'count_rows', null],
    ['COUNT(DISTINCT customer_id)', 'count_distinct', 'customer_id'],
    ['max( "Order_Date" )', 'max', 'order_date'],
  ])('knows %s', (sql, aggregation, column) => {
    expect(simpleCalculation(sql, port)).toEqual({
      kind: 'simple',
      aggregation,
      column,
      where: [],
    });
  });

  it.each([
    ['customer_id = 1', null],
    ["customer_id IN ('a', 'it''s')", ['in', 'a', "it's"]],
    ['customer_id IN (-1, 2.5, 00)', ['in', -1, 2.5, '00']],
    ['net_amount >= 10', ['gte', 10]],
    ["order_date < CAST('2026-01-01' AS DATE)", ['lt', '2026-01-01']],
    ['order_date IS NULL', ['is_null']],
    ['NOT order_date IS NULL', ['is_not_null']],
    ['NOT customer_id IS NULL AND NOT customer_id IN (1)', ['not_in', 1]],
    ['NOT customer_id IN (1)', null],
    ['net_amount > 1 OR net_amount < 0', null],
    ['nothing > 1', null],
  ])('reads WHERE %s', (sql, wanted) => {
    expect(
      where(sql)?.map(({ op, values }) => [op, ...values])[0] ?? null,
    ).toEqual(wanted);
  });

  it('reads several conditions', () => {
    expect(
      where(
        "NOT customer_id IS NULL AND NOT net_amount IS NULL AND NOT net_amount IN (0) AND order_date > CAST('2026-01-01' AS DATE)",
      )?.map(({ op }) => op),
    ).toEqual(['is_not_null', 'not_in', 'gt']);
  });

  it.each([
    'SUM(net_amount) / 2',
    'SUM(net_amount) + SUM(net_amount)',
    'MEDIAN(net_amount)',
    'SUM(DISTINCT net_amount)',
    'SUM(other)',
    'COUNT(net_amount)',
    '',
  ])('leaves %p a formula', (sql) => {
    expect(simpleCalculation(sql, port)).toBeNull();
  });
});
