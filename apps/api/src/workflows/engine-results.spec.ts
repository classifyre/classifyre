import {
  sourceIdFilter,
  sourcesShownFor,
  withSourcesShown,
} from './engine-results';

const prisma = {
  workflow: {
    findMany: jest.fn(
      ({ where }: { where: { engineSourceId: { in: string[] } } }) =>
        Promise.resolve(
          where.engineSourceId.in.includes('spark')
            ? [{ sourceId: 'results-1' }, { sourceId: 'results-2' }]
            : [],
        ),
    ),
  },
} as unknown as Parameters<typeof sourcesShownFor>[0];

describe('what a source shows', () => {
  it('is itself, for a source that holds data', async () => {
    expect(await sourcesShownFor(prisma, ['lake'])).toEqual(['lake']);
    expect(sourceIdFilter(['lake'])).toBe('lake');
  });

  it('is what the workflows on it built, for Spark', async () => {
    const shown = await sourcesShownFor(prisma, ['spark']);
    expect(shown).toEqual(['spark', 'results-1', 'results-2']);
    expect(sourceIdFilter(shown)).toEqual({ in: shown });
  });

  it('leaves the other filters, and a search without a source, as they are', async () => {
    expect(
      await withSourcesShown(prisma, { sourceId: ['spark'], status: ['OPEN'] }),
    ).toEqual({
      sourceId: ['spark', 'results-1', 'results-2'],
      status: ['OPEN'],
    });
    const none: { sourceId?: string[]; status: string[] } = {
      status: ['OPEN'],
    };
    expect(await withSourcesShown(prisma, none)).toBe(none);
    expect(await withSourcesShown(prisma, undefined)).toBeUndefined();
  });
});
