import {
  example,
  modelOf,
  property,
  term,
} from '../data-products/product-ossie.fixture';
import { ossieOntologyProblems } from '../standards/ossie';
import type { ReadOntology } from '../standards/ossie-read';
import { conceptNames, toOntology } from './glossary-ossie';
import {
  fromOntology,
  readingOf,
  rulesOf,
  type ParsedOntology,
} from './glossary-ossie-import';

/** The glossary after everything in the file was imported and approved. */
function stored({ terms, properties }: ParsedOntology) {
  const keyAt = new Map(terms.map(({ row, key }) => [row, key!]));
  return modelOf(
    terms.map((one) =>
      term(one.key!, one.term, {
        modelKind: one.modelKind,
        valueBase: one.valueBase ?? null,
        definition: one.definition ?? null,
        aliases: one.aliases,
        sourceIri: one.sourceIri ?? null,
        modelExtras: (one.modelExtras ?? null) as never,
      }),
    ),
    properties
      .filter(({ refused }) => !refused)
      .map((one) =>
        property(keyAt.get(one.row)!, one.name, {
          label: one.label,
          description: one.description,
          valueTermId: one.valueRow ? keyAt.get(one.valueRow)! : null,
          baseType: one.baseType,
          reading: one.reading,
          multiplicity: one.multiplicity,
          identifies: one.identifies,
          required: one.required,
          sourceIri: one.sourceIri,
          extras: one.extras as never,
        }),
      ),
    Object.fromEntries(
      terms
        .filter(({ broader }) => broader.length)
        .map(({ key, broader }) => [key!, broader]),
    ),
  );
}

function again(document: ReadOntology) {
  const parsed = fromOntology(document);
  const model = stored(parsed);
  return toOntology({
    name: document.name,
    description: document.description,
    model,
    names: conceptNames(model),
    wanted: [...model.terms.values()],
  }).document!;
}
const sorted = <T extends { name: string }>(items: readonly T[]) =>
  [...items].sort((a, b) => a.name.localeCompare(b.name));

it('makes the example a scheme, and the same file again', () => {
  const document = example('commerce.ontology.yaml') as ReadOntology;
  const { schemes, terms, properties, refused, notes } = fromOntology(document);
  expect(schemes).toEqual([
    {
      key: 'commerce',
      name: 'Commerce',
      description: 'Business objects of the Commerce scheme.',
    },
  ]);
  expect(
    terms.map(({ key, term, modelKind }) => [key, term, modelKind]),
  ).toEqual([
    ['customer-number', 'Customer number', 'VALUE'],
    ['region', 'Region', 'VALUE'],
    ['order-line-number', 'Order line number', 'VALUE'],
    ['net-amount', 'Net amount', 'VALUE'],
    ['customer', 'Customer', 'OBJECT'],
    ['order-line', 'Order line', 'OBJECT'],
  ]);
  expect(properties).toHaveLength(5);
  expect(properties[0]).toMatchObject({
    row: 5,
    name: 'number',
    valueRow: 1,
    multiplicity: 'ONE_UNIQUE',
    identifies: true,
    required: true,
    reading: null,
    extras: null,
  });
  expect(properties[1].reading).toBe('{object} belongs to {value}');
  expect([refused, notes]).toEqual([[], []]);

  const { concepts, ...rest } = again(document);
  expect({ ...rest, concepts: sorted(concepts) }).toEqual({
    ...document,
    concepts: sorted(document.concepts),
  });
});

