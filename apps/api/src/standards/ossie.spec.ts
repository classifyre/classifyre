import { parse } from 'yaml';
import {
  buildOssieModel,
  type OssieProduct,
} from '../data-products/product-ossie';
import { example, ORDERS } from '../data-products/product-ossie.fixture';
import {
  isAbsoluteIri,
  ossieMappingProblems,
  ossieModelProblems,
  ossieName,
  ossieOldModelProblems,
  ossieOntologyProblems,
  ossieReference,
  ossieSource,
  serializeOssie,
  toOssie011,
  withReferences,
  type OssieModel,
} from './ossie';

const MODEL = buildOssieModel(ORDERS).document!;

describe('the address of a table', () => {
  it('is one string, which every official converter reads', () => {
    expect(ossieSource(['products', 'orders', 'order_lines'])).toBe(
      'products.orders.order_lines',
    );
    expect(MODEL.datasets.map(({ source }) => typeof source)).toEqual(
      MODEL.datasets.map(() => 'string'),
    );
  });

  it('quotes a word SQL needs, and lists parts a string cannot keep apart', () => {
    expect(ossieSource(['products', 'orders', 'select'])).toBe(
      'products.orders."select"',
    );
    expect(ossieSource(['a.b', 't'])).toEqual({
      kind: 'table',
      identifier: ['a.b', 't'],
    });
  });
});

/** One table with these metrics, in the older shape: name → its SQL. */
function oldSql(
  metrics: Record<string, string>,
  { columns = ['net_amount', 'status'], over = {} as Record<string, string> },
): Record<string, string> {
  const model: OssieModel = {
    version: '0.3.0.dev0',
    name: 'm',
    datasets: [
      {
        name: 'lines',
        source: { kind: 'table', identifier: ['products', 'm', 'lines'] },
        fields: columns.map((name) => ({
          name,
          expression: { sql: ossieName(name) },
        })),
        metrics: Object.entries(metrics).map(([name, sql]) => ({
          name,
          expression: { sql },
        })),
      },
    ],
    metrics: Object.entries(over).map(([name, sql]) => ({
      name,
      expression: { sql },
    })),
  };
  const old = toOssie011(model);
  expect(ossieOldModelProblems(old)).toEqual([]);
  const [{ metrics: written }] = old.semantic_model as {
    metrics: {
      name: string;
      expression: { dialects: { expression: string }[] };
    }[];
  }[];
  return Object.fromEntries(
    written.map((m) => [m.name, m.expression.dialects[0].expression]),
  );
}

describe('the official Ossie schemas', () => {
  it('accept the examples, and need no network for it', () => {
    const fetched = jest.spyOn(globalThis, 'fetch');
    expect(ossieModelProblems(example('orders.semantic_model.yaml'))).toEqual(
      [],
    );
    expect(ossieOntologyProblems(example('commerce.ontology.yaml'))).toEqual(
      [],
    );
    expect(ossieMappingProblems(example('orders.mapping.yaml'))).toEqual([]);
    expect(fetched).not.toHaveBeenCalled();
  });

  it('name what is wrong in words', () => {
    expect(
      ossieModelProblems({ version: '0.1.1', name: 'm', datasets: [] }),
    ).toEqual([
      'version: must be equal to constant',
      'datasets: must NOT have fewer than 1 items',
    ]);
    expect(
      ossieOntologyProblems({
        version: '0.3.0.dev0',
        name: 'o',
        concepts: [{ name: 'A', type: 'Thing', owner: 'x' }],
      }),
    ).toEqual([
      'concepts.0: "owner" is not allowed',
      'concepts.0.type: must be one of EntityType, ValueType',
    ]);
  });

  it('never let an invalid document become a file', () => {
    expect(() =>
      serializeOssie('ontology', { version: '0.3.0.dev0', name: 'o' }),
    ).toThrow(/The Ossie ontology is not valid: .*concepts/);
  });
});

it.each([
  ['net_amount', 'net_amount'],
  ['date', '"DATE"'],
  ['Group', '"GROUP"'],
  ['größe', 'größe'],
  ['Net amount', '"Net amount"'],
  ['say "hi"', '"say ""hi"""'],
  ['not', '"not"'],
])('names %s as %s', (name, reference) => {
  expect(ossieReference(name)).toBe(reference);
  const own = `"${name.replace(/"/g, '""')}"`;
  expect(withReferences(`SUM(${own}) + MAX('${own}')`)).toBe(
    `SUM(${reference}) + MAX('${own}')`,
  );
});

