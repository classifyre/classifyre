import {
  conceptNames,
  toOntology,
  type OntologyExport,
} from '../glossary/glossary-ossie';
import {
  ossieMappingProblems,
  ossieModelProblems,
  ossieOntologyProblems,
} from '../standards/ossie';
import {
  buildOssieMapping,
  buildOssieModel,
  heldTables,
  meantProperties,
  ossieDatatype,
  type OssieProduct,
} from './product-ossie';
import {
  COMMERCE,
  example,
  objectsOf,
  ORDERS,
  property,
  term,
} from './product-ossie.fixture';

const without =
  (...hidden: string[]): OssieProduct['sees'] =>
  (port, column) =>
    !hidden.includes(`${port}.${column}`);

const names = conceptNames(COMMERCE);

function ontologyFor(product: OssieProduct, model = COMMERCE): OntologyExport {
  const held = heldTables(product);
  return toOntology({
    name: 'commerce',
    description: 'Business objects of the Commerce scheme.',
    model,
    names: model === COMMERCE ? names : conceptNames(model),
    // As the page lists them: by name.
    wanted: held
      .map(({ object }) => object.term)
      .sort((a, b) => a.term.localeCompare(b.term)),
    isMeant: meantProperties(held, product.objects),
  });
}

const mappingFor = (product: OssieProduct, model = COMMERCE) =>
  buildOssieMapping({
    slug: product.slug,
    held: heldTables(product),
    objects: product.objects,
    ontology: ontologyFor(product, model).document!,
    conceptOf: conceptNames(model),
    ontologyFile: './commerce.ontology.yaml',
    modelFile: './orders.semantic_model.yaml',
  });

describe('the examples of the PRD are what is exported', () => {
  it('the semantic model', () => {
    const { document, leftOut } = buildOssieModel(ORDERS);
    expect(document).toEqual(example('orders.semantic_model.yaml'));
    expect(ossieModelProblems(document)).toEqual([]);
    expect(leftOut).toEqual({ tables: 0, columns: 0, links: 0, metrics: 0 });
  });

  it('the ontology', () => {
    const { document, leftOut } = ontologyFor(ORDERS);
    expect(document).toEqual(example('commerce.ontology.yaml'));
    expect(ossieOntologyProblems(document)).toEqual([]);
    expect(leftOut).toEqual({ objects: 0, properties: 0 });
  });

  it('the mapping', () => {
    const { document, leftOut } = mappingFor(ORDERS);
    expect(document).toEqual(example('orders.mapping.yaml'));
    expect(ossieMappingProblems(document)).toEqual([]);
    expect(leftOut).toEqual({ objects: 0, properties: 0 });
  });
});

