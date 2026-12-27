import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  brokenBy,
  compareSemantics,
  parseSemantics,
  portsFor,
  problemsOf,
  reachableFrom,
  readDraftSemantics,
  readinessOf,
  SemanticsError,
  survives,
  isTextLike,
  withoutBroken,
  workerModel,
  type ColumnState,
  type PortAccess,
  type ProductSemantics,
  type SemanticMetric,
  type SemanticPort,
  type UseRole,
} from './product-semantics';

const LINES: SemanticPort = {
  id: 'lines',
  portName: 'order_lines',
  displayName: 'Order lines',
  columns: [
    { name: 'order_line_id', type: 'INTEGER' },
    { name: 'order_id', type: 'VARCHAR' },
    { name: 'customer_id', type: 'VARCHAR' },
    { name: 'status', type: 'VARCHAR' },
    { name: 'net_amount', type: 'DECIMAL(12,2)' },
  ],
};
const RETURNS: SemanticPort = {
  id: 'returns',
  portName: 'returns',
  displayName: 'Returns',
  columns: [
    { name: 'return_id', type: 'INTEGER' },
    { name: 'customer_id', type: 'VARCHAR' },
    { name: 'amount', type: 'DECIMAL(12,2)' },
  ],
};
const CUSTOMERS: SemanticPort = {
  id: 'customers',
  portName: 'customers',
  displayName: 'Customers',
  columns: [
    { name: 'customer_id', type: 'VARCHAR' },
    { name: 'region', type: 'VARCHAR' },
  ],
};
const PORTS = [LINES, RETURNS, CUSTOMERS];

const table = (key: string[], hashSafe = true) => ({
  key,
  keyChecked: { at: '2026-12-27', hashSafe },
  timeColumn: null,
  columns: {},
  holds: null,
});
const metric = (more: Partial<SemanticMetric>): SemanticMetric => ({
  id: 'm1',
  name: 'net_revenue',
  label: 'Net revenue',
  description: 'All order lines, before returns.',
  table: 'lines',
  calculation: {
    kind: 'simple',
    aggregation: 'sum',
    column: 'net_amount',
    where: [],
  },
  unit: 'EUR',
  format: 'currency',
  decimals: 2,
  betterWhen: 'higher',
  termId: null,
  sql: 'SUM(net_amount)',
  uses: [
    { port: 'lines', column: 'net_amount', as: 'amount' },
    { port: 'lines', column: 'order_line_id', as: 'key' },
  ],
  ...more,
});
const RATE = metric({
  id: 'm2',
  name: 'return_rate',
  label: 'Return rate',
  table: null,
  calculation: {
    kind: 'formula',
    sql: 'AGG(returns.returned) / AGG(order_lines.net_revenue)',
  },
  unit: null,
  uses: [
    { port: 'returns', column: 'amount', as: 'amount' },
    { port: 'lines', column: 'net_amount', as: 'amount' },
    { port: 'returns', column: 'return_id', as: 'key' },
    { port: 'lines', column: 'order_line_id', as: 'key' },
  ],
});
const link = (from: string, to = 'customers', id = `${from}_${to}`) => ({
  id,
  name: '',
  from,
  to,
  fromColumns: ['customer_id'],
  toColumns: ['customer_id'],
  cardinality: 'many_to_one' as const,
  hashSafe: true,
});
const SHOP: ProductSemantics = {
  tables: {
    lines: table(['order_line_id']),
    returns: table(['return_id']),
    customers: table(['customer_id']),
  },
  links: [link('lines'), link('returns')],
  metrics: [metric({}), RATE],
};
const copy = (): ProductSemantics => structuredClone(SHOP);
const codes = (semantics: ProductSemantics) =>
  problemsOf(semantics, PORTS).map((problem) => problem.code);

