import type { ColumnMask } from './column-masks';
import {
  madeFrom,
  rowRulesHash,
  stricterNow,
  type ReadRules,
} from './workflow-results';

const mask = (column: string, action: string, kind?: string) =>
  ({
    column,
    action,
    ...(kind ? { mask: kind } : {}),
  }) as unknown as ColumnMask;

const read = (over: Partial<ReadRules> = {}): ReadRules => ({
  assetId: 'orders',
  columns: ['id', 'email', 'note'],
  masks: [],
  rows: '',
  ...over,
});

const now = (masks: ColumnMask[] = [], rows = '') => ({
  masks: new Map([['orders', masks]]),
  rows: new Map(rows ? [['orders', rows]] : []),
});

describe('stricterNow', () => {
  it('keeps a result open while nothing changed', () => {
    const masks = [mask('email', 'mask', 'redact')];
    expect(stricterNow([read({ masks })], now(masks))).toBe(false);
  });

  it('closes it when a column it read got a mask or a restriction', () => {
    expect(stricterNow([read()], now([mask('email', 'mask', 'redact')]))).toBe(
      true,
    );
    expect(stricterNow([read()], now([mask('email', 'restrict')]))).toBe(true);
  });

  it('closes it for a mask it does not know', () => {
    expect(
      stricterNow([read()], now([mask('email', 'mask', 'new-kind')])),
    ).toBe(true);
  });

  it('ignores a rule on a column that did not exist then', () => {
    expect(stricterNow([read()], now([mask('added', 'restrict')]))).toBe(false);
  });

  it('stays open when a mask was lifted', () => {
    expect(
      stricterNow([read({ masks: [mask('email', 'restrict')] })], now()),
    ).toBe(false);
  });

  it('closes it on any change of the row rules', () => {
    const a = rowRulesHash([{ principalRef: 'group:a', conditions: [1] }]);
    const b = rowRulesHash([{ principalRef: 'group:a', conditions: [2] }]);
    expect(stricterNow([read()], now([], a))).toBe(true);
    expect(stricterNow([read({ rows: a })], now([], a))).toBe(false);
    expect(stricterNow([read({ rows: a })], now([], b))).toBe(true);
    expect(stricterNow([read({ rows: a })], now())).toBe(true);
  });
});

describe('rowRulesHash', () => {
  it('does not depend on the order of the rules', () => {
    const a = { principalRef: 'group:a', conditions: [1] };
    const b = { principalRef: 'group:b', conditions: [] };
    expect(rowRulesHash([a, b])).toBe(rowRulesHash([b, a]));
  });

  it('tells filtering without a rule from no filtering', () => {
    expect(rowRulesHash([])).not.toBe(rowRulesHash(undefined));
  });
});

describe('madeFrom', () => {
  const sources: Record<string, string> = { totals: 'wf1', report: 'wf2' };
  const published = new Map([
    ['wf1', { inputs: ['orders', 'customers'], rules: [read()] }],
    ['wf2', { inputs: ['totals'], rules: [] }],
  ]);
  const behind = (...ids: string[]) =>
    madeFrom(ids, (id) => sources[id], published).sort();

  it('goes through results made from results, and says each once', () => {
    expect(behind('report')).toEqual(['customers', 'orders', 'totals']);
    expect(behind('totals', 'orders')).toEqual(['customers']);
    expect(behind('orders')).toEqual([]);
  });
});
