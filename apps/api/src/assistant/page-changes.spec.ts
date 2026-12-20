import { pageChangesOf } from '@workspace/schemas/assistant';

describe('pageChangesOf', () => {
  it('reads the query, its summary and the fields out of the actions', () => {
    const changes = pageChangesOf([
      { type: 'set_sql', sql: 'SELECT 1', summary: '  Orders per day. ' },
      {
        type: 'patch_fields',
        patches: [{ path: 'name', value: 'Orders' }],
      },
      {
        type: 'patch_fields',
        patches: [{ path: 'domains', value: ['Sales'] }],
      },
    ]);

    expect(changes).toEqual({
      sql: 'SELECT 1',
      sqlSummary: 'Orders per day.',
      patches: [
        { path: 'name', value: 'Orders' },
        { path: 'domains', value: ['Sales'] },
      ],
      draft: null,
      result: null,
    });
  });

  it('reads the draft a start would open the designer with, apart from the canvas query', () => {
    const changes = pageChangesOf([
      {
        type: 'start_data_product',
        name: 'Revenue',
        domains: ['Finance'],
        sql: 'SELECT 2',
      },
    ]);

    expect(changes.sql).toBeNull();
    expect(changes.draft).toMatchObject({
      name: 'Revenue',
      domains: ['Finance'],
      sql: 'SELECT 2',
    });
  });

  it('has nothing to say about actions that change nothing on the page', () => {
    expect(pageChangesOf([{ type: 'navigate', route: '/assets' }])).toEqual({
      sql: null,
      sqlSummary: null,
      patches: [],
      draft: null,
      result: null,
    });
  });

  it('collects set_result columns and removals', () => {
    const changes = pageChangesOf([
      {
        type: 'set_result',
        columns: [{ name: 'region', description: 'Sales region' }],
      },
      { type: 'set_result', columns: [{ name: 'revenue' }], remove: ['stage'] },
    ]);
    expect(changes.result).toEqual({
      columns: [
        { name: 'region', description: 'Sales region' },
        { name: 'revenue' },
      ],
      remove: ['stage'],
    });
    expect(pageChangesOf([]).result).toBeNull();
  });
});