describe('reading', () => {
  it('reads back what was stored', () => {
    expect(parseSemantics(JSON.parse(JSON.stringify(SHOP)))).toEqual(SHOP);
  });

  it('takes a broken document for none', () => {
    for (const value of [null, 'x', [], { metrics: 'no' }]) {
      expect(parseSemantics(value)).toEqual({
        tables: {},
        links: [],
        metrics: [],
      });
    }
  });

  it('never believes a draft about what only the check knows', () => {
    const draft = readDraftSemantics(SHOP);
    expect(draft.metrics[0]).toMatchObject({ sql: null, uses: [] });
    expect(draft.links[0].hashSafe).toBe(false);
    expect(draft.tables.lines.keyChecked).toBeNull();
  });

  it('gives every metric an id of its own', () => {
    const draft = readDraftSemantics({
      metrics: [{ name: 'a' }, { id: 'x', name: 'b' }, { id: 'x', name: 'c' }],
    });
    expect(new Set(draft.metrics.map((m) => m.id)).size).toBe(3);
  });

  it('refuses more than a product can have', () => {
    expect(() =>
      readDraftSemantics({ metrics: Array(201).fill({ name: 'a' }) }),
    ).toThrow(SemanticsError);
    expect(() =>
      readDraftSemantics({
        metrics: [{ calculation: { kind: 'formula', sql: 'x'.repeat(4_001) } }],
      }),
    ).toThrow(SemanticsError);
    expect(() =>
      readDraftSemantics({
        metrics: [{ calculation: { where: [{ column: 'a', op: 'like' }] } }],
      }),
    ).toThrow(SemanticsError);
  });
});

describe('what keeps metrics from being published', () => {
  it('nothing, for a finished model', () => {
    expect(codes(SHOP)).toEqual([]);
  });

  it.each([
    ['name_invalid', { name: 'Net Revenue' }],
    ['name_taken', { name: 'return_rate' }],
    ['label_missing', { label: '' }],
    ['description_missing', { description: '' }],
    ['port_gone', { table: 'gone' }],
    ['table_missing', { table: null }],
    [
      'column_gone',
      {
        calculation: {
          kind: 'simple',
          aggregation: 'max',
          column: 'gross',
          where: [],
        },
      },
    ],
    [
      'not_a_number',
      {
        calculation: {
          kind: 'simple',
          aggregation: 'avg',
          column: 'status',
          where: [],
        },
      },
    ],
    [
      'value_missing',
      {
        calculation: {
          kind: 'simple',
          aggregation: 'count_rows',
          column: null,
          where: [{ column: 'status', op: 'in', values: [] }],
        },
      },
    ],
    ['formula_missing', { calculation: { kind: 'formula', sql: '' } }],
  ] as [string, Partial<SemanticMetric>][])('%s', (code, change) => {
    const semantics = copy();
    semantics.metrics[0] = metric(change);
    expect(codes(semantics)).toContain(code);
  });

  it('a table without a key, and a link that leads elsewhere', () => {
    const semantics = copy();
    semantics.tables.lines.key = [];
    semantics.tables.customers.key = ['region'];
    expect(codes(semantics).sort()).toEqual([
      'key_missing',
      'link_not_key',
      'link_not_key',
    ]);
  });

  it('two ways between two tables', () => {
    const semantics = copy();
    semantics.links.push({
      ...link('lines', 'returns'),
      toColumns: ['return_id'],
      fromColumns: ['order_line_id'],
    });
    expect(codes(semantics)).toEqual(['ambiguous']);
  });
});

