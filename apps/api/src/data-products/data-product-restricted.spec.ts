import type { DatasetColumn } from '../data-query/dataset-floor';
import { restrictedProblems } from './data-product-restricted';

const sqlOf = new Map([
  ['people', 'hr.people'],
  ['orders', 'erp.orders'],
]);

function column(
  name: string,
  upstreams: { assetId: string; column: string }[],
  traced = true,
): DatasetColumn {
  return { name, type: 'text', upstreams, traced };
}

describe('restricted columns never reach a Data Product', () => {
  const restricted = new Map([['people', new Set(['national_id'])]]);

  it('lets columns through that come from no restricted column', () => {
    expect(
      restrictedProblems({
        columns: [
          column('name', [{ assetId: 'people', column: 'name' }]),
          column('total', [{ assetId: 'orders', column: 'total' }]),
        ],
        inputIds: ['people', 'orders'],
        restricted,
        sqlOf,
        governs: () => true,
      }),
    ).toEqual([]);
  });

  it('refuses an output column fed by a restricted column, naming it to someone who governs the table', () => {
    expect(
      restrictedProblems({
        columns: [column('id', [{ assetId: 'people', column: 'NATIONAL_ID' }])],
        inputIds: ['people'],
        restricted,
        sqlOf,
        governs: () => true,
      }),
    ).toEqual([
      'Column "id" comes from hr.people.national_id, which is restricted: only the owners and stewards of hr.people may see it, so a Data Product may not return it. Leave it out of the query.',
    ]);
  });

  it('tells an external port to leave the column out of its shared columns', () => {
    const [problem] = restrictedProblems({
      columns: [column('id', [{ assetId: 'people', column: 'national_id' }])],
      inputIds: ['people'],
      restricted,
      sqlOf,
      governs: () => true,
      built: 'external',
    });
    expect(problem).toMatch(/Leave it out of the shared columns\.$/);
    expect(problem).not.toContain('query');
  });

  it('does not name the restricted column to someone who cannot see it', () => {
    const [problem] = restrictedProblems({
      columns: [column('id', [{ assetId: 'people', column: 'national_id' }])],
      inputIds: ['people'],
      restricted,
      sqlOf,
      governs: () => false,
    });
    expect(problem).toContain('a restricted column of hr.people');
    expect(problem).not.toContain('national_id');
  });

  it('refuses an untraced column when an input has a restricted column (fails closed)', () => {
    expect(
      restrictedProblems({
        columns: [column('row', [], false)],
        inputIds: ['people', 'orders'],
        restricted,
        sqlOf,
        governs: () => true,
      }),
    ).toEqual([
      'Where column "row" comes from cannot be traced, and hr.people has restricted columns. Name the columns you need instead of a whole row.',
    ]);
  });

  it('accepts an untraced column when no input has a restricted column', () => {
    expect(
      restrictedProblems({
        columns: [column('row', [], false)],
        inputIds: ['orders'],
        restricted,
        sqlOf,
        governs: () => true,
      }),
    ).toEqual([]);
  });
});
