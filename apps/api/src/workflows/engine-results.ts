import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Whose assets, findings and scans a source shows. A source that runs code
 * (Spark) holds nothing itself: the tables built on it belong to the workflows
 * that run there, each with a source of its own (docs/prd/WF-workflows.md
 * §5b). Every other source is only itself.
 */
export async function sourcesShownFor(
  prisma: { workflow: Pick<PrismaClient['workflow'], 'findMany'> },
  sourceIds: string[],
): Promise<string[]> {
  if (!sourceIds.length) return sourceIds;
  const onThem = await prisma.workflow.findMany({
    where: { engineSourceId: { in: sourceIds } },
    select: { sourceId: true },
  });
  return [...new Set([...sourceIds, ...onThem.map((one) => one.sourceId)])];
}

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
