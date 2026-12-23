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
