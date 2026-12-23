import { NotFoundException } from '@nestjs/common';
import {
  canonicalPair,
  PairExplanationService,
} from './pair-explanation.service';

describe('PairExplanationService', () => {
  const asset = (id: string) => ({
    id,
    name: `${id}.txt`,
    assetType: 'TXT',
    sourceId: 's1',
    externalUrl: null,
    source: { name: 'Shared drive' },
  });

  function build(over: { signature?: unknown; mayRead?: boolean } = {}) {
    const prisma = {
      correlationPairSignature: {
        findUnique: jest.fn().mockResolvedValue(
          'signature' in over
            ? over.signature
            : {
                family: 'SHARED_LABELS',
                weighted: 0.5,
                labels: ['email'],
                lineageState: 'UNKNOWN',
                lineageRelation: 'UNKNOWN',
              },
        ),
      },
      asset: {
        findMany: jest.fn().mockResolvedValue([asset('b'), asset('a')]),
      },
      edge: {
        findFirst: jest.fn().mockResolvedValue({
          metadata: {
            denom: 20,
            weightedShared: 5,
            contribByLabel: { email: 5 },
            sharedByLabel: { email: 1 },
          },
        }),
      },
      assetLabelProfile: {
        findMany: jest.fn().mockResolvedValue([
          { assetId: 'a', label: 'email', nfCount: 2 },
          { assetId: 'b', label: 'email', nfCount: 2 },
        ]),
      },
      assetCorrelationValue: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            value('a', 'jane@x.at'),
            value('b', 'jane@x.at'),
            value('a', 'max@x.at'),
            value('b', 'eva@x.at'),
          ]),
      },
      assetLineageProfile: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new PairExplanationService(
      prisma as never,
      {
        getConfig: () =>
          Promise.resolve({
            labels: [{ label: 'email', weight: 5 }],
            defaultWeight: 1,
          }),
      } as never,
      {
        maySearchContent: () => Promise.resolve(over.mayRead ?? true),
      } as never,
    );
    return { service, prisma };
  }

  const value = (assetId: string, v: string) => ({
    assetId,
    label: 'email',
    normalizedValue: v,
    valueHash: `h:${v}`,
  });

  // The index stores a pair once. Asked in the other order it must still be
  // found, or half of all pairs would answer "do not match".
  it('finds a pair whichever way round it is asked', async () => {
    expect(canonicalPair('b', 'a')).toEqual(['a', 'b']);
    const { service, prisma } = build();
    const pair = await service.explain('b', 'a');
    expect(prisma.correlationPairSignature.findUnique).toHaveBeenCalledWith({
      where: { aId_bId: { aId: 'a', bId: 'b' } },
    });
    expect([pair.a.id, pair.b.id]).toEqual(['a', 'b']);
  });

  it('explains the score from the engine, not from a drawn link', async () => {
    const { service, prisma } = build();
    const pair = await service.explain('a', 'b');
    expect(pair.weighted).toBe(pair.waterfall.total);
    expect(pair.fields[0]).toMatchObject({
      label: 'email',
      sharedValues: [{ value: 'jane@x.at', valueHash: 'h:jane@x.at' }],
      differs: false,
    });
    expect(prisma.edge.findFirst.mock.calls[0][0].where).toMatchObject({
      relationType: {
        in: ['related', 'likely_duplicate', 'identical_content'],
      },
      origin: { not: 'MANUAL' },
    });
  });

  it('keeps the values from someone who may not read them', async () => {
    const { service, prisma } = build({ mayRead: false });
    const pair = await service.explain('a', 'b');
    expect(pair).toMatchObject({ fields: [], valuesHidden: true });
    expect(pair.waterfall.rows).not.toHaveLength(0);
    expect(prisma.assetCorrelationValue.findMany).not.toHaveBeenCalled();
  });

  it('says so when two assets do not match', async () => {
    await expect(
      build({ signature: null }).service.explain('a', 'b'),
    ).rejects.toThrow(NotFoundException);
    await expect(build().service.explain('a', 'a')).rejects.toThrow(
      NotFoundException,
    );
  });
});
