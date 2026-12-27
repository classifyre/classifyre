import { example } from '../data-products/product-ossie.fixture';
import { checkOssieModel } from './ossie-check';

const model = () =>
  structuredClone(example('orders.semantic_model.yaml')) as Record<string, any>;
const errorsOf = (change: (document: Record<string, any>) => void) => {
  const document = model();
  change(document);
  return checkOssieModel(document).errors;
};

describe('what is wrong with a semantic model', () => {
  it('nothing, with what we export; but says what it did not look at', () => {
    const { errors, warnings } = checkOssieModel(model());
    expect(errors).toEqual([]);
    expect(warnings[0]).toMatchObject({ code: 'not_checked' });
    expect(warnings[0].path).toBeUndefined();
  });

  it('what the schema says, with the place', () => {
    const errors = errorsOf((document) => delete document.datasets[0].name);
    expect(errors).toContainEqual({
      path: '/datasets/0',
      code: 'schema',
      message: expect.stringContaining('name') as string,
    });
  });

  it('a version that is missing or no text', () => {
    expect(errorsOf((d) => delete d.version)).toHaveLength(1);
    expect(errorsOf((d) => (d.version = 3))[0].path).toBe('/version');
  });

  it('a name used twice, also by a field and a metric', () => {
    expect(
      errorsOf((d) => d.datasets.push(structuredClone(d.datasets[0]))),
    ).toContainEqual(
      expect.objectContaining({
        code: 'duplicate_name',
        path: `/datasets/${model().datasets.length}/name`,
      }),
    );
    const home = model().datasets.findIndex((d: any) => d.metrics?.length);
    expect(
      errorsOf(
        (d) =>
          (d.datasets[home].metrics[0].name = d.datasets[home].fields[0].name),
      ),
    ).toEqual([
      expect.objectContaining({
        code: 'duplicate_name',
        path: `/datasets/${home}/metrics/0/name`,
      }),
    ]);
  });

  it('keys and links that lead nowhere', () => {
    expect(
      errorsOf((d) => (d.datasets[0].primary_key = ['no_such_column'])),
    ).toEqual([
      expect.objectContaining({
        code: 'unknown_field',
        path: '/datasets/0/primary_key/0',
      }),
    ]);
    expect(
      errorsOf((d) => (d.relationships[0].to = 'elsewhere')),
    ).toContainEqual(
      expect.objectContaining({
        code: 'unknown_dataset',
        path: '/relationships/0/to',
      }),
    );
    expect(
      errorsOf((d) =>
        d.relationships[0].from_columns.push(
          d.relationships[0].from_columns[0],
        ),
      ).map(({ code }) => code),
    ).toContain('column_count');
  });

  it('names columns of keys in any case, as the specification does', () => {
    const at = model().datasets.findIndex((d: any) => d.primary_key);
    expect(
      errorsOf((d) => {
        d.datasets[at].primary_key = d.datasets[at].primary_key.map(
          (c: string) => c.toUpperCase(),
        );
      }),
    ).toEqual([]);
  });

  it('warns of a calculation only some tools can read', () => {
    const document = model();
    const at = document.datasets.findIndex((d: any) => d.metrics?.length);
    document.datasets[at].metrics[0].expression = {
      nonportable_dialects: [
        { dialect: 'SNOWFLAKE', expression: 'IFF(a, 1, 0)' },
      ],
    };
    const path = `/datasets/${at}/metrics/0/expression`;
    const { errors, warnings } = checkOssieModel(document);
    expect(errors).toEqual([]);
    expect(warnings).toContainEqual(
      expect.objectContaining({ code: 'no_portable_expression', path }),
    );
    expect(warnings).toContainEqual(
      expect.objectContaining({
        code: 'not_checked',
        path: `${path}/nonportable_dialects/0`,
      }),
    );
  });
});
