import { Prisma } from '@prisma/client';
import { GovernanceInsightsService } from './governance-insights.service';

/**
 * The dashboard (GOV §5.7) and the usage behind it: the raw SQL runs on the
 * dev stack; here, what the service makes of its rows.
 */
function service(
  rows: unknown[][],
  roles: unknown[] = [],
  dataProducts: { badge: string }[] = [],
) {
  const queryRaw = jest.fn();
  for (const result of rows) queryRaw.mockResolvedValueOnce(result);
  const prisma = {
    $queryRaw: queryRaw,
    governanceRole: { findMany: jest.fn().mockResolvedValue(roles) },
    dataProduct: { findMany: jest.fn().mockResolvedValue(dataProducts) },
  };
  return {
    insights: new GovernanceInsightsService(prisma as never),
    prisma,
  };
}

const today = new Date().toISOString().slice(0, 10);
const alice = { actorRef: 'user:alice', groupIds: ['g1'] };

describe('GovernanceInsightsService.dashboard', () => {
  const coverage = [
    {
      source_id: 's1',
      name: 'Sales',
      assets: 10n,
      owned: 6n,
      certified: 2n,
      draft: 3n,
      deprecated: 1n,
      retired: 0n,
      failing: 1n,
    },
    {
      source_id: 's2',
      name: 'HR',
      assets: 4n,
      owned: 0n,
      certified: 0n,
      draft: 0n,
      deprecated: 0n,
      retired: 0n,
      failing: 0n,
    },
  ];
  const failing = [
    {
      asset_id: 'a1',
      name: 'orders',
      source_id: 's1',
      source_name: 'Sales',
      failing: 2n,
      rank: 4,
    },
  ];
  const incomplete = [
    {
      asset_id: 'a2',
      name: 'customers',
      source_id: 's1',
      source_name: 'Sales',
      no_steward: true,
      no_description: false,
      not_certified: true,
      total: 3n,
    },
  ];
  const latest = [
    {
      dimension: 'completeness',
      severity: 'HIGH',
      passed: true,
      unmeasured: false,
    },
    {
      dimension: 'completeness',
      severity: 'LOW',
      passed: false,
      unmeasured: false,
    },
    {
      dimension: 'validity',
      severity: 'MEDIUM',
      passed: null,
      unmeasured: true,
    },
  ];
  const perDay = [
    { day: new Date(`${today}T00:00:00Z`), passed: 5n, failed: 1n },
  ];

  it('falls back to all when the person answers for nothing', async () => {
    const { insights } = service([
      coverage,
      failing,
      incomplete,
      [],
      latest,
      perDay,
    ]);
    const result = await insights.dashboard(alice, {
      scope: 'mine',
      days: '7',
    });
    expect(result.scope).toBe('all');
    expect(result.days).toBe(7);
  });

  it('counts the rules that could not be measured, per dimension too', async () => {
    const { insights } = service([
      coverage,
      failing,
      incomplete,
      [],
      latest,
      perDay,
    ]);
    const result = await insights.dashboard(alice, { scope: 'all' });
    expect(result.totals.unmeasured).toBe(1);
    expect(
      result.quality.dimensions.map((d) => [d.dimension, d.unmeasured]),
    ).toEqual([
      ['completeness', 0],
      ['validity', 1],
    ]);
  });

  it('keeps mine when they own or steward something', async () => {
    const { insights, prisma } = service(
      [coverage, failing, incomplete, [], latest, perDay],
      [{ scopeType: 'SOURCE', scopeId: 's1' }],
    );
    const result = await insights.dashboard(alice, { scope: 'mine' });
    expect(result.scope).toBe('mine');
    expect(prisma.governanceRole.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          principalRef: { in: ['user:alice', 'group:g1'] },
        }),
      }),
    );
  });

  it('counts failing quality and lists it on governed assets only', async () => {
    const { insights, prisma } = service([
      coverage,
      failing,
      incomplete,
      [],
      latest,
      perDay,
    ]);
    await insights.dashboard(null, { days: 30 });
    const sqlOf = (call: unknown[]) => {
      const [strings, ...values] = call as [TemplateStringsArray, ...unknown[]];
      return Prisma.sql(strings, ...values).sql;
    };
    expect(sqlOf(prisma.$queryRaw.mock.calls[0])).toContain(
      'count(f.asset_id) FILTER (WHERE l.owned) AS failing',
    );
    expect(sqlOf(prisma.$queryRaw.mock.calls[1])).toContain('WHERE l.owned');
  });

  it('adds up totals, names the worst severity and the gaps', async () => {
    const { insights } = service([
      coverage,
      failing,
      incomplete,
      [],
      latest,
      perDay,
    ]);
    const result = await insights.dashboard(null, { days: 30 });
    expect(result.totals).toEqual({
      assets: 14,
      governed: 6,
      certified: 2,
      draft: 3,
      deprecated: 1,
      retired: 0,
      failing: 1,
      unmeasured: 1,
      score: 80, // HIGH 4 passed of HIGH 4 + LOW 1
    });
    expect(result.failing[0]).toMatchObject({
      assetId: 'a1',
      failing: 2,
      severity: 'HIGH',
    });
    expect(result.incomplete[0].missing).toEqual(['steward', 'certification']);
    expect(result.incompleteCount).toBe(3);
    expect(result.quality.dimensions).toEqual([
      { dimension: 'completeness', rules: 2, unmeasured: 0, score: 80 },
      { dimension: 'validity', rules: 1, unmeasured: 1, score: null },
    ]);
    expect(result.quality.perDay).toHaveLength(30);
    expect(result.quality.perDay.at(-1)).toEqual({
      day: today,
      passed: 5,
      failed: 1,
    });
  });
});

