import {
  changesBetween,
  describeChanges,
  type WorkflowSnapshot,
} from './workflow-versions';

const base: WorkflowSnapshot = {
  name: 'Totals',
  description: null,
  cells: [
    { id: 'a', type: 'code', source: '1' },
    { id: 'b', type: 'code', source: '2' },
  ],
  inputs: [{ name: 'orders', assetId: 't-1' }],
  outputs: [{ name: 'totals' }],
  packages: ['humanize==4.9'],
  variables: { REGION: 'EU' },
  engineSourceId: null,
  storagePlaceId: null,
  secretNames: ['TOKEN'],
  schedule: null,
};
const change = (over: Partial<WorkflowSnapshot>) =>
  describeChanges(changesBetween(base, { ...base, ...over }));

describe('changesBetween', () => {
  it('finds nothing between the same two', () => {
    expect(change({})).toBe('');
    // No description and an empty one read the same.
    expect(change({ description: '' })).toBe('');
  });

  it('takes a version without a place to run as run here', () => {
    const old = { ...base, engineSourceId: undefined } as never;
    expect(changesBetween(old, base)).toEqual([]);
    expect(change({ engineSourceId: 's-1' })).toBe('engine changed');
    expect(change({ storagePlaceId: 'p-1' })).toBe('storage changed');
  });

  it('names each part that changed', () => {
    expect(change({ name: 'Sums' })).toBe('name changed');
    expect(change({ inputs: [{ name: 'orders', assetId: 't-2' }] })).toBe(
      'input orders changed',
    );
    expect(
      change({ outputs: [{ name: 'totals', description: 'One per day' }] }),
    ).toBe('output totals changed');
    expect(change({ packages: ['humanize==5.0', 'polars'] })).toBe(
      'package humanize changed, package polars added',
    );
    // pip takes both for the same package.
    expect(change({ packages: ['Humanize==4.9'] })).toBe(
      'package humanize changed',
    );
    expect(change({ variables: {} })).toBe('variable REGION removed');
    expect(change({ secretNames: ['KEY'] })).toBe(
      'secret KEY added, secret TOKEN removed',
    );
    expect(change({ schedule: { cron: '0 6 * * *', timezone: 'UTC' } })).toBe(
      'schedule added',
    );
  });

  it('tells moved cells from added and removed ones', () => {
    const [a, b] = base.cells;
    const c = { id: 'c', type: 'code' as const, source: '3' };
    expect(change({ cells: [b, a] })).toBe('order changed');
    expect(change({ cells: [c, a, b] })).toBe('cell c added');
    expect(change({ cells: [b] })).toBe('cell a removed');
  });

  it('never says what a value was', () => {
    expect(change({ variables: { REGION: 'US-secret' } })).toBe(
      'variable REGION changed',
    );
  });
});
