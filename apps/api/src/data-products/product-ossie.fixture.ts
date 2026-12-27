import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { GlossaryProperty } from '@prisma/client';
import { parse } from 'yaml';
import type { BusinessObject } from '../glossary/glossary-model.service';
import type { StoredModel, StoredTerm } from '../glossary/glossary-model.store';
import type { OssieProduct } from './product-ossie';
import { parseSemantics } from './product-semantics';

/** The Orders Data Product of `docs/prd/semantic_layer/examples`. */
export const example = (name: string): unknown =>
  parse(
    readFileSync(
      path.resolve(
        __dirname,
        '../../../../docs/prd/semantic_layer/examples',
        name,
      ),
      'utf8',
    ),
  );

export const term = (
  key: string,
  label: string,
  more: Partial<StoredTerm> = {},
): StoredTerm => ({
  id: key,
  key,
  previousKeys: [],
  term: label,
  kind: 'CONCEPT',
  modelKind: 'VALUE',
  valueBase: null,
  status: 'APPROVED',
  definition: null,
  aliases: [],
  origin: 'OPERATOR',
  sourceIri: null,
  modelExtras: null,
  schemeId: 'commerce',
  scheme: { id: 'commerce', key: 'commerce', name: 'Commerce', color: null },
  ...more,
});

export const property = (
  objectTermId: string,
  name: string,
  more: Partial<GlossaryProperty> = {},
): GlossaryProperty => ({
  id: `${objectTermId}.${name}`,
  objectTermId,
  name,
  label: name[0].toUpperCase() + name.slice(1).replace(/_/g, ' '),
  description: null,
  valueTermId: null,
  baseType: null,
  reading: null,
  multiplicity: 'ONE',
  identifies: false,
  required: false,
  status: 'APPROVED',
  origin: 'OPERATOR',
  approvedBy: null,
  approvedAt: null,
  createdBy: null,
  sourceIri: null,
  extras: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...more,
});

export const modelOf = (
  terms: StoredTerm[],
  properties: GlossaryProperty[],
  broader: Record<string, string[]> = {},
): StoredModel => ({
  terms: new Map(terms.map((t) => [t.id, t])),
  broader: new Map(Object.entries(broader)),
  properties: new Map(
    terms.map((t) => [t.id, properties.filter((p) => p.objectTermId === t.id)]),
  ),
});

const number = { identifies: true, multiplicity: 'ONE_UNIQUE' } as const;

export const COMMERCE = modelOf(
  [
    term('customer', 'Customer', {
      modelKind: 'OBJECT',
      definition: 'A person or company that has ordered at least once.',
    }),
    term('customer-number', 'Customer number', {
      valueBase: 'INTEGER',
      definition: 'The number that identifies a customer in every system.',
    }),
    term('net-amount', 'Net amount', {
      valueBase: 'DECIMAL',
      definition: 'An amount in euros without value added tax.',
    }),
    term('order-line', 'Order line', {
      modelKind: 'OBJECT',
      definition: 'One article on one order.',
    }),
    term('order-line-number', 'Order line number', { valueBase: 'INTEGER' }),
    term('region', 'Region', {
      valueBase: 'TEXT',
      definition: 'The sales region a customer belongs to.',
    }),
  ],
  [
    property('customer', 'number', {
      ...number,
      valueTermId: 'customer-number',
    }),
    property('customer', 'region', {
      valueTermId: 'region',
      reading: '{object} belongs to {value}',
    }),
    property('order-line', 'number', {
      ...number,
      valueTermId: 'order-line-number',
    }),
    property('order-line', 'net_amount', { valueTermId: 'net-amount' }),
    property('order-line', 'ordered_by', {
      valueTermId: 'customer',
      reading: '{object} is ordered by {value}',
    }),
  ],
);

