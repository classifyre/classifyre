import {
  COMMERCE,
  modelOf,
  property,
  term,
} from '../data-products/product-ossie.fixture';
import { ossieOntologyProblems } from '../standards/ossie';
import { conceptNames, pascal, toOntology } from './glossary-ossie';
import type { StoredModel } from './glossary-model.store';

const HR = {
  schemeId: 'hr',
  scheme: { id: 'hr', key: 'hr', name: 'HR', color: null },
};
const object = { modelKind: 'OBJECT' } as const;
const text = { valueBase: 'TEXT' } as const;

function exported(model: StoredModel, wanted = [...model.terms.keys()]) {
  const { document, leftOut } = toOntology({
    name: 'commerce',
    model,
    names: conceptNames(model),
    wanted: wanted.map((id) => model.terms.get(id)!),
  });
  if (document) expect(ossieOntologyProblems(document)).toEqual([]);
  return {
    leftOut,
    document,
    concept: (name: string) => document?.concepts.find((c) => c.name === name),
  };
}

it('makes names of keys', () => {
  expect(['net-revenue', 'iban', 'b2b-customer'].map(pascal)).toEqual([
    'NetRevenue',
    'Iban',
    'B2bCustomer',
  ]);
});

it('puts the scheme before two equal names and before built-in ones', () => {
  const names = conceptNames(
    modelOf(
      [
        term('net-1', 'Net 1', text),
        term('net1', 'Net1', { ...text, ...HR }),
        term('date', 'Date', { valueBase: 'DATE' }),
        term('any', 'Any', { ...object, schemeId: null, scheme: null }),
        term('region', 'Region', text),
      ],
      [],
    ),
  );
  expect(Object.fromEntries(names)).toEqual({
    'net-1': 'CommerceNet1',
    net1: 'HrNet1',
    date: 'CommerceDate',
    any: 'TermAny',
    region: 'Region',
  });
});

it('takes along what an object needs from other schemes', () => {
  const { document, leftOut } = exported(COMMERCE, ['order-line']);
  expect(document!.concepts.map((c) => c.name)).toEqual([
    'OrderLineNumber',
    'NetAmount',
    'CustomerNumber',
    'Region',
    'OrderLine',
    'Customer',
  ]);
  expect(leftOut).toEqual({ objects: 0, properties: 0 });
});

it('writes only what is approved, and counts the rest', () => {
  const model = modelOf(
    [
      term('customer', 'Customer', object),
      term('secret-score', 'Secret score', { ...text, status: 'DRAFT' }),
      term('old', 'Old', { ...object, status: 'DEPRECATED' }),
    ],
    [
      property('customer', 'number', { baseType: 'INTEGER', identifies: true }),
      property('customer', 'score', { valueTermId: 'secret-score' }),
      property('customer', 'nickname', { baseType: 'TEXT', status: 'DRAFT' }),
    ],
  );
  const { document, leftOut } = exported(model);
  expect(JSON.stringify(document)).not.toMatch(/score|nickname|Old/i);
  expect(leftOut).toEqual({ objects: 2, properties: 2 });
  expect(exported(model, ['old']).document).toBeNull();
});

it('says who is meant when an object points at its own kind', () => {
  const { concept } = exported(
    modelOf(
      [term('employee', 'Employee', object)],
      [
        property('employee', 'number', {
          baseType: 'INTEGER',
          identifies: true,
          multiplicity: 'ONE_UNIQUE',
        }),
        property('employee', 'manager', {
          valueTermId: 'employee',
          reading: '{object} reports to {value}',
        }),
      ],
    ),
  );
  expect(concept('Employee')).toMatchObject({
    identify_by: ['number'],
    relationships: [
      { name: 'number', roles: [{ concept: 'Integer' }] },
      {
        name: 'manager',
        roles: [{ concept: 'Employee', name: 'manager' }],
        multiplicity: 'ManyToOne',
        verbalizes: ['{Employee} reports to {Employee:manager}'],
      },
    ],
  });
});

it('keeps broader ones, labels, synonyms, addresses and "several"', () => {
  const { concept } = exported(
    modelOf(
      [
        term('party', 'Party', object),
        term('kunde', 'Customer', {
          ...object,
          aliases: ['Client'],
          sourceIri: 'https://example.com/voc#Customer',
        }),
        term('net-1', 'Net 1', { ...text, sourceIri: '../../etc' }),
      ],
      [
        property('party', 'number', { baseType: 'INTEGER', identifies: true }),
        property('kunde', 'phones', {
          label: 'Phone numbers',
          baseType: 'TEXT',
          multiplicity: 'MANY',
          required: true,
        }),
      ],
      { kunde: ['party'] },
    ),
  );
  expect(concept('Kunde')).toEqual({
    name: 'Kunde',
    type: 'EntityType',
    extends: ['Party'],
    relationships: [
      {
        name: 'phones',
        roles: [{ concept: 'String' }],
        verbalizes: ['{Kunde} has {String}'],
        annotations: { label: 'Phone numbers', required: true },
      },
    ],
    iri: 'https://example.com/voc#Customer',
    annotations: { label: 'Customer', synonyms: ['Client'] },
  });
  // An address that is none is not passed on; the key is, the name hides it.
  expect(concept('Net1')).toEqual({
    name: 'Net1',
    type: 'ValueType',
    extends: ['String'],
    annotations: { key: 'net-1' },
  });
});
