import { GlossaryModelService } from './glossary-model.service';
import { GlossaryRelationsService } from './glossary-relations.service';
import { GlossaryService, MCP_ACTOR } from './glossary.service';

type Row = Record<string, any>;

/** The few reads and writes the model needs, over plain arrays. */
function setup(options: { holding?: Row[] } = {}) {
  let n = 0;
  const terms: Row[] = [];
  const properties: Row[] = [];
  const relations: Row[] = [];
  const activity: string[] = [];
  const term = (key: string, more: Row = {}) => {
    const row = {
      id: `t-${key}`,
      key,
      previousKeys: [],
      term: key,
      kind: 'CONCEPT',
      status: 'APPROVED',
      modelKind: null,
      valueBase: null,
      aliases: [],
      codes: [],
      hiddenAliases: [],
      matchKeys: [],
      proposedAliases: [],
      schemeId: null,
      scheme: null,
      origin: 'OPERATOR',
      approvedAt: new Date(),
      approvedBy: 'olga',
      ...more,
    };
    terms.push(row);
    return row;
  };
  const withEnds = (row: Row) => ({
    ...row,
    from: terms.find((t) => t.id === row.fromTermId),
    to: terms.find((t) => t.id === row.toTermId),
  });
  const writeProperties = (objectTermId: string, nested?: Row) => {
    if (nested?.updateMany) {
      for (const row of properties) {
        if (
          row.objectTermId === objectTermId &&
          row.identifies &&
          row.status === 'DRAFT'
        ) {
          Object.assign(row, nested.updateMany.data);
        }
      }
    }
    for (const data of nested?.create ?? []) {
      properties.push({ id: `p-${(n += 1)}`, objectTermId, ...data });
    }
  };
  const matches = (row: Row, where: Row): boolean =>
    where.OR
      ? where.OR.some((one: Row) => matches(row, one))
      : Object.entries(where).every(([key, wanted]) => {
          if (wanted === undefined) return true;
          if (key === 'previousKeys') {
            return row.previousKeys.includes(wanted.has);
          }
          if (wanted && typeof wanted === 'object') {
            if ('not' in wanted) return row[key] !== wanted.not;
            if ('in' in wanted) return wanted.in.includes(row[key]);
            if ('equals' in wanted) {
              return row[key].toLowerCase() === wanted.equals.toLowerCase();
            }
            return true;
          }
          return row[key] === wanted;
        });
  const find = (rows: Row[]) => ({
    findUnique: ({ where }: Row) =>
      Promise.resolve(rows.find((row) => matches(row, where)) ?? null),
    findFirst: ({ where }: Row) =>
      Promise.resolve(rows.find((row) => matches(row, where)) ?? null),
    count: ({ where }: Row) =>
      Promise.resolve(rows.filter((row) => matches(row, where)).length),
  });
  const prisma = {
    glossaryTerm: {
      ...find(terms),
      findMany: ({ where }: Row = {}) =>
        Promise.resolve(terms.filter((row) => matches(row, where ?? {}))),
      create: ({ data }: Row) => {
        const { properties: nested, ...own } = data;
        const row = term(own.key, { id: `t-${own.key}`, ...own });
        writeProperties(row.id, nested);
        return Promise.resolve(row);
      },
      update: ({ where, data }: Row) => {
        const { properties: nested, ...own } = data;
        const at = terms.findIndex((row) => row.id === where.id);
        terms[at] = { ...terms[at], ...own };
        writeProperties(where.id, nested);
        return Promise.resolve(terms[at]);
      },
      delete: ({ where }: Row) => {
        terms.splice(
          terms.findIndex((row) => row.id === where.id),
          1,
        );
        return Promise.resolve({});
      },
    },
    glossaryProperty: {
      ...find(properties),
      findMany: ({ where }: Row = {}) =>
        Promise.resolve(
          properties
            .filter((row) => matches(row, where ?? {}))
            .map((row) => ({
              ...row,
              object: terms.find((t) => t.id === row.objectTermId),
            })),
        ),
      create: ({ data }: Row) => {
        const row = { id: `p-${(n += 1)}`, ...data };
        properties.push(row);
        return Promise.resolve(row);
      },
      update: ({ where, data }: Row) => {
        const row = properties.find((p) => p.id === where.id)!;
        const before = { ...row };
        Object.assign(row, data);
        properties[properties.indexOf(row)] = { ...before, ...data };
        return Promise.resolve({ ...before, ...data });
      },
      delete: ({ where }: Row) => {
        properties.splice(
          properties.findIndex((p) => p.id === where.id),
          1,
        );
        return Promise.resolve({});
      },
    },
    glossaryRelation: {
      findUnique: find(relations).findUnique,
      findMany: ({ where }: Row) =>
        Promise.resolve(
          relations
            .filter(
              (row) =>
                (!where.type || row.type === where.type) &&
                (!where.OR || matches(row, { OR: where.OR })),
            )
            .map(withEnds),
        ),
      delete: ({ where }: Row) => {
        relations.splice(
          relations.findIndex((row) => row.id === where.id),
          1,
        );
        return Promise.resolve({});
      },
    },
    glossaryActivity: {
      create: ({ data }: Row) => {
        activity.push(data.type as string);
        return Promise.resolve({});
      },
    },
    glossaryReference: { createMany: () => Promise.resolve({}) },
    dataProductGlossaryTerm: { count: () => Promise.resolve(0) },
    $queryRaw: () => Promise.resolve(options.holding ?? []),
    $transaction: (run: (tx: unknown) => unknown) => run(prisma),
  };
  const glossary = new GlossaryService(
    prisma as never,
    { enqueue: () => undefined } as never,
    {} as never,
    {} as never,
  );
  const relationsService = new GlossaryRelationsService(prisma as never);
  const model = new GlossaryModelService(
    prisma as never,
    glossary,
    relationsService,
  );
  const relate = (from: string, to: string, more: Row = {}) => {
    const row = {
      id: `r-${(n += 1)}`,
      fromTermId: `t-${from}`,
      toTermId: `t-${to}`,
      type: 'BROADER',
      label: '',
      status: 'APPROVED',
      ...more,
    };
    relations.push(row);
    return row;
  };
  const save = (input: Row) =>
    glossary.upsert({ origin: 'OPERATOR', author: 'olga', ...input } as never);
  const number = { label: 'Number', baseType: 'INTEGER', identifies: true };
  return {
    terms,
    properties,
    relations,
    activity,
    term,
    relate,
    save,
    glossary,
    model,
    relationsService,
    number,
  };
}

