import type { PrismaService } from '../prisma.service';

/** A glossary term as a table, a column or a Data Product names it. */
export interface TermRef {
  id: string;
  key: string;
  term: string;
}

const TERM = { id: true, key: true, term: true, status: true } as const;

/**
 * asset id → the terms its table is about, by name. What was linked by hand
 * counts at once, before the linker has run; a suggestion nobody took does
 * not, and neither does a deprecated term. A Data Product's table is about
 * what the product is about.
 */
export async function termsOfAssets(
  prisma: PrismaService,
  assetIds: readonly string[],
): Promise<Map<string, TermRef[]>> {
  const out = new Map<string, Map<string, TermRef>>();
  if (!assetIds.length) return new Map();
  const ids = [...new Set(assetIds)];
  const [linked, byHand, ports] = await Promise.all([
    prisma.assetTerm.findMany({
      where: {
        assetId: { in: ids },
        goneAt: null,
        method: { in: ['BINDING', 'DECLARED', 'MANUAL'] },
      },
      select: { assetId: true, term: { select: TERM } },
    }),
    prisma.glossaryReference.findMany({
      where: { entityType: 'asset', entityId: { in: ids }, role: 'ABOUT' },
      select: { entityId: true, term: { select: TERM } },
    }),
    prisma.dataProductOutputPort.findMany({
      where: { backingAssetId: { in: ids } },
      select: {
        backingAssetId: true,
        dataProduct: {
          select: {
            glossaryTerms: {
              where: { role: 'term' },
              orderBy: { position: 'asc' },
              select: { glossaryTerm: { select: TERM } },
            },
          },
        },
      },
    }),
  ]);
  const add = (assetId: string, term: TermRef & { status: string }) => {
    if (term.status === 'DEPRECATED') return;
    const terms = out.get(assetId) ?? new Map<string, TermRef>();
    terms.set(term.id, { id: term.id, key: term.key, term: term.term });
    out.set(assetId, terms);
  };
  for (const row of linked) add(row.assetId, row.term);
  for (const row of byHand) add(row.entityId, row.term);
  for (const port of ports) {
    for (const { glossaryTerm } of port.dataProduct.glossaryTerms) {
      add(port.backingAssetId!, glossaryTerm);
    }
  }
  return new Map(
    [...out].map(([assetId, terms]) => [
      assetId,
      [...terms.values()].sort((a, b) => a.term.localeCompare(b.term)),
    ]),
  );
}

/** asset id → column → the term the column carries. */
export async function termsOfColumns(
  prisma: PrismaService,
  assetIds: readonly string[],
): Promise<Map<string, Map<string, TermRef>>> {
  const out = new Map<string, Map<string, TermRef>>();
  if (!assetIds.length) return out;
  const notes = await prisma.assetColumnAnnotation.findMany({
    where: { assetId: { in: [...new Set(assetIds)] }, termId: { not: null } },
    select: { assetId: true, columnName: true, term: { select: TERM } },
  });
  for (const { assetId, columnName, term } of notes) {
    if (!term || term.status === 'DEPRECATED') continue;
    const columns = out.get(assetId) ?? new Map<string, TermRef>();
    columns.set(columnName, { id: term.id, key: term.key, term: term.term });
    out.set(assetId, columns);
  }
  return out;
}