/** What `GlossaryModelService.objects()` makes of a model without broader ones. */
export const objectsOf = (model: StoredModel): Map<string, BusinessObject> =>
  new Map(
    [...model.terms.values()]
      .filter((t) => t.modelKind === 'OBJECT')
      .map((t) => [
        t.key,
        {
          term: t,
          properties: (model.properties.get(t.id) ?? []).map((p) => {
            const value = p.valueTermId
              ? (model.terms.get(p.valueTermId) ?? null)
              : null;
            return { ...p, value, base: value?.valueBase ?? p.baseType };
          }),
        },
      ]),
  );

const metric = (
  name: string,
  label: string,
  table: string | null,
  more: object,
) => ({ id: name, name, label, table, format: 'number', ...more });

export const ORDERS: OssieProduct = {
  slug: 'orders',
  description: 'Order lines, returns and customers of the Orders Data Product.',
  version: '1.2.0',
  guidance: { instructions: 'Amounts are net, in euros.' },
  objects: objectsOf(COMMERCE),
  termKeys: new Map([['t-revenue', 'net-revenue']]),
  sees: () => true,
  semantics: parseSemantics({
    tables: {
      lines: {
        key: ['order_line_id'],
        timeColumn: 'order_date',
        columns: { order_date: { label: 'Order date' } },
        holds: {
          termKey: 'order-line',
          properties: {
            'order-line.number': 'order_line_id',
            'order-line.net_amount': 'net_amount',
            'order-line.ordered_by': 'customer_id',
          },
        },
      },
      returns: { key: ['return_id'] },
      customers: {
        key: ['customer_id'],
        holds: {
          termKey: 'customer',
          properties: {
            'customer.number': 'customer_id',
            'customer.region': 'region',
          },
        },
      },
    },
    links: [
      ['lines', 'customers'],
      ['returns', 'customers'],
    ].map(([from, to]) => ({
      id: `${from}-${to}`,
      from,
      to,
      fromColumns: ['customer_id'],
      toColumns: ['customer_id'],
      cardinality: 'many_to_one',
    })),
    metrics: [
      metric('net_revenue', 'Net revenue', 'lines', {
        description: 'Net amount of all order lines, before returns.',
        calculation: {
          kind: 'simple',
          aggregation: 'sum',
          column: 'net_amount',
        },
        sql: 'SUM(net_amount)',
        uses: [{ port: 'lines', column: 'net_amount', as: 'amount' }],
        unit: 'EUR',
        betterWhen: 'higher',
        termId: 't-revenue',
      }),
      metric('returned_amount', 'Returned amount', 'returns', {
        calculation: { kind: 'simple', aggregation: 'sum', column: 'amount' },
        sql: 'SUM(amount)',
        uses: [{ port: 'returns', column: 'amount', as: 'amount' }],
        betterWhen: 'lower',
      }),
      metric('return_rate', 'Return rate', null, {
        description: 'Returned amount as a share of net revenue.',
        calculation: { kind: 'formula', sql: 'x' },
        sql: 'AGG(returns.returned_amount) / NULLIF(AGG(order_lines.net_revenue), 0)',
        uses: [
          { port: 'returns', column: 'amount', as: 'amount' },
          { port: 'lines', column: 'net_amount', as: 'amount' },
        ],
        betterWhen: 'lower',
        format: 'percent',
        decimals: 1,
      }),
    ],
  }),
  ports: (
    [
      [
        'lines',
        'order_lines',
        'One row per order line.',
        {
          order_line_id: 'BIGINT',
          customer_id: 'BIGINT',
          order_date: 'DATE',
          net_amount: 'DECIMAL(12,2)',
        },
      ],
      [
        'returns',
        'returns',
        'One row per returned order line.',
        { return_id: 'BIGINT', customer_id: 'BIGINT', amount: 'DECIMAL(12,2)' },
      ],
      [
        'customers',
        'customers',
        'One row per customer.',
        { customer_id: 'BIGINT', region: 'VARCHAR' },
      ],
    ] as const
  ).map(([id, portName, description, columns]) => ({
    id,
    portName,
    displayName: portName,
    description,
    guidance: {},
    sqlName: ['products', 'orders', portName],
    columns: Object.entries(columns).map(([name, type]) => ({ name, type })),
  })),
};
