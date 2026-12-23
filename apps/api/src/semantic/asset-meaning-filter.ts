import { BadRequestException } from '@nestjs/common';
import { GlossaryEntityType, GlossaryTermKind, Prisma } from '@prisma/client';

/**
 * Glossary schemes as an asset filter: a scheme is named by its key, the
 * entities of a type by `entity:<TYPE>`, and concepts in no scheme by `-`.
 */
export const NO_SCHEME = '-';
const ENTITY = 'entity:';

export interface SchemeFilter {
  schemes: string[];
  entityTypes: GlossaryEntityType[];
  none: boolean;
}

/** The schemes asked for; null when the filter names none. */
export function parseSchemes(value: unknown): SchemeFilter | null {
  const asked = Array.isArray(value) ? value.map(String).filter(Boolean) : [];
  if (!asked.length) return null;
  const types = asked
    .filter((d) => d.startsWith(ENTITY))
    .map((d) => d.slice(ENTITY.length).toUpperCase());
  const unknown = types.filter(
    (type) => !(Object.values(GlossaryEntityType) as string[]).includes(type),
  );
  if (unknown.length) {
    throw new BadRequestException(
      `entity: is followed by one of ${Object.values(GlossaryEntityType).join(', ')}; got ${unknown.join(', ')}`,
    );
  }
  return {
    schemes: asked.filter((d) => d !== NO_SCHEME && !d.startsWith(ENTITY)),
    entityTypes: types as GlossaryEntityType[],
    none: asked.includes(NO_SCHEME),
  };
}

/** The filter on `glossary_terms`, for Prisma. */
export function schemeTermWhere(
  filter: SchemeFilter,
): Prisma.GlossaryTermWhereInput {
  const { schemes, entityTypes, none } = filter;
  return {
    OR: [
      ...(schemes.length
        ? [
            {
              kind: GlossaryTermKind.CONCEPT,
              scheme: { key: { in: schemes } },
            },
          ]
        : []),
      ...(entityTypes.length
        ? [{ kind: GlossaryTermKind.ENTITY, entityType: { in: entityTypes } }]
        : []),
      ...(none ? [{ kind: GlossaryTermKind.CONCEPT, schemeId: null }] : []),
    ],
  };
}

/** The same as a condition on `glossary_terms t`. */
export function schemeTermSql(filter: SchemeFilter): Prisma.Sql {
  const { schemes, entityTypes, none } = filter;
  const parts: Prisma.Sql[] = [];
  if (schemes.length) {
    parts.push(Prisma.sql`(t.kind = 'CONCEPT' AND t.scheme_id IN (
      SELECT id FROM glossary_schemes WHERE key = ANY(${schemes}::text[])))`);
  }
  if (entityTypes.length) {
    parts.push(
      Prisma.sql`(t.kind = 'ENTITY' AND t.entity_type::text = ANY(${entityTypes}::text[]))`,
    );
  }
  if (none) {
    parts.push(Prisma.sql`(t.kind = 'CONCEPT' AND t.scheme_id IS NULL)`);
  }
  return Prisma.sql`(${Prisma.join(parts, ' OR ')})`;
}

const OWN_TERM_LINKS = Prisma.sql`
  SELECT l.asset_id, l.term_id AS ref_id FROM asset_terms l WHERE l.gone_at IS NULL`;

const PRODUCT_TERM_LINKS = Prisma.sql`
  SELECT p.backing_asset_id AS asset_id, g.glossary_term_id AS ref_id
  FROM data_product_glossary_terms g
  JOIN data_products d ON d.id = g.data_product_id AND d.lifecycle_status <> 'retired'
  JOIN data_product_output_ports p ON p.data_product_id = d.id
  WHERE p.backing_asset_id IS NOT NULL`;

/**
 * What each asset is linked to in the glossary, as `(asset_id, ref_id)` rows:
 * its own current links, and for a table a Data Product publishes, the terms
 * set on the product. An asset can have a term twice.
 */
export const TERM_LINKS_SQL = Prisma.sql`(${OWN_TERM_LINKS} UNION ALL ${PRODUCT_TERM_LINKS})`;

/**
 * The same rows for counting over a whole workspace: the union costs half as
 * much again there, so it is left out while no product has a term.
 */
export async function termLinksSql(prisma: {
  $queryRaw: <T>(sql: Prisma.Sql) => Promise<T>;
}): Promise<Prisma.Sql> {
  const [row] = await prisma.$queryRaw<Array<{ any: boolean }>>(
    Prisma.sql`SELECT EXISTS (${PRODUCT_TERM_LINKS}) AS "any"`,
  );
  return row?.any ? TERM_LINKS_SQL : Prisma.sql`(${OWN_TERM_LINKS})`;
}

/** The same for Prisma: assets linked to a term, themselves or through their product. */
export function termLinkWhere(
  term: Prisma.GlossaryTermWhereInput,
): Prisma.AssetWhereInput {
  return {
    OR: [
      { assetTerms: { some: { goneAt: null, term } } },
      {
        dataProductOutputPort: {
          is: {
            dataProduct: {
              lifecycleStatus: { not: 'retired' },
              glossaryTerms: { some: { glossaryTerm: term } },
            },
          },
        },
      },
    ],
  };
}
