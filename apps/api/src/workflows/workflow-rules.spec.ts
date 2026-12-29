import {
  outputProblem,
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

  it('takes the columns of an output from its canvas, or as given', () => {
    const design = {
      tables: [],
      joins: [],
      result: {
        columns: [{ name: 'id', declared: true, type: 'integer' }],
      },
    };
    const [drawn] = workflowOutputs([{ name: 'totals', design }]);
    expect(drawn?.columns).toEqual([
      expect.objectContaining({ name: 'id', type: 'integer' }),
    ]);
    expect(drawn?.design?.result?.columns).toHaveLength(1);
    // An empty canvas and an empty list are nothing to keep.
    expect(
      workflowOutputs([
        { name: 'totals', design: { tables: [], joins: [] }, columns: [] },
      ]),
    ).toEqual([{ name: 'totals' }]);
  });

  it.each([
    ['a canvas that is none', { design: { tables: 'x' } }, /canvas/],
    [
      'a column twice',
      { columns: [{ name: 'a' }, { name: 'A' }] },
      /of its own/,
    ],
    ['an unknown type', { columns: [{ name: 'a', type: 'money' }] }, /one of/],
  ])('refuses %s', (_what, over, message) => {
    expect(() => workflowOutputs([{ name: 'totals', ...over }])).toThrow(
      message,
    );
  });

  it('names what a written table lacks, in the types Arrow has', () => {
    const outputs = workflowOutputs([
      {
        name: 'totals',
        columns: [
          { name: 'id', type: 'integer' },
          { name: 'day', type: 'date' },
        ],
      },
      { name: 'free' },
    ]);
    const free = { name: 'free', columns: [{ name: 'x', type: 'string' }] };
    const totals = (id: string, ...rest: { name: string; type: string }[]) => ({
      name: 'totals',
      columns: [{ name: 'id', type: id }, ...rest],
    });
    const day = { name: 'day', type: 'date32[day]' };
    expect(outputProblem(outputs, [totals('int64', day), free])).toBeNull();
    expect(outputProblem(outputs, [totals('int64')])).toMatch(
      /totals: `day` is missing/,
    );
    expect(outputProblem(outputs, [totals('large_string', day)])).toMatch(
      /totals: `id`/,
    );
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
