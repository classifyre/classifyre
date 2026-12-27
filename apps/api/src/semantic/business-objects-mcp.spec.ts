import { ConflictException } from '@nestjs/common';
import {
  type BusinessObjectDeps,
  getBusinessObjects,
  proposeBusinessObject,
} from './business-objects-mcp';

const ref = (key: string, term: string, modelKind = 'OBJECT') => ({
  id: `id-${key}`,
  key,
  term,
  modelKind,
  status: 'APPROVED',
  scheme: null,
});
const property = (name: string, more = {}) => ({
  id: name,
  name,
  label: name,
  description: null,
  valueTerm: null,
  baseType: 'TEXT',
  readsAs: `… has ${name}`,
  multiplicity: 'ONE',
  identifies: false,
  required: false,
  status: 'APPROVED',
  from: null,
  ...more,
});
const objects = [
  {
    ...ref('customer', 'Customer'),
    definition: 'Somebody who buys.',
    broader: [],
    properties: [property('customer_number', { identifies: true })],
  },
  {
    ...ref('order', 'Order'),
    definition: null,
    broader: [],
    properties: [
      property('customer', { valueTerm: ref('customer', 'Customer') }),
      property('channel', { status: 'DRAFT' }),
    ],
  },
];

function deps(more: Partial<BusinessObjectDeps> = {}) {
  const create = jest.fn().mockResolvedValue({});
  const upsert = jest
    .fn()
    .mockResolvedValue({ key: 'invoice', term: 'Invoice' });
  return {
    create,
    upsert,
    deps: {
      glossary: { upsert },
      model: {
        model: () => Promise.resolve({ total: 2, objects, valueTypes: [] }),
        create,
      },
      heldObjects: () =>
        Promise.resolve([
          {
            product: { id: 'p', slug: 'orders', name: 'Orders' },
            table: {
              id: 't',
              name: 'customers',
              sqlName: 'products.orders.customers',
            },
            termKey: 'customer',
            term: 'Customer',
            properties: [{ name: 'customer_number', column: 'customer_id' }],
          },
        ]),
      ...more,
    } as unknown as BusinessObjectDeps,
  };
}

describe('business objects for agents', () => {
  it('tells what they are, how they link and where they are', async () => {
    const all = await getBusinessObjects(deps().deps, {});
    expect(all.total).toBe(2);
    expect(all.businessObjects[0]).toMatchObject({
      key: 'customer',
      tables: [
        {
          dataProduct: 'orders',
          table: 'products.orders.customers',
          columns: { customer_number: 'customer_id' },
        },
      ],
    });
    expect(all.businessObjects[1].properties).toEqual([
      expect.objectContaining({ valueTerm: 'customer', isObject: true }),
      expect.objectContaining({ baseType: 'TEXT', status: 'DRAFT' }),
    ]);
  });

  it('finds one by key or name, or by words', async () => {
    const found = async (args: object) =>
      (await getBusinessObjects(deps().deps, args)).businessObjects.map(
        ({ key }) => key,
      );
    expect(await found({ term: 'Customer' })).toEqual(['customer']);
    expect(await found({ query: 'who buys' })).toEqual(['customer']);
    expect(await found({ query: 'channel' })).toEqual(['order']);
    expect(await getBusinessObjects(deps().deps, { limit: 1 })).toMatchObject({
      total: 2,
      note: expect.stringContaining('1 of 2') as string,
    });
  });

  it('proposes a new object as one draft', async () => {
    const { deps: given, upsert, create } = deps();
    const answer = await proposeBusinessObject(
      given,
      {
        term: 'Invoice',
        properties: [{ label: 'Total', baseType: 'DECIMAL' }],
      },
      'mcp',
    );
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ origin: 'AGENT', modelKind: 'OBJECT' }),
    );
    expect(create).not.toHaveBeenCalled();
    expect(answer).toMatchObject({
      proposed: ['Total'],
      missing: expect.stringContaining('approved') as string,
    });
  });

  it('proposes properties for one that is there, and leaves the rest', async () => {
    const { deps: given, upsert, create } = deps();
    create.mockRejectedValueOnce(new ConflictException('is there already'));
    const answer = await proposeBusinessObject(
      given,
      {
        term: 'customer',
        definition: 'Other words',
        properties: [
          { label: 'Number' },
          { label: 'Segment', baseType: 'TEXT' },
        ],
      },
      'mcp',
    );
    expect(upsert).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith(
      'customer',
      expect.objectContaining({ origin: 'AGENT', label: 'Segment' }),
    );
    expect(answer).toMatchObject({
      proposed: ['Segment'],
      refused: [{ label: 'Number', why: 'is there already' }],
    });
  });

  it('is an error when nothing could be proposed', async () => {
    const { deps: given, create } = deps();
    create.mockRejectedValue(new ConflictException('is there already'));
    await expect(
      proposeBusinessObject(
        given,
        { term: 'Customer', properties: [{ label: 'Number' }] },
        'mcp',
      ),
    ).rejects.toThrow('is there already');
  });
});
