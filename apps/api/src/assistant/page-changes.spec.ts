import { pageChangesOf } from '@workspace/schemas/assistant';

describe('pageChangesOf', () => {
  it('reads the query, its summary and the fields out of the actions', () => {
    const changes = pageChangesOf([
      { type: 'set_sql', sql: 'SELECT 1', summary: '  Orders per day. ' },
      { type: 'patch_fields', patches: [{ path: 'name', value: 'Orders' }] },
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
      result: null,
      save: null,
      workflow: null,
      metrics: null,
    });
  });

  it('collects result columns and reads a save', () => {
    const changes = pageChangesOf([
      { type: 'set_result', columns: [{ name: 'region' }], remove: ['old'] },
      { type: 'set_result', columns: [{ name: 'deals' }] },
      { type: 'save_data_product', intent: 'publish' },
    ]);

    expect(changes.result).toEqual({
      columns: [{ name: 'region' }, { name: 'deals' }],
      remove: ['old'],
    });
    expect(changes.save).toBe('publish');
  });
});
