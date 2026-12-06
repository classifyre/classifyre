/**
 * Column lineage for a canvas: the columns of the tables it shows and the
 * field-level data-flow edges into and out of them. Pure: the service reads
 * the rows, these shape them.
 *
 * Column lineage rides on dataset edges (`granularity = FIELD`) rather than
 * living as column nodes, so a canvas reads it with one query over the edges
 * already touching what it draws, both directions, and draws column to
 * column itself.
 */

import type {
  ExploreColumnDto,
  ExploreColumnEdgeDto,
  ExploreFieldMappingDto,
} from './explore.dto';

/** Assets one request may ask about. */
export const EXPLORE_COLUMNS_MAX_ASSETS = 80;
/** Field-level edges read for one request. */
export const EXPLORE_COLUMN_EDGE_LIMIT = 600;

export const FIELD_TRANSFORMS = [
  'IDENTITY',
  'TRANSFORMED',
  'AGGREGATED',
  'MAPPED',
  'INDIRECT',
] as const;

/** `metadata.columns` as the tabular sources write it, with keys and nullability. */
export function exploreColumnsOf(metadata: unknown): ExploreColumnDto[] {
  const columns = (metadata as { columns?: unknown } | null)?.columns;
  if (!Array.isArray(columns)) return [];
  const out: ExploreColumnDto[] = [];
  const seen = new Set<string>();
  for (const raw of columns) {
    const column =
      typeof raw === 'string'
        ? { name: raw }
        : raw && typeof raw === 'object'
          ? (raw as Record<string, unknown>)
          : null;
    const name = typeof column?.name === 'string' ? column.name : '';
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const entry: ExploreColumnDto = { name };
    if (typeof column?.type === 'string' && column.type)
      entry.type = column.type;
    if (column?.is_primary_key === true || column?.isPrimaryKey === true) {
      entry.isPrimaryKey = true;
    }
    if (typeof column?.nullable === 'boolean') entry.nullable = column.nullable;
    out.push(entry);
  }
  return out;
}

/** One stored mapping, cleaned: unknown types read as TRANSFORMED, no downstream as INDIRECT. */
export function toFieldMapping(raw: unknown): ExploreFieldMappingDto | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  const strings = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((v): v is string => typeof v === 'string' && v.length > 0)
      : [];
  const downstream =
    typeof m.downstream === 'string' && m.downstream ? m.downstream : null;
  const stated =
    typeof m.type === 'string' &&
    (FIELD_TRANSFORMS as readonly string[]).includes(m.type)
      ? m.type
      : 'TRANSFORMED';
  const upstreams = strings(m.upstreams);
  if (!downstream && upstreams.length === 0) return null;
  return {
    downstream,
    upstreams,
    transform: typeof m.transform === 'string' ? m.transform : null,
    steps: strings(m.steps),
    type: downstream ? stated : 'INDIRECT',
  };
}

export interface FieldEdgeRow {
  id: string;
  from_type: string;
  from_id: string;
  to_id: string;
  field_mappings: unknown;
  method: string;
  confidence: unknown;
  evidence: unknown;
}

/** A stored field-level edge as the canvas reads it; null when it maps no column. */
export function toColumnEdge(
  row: FieldEdgeRow,
  externalLabel: (urn: string) => string,
  labelOf: (assetId: string) => string | undefined = () => undefined,
): ExploreColumnEdgeDto | null {
  const mappings = (Array.isArray(row.field_mappings) ? row.field_mappings : [])
    .map(toFieldMapping)
    .filter((m): m is ExploreFieldMappingDto => m !== null);
  if (mappings.length === 0) return null;
  const evidence =
    row.evidence && typeof row.evidence === 'object'
      ? (row.evidence as { sql?: unknown })
      : {};
  const external = row.from_type !== 'asset';
  const confidence = Number(row.confidence);
  return {
    id: row.id,
    fromId: row.from_id,
    fromType: external ? 'external' : 'asset',
    fromLabel: external
      ? externalLabel(row.from_id)
      : (labelOf(row.from_id) ?? row.from_id),
    toId: row.to_id,
    toLabel: labelOf(row.to_id) ?? row.to_id,
    method: row.method,
    confidence: Number.isFinite(confidence) ? confidence : 0,
    mappings,
    sql: typeof evidence.sql === 'string' ? evidence.sql : null,
  };
}
