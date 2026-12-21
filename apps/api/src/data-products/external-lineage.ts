import type { UpstreamColumn } from '../data-query/dataset-floor';

/**
 * Where an external port's table comes from, read from the lineage graph the
 * scanners, custom sources and source augmentations already write (FLOW
 * edges, with field mappings when the column lineage is known). Nothing is
 * stored apart: an external Data Product reads lineage, it never keeps its
 * own copy of it.
 */

/** A FLOW edge into an asset, as the walk needs it. */
export interface LineageEdgeRow {
  fromId: string;
  toId: string;
  /** `FIELD` edges carry `fieldMappings`; `DATASET` edges only link tables. */
  granularity: 'FIELD' | 'DATASET';
  fieldMappings: unknown;
}

/** How much of the table's origin the graph knows. */
export type LineageCoverage = 'column' | 'table' | 'none';

export interface TracedLineage {
  /** Per contracted column (lower case), the upstream columns it comes from. */
  upstreamsOf: Map<string, UpstreamColumn[]>;
  /** Columns that shaped the rows (filters, joins, groupings) upstream. */
  indirect: UpstreamColumn[];
  /** Every upstream table found, nearest first. */
  assetIds: string[];
  coverage: LineageCoverage;
}

/** The deepest the walk goes, as the column lineage view does. */
export const LINEAGE_MAX_DEPTH = 5;

interface Mapping {
  downstream?: string | null;
  upstreams?: string[];
  type?: string | null;
}

const fold = (name: string) => name.toLowerCase();

function mappingsOf(value: unknown): Mapping[] {
  return Array.isArray(value)
    ? value.filter((m): m is Mapping => Boolean(m) && typeof m === 'object')
    : [];
}

const isIndirect = (m: Mapping) =>
  m.downstream == null || m.type === 'INDIRECT';

/**
 * Walk FLOW edges up from `targetAssetId`, `columns` first. A column's
 * upstreams are followed only through field mappings, so a masked or
 * restricted column upstream carries only to the columns made from it; a
 * table-level edge adds the table to `assetIds` and no column.
 */
export async function traceLineage(input: {
  targetAssetId: string;
  columns: readonly string[];
  /** FLOW edges into these assets (asset to asset only). */
  edgesInto: (assetIds: string[]) => Promise<LineageEdgeRow[]>;
  maxDepth?: number;
}): Promise<TracedLineage> {
  const maxDepth = Math.min(input.maxDepth ?? LINEAGE_MAX_DEPTH, 10);
  const upstreamsOf = new Map<string, UpstreamColumn[]>();
  const indirect: UpstreamColumn[] = [];
  const assetIds: string[] = [];
  const seenAsset = new Set<string>([input.targetAssetId]);
  let sawField = false;

  // (asset, column) still to explain, each tagged with the contracted
  // column it explains.
  type Want = { assetId: string; column: string; root: string };
  let frontier: Want[] = input.columns.map((c) => ({
    assetId: input.targetAssetId,
    column: fold(c),
    root: fold(c),
  }));
  const seen = new Set(frontier.map((w) => `${w.assetId}\u0000${w.column}`));
  let tables = new Set<string>([input.targetAssetId]);

  for (let depth = 1; depth <= maxDepth && tables.size; depth++) {
    const rows = (await input.edgesInto([...tables])).filter(
      (row) => row.fromId !== row.toId,
    );
    if (!rows.length) break;
    const nextTables = new Set<string>();
    const next: Want[] = [];
    for (const row of rows) {
      if (!seenAsset.has(row.fromId)) {
        seenAsset.add(row.fromId);
        assetIds.push(row.fromId);
      }
      nextTables.add(row.fromId);
      if (row.granularity !== 'FIELD') continue;
      const mappings = mappingsOf(row.fieldMappings);
      const wanted = frontier.filter((w) => w.assetId === row.toId);
      if (!mappings.length) continue;
      sawField = true;
      for (const mapping of mappings.filter(isIndirect)) {
        for (const upstream of mapping.upstreams ?? []) {
          const column = fold(upstream);
          if (
            !indirect.some(
              (u) => u.assetId === row.fromId && u.column === column,
            )
          ) {
            indirect.push({ assetId: row.fromId, column });
          }
        }
      }
      for (const want of wanted) {
        for (const mapping of mappings) {
          if (isIndirect(mapping)) continue;
          if (fold(mapping.downstream!) !== want.column) continue;
          for (const upstream of mapping.upstreams ?? []) {
            const column = fold(upstream);
            const list = upstreamsOf.get(want.root) ?? [];
            if (
              !list.some((u) => u.assetId === row.fromId && u.column === column)
            ) {
              list.push({ assetId: row.fromId, column });
              upstreamsOf.set(want.root, list);
            }
            const key = `${row.fromId}\u0000${column}`;
            if (seen.has(key)) continue;
            seen.add(key);
            next.push({ assetId: row.fromId, column, root: want.root });
          }
        }
      }
    }
    frontier = next;
    tables = new Set(
      [...nextTables].filter((id) => id !== input.targetAssetId),
    );
  }

  // Column lineage only when it explains every contracted column: a field
  // mapping for one column says nothing about where the others come from.
  const coverage: LineageCoverage = !assetIds.length
    ? 'none'
    : sawField && input.columns.every((c) => upstreamsOf.has(fold(c)))
      ? 'column'
      : 'table';
  return { upstreamsOf, indirect, assetIds, coverage };
}