it('writes YAML that YAML 1.1 readers take the same way', () => {
  const yaml = serializeOssie('semantic_model', {
    ...MODEL,
    name: 'no',
    description: '2026-12-27',
  });
  expect(yaml).toContain('name: "no"');
  expect(parse(yaml, { version: '1.1' })).toEqual({
    ...MODEL,
    name: 'no',
    description: '2026-12-27',
  });
});

it.each([
  ['https://example.com/x#Customer', true],
  ['urn:isbn:123', true],
  ['https://example.com/Größe', true],
  ['./commerce.yaml', false],
  ['../../etc/passwd', false],
  ['https://example.com/a b', false],
  ['', false],
])('%s is an address: %s', (iri, is) => {
  expect(isAbsoluteIri(iri)).toBe(is);
});

describe('0.1.1, for tools that read nothing newer', () => {
  it('is valid and says the same', () => {
    const old = toOssie011(MODEL);
    expect(ossieOldModelProblems(old)).toEqual([]);
    expect(old).toMatchObject({
      version: '0.1.1',
      semantic_model: [
        {
          name: 'orders',
          datasets: [
            { name: 'order_lines', source: 'products.orders.order_lines' },
            { name: 'returns' },
            { name: 'customers' },
          ],
          relationships: [
            { name: 'order_lines_to_customers' },
            { name: 'returns_to_customers' },
          ],
          metrics: [
            {
              name: 'net_revenue',
              expression: {
                dialects: [
                  {
                    dialect: 'ANSI_SQL',
                    expression: 'SUM(order_lines.net_amount)',
                  },
                ],
              },
              custom_extensions: [
                {
                  vendor_name: 'COMMON',
                  data: '{"classifyre":{"unit":"EUR","term":"net-revenue","dataset":"order_lines"}}',
                },
              ],
            },
            { name: 'returned_amount' },
            {
              name: 'return_rate',
              expression: {
                dialects: [
                  {
                    expression:
                      '(SUM(returns.amount)) / NULLIF((SUM(order_lines.net_amount)), 0)',
                  },
                ],
              },
            },
          ],
        },
      ],
    });
  });

  it('puts the table before columns, and before nothing else', () => {
    expect(
      oldSql(
        {
          paid: "SUM(net_amount) FILTER(WHERE status IN ('status', 'it''s net_amount'))",
          odd: 'MAX("Net ""sum""") + COUNT("date") + COUNT(*)',
          year: 'COUNT(DISTINCT EXTRACT(year FROM "date")) + MAX(year)',
        },
        { columns: ['net_amount', 'status', 'Net "sum"', 'date', 'year'] },
      ),
    ).toEqual({
      paid: "SUM(lines.net_amount) FILTER(WHERE lines.status IN ('status', 'it''s net_amount'))",
      odd: 'MAX(lines."Net ""sum""") + COUNT(lines."date") + COUNT(*)',
      year: 'COUNT(DISTINCT EXTRACT(year FROM lines."date")) + MAX(lines.year)',
    });
  });

  it('gives a column back the name it has', () => {
    expect(
      oldSql(
        {
          first: 'MIN("DATE")',
          size: 'SUM(größe) FILTER(WHERE "Art 1" = \'größe\')',
        },
        { columns: ['date', 'größe', 'Art 1'] },
      ),
    ).toEqual({
      first: 'MIN(lines."date")',
      size: 'SUM(lines."größe") FILTER(WHERE lines."Art 1" = \'größe\')',
    });
  });

  it('writes out what a metric builds on, however deep', () => {
    expect(
      oldSql(
        {
          total: 'SUM(net_amount)',
          average: 'AGG(total) / COUNT(*)',
        },
        { over: { double: 'AGG(lines.average) * 2' } },
      ),
    ).toEqual({
      total: 'SUM(lines.net_amount)',
      average: '(SUM(lines.net_amount)) / COUNT(*)',
      double: '((SUM(lines.net_amount)) / COUNT(*)) * 2',
    });
  });

  it('gives two metrics of one name the table in front', () => {
    const product: OssieProduct = {
      ...ORDERS,
      semantics: {
        ...ORDERS.semantics,
        metrics: ORDERS.semantics.metrics
          .slice(0, 2)
          .map((metric) => ({ ...metric, name: 'total' })),
      },
    };
    const [{ metrics }] = toOssie011(buildOssieModel(product).document!)
      .semantic_model as { metrics: { name: string }[] }[];
    expect(metrics.map(({ name }) => name)).toEqual([
      'order_lines_total',
      'returns_total',
    ]);
  });
});
