import { Prisma } from '@prisma/client';
import { QualityService } from './quality.service';

const rule = (id: string, severity: string, extra: object = {}) => ({
  id,
  assetId: 'a1',
  key: id,
  name: id,
  columnName: 'email',
  dimension: 'completeness',
  type: 'library',
  metric: 'nullValues',
  arguments: {},
  operator: 'mustBe',
  threshold: 0,
  unit: 'percent',
  severity,
  enabled: true,
  ...extra,
});

const result = (passed: boolean, error: string | null = null) => ({
  evaluatedAt: new Date('2026-12-23T10:00:00Z'),
  measuredValue: error ? null : 0,
  passed,
  error,
});

function service(rules: object[], queries: object = {}) {
  const results: Record<string, unknown>[] = [];
  const prisma = {
    qualityRule: { findMany: jest.fn().mockResolvedValue(rules) },
    qualityEvaluation: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockResolvedValue({ id: 'e1' }),
      update: jest.fn().mockResolvedValue({}),
    },
    qualityResult: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        results.push(data);
        return Promise.resolve(data);
      }),
    },
    finding: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'f1' }),
    },
    asset: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'a1',
        name: 'orders',
        lastScannedAt: null,
        metadata: { columns: [{ name: 'email', type: 'VARCHAR' }] },
      }),
    },
  };
  const notifier = { qualityFailing: jest.fn() };
  const quality = new QualityService(
    prisma as never,
    queries as never,
    notifier as never,
  );
  return { quality, results, prisma, notifier };
}

describe('rules that could not be measured', () => {
  const rules = [
    rule('ok', 'LOW', { results: [result(true)] }),
    rule('broken', 'CRITICAL', { results: [result(false, 'timeout')] }),
    rule('new', 'HIGH', { results: [] }),
    rule('off', 'HIGH', { enabled: false, results: [result(false, 'x')] }),
  ];

  it('are counted on the asset, apart from failing and never run', async () => {
    const quality = await service(rules).quality.forAsset('a1');
    expect(quality).toMatchObject({ score: 100, failing: 0, unmeasured: 1 });
  });

  it('are counted in the summaries lists and checklists read', async () => {
    const enabled = rules.filter((r) => r.enabled);
    const summaries = await service(enabled).quality.summaries(['a1']);
    expect(summaries.get('a1')).toMatchObject({
      rules: 3,
      failing: 0,
      unmeasured: 1,
    });
  });
});

describe('a percentage over a large table', () => {
  const queries = {
    tableName: () => Promise.resolve('s.p.orders'),
    createSystem: (input: { onDone: (id: string) => Promise<void> }) => {
      setTimeout(() => void input.onDone('run1'), 0);
      return Promise.resolve({ id: 'run1' });
    },
    systemResult: () =>
      Promise.resolve({
        status: 'SUCCESS',
        csv: 'q__rows,q_0\n10000000,400\n',
        error: null,
      }),
  };

  it('fails "0 percent" in a test run when any row is bad', async () => {
    const { quality } = service([], queries);
    const tested = await quality.test('a1', rule('r', 'HIGH') as never);
    expect(tested.passed).toBe(false);
    expect(tested.measuredValue).toBeCloseTo(0.004, 10);
  });

  it('fails it when the rule runs, and keeps the exact value', async () => {
    const { quality, results } = service(
      [
        rule('r', 'HIGH', {
          asset: {
            id: 'a1',
            sourceId: 's1',
            externalUrl: '',
            metadata: { columns: [{ name: 'email', type: 'VARCHAR' }] },
          },
        }),
      ],
      queries,
    );
    const finished = new Promise<void>((resolve) =>
      quality.onEvaluationFinished(() => resolve()),
    );
    await quality.evaluate(['a1'], 'manual');
    await finished;
    expect(results).toEqual([
      expect.objectContaining({ passed: false, error: null }),
    ]);
    expect(results[0].measuredValue).toBeCloseTo(0.004, 10);
  });
});

describe('data freshness of a table without rows', () => {
  it('says there is nothing to date, which is not a pass', async () => {
    const { quality } = service([], {
      tableName: () => Promise.resolve('s.p.orders'),
      createSystem: (input: { onDone: (id: string) => Promise<void> }) => {
        setTimeout(() => void input.onDone('run1'), 0);
        return Promise.resolve({ id: 'run1' });
      },
      systemResult: () =>
        Promise.resolve({
          status: 'SUCCESS',
          csv: 'q__rows,q_0\n0,\n',
          error: null,
        }),
    });
    const tested = await quality.test(
      'a1',
      rule('r', 'HIGH', { metric: 'dataFreshness', unit: 'hours' }) as never,
    );
    expect(tested).toMatchObject({
      passed: null,
      error: 'No row has a date in this column.',
    });
  });
});

