import { Prisma } from '@prisma/client';

/**
 * Which columns of a table a finding's value is in.
 *
 * A finding is one per value (`generateDetectionIdentity` leaves the column
 * out, so a person's review of a value outlives a renamed column). The same
 * value can still be in several columns, and each must be classified, or all
 * but one stay unmasked (docs/prd/DQ-data-query.md §5.8):
 * - `tabular_column_name`: the column of the mention the finding shows;
 * - `tabular_column_names`: every column, when there is more than one.
 */
export function tabularColumnsOf(metadata: unknown): string[] {
  if (!metadata || typeof metadata !== 'object') return [];
  const { tabular_column_name: one, tabular_column_names: many } =
    metadata as Record<string, unknown>;
  const names = [one, ...(Array.isArray(many) ? (many as unknown[]) : [])];
  return [
    ...new Set(
      names.filter((n): n is string => typeof n === 'string' && n !== ''),
    ),
  ].sort();
}

/**
 * `metadata` naming `known` columns too. Only ever adds: a later page or a
 * sampled run that sees the value in one column must not unmask another. The
 * list starts again when the finding is resolved and comes back.
 */
export function withTabularColumns<T extends object | null>(
  metadata: T,
  known: readonly string[],
): T | Record<string, unknown> {
  const own = tabularColumnsOf(metadata);
  const all = [...new Set([...own, ...known])].sort();
  if (all.length === own.length) return metadata;
  return {
    tabular_column_name: all[0],
    ...metadata,
    ...(all.length > 1 ? { tabular_column_names: all } : {}),
  };
}

/**
 * `FROM findings f` joined to one row per column each finding names, as
 * `in_column.name`; one row with a null name for a finding that names none.
 */
export const FINDING_COLUMNS_JOIN = Prisma.sql`
  CROSS JOIN LATERAL (
    SELECT f.metadata->>'tabular_column_name' AS name
    UNION
    SELECT jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(f.metadata->'tabular_column_names') = 'array'
           THEN f.metadata->'tabular_column_names'
           ELSE '[]'::jsonb END
    )
  ) AS in_column`;
