import { Prisma } from '@prisma/client';
import type { DetectedColumn } from '../governance/governance-rules';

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

/** What `FINDING_LEVEL_FIELDS` selects, for `protectedColumns`. */
export interface FindingLevelFields {
  column: string | null;
  detector_level: string | null;
  detector_columns: string[] | null;
  detector_schema: { type?: unknown; entities?: unknown } | null;
}

/**
 * What says which columns a finding protects (GOV §5.1): the column it names
 * and, from `custom_detectors d`, its detector's level, the columns that
 * lists and what kind of detector it is. Pair with `FINDING_LEVEL_GROUP_BY`
 * in grouped queries. Never the whole schema: a code detector's holds its
 * notebook.
 */
export const FINDING_LEVEL_FIELDS = Prisma.sql`
  in_column.name AS column,
  d.column_classification AS detector_level,
  d.classified_columns AS detector_columns,
  CASE WHEN d.column_classification IS NULL THEN NULL
       ELSE jsonb_build_object('type', d.pipeline_schema->'type',
                               'entities', d.pipeline_schema->'entities')
   END AS detector_schema`;

/** Matching `GROUP BY` terms for `FINDING_LEVEL_FIELDS`, avoiding positional indices. */
export const FINDING_LEVEL_GROUP_BY = Prisma.sql`
  in_column.name,
  d.column_classification,
  d.classified_columns,
  detector_schema`;

/** A row of `FINDING_LEVEL_FIELDS`, as `protectedColumns` takes it. */
export function detectedColumn(row: FindingLevelFields): DetectedColumn {
  return {
    column: row.column,
    detectorLevel: row.detector_level,
    detectorColumns: row.detector_columns,
    detectorSchema: row.detector_schema,
  };
}
