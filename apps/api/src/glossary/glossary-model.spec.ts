import {
  baseTypeOf,
  broaderOf,
  broaderProblem,
  inheritedProperties,
  isIdentified,
  propertyNameFor,
  propertyProblem,
  readsAs,
  type Model,
  type ModelProperty,
  type ModelTerm,
} from './glossary-model';

const term = (id: string, over: Partial<ModelTerm> = {}): ModelTerm => ({
  id,
  key: id,
  term: id,
  modelKind: 'OBJECT',
  valueBase: null,
  status: 'APPROVED',
  ...over,
});
const property = (
  objectTermId: string,
  name: string,
  over: Partial<ModelProperty> = {},
): ModelProperty => ({
  id: `${objectTermId}.${name}`,
  objectTermId,
  name,
  label: name,
  valueTermId: null,
  baseType: 'TEXT',
  reading: null,
  multiplicity: 'ONE',
  identifies: false,
  status: 'APPROVED',
  ...over,
});
const model = (
  terms: ModelTerm[],
  properties: ModelProperty[] = [],
  broader: Record<string, string[]> = {},
): Model => ({
  terms: new Map(terms.map((t) => [t.id, t])),
  broader: new Map(Object.entries(broader)),
  properties: new Map(
    terms.map((t) => [t.id, properties.filter((p) => p.objectTermId === t.id)]),
  ),
});

describe('what identifies an object (B1)', () => {
  const customer = term('customer');

  it('is an approved property that says so', () => {
    expect(isIdentified(model([customer]), 'customer')).toBe(false);
    expect(
      isIdentified(
        model([customer], [property('customer', 'region')]),
        'customer',
      ),
    ).toBe(false);
    expect(
      isIdentified(
        model(
          [customer],
          [property('customer', 'number', { identifies: true })],
        ),
        'customer',
      ),
    ).toBe(true);
  });

  it('counts a proposal only when it is approved together with its object', () => {
    const proposed = model(
      [customer],
      [property('customer', 'number', { identifies: true, status: 'DRAFT' })],
    );
    expect(isIdentified(proposed, 'customer')).toBe(false);
    expect(isIdentified(proposed, 'customer', { drafts: true })).toBe(true);
  });

  it('is inherited from a broader object, not from a proposal there', () => {
    const above = (status: 'APPROVED' | 'DRAFT') =>
      model(
        [customer, term('key-account')],
        [property('customer', 'number', { identifies: true, status })],
        { 'key-account': ['customer'] },
      );
    expect(isIdentified(above('APPROVED'), 'key-account')).toBe(true);
    expect(isIdentified(above('DRAFT'), 'key-account', { drafts: true })).toBe(
      false,
    );
  });
});

describe('the plain type of a value type (B2)', () => {
  it('is its own, or that of the nearest broader one', () => {
    const values = model(
      [
        term('number', { modelKind: 'VALUE', valueBase: 'INTEGER' }),
        term('customer-number', { modelKind: 'VALUE' }),
        term('code', { modelKind: 'VALUE' }),
      ],
      [],
      { 'customer-number': ['number'] },
    );
    expect(baseTypeOf(values, 'number')).toBe('INTEGER');
    expect(baseTypeOf(values, 'customer-number')).toBe('INTEGER');
    expect(baseTypeOf(values, 'code')).toBeNull();
  });
});

describe('narrower and broader (B3)', () => {
  it('keeps objects below objects and value types below value types', () => {
    const word = { term: 'Party', modelKind: null };
    const object = { term: 'Customer', modelKind: 'OBJECT' as const };
    const value = { term: 'Region', modelKind: 'VALUE' as const };
    expect(broaderProblem(object, object)).toBeNull();
    expect(broaderProblem(value, value)).toBeNull();
    expect(broaderProblem(word, object)).toBeNull();
    expect(broaderProblem(word, word)).toBeNull();
    expect(broaderProblem(object, word)).toContain('"Party" is a word');
    expect(broaderProblem(object, value)).toContain('business object');
    expect(broaderProblem(value, object)).toContain('value type');
  });
});

describe('inheritance', () => {
  const terms = ['party', 'customer', 'key-account'].map((id) => term(id));
  const broader = { 'key-account': ['customer'], customer: ['party'] };

  it('takes the nearest property of a name, and never its own again', () => {
    const found = inheritedProperties(
      model(
        terms,
        [
          property('party', 'name'),
          property('party', 'region'),
          property('customer', 'Region'),
          property('customer', 'draft', { status: 'DRAFT' }),
          property('key-account', 'name'),
        ],
        broader,
      ),
      'key-account',
    );
    expect(found.map(({ property: p }) => p.id)).toEqual(['customer.Region']);
    expect(found[0].from.key).toBe('customer');
  });

  it('ends in a circle, and with two ways to the same object', () => {
    expect(
      broaderOf(model(terms, [], { ...broader, party: ['customer'] }), 'party'),
    ).toEqual(['customer']);
    expect(
      broaderOf(
        model(terms, [], {
          'key-account': ['customer', 'party'],
          customer: ['party'],
        }),
        'key-account',
      ),
    ).toEqual(['customer', 'party']);
  });
});

describe('a property', () => {
  const ok = property('customer', 'region');

  it('holds a term or a plain type, never both or neither', () => {
    expect(propertyProblem(ok, null)).toBeNull();
    expect(
      propertyProblem({ ...ok, baseType: null }, term('region')),
    ).toBeNull();
    expect(propertyProblem(ok, term('region'))).toContain('either');
    expect(propertyProblem({ ...ok, baseType: null }, null)).toContain(
      'either',
    );
  });

  it('never holds a word or something deprecated', () => {
    const holds = (over: Partial<ModelTerm>) =>
      propertyProblem({ ...ok, baseType: null }, term('churn', over));
    expect(holds({ modelKind: null })).toContain('"churn" is a word');
    expect(holds({ status: 'DEPRECATED' })).toContain('deprecated');
  });

  it('identifies with one value only (B4)', () => {
    expect(
      propertyProblem({ ...ok, identifies: true, multiplicity: 'MANY' }, null),
    ).toContain('not several');
    expect(
      propertyProblem(
        { ...ok, identifies: true, multiplicity: 'ONE_UNIQUE' },
        null,
      ),
    ).toBeNull();
  });

  it('names both sides in how it reads', () => {
    const reads = (reading: string) =>
      propertyProblem({ ...ok, reading }, null);
    expect(reads('{object} belongs to {value}')).toBeNull();
    expect(reads('{value} gehört zu {object}')).toBeNull();
    expect(reads('belongs to')).toContain('{object}');
    expect(reads('{object} and {object} have {value}')).toContain('once');
    expect(reads('{object} has {value} and {x}')).toContain('once');
  });

  it('reads as a sentence', () => {
    expect(readsAs(null, 'Customer', 'Region')).toBe('Customer has Region');
    expect(readsAs('{object} belongs to {value}', 'A $& B', '{object}')).toBe(
      'A $& B belongs to {object}',
    );
  });

  it('gets a name from what people read', () => {
    expect(propertyNameFor('Ordered by')).toBe('ordered_by');
    expect(propertyNameFor('Straße (Lieferung)')).toBe('strasse_lieferung');
    expect(propertyNameFor('2nd name')).toBe('p_2nd_name');
    expect(propertyNameFor('Номер')).toBe('property');
    expect(propertyNameFor('Term')).toBe('term');
    expect(propertyProblem({ ...ok, name: 'Ordered by' }, null)).toContain(
      'small letters',
    );
  });
});