describe('the next version', () => {
  const bump = (change: (s: ProductSemantics) => void) => {
    const after = copy();
    change(after);
    return compareSemantics(SHOP, after).bump;
  };

  it('is none when nothing changed, whatever the check added', () => {
    expect(
      bump((s) => {
        s.metrics[0].uses = [];
        s.metrics[0].sql = null;
        s.links.reverse();
        s.metrics.reverse();
      }),
    ).toBeNull();
  });

  it.each([
    ['removed', (s: ProductSemantics) => void s.metrics.pop()],
    ['renamed', (s: ProductSemantics) => void (s.metrics[0].name = 'revenue')],
    ['another unit', (s: ProductSemantics) => void (s.metrics[0].unit = 'USD')],
    [
      'another calculation',
      (s: ProductSemantics) =>
        void (s.metrics[1].calculation = { kind: 'formula', sql: '1' }),
    ],
    [
      'another key',
      (s: ProductSemantics) => void (s.tables.lines.key = ['order_id']),
    ],
    ['a link less', (s: ProductSemantics) => void s.links.pop()],
  ])('major: %s', (_, change) => expect(bump(change)).toBe('major'));

  it('minor for something new', () => {
    expect(
      bump((s) => void s.metrics.push(metric({ id: 'm3', name: 'net_2' }))),
    ).toBe('minor');
    expect(compareSemantics(parseSemantics({}), SHOP).bump).toBe('minor');
  });

  it('patch for words', () => {
    expect(bump((s) => void (s.metrics[0].label = 'Net sales'))).toBe('patch');
    expect(
      bump((s) => void (s.tables.lines.columns = { status: { label: 'S' } })),
    ).toBe('patch');
  });

  it('patch for what another tool keeps about all of it', () => {
    const extensions = [{ vendor_name: 'dbt', data: { group: 'sales' } }];
    expect(bump((s) => void (s.extensions = extensions))).toBe('patch');
    const kept = { ...copy(), extensions };
    const none = { metrics: [], links: [] };
    expect(withoutBroken(kept, none, PORTS).extensions).toEqual(extensions);
  });

  it('knows a metric that was deleted and written again', () => {
    expect(bump((s) => void (s.metrics[0].id = 'other'))).toBeNull();
  });
});

describe('links', () => {
  it('lead from many to one only', () => {
    expect(reachableFrom(SHOP.metrics[0], SHOP.links).sort()).toEqual([
      'customers',
      'lines',
    ]);
    // Both halves of a rate have to get there.
    expect(reachableFrom(RATE, SHOP.links)).toEqual(['customers']);
  });

  it('say which tables a question reads', () => {
    expect(portsFor(SHOP, [SHOP.metrics[0]], [])).toEqual(['lines']);
    expect(portsFor(SHOP, [RATE], ['customers']).sort()).toEqual([
      'customers',
      'lines',
      'returns',
    ]);
  });
});

describe('a port that changes', () => {
  const without = (port: SemanticPort, column: string): SemanticPort => ({
    ...port,
    columns: port.columns.filter((c) => c.name !== column),
  });

  it('breaks the metrics over a column that goes', () => {
    const after = [without(LINES, 'net_amount'), RETURNS, CUSTOMERS];
    const broken = brokenBy(SHOP, PORTS, after);
    expect(broken.metrics.map((m) => m.name)).toEqual([
      'net_revenue',
      'return_rate',
    ]);
    const rest = withoutBroken(SHOP, broken, after);
    expect(rest.metrics).toEqual([]);
    expect(problemsOf(rest, after)).toEqual([]);
  });

  it('forgets which property a column that goes was', () => {
    const shop = structuredClone(SHOP);
    shop.tables.lines.holds = {
      termKey: 'order-line',
      properties: { amount: 'net_amount', number: 'order_line_id' },
    };
    const after = [without(LINES, 'net_amount'), RETURNS, CUSTOMERS];
    const rest = withoutBroken(shop, brokenBy(shop, PORTS, after), after);
    expect(rest.tables.lines.holds).toEqual({
      termKey: 'order-line',
      properties: { number: 'order_line_id' },
    });
  });

  it('breaks them when the type changes, too', () => {
    const after = structuredClone(PORTS);
    after[0].columns[4].type = 'VARCHAR';
    expect(brokenBy(SHOP, PORTS, after).metrics).toHaveLength(2);
  });

  it('breaks links over a table that goes, not the metrics beside it', () => {
    const after = [LINES, RETURNS];
    const broken = brokenBy(SHOP, PORTS, after);
    expect(broken.metrics).toEqual([]);
    expect(broken.links).toHaveLength(2);
    expect(problemsOf(withoutBroken(SHOP, broken, after), after)).toEqual([]);
  });

  it('is fine with a column nobody uses', () => {
    const broken = brokenBy(SHOP, PORTS, [
      without(LINES, 'status'),
      RETURNS,
      CUSTOMERS,
    ]);
    expect(broken).toEqual({ metrics: [], links: [] });
  });
});