const PERSON = { origin: 'OPERATOR', actor: 'olga' } as const;

describe('a business object', () => {
  it('keeps a property that a Data Product has a column for (B6)', async () => {
    const h = setup({
      holding: [
        { name: 'Orders', published: true },
        { name: 'Secret plan', published: false },
      ],
    });
    h.term('customer', { modelKind: 'OBJECT', status: 'DRAFT' });
    const region = { label: 'Region', baseType: 'TEXT' };
    const { id } = await h.model.create('customer', {
      ...region,
      ...PERSON,
      status: 'DRAFT',
    } as never);
    // A proposal nobody uses yet may go.
    await h.model.remove('customer', id, 'olga');
    h.term('order', { modelKind: 'OBJECT' });
    const kept = await h.model.create('order', {
      ...region,
      ...PERSON,
    } as never);
    const refusal = h.model.remove('order', kept.id, 'olga');
    await expect(refusal).rejects.toThrow(
      'Data Products have a column for "Region": "Orders" and 1 not published yet.',
    );
  });

  it('is written with what identifies it, in one step', async () => {
    const h = setup();
    const saved = await h.save({
      term: 'Customer',
      modelKind: 'OBJECT',
      properties: [h.number, { label: 'Name', baseType: 'TEXT' }],
    });
    expect(saved).toMatchObject({ status: 'APPROVED', modelKind: 'OBJECT' });
    const { identified, properties } = await h.model.properties('customer');
    expect(identified).toBe(true);
    expect(properties).toMatchObject([
      { name: 'number', required: true, readsAs: 'Customer has Number' },
      { name: 'name', required: false, from: null },
    ]);
  });

  it('is not approved by an agent that saves it over MCP (R7)', async () => {
    const h = setup();
    const proposed = await h.save({
      term: 'Customer',
      modelKind: 'OBJECT',
      properties: [h.number],
      origin: 'AGENT',
      author: MCP_ACTOR,
    });
    expect(proposed.status).toBe('DRAFT');
    const again = { term: 'Customer', definition: 'Somebody who buys.' };
    expect((await h.save({ ...again, author: MCP_ACTOR })).status).toBe(
      'DRAFT',
    );
    // An ordinary word is, as ever; and a person approves the object.
    expect((await h.save({ term: 'Margin', author: MCP_ACTOR })).status).toBe(
      'APPROVED',
    );
    expect((await h.save(again)).status).toBe('APPROVED');
  });

  it('a person approved is never changed by an agent (R7)', async () => {
    const h = setup();
    const customer = h.term('customer', { modelKind: 'OBJECT' });
    h.term('party', { modelKind: 'OBJECT' });
    const amount = h.term('amount', { modelKind: 'VALUE' });
    const refused = 'only a person changes it';
    for (const term of ['customer', 'amount']) {
      await expect(
        h.save({ term, definition: 'Rewritten.', author: MCP_ACTOR }),
      ).rejects.toThrow(refused);
      await expect(h.glossary.deprecate(term, null, MCP_ACTOR)).rejects.toThrow(
        refused,
      );
      await expect(h.glossary.remove(term, MCP_ACTOR)).rejects.toThrow(refused);
    }
    expect(h.terms).toContain(customer);
    expect(h.terms).toContain(amount);

    const broader = h.relate('customer', 'party');
    await expect(
      h.relationsService.remove(broader.id, MCP_ACTOR),
    ).rejects.toThrow('A person decides which business object');
    await expect(
      h.relationsService.unapprove(broader.id, MCP_ACTOR),
    ).rejects.toThrow('A person decides which business object');
    expect(h.relations).toHaveLength(1);
    // A proposal of its own may go again; and a person may do all of it.
    const draft = h.relate('party', 'amount', { status: 'DRAFT' });
    await expect(
      h.relationsService.approve(draft.id, MCP_ACTOR),
    ).rejects.toThrow('A person decides which business object');
    await h.relationsService.remove(draft.id, MCP_ACTOR);
    await h.relationsService.remove(broader.id, 'olga');
    expect(h.relations).toHaveLength(0);
  });

  it('without that is a draft, and cannot be approved (B1)', async () => {
    const h = setup();
    const saved = await h.save({ term: 'Customer', modelKind: 'OBJECT' });
    expect(saved.status).toBe('DRAFT');
    await expect(h.glossary.approve('customer', 'olga')).rejects.toMatchObject({
      response: { code: 'OBJECT_NOT_IDENTIFIED' },
    });
    await expect(
      h.save({ term: 'Order', modelKind: 'OBJECT', status: 'APPROVED' }),
    ).rejects.toThrow('needs a property that identifies it');
  });

  it('is approved together with its proposed identity, and nothing else', async () => {
    const h = setup();
    h.term('customer', { modelKind: 'OBJECT', status: 'DRAFT' });
    const agent = { origin: 'AGENT', actor: 'agent' } as const;
    await h.model.create('customer', { ...h.number, ...agent } as never);
    await h.model.create('customer', {
      label: 'Region',
      baseType: 'TEXT',
      ...agent,
    });
    await h.glossary.approve('customer', 'olga');
    expect(h.properties.map((p) => [p.name, p.status, p.approvedBy])).toEqual([
      ['number', 'APPROVED', 'olga'],
      ['region', 'DRAFT', undefined],
    ]);
  });

  it('can be made from an approved word only with an identity', async () => {
    const h = setup();
    const word = h.term('customer');
    const edit = { id: word.id, term: 'Customer', modelKind: 'OBJECT' };
    await expect(h.save(edit)).rejects.toThrow('identifies it');
    expect(h.terms[0].modelKind).toBeNull();
    await h.save({ ...edit, properties: [h.number] });
    expect(h.terms[0]).toMatchObject({
      modelKind: 'OBJECT',
      status: 'APPROVED',
    });
  });

  it('keeps the last property that identifies it', async () => {
    const h = setup();
    await h.save({
      term: 'Customer',
      modelKind: 'OBJECT',
      properties: [h.number],
    });
    const [{ id }] = h.properties;
    await expect(
      h.model.update('customer', id, { identifies: false }, 'olga'),
    ).rejects.toThrow('all that identifies');
    await expect(h.model.remove('customer', id, 'olga')).rejects.toThrow(
      'all that identifies',
    );
    await h.model.create('customer', {
      label: 'Tax number',
      baseType: 'TEXT',
      identifies: true,
      ...PERSON,
    });
    await h.model.remove('customer', id, 'olga');
    expect(h.properties.map((p) => p.name)).toEqual(['tax_number']);
  });

  it('does not go back to a word while something counts on it (B6)', async () => {
    const h = setup({
      holding: [
        { name: 'Orders', published: true },
        { name: 'Secret plans', published: false },
      ],
    });
    const { id } = h.term('customer', { modelKind: 'OBJECT' });
    const back = h.save({ id, term: 'Customer', modelKind: null });
    await expect(back).rejects.toThrow(
      '"Orders" and 1 not published yet. Change that there first.',
    );
    await expect(h.glossary.remove('customer')).rejects.toThrow('"Orders"');
  });

  it('gives its name to nobody twice', async () => {
    const h = setup();
    h.term('party', { modelKind: 'OBJECT' });
    h.term('customer', { modelKind: 'OBJECT' });
    h.relate('customer', 'party');
    const add = (to: string, label: string, name?: string) =>
      h.model.create(to, { label, name, baseType: 'TEXT', ...PERSON });
    await add('party', 'Region');
    await expect(add('customer', 'Area', 'REGION')).rejects.toThrow(
      'already has "REGION" from "party"',
    );
    // Without a wish the server finds a free one.
    expect((await add('customer', 'Region')).name).toBe('region_2');
    const { properties } = await h.model.properties('customer');
    expect(properties.map((p) => [p.name, p.from?.key])).toEqual([
      ['region_2', undefined],
      ['region', 'party'],
    ]);
  });
});