const COVERAGE_RANK: Record<LineageCoverage, number> = {
  none: 0,
  table: 1,
  column: 2,
};

function asCoverage(value: string | null | undefined): LineageCoverage {
  return value === 'column' || value === 'table' ? value : 'none';
}

/**
 * The lineage an external port keeps after a scan: what it had, plus what the
 * graph shows now. Lineage only ever adds masks and refusals between two
 * publishes; an edge a rescan lost, or a walk cut short, takes none away.
 */
export function grownLineage<
  C extends { name: string; upstreams: readonly UpstreamColumn[] },
>(
  port: {
    lineageInputs?: readonly string[] | null;
    lineageCoverage?: string | null;
  },
  columns: readonly C[],
  traced: Pick<TracedLineage, 'upstreamsOf' | 'assetIds' | 'coverage'>,
): { columns: C[]; inputs: string[]; coverage: LineageCoverage } {
  const merged = columns.map((column) => {
    const upstreams = [...column.upstreams];
    for (const found of traced.upstreamsOf.get(fold(column.name)) ?? []) {
      const known = upstreams.some(
        (u) => u.assetId === found.assetId && fold(u.column) === found.column,
      );
      if (!known) upstreams.push(found);
    }
    return { ...column, upstreams };
  });
  const before = asCoverage(port.lineageCoverage);
  return {
    columns: merged,
    inputs: [...new Set([...(port.lineageInputs ?? []), ...traced.assetIds])],
    coverage:
      COVERAGE_RANK[traced.coverage] >= COVERAGE_RANK[before]
        ? traced.coverage
        : before,
  };
}

/** A safe SQL identifier for the explicit column list of an external port. */
export function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/**
 * The SQL an external port runs: the contracted columns of one table, never
 * a whole row, so a column added to the table later is not shared by itself.
 */
export function externalPortSql(
  tableSqlName: string,
  columns: readonly string[],
): string {
  return `SELECT ${columns.map(quoteIdentifier).join(', ')} FROM ${tableSqlName}`;
}

/**
 * The contracted columns that the table no longer has, or has with another
 * type: an external port stops serving until its owner looks at it.
 */
export function contractDrift(
  contracted: readonly { name: string; type: string | null }[],
  current: readonly { name: string; type?: string | null }[],
): { missing: string[]; retyped: string[] } {
  const now = new Map(current.map((c) => [fold(c.name), c.type ?? null]));
  const missing: string[] = [];
  const retyped: string[] = [];
  for (const column of contracted) {
    const key = fold(column.name);
    if (!now.has(key)) {
      missing.push(column.name);
      continue;
    }
    const type = now.get(key);
    if (type && column.type && fold(type) !== fold(column.type)) {
      retyped.push(column.name);
    }
  }
  return { missing, retyped };
}

/**
 * The columns of SQL that `externalPortSql` wrote for `tableSqlName`; null
 * for any other SQL. An external port runs only SQL of that one shape.
 */
export function parseExternalPortSql(
  sql: string,
  tableSqlName: string,
): string[] | null {
  const text = sql.trim();
  const suffix = ` FROM ${tableSqlName}`;
  if (!text.startsWith('SELECT ') || !text.endsWith(suffix)) return null;
  const list = text.slice('SELECT '.length, text.length - suffix.length);
  const columns: string[] = [];
  const pattern = /"((?:[^"]|"")*)"(, |$)/y;
  let at = 0;
  while (at < list.length) {
    pattern.lastIndex = at;
    const match = pattern.exec(list);
    if (!match) return null;
    columns.push(match[1].replace(/""/g, '"'));
    at = pattern.lastIndex;
    if (match[2] === '' && at !== list.length) return null;
  }
  if (!columns.length) return null;
  return externalPortSql(tableSqlName, columns) === text ? columns : null;
}
