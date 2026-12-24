import {
  workflowCells,
  workflowInputs,
  workflowOutputs,
  workflowSettings,
} from './workflow-rules';

describe('workflow rules', () => {
  it('accepts names code and SQL can both use, once each', () => {
    expect(workflowInputs([{ name: 'orders', assetId: 'a' }])).toEqual([
      { name: 'orders', assetId: 'a' },
    ]);
    for (const name of ['Orders', '1st', 'or ders', 'x"y', '']) {
      expect(() => workflowInputs([{ name, assetId: 'a' }])).toThrow(/names/);
    }
    expect(() =>
      workflowOutputs([{ name: 'total' }, { name: 'total' }]),
    ).toThrow(/Two outputs/);
  });

  it('wants a table behind every input', () => {
    expect(() => workflowInputs([{ name: 'orders' }])).toThrow(/table/);
  });

  it('refuses cells without an id of their own', () => {
    const cell = { id: 'a', type: 'code', source: '1' };
    expect(() => workflowCells([cell, cell])).toThrow(/id of its own/);
    expect(() => workflowCells([{ ...cell, source: 5 }])).toThrow(/source/);
  });

  it('takes only text settings under a usable name', () => {
    expect(workflowSettings({ REGION: 'EU' }, 'variables')).toEqual({
      REGION: 'EU',
    });
    expect(() => workflowSettings({ 'a-b': 'x' }, 'variables')).toThrow();
    expect(() => workflowSettings({ A: 1 }, 'secrets')).toThrow(/text/);
  });
});