describe('two runs of one rule that begin to fail at the same moment', () => {
  const table = {
    tableName: () => Promise.resolve('s.p.orders'),
    createSystem: (input: { onDone: (id: string) => Promise<void> }) => {
      setTimeout(() => void input.onDone('run1').catch(() => undefined), 0);
      return Promise.resolve({ id: 'run1' });
    },
    systemResult: () =>
      Promise.resolve({
        status: 'SUCCESS',
        csv: 'q__rows,q_0,q_1\n10,1,1\n',
        error: null,
      }),
  };
  const asset = {
    id: 'a1',
    sourceId: 's1',
    externalUrl: '',
    metadata: { columns: [{ name: 'email', type: 'VARCHAR' }] },
  };
  const run = async (createError: Error) => {
    const made = service(
      [rule('r1', 'HIGH', { asset }), rule('r2', 'HIGH', { asset })],
      table,
    );
    const { prisma, quality } = made;
    prisma.finding.create.mockRejectedValueOnce(createError);
    const update = jest.fn().mockResolvedValue({});
    Object.assign(prisma.finding, { update });
    // The other run stored the finding between our look and our write.
    prisma.finding.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'f0', status: 'OPEN', history: [] })
      .mockResolvedValue(null);
    const finished = new Promise<void>((resolve) =>
      quality.onEvaluationFinished(() => resolve()),
    );
    await quality.evaluate(['a1'], 'manual');
    await Promise.race([
      finished,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('never finished')), 1000),
      ),
    ]);
    return { ...made, update };
  };

  it('share the finding, and every rule gets its result', async () => {
    const { results, prisma, update } = await run(
      new Prisma.PrismaClientKnownRequestError('taken', {
        code: 'P2002',
        clientVersion: 'x',
      }),
    );
    expect(results.map((r) => r.ruleId)).toEqual(['r1', 'r2']);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'f0' } }),
    );
    expect(prisma.qualityEvaluation.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'done', failed: 2 }),
      }),
    );
  });

  it('a finding that cannot be stored does not stop the other rules', async () => {
    const { results, prisma } = await run(new Error('connection lost'));
    expect(results.map((r) => r.ruleId)).toEqual(['r1', 'r2']);
    expect(prisma.qualityEvaluation.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'done', failed: 2 }),
      }),
    );
  });
});

describe('a finding resolved before, when two runs begin to fail at once', () => {
  const reopen = async (count: number) => {
    const made = service(
      [
        rule('r1', 'HIGH', {
          asset: {
            id: 'a1',
            sourceId: 's1',
            externalUrl: '',
            metadata: { columns: [{ name: 'email', type: 'VARCHAR' }] },
          },
        }),
      ],
      {
        tableName: () => Promise.resolve('s.p.orders'),
        createSystem: (input: { onDone: (id: string) => Promise<void> }) => {
          setTimeout(() => void input.onDone('run1'), 0);
          return Promise.resolve({ id: 'run1' });
        },
        systemResult: () =>
          Promise.resolve({
            status: 'SUCCESS',
            csv: 'q__rows,q_0\n10,1\n',
            error: null,
          }),
      },
    );
    const { prisma, quality, notifier } = made;
    const update = jest.fn().mockResolvedValue({});
    const updateMany = jest.fn().mockResolvedValue({ count });
    Object.assign(prisma.finding, { update, updateMany });
    prisma.finding.findUnique.mockResolvedValue({
      id: 'f0',
      status: 'RESOLVED',
      history: [],
    });
    const finished = new Promise<void>((resolve) =>
      quality.onEvaluationFinished(() => resolve()),
    );
    await quality.evaluate(['a1'], 'manual');
    await finished;
    return { update, updateMany, notifier };
  };

  it('is reopened and announced by the run that gets there first', async () => {
    const { update, updateMany, notifier } = await reopen(1);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'f0', status: 'RESOLVED' },
        data: expect.objectContaining({ status: 'OPEN' }),
      }),
    );
    expect(update).not.toHaveBeenCalled();
    expect(notifier.qualityFailing).toHaveBeenCalledTimes(1);
  });

  it('only gets the measurement of the other', async () => {
    const { update, notifier } = await reopen(0);
    expect(update).toHaveBeenCalledWith({
      where: { id: 'f0' },
      data: expect.not.objectContaining({ status: 'OPEN' }),
    });
    expect(notifier.qualityFailing).not.toHaveBeenCalled();
  });
});

describe('turning a rule off', () => {
  const save = async (enabled: boolean) => {
    const { quality, prisma } = service([]);
    Object.assign(prisma.qualityRule, {
      update: jest.fn().mockResolvedValue({ id: 'r', assetId: 'a1' }),
    });
    const told = jest.fn();
    quality.onEvaluationFinished(told);
    await quality.update('r', rule('r', 'HIGH', { enabled }) as never);
    return told;
  };

  it('tells who follows the quality, since no run will', async () => {
    expect(await save(false)).toHaveBeenCalledWith(['a1']);
    expect(await save(true)).not.toHaveBeenCalled();
  });
});
