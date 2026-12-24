import { stringify } from 'yaml';
import { GovernanceService } from './governance.service';
import type { ValidRule } from './quality-rules';

/** An asset `orders` with these columns and rules, and a caller who may do all. */
function service(existing: Partial<ValidRule & { id: string }>[] = []) {
  const all = {
    all: true,
    resultSourceIds: new Set<string>(),
    sourceIds: new Set<string>(),
    assetIds: new Set<string>(),
  };
  const rules = existing.map((rule) => ({
    id: `id-${rule.key}`,
    name: rule.key,
    description: null,
    columnName: 'email',
    dimension: 'completeness',
    type: 'library',
    metric: 'nullValues',
    arguments: {},
    operator: 'mustBe',
    threshold: 0,
    unit: 'rows',
    severity: 'MEDIUM',
    businessImpact: null,
    enabled: true,
    schedule: null,
    ...rule,
  }));
  const quality = {
    forAsset: jest.fn().mockResolvedValue({ rules }),
    rule: jest.fn((id: string) =>
      Promise.resolve(rules.find((rule) => rule.id === id)),
    ),
    toValid: (rule: ValidRule) => rule,
    create: jest.fn((_assetId: string, rule: ValidRule) =>
      Promise.resolve({ id: `new-${rule.key}` }),
    ),
    update: jest.fn().mockResolvedValue({}),
    evaluate: jest.fn().mockResolvedValue({}),
  };
  const governance = new GovernanceService(
    {
      asset: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: 'a-1', sourceId: 's-1', name: 'orders' }),
      },
      governanceRole: { findMany: jest.fn().mockResolvedValue([]) },
    } as never,
    { isActive: () => false } as never,
    { current: () => ({ ref: 'user:zephyr' }) } as never,
    {} as never,
    { record: jest.fn().mockResolvedValue(undefined) } as never,
    {
      state: jest.fn().mockResolvedValue({
        columns: [{ name: 'email' }, { name: 'id' }, { name: 'day' }],
      }),
    } as never,
    {} as never,
    quality as never,
    {} as never,
    { check: () => ({ allow: true }) } as never,
    {} as never,
    {
      requestPrincipal: jest.fn().mockResolvedValue({}),
      scope: jest.fn().mockResolvedValue(all),
      clearScope: jest.fn().mockResolvedValue(all),
      rowFilters: jest.fn().mockResolvedValue(new Map()),
    } as never,
  );
  const load = (...properties: Record<string, unknown>[]) =>
    governance.importContract(
      'a-1',
      stringify({
        kind: 'DataContract',
        schema: [{ name: 'orders', properties }],
      }),
    );
  const created = () => quality.create.mock.calls.map(([, rule]) => rule.key);
  return { load, quality, created };
}

describe('importing a contract', () => {
  it('creates what its columns promise and measures only that', async () => {
    const { load, quality, created } = service();
    expect(await load({ name: 'email', required: true, unique: true })).toEqual(
      { applied: expect.objectContaining({ rules: 2 }), skipped: [] },
    );
    expect(created()).toEqual(['email-required', 'email-unique']);
    expect(quality.evaluate).toHaveBeenCalledWith(
      ['a-1'],
      'manual',
      expect.objectContaining({
        ruleIds: ['new-email-required', 'new-email-unique'],
      }),
    );
  });

  it('adds nothing that a rule checks already', async () => {
    const { load, quality } = service([{ key: 'mine' }]);
    expect(await load({ name: 'email', required: true })).toEqual({
      applied: expect.objectContaining({ rules: 0 }),
      skipped: [],
    });
    expect(quality.create).not.toHaveBeenCalled();
    expect(quality.update).not.toHaveBeenCalled();
  });

  it('names a promise whose only rule is turned off, and leaves it off', async () => {
    const off = { key: 'mine', enabled: false };
    const { load, quality } = service([off]);
    const { skipped } = await load({ name: 'email', required: true });
    expect(skipped).toEqual([
      {
        path: 'quality: email-required',
        reason: 'The rule mine checks this, but it is turned off.',
      },
    ]);
    expect(quality.create).not.toHaveBeenCalled();
    // Another rule that is on does check it.
    const both = service([off, { key: 'other' }]);
    expect(
      (await both.load({ name: 'email', required: true })).skipped,
    ).toEqual([]);
  });

  it('updates a rule that is off without turning it on, and says so', async () => {
    const { load, quality } = service([{ key: 'filled', enabled: false }]);
    const { applied, skipped } = await load({
      name: 'email',
      quality: [{ id: 'filled', metric: 'nullValues', mustBeLessThan: 5 }],
    });
    expect(applied.rules).toBe(1);
    expect(quality.update).toHaveBeenCalledWith(
      'id-filled',
      expect.objectContaining({ enabled: false, threshold: 5 }),
    );
    expect(skipped).toEqual([
      expect.objectContaining({
        path: 'quality: filled',
        reason: expect.stringMatching(/turned off/),
      }),
    ]);
  });

  it('names the columns of a key the table does not have', async () => {
    const { load, created } = service();
    const { skipped } = await load(
      { name: 'id', primaryKey: true, primaryKeyPosition: 1 },
      { name: 'region', primaryKey: true, primaryKeyPosition: 2 },
    );
    expect(created()).toEqual(['id-required']);
    expect(skipped).toContainEqual({
      path: 'quality: primary-key',
      reason: 'The table has no column region.',
    });
  });

  it('names a pattern the engine cannot read, and applies the rest', async () => {
    const { load, created } = service();
    const { skipped } = await load({
      name: 'email',
      required: true,
      logicalTypeOptions: { pattern: '^(?!test)' },
    });
    expect(created()).toEqual(['email-required']);
    expect(skipped).toEqual([
      {
        path: 'quality: email-pattern',
        reason: expect.stringContaining('(?!'),
      },
    ]);
  });
});