describe('a file of another tool', () => {
  const foreign = {
    version: '0.3.0.dev0',
    name: 'Air Traffic',
    prefixes: { ex: 'https://example.com/voc#' },
    requires: ['COUNT[Airport] > 0'],
    concepts: [
      {
        name: 'Latitude',
        type: 'ValueType',
        extends: ['Decimal'],
        requires: ['Latitude <= 90'],
      },
      { name: 'NorthernLatitude', type: 'ValueType', extends: ['Latitude'] },
      { name: 'Thing', type: 'ValueType', extends: ['Any'] },
      {
        name: 'Airport',
        type: 'EntityType',
        iri: 'ex:Airport',
        identify_by: ['IATA'],
        annotations: { synonyms: ['Airfield'], owner: 'ops' },
        relationships: [
          {
            name: 'IATA',
            roles: [{ concept: 'String' }],
            multiplicity: 'OneToOne',
            verbalizes: ['{Airport} is known as {String}'],
          },
          {
            name: 'latitude',
            roles: [{ concept: 'NorthernLatitude' }],
            multiplicity: 'ManyToOne',
            verbalizes: ['{Airport} is at {NorthernLatitude}', 'at'],
            derived_by: ['x == 1'],
          },
          { name: 'is_closed', verbalizes: ['{Airport} is closed'] },
          {
            name: 'things',
            roles: [{ concept: 'Thing' }],
            verbalizes: ['{Airport} has {Thing}'],
          },
          {
            name: 'feeds',
            roles: [{ concept: 'Airport', name: 'hub' }],
            verbalizes: ['{Airport:hub} is fed by {Airport}'],
          },
          {
            name: 'gone',
            roles: [{ concept: 'Nowhere' }],
            verbalizes: ['x'],
          },
        ],
      },
      { name: 'Hub', type: 'EntityType', extends: ['Airport'] },
    ],
  } as ReadOntology;
  const parsed = fromOntology(foreign);

  it('takes over what has a form here, and says what has not', () => {
    expect(parsed.schemes[0]).toEqual({
      key: 'air-traffic',
      name: 'Air traffic',
    });
    expect(parsed.refused.map(({ row }) => row)).toEqual([3]);
    expect(parsed.notes).toEqual([
      'One rule about the whole file is not taken over',
    ]);
    expect(parsed.terms).toMatchObject([
      { key: 'latitude', valueBase: 'DECIMAL' },
      { key: 'northern-latitude', valueBase: 'DECIMAL', broader: ['latitude'] },
      {
        key: 'airport',
        aliases: ['Airfield'],
        sourceIri: 'https://example.com/voc#Airport',
      },
      { key: 'hub', broader: ['airport'] },
    ]);
    expect(
      parsed.properties.map(({ name, label, reading, refused }) => [
        name,
        label,
        reading,
        refused?.split(' ')[0],
      ]),
    ).toEqual([
      ['iata', 'IATA', '{object} is known as {value}', undefined],
      ['latitude', 'Latitude', '{object} is at {value}', undefined],
      ['is_closed', 'Is closed', null, 'It'],
      ['things', 'Things', null, 'What'],
      ['feeds', 'Feeds', '{value} is fed by {object}', undefined],
      ['gone', 'Gone', null, '"Nowhere"'],
    ]);
  });

  it('keeps the rules, runs none, and writes them again', () => {
    const [latitude, , airport] = parsed.terms;
    expect(rulesOf(latitude.modelExtras)).toEqual(['Latitude <= 90']);
    expect(rulesOf(airport.modelExtras)).toEqual(['{Airport} is closed']);
    const file = again(foreign);
    expect(ossieOntologyProblems(file)).toEqual([]);
    const written = file.concepts.find(({ name }) => name === 'Airport');
    expect(written).toMatchObject({
      iri: 'https://example.com/voc#Airport',
      annotations: { owner: 'ops', synonyms: ['Airfield'] },
    });
    expect(written?.relationships?.map(({ name }) => name)).toEqual([
      'iata',
      'latitude',
      'feeds',
      'is_closed',
    ]);
    expect(written?.relationships?.[1]).toMatchObject({
      derived_by: ['x == 1'],
      verbalizes: ['{Airport} is at {NorthernLatitude}', 'at'],
    });
    // The ontology of one Data Product says what its tables hold, not more.
    const model = stored(parsed);
    const { document } = toOntology({
      name: 'x',
      model,
      names: conceptNames(model),
      wanted: [...model.terms.values()],
      isMeant: () => true,
    });
    expect(JSON.stringify(document)).not.toMatch(/derived_by|owner|is_closed/);
  });
});

it('leaves the scheme to who chose one, and has none called glossary', () => {
  const file = example('commerce.ontology.yaml') as ReadOntology;
  expect(fromOntology(file, true).schemes).toEqual([]);
  expect(fromOntology({ ...file, name: 'glossary' }).terms[0].schemeKey).toBe(
    undefined,
  );
});

it('keeps the name a file gives a concept', () => {
  const file = {
    name: 'x',
    concepts: [
      { name: 'SAPPartner_ID', type: 'ValueType', extends: ['String'] },
    ],
  } as ReadOntology;
  expect(fromOntology(file).terms[0]).toMatchObject({
    key: 'sap-partner-id',
    modelExtras: { name: 'SAPPartner_ID' },
  });
  expect(again(file).concepts[0].name).toBe('SAPPartner_ID');
});

it.each([
  ['{A} has {B}', '{object} has {value}'],
  ['{B} of {A}', '{value} of {object}'],
  ['{A} has', null],
  ['{A} has {B} and {B}', null],
  ['{C} has {B}', null],
  [`{A} ${'x'.repeat(200)} {B}`, null],
])('reads %s', (sentence, reading) => {
  expect(readingOf(sentence, 'A', { concept: 'B' })).toBe(reading);
});