describe('what the caller may not see', () => {
  const all = (product: OssieProduct) => {
    const mapping = heldTables(product).length ? mappingFor(product) : null;
    return JSON.stringify([
      buildOssieModel(product).document,
      heldTables(product).length ? ontologyFor(product).document : null,
      mapping?.document,
    ]);
  };

  it('takes the metrics that need it along, counted and never named', () => {
    const product = { ...ORDERS, sees: without('lines.net_amount') };
    const { document, leftOut } = buildOssieModel(product);
    expect(all(product)).not.toMatch(/net_amount|NetAmount|net_revenue/);
    expect(leftOut).toEqual({ tables: 0, columns: 1, links: 0, metrics: 2 });
    expect(document?.metrics).toBeUndefined();
    expect(ossieModelProblems(document)).toEqual([]);
  });

  it('takes a key, a link and an object along', () => {
    const product = { ...ORDERS, sees: without('customers.customer_id') };
    const { document, leftOut } = buildOssieModel(product);
    const customers = document!.datasets.find((d) => d.name === 'customers')!;
    expect(customers.primary_key).toBeUndefined();
    expect(document!.relationships).toBeUndefined();
    expect(leftOut).toEqual({ tables: 0, columns: 1, links: 2, metrics: 0 });
    const mapping = mappingFor(product);
    // An order line still says who ordered it: that column is not hidden, but
    // the number that would tell the customer is no part of this file.
    expect(mapping.document?.concept_mappings.map((m) => m.concept)).toEqual([
      'OrderLine',
    ]);
    expect(mapping.leftOut).toEqual({ objects: 1, properties: 1 });
    expect(ossieMappingProblems(mapping.document)).toEqual([]);
  });

  it('leaves out a table without a readable column', () => {
    const product: OssieProduct = {
      ...ORDERS,
      sees: (port) => port !== 'returns',
    };
    const { document, leftOut } = buildOssieModel(product);
    expect(document!.datasets.map((d) => d.name)).toEqual([
      'order_lines',
      'customers',
    ]);
    expect(leftOut).toEqual({ tables: 1, columns: 0, links: 1, metrics: 2 });
    // The words of people stay: "before returns" is no table.
    expect(all(product)).not.toMatch(/"returns|returned_amount|return_id/);
  });

  it('is no file at all when nothing is left', () => {
    const { document, leftOut } = buildOssieModel({
      ...ORDERS,
      sees: () => false,
    });
    expect(document).toBeNull();
    expect(leftOut.tables).toBe(3);
  });
});

describe('names and types', () => {
  it('quotes a column that is no plain word, as the compiler does', () => {
    const { document } = buildOssieModel({
      ...ORDERS,
      semantics: { tables: {}, links: [], metrics: [] },
      ports: [
        {
          ...ORDERS.ports[0],
          columns: [
            { name: 'date', type: 'DATE' },
            { name: 'Net "sum"', type: 'JSON' },
          ],
        },
      ],
    });
    expect(document!.datasets[0].fields).toEqual([
      { name: 'date', expression: { sql: '"date"' }, datatype: 'Date' },
      {
        name: 'Net "sum"',
        expression: { sql: '"Net ""sum"""' },
        datatype: 'Opaque',
      },
    ]);
  });

  it.each([
    ['HUGEINT', 'Integer'],
    ['UTINYINT', 'Integer'],
    ['DECIMAL(18,3)', 'Decimal'],
    ['DOUBLE', 'Float'],
    ['TIMESTAMP', 'DateTime'],
    ['TIMESTAMP_NS', 'DateTime'],
    ['TIMESTAMP WITH TIME ZONE', 'DateTimeTz'],
    ['VARCHAR', 'String'],
    ['VARCHAR[]', 'Opaque'],
    ['STRUCT(a INTEGER)', 'Opaque'],
    ['UUID', 'Opaque'],
    ['', null],
  ])('%s is %s', (type, datatype) => {
    expect(ossieDatatype(type)).toBe(datatype);
  });

  it('gives two links of the same tables a name each', () => {
    const link = ORDERS.semantics.links[0];
    const { document } = buildOssieModel({
      ...ORDERS,
      semantics: {
        ...ORDERS.semantics,
        links: [link, { ...link, id: 'again' }],
      },
    });
    expect(document!.relationships!.map((r) => r.name)).toEqual([
      'order_lines_to_customers',
      'order_lines_to_customers_2',
    ]);
  });
});

it('does not map to an object it cannot tell apart by one column', () => {
  // A customer is a number in a country: one column of an order line is not enough.
  const model = {
    ...COMMERCE,
    terms: new Map(COMMERCE.terms).set(
      'country',
      term('country', 'Country', { valueBase: 'TEXT' }),
    ),
    properties: new Map(COMMERCE.properties).set('customer', [
      ...COMMERCE.properties.get('customer')!,
      property('customer', 'country', {
        identifies: true,
        valueTermId: 'country',
      }),
    ]),
  };
  const product = { ...ORDERS, objects: objectsOf(model) };
  const { document, leftOut } = mappingFor(product, model);
  expect(document!.concept_mappings.map((m) => m.concept)).toEqual([
    'OrderLine',
  ]);
  expect(leftOut).toEqual({ objects: 1, properties: 1 });
});