describe('who can use a metric', () => {
  it('agrees with the worker on every cell of the mask table', () => {
    const { cases, types } = JSON.parse(
      readFileSync(
        join(__dirname, '../../../cli/tests/fixtures/metric_masks.json'),
        'utf8',
      ),
    ) as {
      cases: {
        role: UseRole;
        state: ColumnState;
        type: string;
        onlyKey: boolean;
        keyHashSafe: boolean;
        allowed: boolean;
      }[];
      types: { type: string; textLike: boolean }[];
    };
    expect(cases.length).toBeGreaterThan(200);
    for (const { type, textLike } of types) {
      expect({ type, textLike: isTextLike(type) }).toEqual({ type, textLike });
    }
    for (const cell of cases) {
      expect({
        ...cell,
        allowed: survives(cell.role, cell.state, {
          textLike: isTextLike(cell.type),
          onlyKey: cell.onlyKey,
          keyHashSafe: cell.keyHashSafe,
        }),
      }).toEqual(cell);
    }
  });

  const ports = new Map(PORTS.map((port) => [port.id, port]));
  const reads = (
    states: Record<string, ColumnState> = {},
    more: Partial<PortAccess> = {},
  ): PortAccess => ({
    state: 'readable',
    stateOf: (column) => states[column] ?? 'clear',
    rowFiltered: false,
    ...more,
  });
  const ask = (lines: PortAccess, asked = SHOP.metrics[0]) =>
    readinessOf(
      asked,
      SHOP,
      ports,
      new Map([
        ['lines', lines],
        ['returns', reads()],
      ]),
    );

  it('ready, also with a row filter, and says so', () => {
    expect(ask(reads())).toEqual({ state: 'ready' });
    expect(ask(reads({}, { rowFiltered: true }))).toEqual({
      state: 'ready_filtered',
    });
  });

  it('not with a masked amount or key', () => {
    expect(ask(reads({ net_amount: 'redact' }))).toEqual({
      state: 'refused',
      code: 'metric_masked',
      portId: 'lines',
      column: 'net_amount',
    });
    expect(ask(reads({ order_line_id: 'partial' }))).toMatchObject({
      code: 'metric_key_masked',
    });
    expect(ask(reads({ order_line_id: 'hash' }))).toEqual({ state: 'ready' });
  });

  it('never names a hidden column', () => {
    expect(
      ask(reads({ net_amount: 'hidden', order_line_id: 'redact' })),
    ).toEqual({ state: 'refused', code: 'metric_hidden_column' });
  });

  it('asks for access, or waits', () => {
    expect(ask(reads({}, { state: 'no_access' }), RATE)).toMatchObject({
      state: 'no_access',
      portId: 'lines',
    });
    expect(ask(reads({}, { state: 'unavailable' }))).toMatchObject({
      state: 'unavailable',
    });
  });
});

it('sends the worker only the tables a question needs', () => {
  const model = workerModel(SHOP, [
    { ...LINES, sqlName: ['products', 'shop', 'order_lines_v1_0_0'] },
  ]) as { tables: unknown[]; links: unknown[]; metrics: { name: string }[] };
  expect(model.tables).toHaveLength(1);
  expect(model.links).toEqual([]);
  expect(model.metrics.map((m) => m.name)).toEqual(['net_revenue']);
});
