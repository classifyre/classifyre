import type { GlossaryProperty, Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma.service';
import type { Model, ModelTerm } from './glossary-model';

export const MODEL_TERM = {
  id: true,
  key: true,
  previousKeys: true,
  term: true,
  kind: true,
  modelKind: true,
  valueBase: true,
  status: true,
  definition: true,
  aliases: true,
  origin: true,
  sourceIri: true,
  modelExtras: true,
  schemeId: true,
  scheme: { select: { id: true, key: true, name: true, color: true } },
} as const satisfies Prisma.GlossaryTermSelect;

export type StoredTerm = Prisma.GlossaryTermGetPayload<{
  select: typeof MODEL_TERM;
}> &
  ModelTerm;

export type StoredModel = Model<StoredTerm, GlossaryProperty>;

type Reader = Pick<
  PrismaService,
  'glossaryTerm' | 'glossaryRelation' | 'glossaryProperty'
>;

/**
 * Every business object and value type of the workspace, with properties and
 * approved broader relations. They are written by hand, so there are few.
 */
export async function loadModel(prisma: Reader): Promise<StoredModel> {
  const terms = await prisma.glossaryTerm.findMany({
    where: { modelKind: { not: null } },
    select: MODEL_TERM,
    orderBy: { term: 'asc' },
  });
  if (!terms.length) {
    return { terms: new Map(), broader: new Map(), properties: new Map() };
  }
  const [relations, properties] = await Promise.all([
    prisma.glossaryRelation.findMany({
      where: {
        type: 'BROADER',
        status: 'APPROVED',
        from: { modelKind: { not: null } },
      },
      select: { fromTermId: true, toTermId: true },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.glossaryProperty.findMany({
      // What identifies an object comes first, then the order of writing.
      orderBy: [{ identifies: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }],
    }),
  ]);
  const group = <T, V>(
    rows: T[],
    key: (row: T) => string,
    of: (row: T) => V,
  ) => {
    const out = new Map<string, V[]>();
    for (const row of rows) {
      const at = key(row);
      const list = out.get(at);
      if (list) list.push(of(row));
      else out.set(at, [of(row)]);
    }
    return out;
  };
  return {
    terms: new Map(terms.map((term) => [term.id, term])),
    broader: group(
      relations,
      (row) => row.fromTermId,
      (row) => row.toTermId,
    ),
    properties: group(
      properties,
      (row) => row.objectTermId,
      (row) => row,
    ),
  };
}

/** Where a table says what it holds: the object, and a column per property. */
const HELD = {
  object: '$.tables.*.holds.termKey ? (@ == $wanted[*])',
  property: '$.tables.*.holds.properties.keyvalue().key ? (@ == $wanted[*])',
} as const;

/**
 * The Data Products that say one of their tables holds the object, by its
 * keys, or has a column for the property, by its id (B6): in the main version,
 * a version still served, or a draft.
 */
export async function productsHolding(
  prisma: Pick<PrismaService, '$queryRaw'>,
  what: keyof typeof HELD,
  wanted: readonly string[],
): Promise<{ name: string; published: boolean }[]> {
  const path = HELD[what];
  const vars = JSON.stringify({ wanted });
  return prisma.$queryRaw<{ name: string; published: boolean }[]>`
    WITH held AS (
      SELECT p.id, p.name, p.lifecycle_status,
             jsonb_path_exists(p.semantics, ${path}::jsonpath, ${vars}::jsonb)
               OR EXISTS (
                 SELECT 1 FROM data_product_versions v
                  WHERE v.data_product_id = p.id AND v.status = 'served'
                    AND jsonb_path_exists(v.semantics_snapshot, ${path}::jsonpath, ${vars}::jsonb)
               ) AS published,
             jsonb_path_exists(
               COALESCE(p.semantics_draft -> 'semantics', '{}'::jsonb),
               ${path}::jsonpath, ${vars}::jsonb
             ) AS drafted
        FROM data_products p
    )
    SELECT name,
           published AND lifecycle_status NOT IN ('proposed', 'draft', 'retired') AS published
      FROM held
     WHERE published OR drafted
     ORDER BY name`;
}