describe('kinds and relations (B2, B3)', () => {
  it('a value type needs a plain type, its own or from above', async () => {
    const h = setup();
    await expect(h.save({ term: 'Code', modelKind: 'VALUE' })).rejects.toThrow(
      'needs a plain type',
    );
    await h.save({ term: 'Code', modelKind: 'VALUE', valueBase: 'TEXT' });
    const { id } = h.term('postcode', {
      modelKind: 'VALUE',
      valueBase: 'TEXT',
    });
    h.relate('postcode', 'code');
    await h.save({
      id,
      term: 'Postcode',
      modelKind: 'VALUE',
      valueBase: null,
    });
    expect((await h.model.properties('postcode')).baseType).toBe('TEXT');
  });

  it('a change of kind names the relations it would break', async () => {
    const h = setup();
    const { id } = h.term('customer');
    h.term('party');
    h.relate('customer', 'party');
    await expect(
      h.save({
        id,
        term: 'Customer',
        modelKind: 'OBJECT',
        properties: [h.number],
      }),
    ).rejects.toThrow('narrower or broader than "party"');
  });

  it('a term that properties hold stays what it is', async () => {
    const h = setup();
    const { id } = h.term('region', { modelKind: 'VALUE', valueBase: 'TEXT' });
    h.term('customer', { modelKind: 'OBJECT' });
    await h.model.create('customer', {
      label: 'Region',
      valueTerm: 'region',
      reading: '{object} belongs to {value}',
      ...PERSON,
    });
    await expect(h.glossary.remove('region')).rejects.toThrow(
      'customer › Region',
    );
    await expect(
      h.save({ id, term: 'Region', modelKind: null }),
    ).rejects.toThrow('customer › Region');
    expect((await h.model.properties('region')).usedBy).toMatchObject([
      { readsAs: 'customer belongs to region', from: { key: 'customer' } },
    ]);
  });
});

