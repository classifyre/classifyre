import { buildOssieModel } from '../data-products/product-ossie';
import { example, ORDERS } from '../data-products/product-ossie.fixture';
import { serializeOssie, toOssie011 } from './ossie';
import {
  columnIn,
  OssieFileError,
  OSSIE_MAX_BYTES,
  readOssieFile,
} from './ossie-read';

const refusal = (text: string): OssieFileError => {
  try {
    readOssieFile(text);
  } catch (error) {
    if (error instanceof OssieFileError) return error;
    throw error;
  }
  throw new Error('This file was read');
};
const model = (more: string) =>
  `version: 0.3.0.dev0\nname: x\ndatasets:\n  - name: a\n    source: a.b.c\n${more}`;

it.each([
  ['orders.semantic_model.yaml', 'semantic_model'],
  ['commerce.ontology.yaml', 'ontology'],
  ['orders.mapping.yaml', 'mapping'],
])('reads %s', (name, kind) => {
  const document = example(name);
  expect(readOssieFile(JSON.stringify(document))).toEqual({ kind, document });
});

it('reads the 0.1.1 file it wrote, with the table of every metric', () => {
  const { document } = buildOssieModel(ORDERS);
  const old = serializeOssie('semantic_model', toOssie011(document!));
  const file = readOssieFile(old);
  if (file.kind !== 'semantic_model') throw new Error(file.kind);
  const [lines, returns] = file.document.datasets;
  expect(lines.source).toBe('products.orders.order_lines');
  expect(lines.metrics).toEqual([
    {
      name: 'net_revenue',
      description: 'Net amount of all order lines, before returns.',
      expression: { sql: 'SUM(net_amount)' },
      nonportable_extensions: [
        {
          vendor_name: 'CLASSIFYRE',
          data: { unit: 'EUR', term: 'net-revenue' },
        },
      ],
    },
  ]);
  expect(returns.metrics?.[0].expression.sql).toBe('SUM(amount)');
  expect(file.document.metrics?.[0].expression.sql).toBe(
    '(SUM(returns.amount)) / NULLIF((SUM(order_lines.net_amount)), 0)',
  );
});

it.each([
  ['0.1.1', "version: '0.1.1'\nsemantic_model:\n  - name: x\n    datasets: []"],
  ['0.2.0.dev0', 'version: 0.2.0.dev0\nsemantic_model: []'],
  ['0.2.0.dev0', 'version: 0.2.0.dev0\nname: x\nconcepts: []'],
])('says how to bring a file of version %s up to date', (version, text) => {
  const { code, message } = refusal(text);
  expect(code).toBe('old_version');
  expect(message).toContain(`Ossie ${version}`);
  expect(message).toContain('Migrating earlier document shapes');
});

it('says what it is when it is not one', () => {
  expect(refusal('hello').code).toBe('not_ossie');
  expect(refusal('[1, 2]').code).toBe('not_ossie');
  expect(refusal('apiVersion: v3\nkind: DataContract').code).toBe('not_ossie');
  expect(refusal('version: 1.0.0\nname: x\ndatasets: []').code).toBe(
    'other_version',
  );
  const { code, details } = refusal(model('    primary_kex: [id]\n'));
  expect(code).toBe('invalid');
  expect(details.join()).toContain('primary_kex');
});

describe('hostile files', () => {
  const many = (n: number, line: (i: number) => string) =>
    Array.from({ length: n }, (_, i) => line(i)).join('');

  it.each<[string, string, string]>([
    [
      'a YAML bomb',
      `a: &a [x, x]\nb: &b [*a, *a]\nc: [*b, *b]`,
      'refer to other parts',
    ],
    ['an alias', model('    description: *x\n'), 'refer to other parts'],
    ['a custom tag', model('    description: !!js/function x\n'), 'tags'],
    ['a local tag', model('    description: !secret x\n'), 'tags'],
    ['deep brackets', '['.repeat(100_000), 'too deeply'],
    ['deep lists', '- '.repeat(100_000), 'too deeply'],
    [
      'deep blocks',
      many(3_000, (i) => `${' '.repeat(i)}a:\n`),
      'cannot be read',
    ],
    ['a key twice', model('name: y\n'), '"name" is there twice'],
    ['a prototype', model('__proto__: {a: 1}\n'), '__proto__'],
    ['a broken file', 'a: [1', 'cannot be read'],
    ['two documents', 'a: 1\n---\nb: 1', 'cannot be read'],
  ])('refuses %s', (_, text, words) => {
    const { code, message } = refusal(text);
    expect(code).toBe('not_yaml');
    expect(message).toContain(words);
  });

  it('counts before it looks closer: 100,000 metrics', () => {
    const { code, message } = refusal(
      model(
        `metrics:\n${many(100_000, (i) => `- {name: m${i}, expression: {}}\n`)}`,
      ),
    );
    expect(code).toBe('too_large');
    expect(message).toMatch(/100,000 entries|too many entries/);
  }, 20_000);

  it('has a limit on the size', () => {
    expect(refusal('#'.repeat(OSSIE_MAX_BYTES + 1)).code).toBe('too_large');
  });
});

it.each([
  ['net_amount', 'net_amount'],
  ['source.net_amount', 'net_amount'],
  ['"Net amount"', 'Net amount'],
  ['"a.b"', 'a.b'],
  ['price * quantity', null],
  ['UPPER(name)', null],
  ['other.name', null],
  ["'text'", null],
])('finds the column in %s', (sql, column) => {
  expect(columnIn(sql)).toBe(column);
});
