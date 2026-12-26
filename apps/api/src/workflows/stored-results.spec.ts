import {
  resultsKeptInSql,
  sourceIdFilter,
  sourcesShownFor,
  withSourcesShown,
} from './stored-results';

const run = (id: string, sourceId: string, publishedRunId = id) => ({
  id,
  workflow: { sourceId, publishedRunId },
});
const findMany = jest.fn(
  ({ where }: { where: { storagePlace: { sourceId: { in: string[] } } } }) =>
    Promise.resolve(
      where.storagePlace.sourceId.in.includes('files')
        ? [
            run('r-1', 'results-1'),
            run('r-2', 'results-2'),
            // Published here once; the results of today are elsewhere.
            run('r-3', 'results-3', 'r-4'),
          ]
        : [],
    ),
);
const prisma = { workflowRun: { findMany } } as unknown as Parameters<
  typeof sourcesShownFor
>[0];

describe('what a source shows', () => {
  it('is itself, where nothing is kept', async () => {
    expect(await sourcesShownFor(prisma, ['lake'])).toEqual(['lake']);
    expect(sourceIdFilter(['lake'])).toBe('lake');
  });

  it('is also the results readers see now that are kept in it', async () => {
    const shown = await sourcesShownFor(prisma, ['files']);
    expect(shown).toEqual(['files', 'results-1', 'results-2']);
    expect(sourceIdFilter(shown)).toEqual({ in: shown });
    expect(resultsKeptInSql('$1')).toContain('r.id = w.published_run_id');
  });

  it('leaves the other filters, and a search without a source, as they are', async () => {
    expect(
      await withSourcesShown(prisma, { sourceId: ['files'], status: ['OPEN'] }),
    ).toEqual({
      sourceId: ['files', 'results-1', 'results-2'],
      status: ['OPEN'],
    });
    const none: { sourceId?: string[]; status: string[] } = {
      status: ['OPEN'],
    };
    expect(await withSourcesShown(prisma, none)).toBe(none);
    expect(await withSourcesShown(prisma, undefined)).toBeUndefined();
  });
});
