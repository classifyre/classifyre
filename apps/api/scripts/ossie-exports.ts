/**
 * Writes what the API exports as Apache Ossie into a folder, laid out as in
 * the ZIP of a product, for `scripts/check-ossie-exports.sh`:
 *
 *   bun apps/api/scripts/ossie-exports.ts <folder>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildOssieMapping,
  buildOssieModel,
  heldTables,
  meantProperties,
  type OssieProduct,
} from '../src/data-products/product-ossie';
import {
  COMMERCE,
  modelOf,
  objectsOf,
  ORDERS,
  property,
  term,
} from '../src/data-products/product-ossie.fixture';
import { conceptNames, toOntology } from '../src/glossary/glossary-ossie';
import type { StoredModel } from '../src/glossary/glossary-model.store';
import { serializeOssie } from '../src/standards/ossie';

const [folder] = process.argv.slice(2);
if (!folder) throw new Error('usage: ossie-exports.ts <folder>');

function write(name: string, product: OssieProduct, model: StoredModel) {
  const put = (file: string, text: string) => {
    const target = path.join(folder, name, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  };
  const modelFile = `semantics/${product.slug}.semantic_model.yaml`;
  const ontologyFile = 'ontology/commerce.ontology.yaml';
  const { document } = buildOssieModel(product);
  if (!document) throw new Error(`${name}: no semantic model`);
  put(modelFile, serializeOssie('semantic_model', document));
  const held = heldTables(product);
  const names = conceptNames(model);
  const ontology = toOntology({
    name: 'commerce',
    model,
    names,
    wanted: held.map(({ object }) => object.term),
    isMeant: meantProperties(held, product.objects),
  }).document;
  if (!ontology) throw new Error(`${name}: no ontology`);
  put(ontologyFile, serializeOssie('ontology', ontology));
  const mapping = buildOssieMapping({
    slug: product.slug,
    held,
    objects: product.objects,
    ontology,
    conceptOf: names,
    ontologyFile: `../${ontologyFile}`,
    modelFile: `../${modelFile}`,
  }).document;
  if (!mapping) throw new Error(`${name}: no mapping`);
  put(
    `mappings/${product.slug}.mapping.yaml`,
    serializeOssie('mapping', mapping),
  );
  // The glossary on its own has everything, also what no table holds.
  put(
    'glossary.ontology.yaml',
    serializeOssie(
      'ontology',
      toOntology({
        name: 'glossary',
        model,
        names,
        wanted: [...model.terms.values()],
      }).document!,
    ),
  );
}

write('owner', ORDERS, COMMERCE);
for (const hidden of [
  'lines.net_amount',
  'lines.customer_id',
  'customers.customer_id',
  'customers.region',
]) {
  const [port, column] = hidden.split('.');
  write(
    `reader-without-${column}-of-${port}`,
    { ...ORDERS, sees: (p, c) => p !== port || c !== column },
    COMMERCE,
  );
}

/** Names that need quotes, plain types, broader objects, an object twice. */
const STAFF = modelOf(
  [
    term('date', 'Date', { valueBase: 'DATE' }),
    term('party', 'Party', { modelKind: 'OBJECT' }),
    term('employee', 'Employee', {
      modelKind: 'OBJECT',
      aliases: ['Colleague'],
      sourceIri: 'https://example.com/voc#Employee',
    }),
  ],
  [
    property('party', 'number', {
      baseType: 'INTEGER',
      identifies: true,
      multiplicity: 'ONE_UNIQUE',
    }),
    property('employee', 'hired_on', { valueTermId: 'date' }),
    property('employee', 'manager', {
      valueTermId: 'employee',
      reading: '{object} reports to {value}',
    }),
    property('employee', 'phones', { baseType: 'TEXT', multiplicity: 'MANY' }),
  ],
  { employee: ['party'] },
);
const employee = objectsOf(STAFF).get('employee')!;
employee.properties.push(...objectsOf(STAFF).get('party')!.properties);
const holds = {
  termKey: 'employee',
  properties: {
    'party.number': 'Staff No',
    'employee.hired_on': 'date',
    'employee.manager': 'reports to "boss"',
    'employee.phones': 'group',
  },
};
write(
  'odd-names',
  {
    ...ORDERS,
    slug: 'staff',
    objects: new Map([['employee', employee]]),
    semantics: {
      ...ORDERS.semantics,
      tables: Object.fromEntries(
        ['staff', 'order'].map((id) => [
          id,
          {
            key: ['Staff No'],
            keyChecked: null,
            timeColumn: 'date',
            columns: {},
            holds,
          },
        ]),
      ),
      links: [],
      metrics: [
        {
          ...ORDERS.semantics.metrics[0],
          table: 'staff',
          name: 'first_hired',
          sql: `MIN("date") FILTER(WHERE "group" = 'a "b" ''c''')`,
          uses: [],
        },
      ],
    },
    ports: ['staff', 'order'].map((id) => ({
      ...ORDERS.ports[0],
      id,
      portName: id,
      sqlName: ['products', 'staff', id],
      columns: [
        { name: 'Staff No', type: 'INTEGER' },
        { name: 'date', type: 'DATE' },
        { name: 'reports to "boss"', type: 'INTEGER' },
        { name: 'group', type: 'VARCHAR[]' },
      ],
    })),
  },
  STAFF,
);
