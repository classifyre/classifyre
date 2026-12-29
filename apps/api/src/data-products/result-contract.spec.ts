import type { VisualQuerySpec } from '@workspace/schemas/visual-query';
import {
  declaredColumnsOf,
  resultNotes,
  resultProblems,
} from './result-contract';

const spec = (columns: NonNullable<VisualQuerySpec['result']>['columns']) =>
  ({
    version: 1,
    tables: [],
    joins: [],
    groups: [],
    result: { columns },
  }) as unknown as VisualQuerySpec;

describe('result contract', () => {
  it('keeps only declared columns', () => {
    expect(
      declaredColumnsOf(
        spec([
          { name: 'region' },
          {
            name: 'revenue',
            declared: true,
            type: 'decimal',
            description: 'Net revenue in EUR',
            term: { id: 't1', key: 'revenue', term: 'Revenue' },
          },
        ]),
      ),
    ).toEqual([
      {
        name: 'revenue',
        type: 'decimal',
        description: 'Net revenue in EUR',
        termId: 't1',
      },
    ]);
    expect(declaredColumnsOf(undefined)).toEqual([]);
  });

  it('names a declared column with no source', () => {
    expect(
      resultProblems(
        [{ name: 'margin_pct' }],
        [{ name: 'region', type: 'VARCHAR' }],
      ),
    ).toEqual(['`margin_pct` has no source yet.']);
  });

  it('names a column of the wrong type', () => {
    expect(
      resultProblems(
        [{ name: 'deal_count', type: 'integer' }],
        [{ name: 'deal_count', type: 'VARCHAR' }],
      ),
    ).toEqual(['`deal_count` should be a whole number but is VARCHAR.']);
  });

  it('lets a whole number stand for a number', () => {
    expect(
      resultProblems(
        [{ name: 'revenue', type: 'decimal' }],
        [{ name: 'revenue', type: 'INTEGER' }],
      ),
    ).toEqual([]);
  });

  it('matches names regardless of case', () => {
    expect(
      resultProblems(
        [{ name: 'Region', type: 'text' }],
        [{ name: 'region', type: 'VARCHAR' }],
      ),
    ).toEqual([]);
  });

  it('notes descriptions and terms under the described name', () => {
    expect(
      resultNotes(
        [
          { name: 'Revenue', description: 'Net revenue in EUR' },
          { name: 'region', termId: 't-region' },
          { name: 'stage' },
          { name: 'missing', description: 'Not in the output' },
        ],
        [
          { name: 'revenue', type: 'DECIMAL' },
          { name: 'region', type: 'VARCHAR' },
          { name: 'stage', type: 'VARCHAR' },
        ],
      ),
    ).toEqual([
      { columnName: 'revenue', description: 'Net revenue in EUR' },
      { columnName: 'region', termId: 't-region' },
    ]);
  });
});