describe('GovernanceInsightsService.workspaceUsage', () => {
  it('splits the period from the one before and fills every day', async () => {
    const { insights } = service([
      [
        {
          day: new Date(`${today}T00:00:00Z`),
          reads: 7n,
          exports: 1n,
          current: true,
        },
        { day: null, reads: 3n, exports: 0n, current: false },
      ],
      [
        {
          asset_id: 'a1',
          name: 'orders',
          source_id: 's1',
          source_name: 'Sales',
          reads: 7n,
          exports: 1n,
          readers: 2n,
          previous: 3n,
        },
      ],
    ]);
    const result = await insights.workspaceUsage(null, {
      days: 14,
      sort: 'rising',
    });
    expect(result).toMatchObject({
      days: 14,
      sort: 'rising',
      reads: 7,
      exports: 1,
      previous: 3,
    });
    expect(result.perDay).toHaveLength(14);
    expect(result.perDay.at(-1)).toEqual({ day: today, reads: 7, exports: 1 });
    expect(result.top[0]).toEqual({
      assetId: 'a1',
      name: 'orders',
      sourceId: 's1',
      sourceName: 'Sales',
      reads: 7,
      exports: 1,
      readers: 2,
      previous: 3,
    });
  });

  it('ranks by use unless asked for rising, and bounds days and limit', async () => {
    const { insights, prisma } = service([[], []]);
    const result = await insights.workspaceUsage(null, {
      days: 9999,
      sort: 'x',
      limit: 500,
    });
    expect(result.sort).toBe('used');
    expect(result.days).toBe(365);
    const top = prisma.$queryRaw.mock.calls[1] as unknown[];
    expect(top).toContain(50);
  });

  /** The SQL text of a `$queryRaw` tagged-template call, nested parts inlined. */
  const sqlOf = (call: unknown[]) => {
    const [strings, ...values] = call as [TemplateStringsArray, ...unknown[]];
    return Prisma.sql(strings, ...values).sql;
  };

  it('narrows to Data Product Output Ports or scanned assets', async () => {
    const products = service([[], []]);
    await products.insights.workspaceUsage(null, { kind: 'data_product' });
    expect(sqlOf(products.prisma.$queryRaw.mock.calls[0])).toContain(
      "a.source_type::text = 'DATA_PRODUCT'",
    );

    const raw = service([[], []]);
    await raw.insights.workspaceUsage(null, { kind: 'raw' });
    expect(sqlOf(raw.prisma.$queryRaw.mock.calls[0])).toContain(
      "a.source_type::text <> 'DATA_PRODUCT'",
    );

    const any = service([[], []]);
    await any.insights.workspaceUsage(null, {});
    expect(sqlOf(any.prisma.$queryRaw.mock.calls[0])).not.toContain(
      'DATA_PRODUCT',
    );
  });

  it('narrows by governance as the asset search does', async () => {
    const { insights, prisma } = service(
      [[], []],
      [{ scopeType: 'SOURCE', scopeId: 's1' }],
    );
    await insights.workspaceUsage(null, { governance: 'governed' });
    expect(prisma.governanceRole.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ role: 'OWNER' }),
      }),
    );
    const call = prisma.$queryRaw.mock.calls[0] as unknown[];
    expect(sqlOf(call)).toContain('a.source_id = ANY(');
    expect(Prisma.sql(...(call as [TemplateStringsArray])).values).toEqual(
      expect.arrayContaining([['s1']]),
    );
  });

  it('refuses a kind other than raw or data_product', async () => {
    const { insights } = service([[], []]);
    await expect(
      insights.workspaceUsage(null, { kind: 'other' }),
    ).rejects.toThrow(/kind is raw or data_product/);
  });

  it('refuses a governance filter the asset search does not know', async () => {
    const { insights } = service([[], []]);
    await expect(
      insights.workspaceUsage(null, { governance: 'shiny' }),
    ).rejects.toThrow(/governance is one of/);
  });
});

describe('GovernanceInsightsService.overview', () => {
  it('maps the one row into raw, governance, and dataProducts counts', async () => {
    const { insights } = service(
      [
        [
          {
            raw_total: 100n,
            raw_new: 5n,
            raw_updated: 7n,
            governed: 40n,
            ungoverned: 55n,
            certified: 12n,
            failing: 3n,
          },
        ],
      ],
      [],
      [
        { badge: 'certified' },
        { badge: 'promoted' },
        { badge: 'none' },
        { badge: 'none' },
      ],
    );
    expect(await insights.overview()).toEqual({
      raw: { total: 100, new: 5, updated: 7 },
      governance: { governed: 40, ungoverned: 55, certified: 12, failing: 3 },
      dataProducts: { total: 4, certified: 1 },
    });
  });
});