describe('a proposal', () => {
  it('makes a word an object with the first thing that identifies it', async () => {
    const h = setup();
    h.term('customer');
    const propose = (input: Row) =>
      h.model.create('customer', {
        ...input,
        origin: 'AGENT',
        actor: 'agent',
      } as never);
    const region = await propose({ label: 'Region', baseType: 'TEXT' });
    const number = await propose(h.number);
    expect(h.terms[0].modelKind).toBeNull();
    await expect(h.model.approve(region.id, 'olga')).rejects.toThrow(
      'Accept the property that identifies it first',
    );
    await h.model.approve(number.id, 'olga');
    await h.model.approve(region.id, 'olga');
    expect(h.terms[0].modelKind).toBe('OBJECT');
    expect(h.properties.every((p) => p.status === 'APPROVED')).toBe(true);
    expect(h.activity).toEqual([
      'PROPERTY_ADDED',
      'PROPERTY_ADDED',
      'TERM_UPDATED',
      'PROPERTY_APPROVED',
      'PROPERTY_APPROVED',
    ]);
  });

  it('is refused by people on a word: they choose the kind themselves', async () => {
    const h = setup();
    h.term('customer');
    await expect(
      h.model.create('customer', { ...h.number, ...PERSON } as never),
    ).rejects.toThrow('is a word');
  });
});

describe('an own verb', () => {
  it('becomes a property that reads the same', async () => {
    const h = setup();
    h.term('order-line', { modelKind: 'OBJECT' });
    h.term('customer', { modelKind: 'OBJECT' });
    const { id } = h.relate('order-line', 'customer', {
      type: 'CUSTOM',
      label: 'is ordered by',
    });
    const made = await h.model.create('order-line', {
      label: 'Ordered by',
      relationId: id,
      ...PERSON,
    });
    expect(made).toMatchObject({
      name: 'ordered_by',
      readsAs: 'order-line is ordered by customer',
      valueTerm: { key: 'customer' },
    });
    expect(h.relations).toEqual([]);
  });
});
