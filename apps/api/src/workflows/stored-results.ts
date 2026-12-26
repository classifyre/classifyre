import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Whose assets and findings a source shows. The results of a workflow are a
 * source of their own, kept as files in an S3 source: that one shows them too
 * (docs/prd/WF-workflows.md §5b). Where the published run put them counts, not
 * what was chosen for the next. Scans stay with the workflow.
 */
export async function sourcesShownFor(
  prisma: { workflowRun: Pick<PrismaClient['workflowRun'], 'findMany'> },
  sourceIds: string[],
): Promise<string[]> {
  if (!sourceIds.length) return sourceIds;
  const runs = await prisma.workflowRun.findMany({
    where: {
      storagePlace: { sourceId: { in: sourceIds } },
      publishedAt: { not: null },
      filesDeletedAt: null,
    },
    select: {
      id: true,
      workflow: { select: { sourceId: true, publishedRunId: true } },
    },
  });
  return [
    ...new Set([
      ...sourceIds,
      ...runs
        .filter(({ id, workflow }) => workflow.publishedRunId === id)
        .map(({ workflow }) => workflow.sourceId),
    ]),
  ];
}

/** {@link sourcesShownFor} in SQL; `ids` are the placeholders of the sources. */
export const resultsKeptInSql = (ids: string): string =>
  `SELECT w.source_id FROM workflows w JOIN workflow_runs r ON r.id = w.published_run_id JOIN storage_places p ON p.id = r.storage_place_id WHERE p.source_id IN (${ids})`;

/** The same as a filter; one source stays the plain comparison it was. */
export function sourceIdFilter(
  sourceIds: string[],
): string | Prisma.StringFilter {
  return sourceIds.length === 1 ? sourceIds[0] : { in: sourceIds };
}

/** Search filters with every source replaced by the ones it shows. */
export async function withSourcesShown<T extends { sourceId?: string[] }>(
  prisma: Parameters<typeof sourcesShownFor>[0],
  filters: T | undefined,
): Promise<T | undefined> {
  // A single value in the address arrives as plain text.
  const asked = filters?.sourceId as string[] | string | undefined;
  const ids = (Array.isArray(asked) ? asked : [asked ?? '']).filter(Boolean);
  if (!filters || !ids.length) return filters;
  return { ...filters, sourceId: await sourcesShownFor(prisma, ids) };
}
