import type { BusinessObject } from '../glossary/glossary-model.service';
import {
  glossaryWords,
  holdsProblems,
  linksFromHolds,
  suggestHolds,
} from './product-objects';
import {
  EMPTY_SEMANTICS,
  type ProductSemantics,
  type SemanticPort,
} from './product-semantics';

type Property = BusinessObject['properties'][number];

const term = (key: string, over: object = {}) =>
  ({
    id: `t-${key}`,
    key,
    term: key[0].toUpperCase() + key.slice(1).replace(/-/g, ' '),
    aliases: [],
    modelKind: 'OBJECT',
    status: 'APPROVED',
    definition: null,
    ...over,
  }) as unknown as BusinessObject['term'];

const property = (id: string, over: Partial<Property> = {}): Property =>
  ({
    id,
    name: id.split('.').at(-1),
    label: id.split('.').at(-1),
    description: null,
    valueTermId: null,
    value: null,
    baseType: 'TEXT',
    base: 'TEXT',
    identifies: false,
    ...over,
  }) as unknown as Property;

const customerNumber = term('customer-number', {
  modelKind: 'VALUE',
  definition: 'The number every system uses.',
});
const customer: BusinessObject = {
  term: term('customer'),
  properties: [
    property('customer.number', {
      label: 'Number',
      identifies: true,
      valueTermId: customerNumber.id,
      value: customerNumber,
    }),
    property('customer.region', { label: 'Region' }),
  ],
};
const orderLine: BusinessObject = {
  term: term('order-line'),
  properties: [
    property('line.number', { label: 'Number', identifies: true }),
    property('line.ordered_by', {
      label: 'Ordered by',
      valueTermId: customer.term.id,
      value: customer.term,
    }),
  ],
};
const objects = new Map([
  ['customer', customer],
  ['client', customer],
  ['order-line', orderLine],
]);

const port = (portName: string, columns: string[]): SemanticPort => ({
  id: `p-${portName}`,
  portName,
  displayName: portName,
  columns: columns.map((name) => ({ name, type: 'VARCHAR' })),
});
const customers = port('customers', ['customer_id', 'region', 'name']);
const lines = port('order_lines', ['order_line_id', 'customer_id', 'net']);

const holding = (
  portId: string,
  termKey: string,
  properties: Record<string, string>,
): ProductSemantics => ({
  ...EMPTY_SEMANTICS,
  tables: {
    [portId]: {
      key: [],
      keyChecked: null,
      timeColumn: null,
      columns: {},
      holds: { termKey, properties },
    },
  },
});

describe('what a table is said to hold', () => {
  it('is fine with a column for everything that identifies it', () => {
    const semantics = holding(customers.id, 'customer', {
      'customer.number': 'customer_id',
      'gone.property': 'whatever',
    });
    expect(holdsProblems(semantics, [customers], objects)).toEqual([]);
  });

  it('keeps resolving after the term got another key', () => {
    const semantics = holding(customers.id, 'client', {
      'customer.number': 'customer_id',
    });
    expect(holdsProblems(semantics, [customers], objects)).toEqual([]);
  });

  it.each([
    ['churn', {}, 'object_unknown'],
    ['customer', { 'customer.region': 'region' }, 'object_column_missing'],
    ['customer', { 'customer.number': 'kundennr' }, 'object_column_gone'],
  ])('%s with %j is %s', (key, properties, code) => {
    expect(
      holdsProblems(
        holding(customers.id, key, properties),
        [customers],
        objects,
      ),
    ).toEqual([expect.objectContaining({ code, portId: customers.id })]);
  });
});

describe('words from the glossary', () => {
  it('name the columns, with the meaning of the value type', () => {
    expect(
      glossaryWords(
        {
          termKey: 'customer',
          properties: { 'customer.number': 'Customer_ID' },
        },
        objects,
      ),
    ).toEqual(
      new Map([
        [
          'customer_id',
          { label: 'Number', description: 'The number every system uses.' },
        ],
      ]),
    );
    expect(glossaryWords(null, objects).size).toBe(0);
  });
});

