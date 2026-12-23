import { CorrelationService } from './correlation.service';
import { COMMON_VALUE_MAX } from './correlation.constants';

/**
 * What counts as a duplicate is chosen in Settings → Duplicates. Each switch
 * must both stop finding its kind of match and remove what it found before,
 * and leaving everything alone must change nothing.
 */
describe('duplicate match settings', () => {
  const stored = (over: Record<string, unknown> = {}) => ({
    labelWeights: {},
    defaultWeight: 1,
    relatedMin: 0.3,
    duplicateMin: 0.6,
    exclusions: [],
    ...over,
  });

  function build(row: Record<string, unknown> | null) {
    const prisma = {
      correlationConfig: {
        findUnique: jest.fn().mockResolvedValue(row),
        upsert: jest.fn().mockResolvedValue({}),
      },
      correlationPairSignature: { count: jest.fn().mockResolvedValue(7) },
      assetCluster: { count: jest.fn().mockResolvedValue(2) },
      assetCorrelationValue: { groupBy: jest.fn().mockResolvedValue([]) },
      asset: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
      edge: { deleteMany: jest.fn().mockResolvedValue({ count: 0 }) },
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const index = { refresh: jest.fn().mockResolvedValue(undefined) };
    const service = new CorrelationService(
      prisma as never,
      { runExclusive: (fn: () => Promise<unknown>) => fn() } as never,
      { scheduleFull: jest.fn().mockResolvedValue(true) } as never,
      index as never,
    );
    return { service, prisma, index };
  }

  /** The scoring passes, stubbed: which of them ran is the question. */
  async function passes(over: Record<string, unknown>) {
    const h = build(stored(over));
    const none = { relatedPairs: 0, duplicatePairs: 0, topMatch: null };
    const spies = {
      identical: jest
        .fn()
        .mockResolvedValue({ pairs: 0, groups: 0, affectedAssetIds: [] }),
      values: jest.fn().mockResolvedValue(undefined),
      spelling: jest.fn().mockResolvedValue({ ...none, affectedAssetIds: [] }),
    };
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(0),
      $executeRawUnsafe: jest.fn().mockResolvedValue(0),
      edge: h.prisma.edge,
    };
    Object.assign(h.prisma, {
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
      $executeRawUnsafe: tx.$executeRawUnsafe,
      $queryRaw: jest.fn().mockResolvedValue([]),
      correlationPairStaging: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    });
    Object.assign(h.service, {
      linkIdenticalContent: spies.identical,
      loadAssetTotals: jest.fn().mockResolvedValue(new Map()),
      stagePairAggregates: spies.values,
      scorePhoneticCandidates: spies.spelling,
      rebuildAllClusters: jest.fn().mockResolvedValue(0),
    });
    await (
      h.service as unknown as { recomputeAllUnlocked: () => Promise<unknown> }
    ).recomputeAllUnlocked();
    return { ...h, spies };
  }

  it('matches as it always did when nothing was chosen', async () => {
    for (const row of [null, stored()]) {
      const config = await build(row).service.getConfig();
      expect(config).toMatchObject({
        matchIdentical: true,
        matchValues: true,
        matchSpelling: true,
        matchRepeatedText: true,
        commonValueMax: COMMON_VALUE_MAX,
      });
    }
    const h = await passes({});
    expect(h.spies.identical).toHaveBeenCalled();
    expect(h.spies.values).toHaveBeenCalled();
    expect(h.spies.spelling).toHaveBeenCalled();
  });

  it('identical files off: links none and removes its links, not drawn ones', async () => {
    const h = await passes({ matchIdentical: false });
    expect(h.spies.identical).not.toHaveBeenCalled();
    expect(h.prisma.edge.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        relationType: 'identical_content',
        origin: { not: 'MANUAL' },
      }),
    });
    expect(h.spies.values).toHaveBeenCalled();
  });

  it('shared values off: scores neither values nor their spelling', async () => {
    const h = await passes({ matchValues: false });
    expect(h.spies.values).not.toHaveBeenCalled();
    expect(h.spies.spelling).not.toHaveBeenCalled();
    expect(h.spies.identical).toHaveBeenCalled();
  });

  it('similar spelling off: still scores exact values', async () => {
    const h = await passes({ matchSpelling: false });
    expect(h.spies.values).toHaveBeenCalled();
    expect(h.spies.spelling).not.toHaveBeenCalled();
  });

  it('hands repeated text and the limit to the pair index', async () => {
    const h = await passes({ matchRepeatedText: false, commonValueMax: 40 });
    expect(h.index.refresh).toHaveBeenCalledWith(
      expect.objectContaining({ matchRepeatedText: false, commonValueMax: 40 }),
    );
  });

  it('saves only what was sent and keeps the rest', async () => {
    const h = build(stored({ matchIdentical: false, commonValueMax: 40 }));
    await h.service.saveConfig({ matchSpelling: false });
    expect(h.prisma.correlationConfig.upsert.mock.calls[0][0].update).toEqual(
      expect.objectContaining({
        matchIdentical: false,
        matchValues: true,
        matchSpelling: false,
        commonValueMax: 40,
      }),
    );
  });

  it('never lets the limit past the ceiling that protects the disk', async () => {
    const h = build(stored());
    await h.service.saveConfig({ commonValueMax: 1_000_000 });
    expect(
      h.prisma.correlationConfig.upsert.mock.calls[0][0].update.commonValueMax,
    ).toBe(COMMON_VALUE_MAX);
  });

  it('reports what there is, and when it was last checked', async () => {
    const at = new Date('2026-12-23T12:04:00Z');
    await expect(
      build(stored({ lastCheckedAt: at })).service.getStatus(),
    ).resolves.toEqual({
      enabled: true,
      pairs: 7,
      groups: 2,
      lastCheckedAt: at,
    });
    await expect(build(null).service.getStatus()).resolves.toMatchObject({
      lastCheckedAt: null,
    });
  });
});
