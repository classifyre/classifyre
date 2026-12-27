import { newProblems, trialOf, withProposal } from './metrics-proposal';
import {
  parseSemantics,
  type ProductSemantics,
  type SemanticPort,
} from './product-semantics';

const PORTS: SemanticPort[] = [
  {
    id: 'p-orders',
    portName: 'orders',
    displayName: 'Orders',
    columns: [
      { name: 'order_id', type: 'BIGINT' },
      { name: 'customer_id', type: 'BIGINT' },
      { name: 'net_amount', type: 'DECIMAL(12,2)' },
      { name: 'status', type: 'VARCHAR' },
      { name: 'day', type: 'DATE' },
    ],
  },
  {
    id: 'p-customers',
    portName: 'customers',
    displayName: 'Customers',
    columns: [
      { name: 'customer_id', type: 'BIGINT' },
      { name: 'region', type: 'VARCHAR' },
    ],
  },
];
const EMPTY = parseSemantics({});
const revenue = {
  name: 'net_revenue',
  label: 'Net revenue',
  description: 'Paid orders, without tax.',
  table: 'orders',
  aggregation: 'sum' as const,
  column: 'NET_AMOUNT',
  where: [{ column: 'status', op: 'in' as const, values: ['paid'] }],
  unit: 'EUR',
  format: 'currency' as const,
};
const keys = [
  { table: 'orders', key: ['order_id'], timeColumn: 'day' },
  { table: 'customers', key: ['customer_id'] },
];
const link = {
  from: 'orders',
  fromColumns: ['customer_id'],
  to: 'customers',
  toColumns: ['customer_id'],
};
const placed = (draft: ProductSemantics, ...rest: any[]) =>
  withProposal(draft, PORTS, rest[0], rest[1]);

describe('a proposal', () => {
  it('finds tables and columns by name and is complete', () => {
    const { semantics, problems, touched } = placed(EMPTY, {
      tables: keys,
      links: [link],
      metrics: [revenue],
    });
    expect(problems).toEqual([]);
    expect(semantics.tables['p-orders']).toMatchObject({
      key: ['order_id'],
      timeColumn: 'day',
    });
    expect(semantics.links).toMatchObject([
      { from: 'p-orders', to: 'p-customers', cardinality: 'many_to_one' },
    ]);
    expect(semantics.metrics).toMatchObject([
      {
        name: 'net_revenue',
        table: 'p-orders',
        calculation: { kind: 'simple', column: 'net_amount' },
        decimals: 2,
        unit: 'EUR',
      },
    ]);
    expect([...touched.metrics]).toEqual([semantics.metrics[0].id]);
    expect(newProblems(EMPTY, semantics, PORTS)).toEqual([]);
  });

  it('names what does not fit', () => {
    expect(
      placed(EMPTY, {
        metrics: [
          { ...revenue, table: 'invoices' },
          { ...revenue, formula: 'SUM(net_amount)' },
          { ...revenue, name: 'none', aggregation: null },
        ],
      }).problems,
    ).toEqual([
      'There is no table invoices in this Data Product. It has: orders, customers.',
      'net_revenue needs either an aggregation or a formula, not both.',
      'none needs either an aggregation or a formula.',
    ]);
  });

  it('corrects a metric of the draft instead of adding a second one', () => {
    const first = placed(EMPTY, { tables: keys, metrics: [revenue] }).semantics;
    const second = placed(first, {
      metrics: [{ ...revenue, label: 'Net sales', where: null, unit: null }],
    }).semantics;
    expect(second.metrics).toHaveLength(1);
    expect(second.metrics[0]).toMatchObject({
      id: first.metrics[0].id,
      label: 'Net sales',
      unit: 'EUR',
      calculation: { where: [] },
    });
  });

  it('of an agent leaves alone what readers have', () => {
    const published = placed(EMPTY, {
      tables: keys,
      links: [link],
      metrics: [revenue],
    }).semantics;
    const { semantics, problems } = placed(
      published,
      {
        tables: [{ table: 'orders', key: ['customer_id'], timeColumn: 'day' }],
        links: [{ ...link, fromColumns: ['order_id'] }],
        metrics: [
          { ...revenue, column: 'order_id' },
          { ...revenue, name: 'orders', aggregation: 'count_rows' },
        ],
      },
      published,
    );
    expect(problems).toHaveLength(3);
    expect(problems.every((one) => /published/.test(one))).toBe(true);
    expect(semantics.tables).toEqual(published.tables);
    expect(semantics.links).toEqual(published.links);
    expect(semantics.metrics.map((metric) => metric.name)).toEqual([
      'net_revenue',
      'orders',
    ]);
  });

  it('may repeat a key and a link that are published', () => {
    const published = placed(EMPTY, { tables: keys, links: [link] }).semantics;
    expect(
      placed(published, { tables: keys, links: [link] }, published).problems,
    ).toEqual([]);
  });

  it('answers only for what it breaks', () => {
    const unfinished = parseSemantics({
      metrics: [{ id: 'm', name: 'half', table: 'p-customers' }],
    });
    const { semantics } = placed(unfinished, {
      tables: [keys[0]],
      metrics: [revenue, { ...revenue, name: 'words', column: 'status' }],
    });
    expect(
      newProblems(unfinished, semantics, PORTS).map((one) => one.code),
    ).toEqual(['not_a_number']);
  });
});

describe('the trial of a proposal', () => {
  it('takes what the proposal needs and nothing unfinished beside it', () => {
    const draft = parseSemantics({
      tables: { 'p-customers': { key: ['gone'] } },
      metrics: [
        { id: 'half', name: 'half', table: 'p-customers' },
        {
          id: 'n',
          name: 'orders_count',
          table: 'p-orders',
          calculation: { kind: 'simple', aggregation: 'count_rows' },
        },
      ],
    });
    const proposal = placed(draft, {
      tables: [keys[0]],
      metrics: [
        {
          name: 'average_order',
          label: 'Average order',
          description: 'Per order.',
          table: 'orders',
          formula: 'SUM(net_amount) / NULLIF(AGG(orders_count), 0)',
        },
      ],
    });
    const trial = trialOf(proposal, PORTS);
    expect(Object.keys(trial.tables)).toEqual(['p-orders']);
    expect(trial.metrics.map((metric) => metric.name)).toEqual([
      'orders_count',
      'average_order',
    ]);
  });
});