describe('suggestions', () => {
  const keys = new Map([
    [customers.id, ['customer_id']],
    [lines.id, ['order_line_id']],
  ]);
  const terms = new Map([
    [customers.id, new Map([['customer_id', customerNumber.id]])],
    [lines.id, new Map([['customer_id', customerNumber.id]])],
  ]);

  it('come from the terms of the columns, and never call an order line a customer', () => {
    expect(suggestHolds([customers, lines], keys, terms, objects)).toEqual([
      {
        table: customers.id,
        termKey: 'customer',
        term: 'Customer',
        properties: {
          'customer.number': 'customer_id',
          'customer.region': 'region',
        },
      },
      {
        table: lines.id,
        termKey: 'order-line',
        term: 'Order line',
        properties: {
          'line.number': 'order_line_id',
          'line.ordered_by': 'customer_id',
        },
      },
    ]);
  });

  it('find a table with a foreign name by its terms alone', () => {
    const parties = port('party_master', ['id', 'region']);
    expect(
      suggestHolds(
        [parties],
        new Map([[parties.id, ['id']]]),
        new Map([[parties.id, new Map([['id', customerNumber.id]])]]),
        objects,
      ),
    ).toEqual([
      expect.objectContaining({
        termKey: 'customer',
        properties: { 'customer.number': 'id', 'customer.region': 'region' },
      }),
    ]);
  });

  it('know a column by the name it has where it is the key', () => {
    const [, found] = suggestHolds(
      [customers, lines],
      keys,
      new Map(),
      objects,
    );
    expect(found.properties).toEqual({
      'line.number': 'order_line_id',
      'line.ordered_by': 'customer_id',
    });
    const twice: BusinessObject = {
      ...orderLine,
      properties: [
        ...orderLine.properties,
        { ...orderLine.properties[1], id: 'line.delivered_to', name: 'to' },
      ],
    };
    expect(
      suggestHolds(
        [customers, lines],
        keys,
        new Map(),
        new Map([...objects, ['order-line', twice]]),
      )[1].properties,
    ).toEqual({ 'line.number': 'order_line_id' });
  });

  it('are none without a column that identifies it', () => {
    expect(
      suggestHolds(
        [port('customers', ['region'])],
        new Map(),
        new Map(),
        objects,
      ),
    ).toEqual([]);
    expect(
      suggestHolds(
        [port('things', ['id'])],
        new Map([['p-things', ['id']]]),
        new Map(),
        objects,
      ),
    ).toEqual([]);
  });

  it('leave a property open when two columns fit equally well', () => {
    const doubled = port('customers', ['customer_id', 'region', 'a', 'b']);
    const regionTerm = term('region', { modelKind: 'VALUE' });
    const withRegion: BusinessObject = {
      ...customer,
      properties: [
        customer.properties[0],
        property('customer.area', {
          valueTermId: regionTerm.id,
          value: regionTerm,
        }),
      ],
    };
    const [found] = suggestHolds(
      [doubled],
      new Map([[doubled.id, ['customer_id']]]),
      new Map([
        [
          doubled.id,
          new Map([
            ['a', regionTerm.id],
            ['b', regionTerm.id],
          ]),
        ],
      ]),
      new Map([['customer', withRegion]]),
    );
    expect(found.properties).toEqual({ 'customer.number': 'customer_id' });
  });

  it('bring the link between the tables with them', () => {
    expect(
      linksFromHolds(
        suggestHolds([customers, lines], keys, terms, objects),
        objects,
      ),
    ).toEqual([
      {
        from: lines.id,
        to: customers.id,
        fromColumns: ['customer_id'],
        toColumns: ['customer_id'],
      },
    ]);
  });
});
