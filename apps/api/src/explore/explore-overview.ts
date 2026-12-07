/**
 * The Explore overview (Discover Assets): every asset a filter matches, as a
 * map you open in place. An asset is drawn inside exactly one *visible node*:
 *
 *   s:<sourceId>                       its source, until that is opened
 *   g:<sourceId>/<schema>              its schema (empty: none), until opened
 *   b:<sourceId>/<schema>/<bucket>     a name bucket, only for a schema holding
 *                                      more than CLUSTER_SPLIT matches
 *   a:<assetId>                        the asset itself
 *
 * Nothing is dropped and nothing is capped: an unopened node carries its
 * counts, and lineage is summed between whatever is visible.
 */

/** A schema with more matches than this opens into name buckets first. */
export const CLUSTER_SPLIT = 2000;
/** How many nodes the default view aims to stay under. */
export const VISIBLE_TARGET = 400;
/** A small workspace opens all the way down to its assets by default. */
export const SMALL_WORKSPACE = 2000;
/** Hybrid search ranks rather than filters: the map takes this many of its best. */
export const RANKED_TOP = 2000;

export type OverviewNodeKind = 'source' | 'schema' | 'bucket' | 'asset';

export interface ParsedOverviewKey {
  kind: OverviewNodeKind;
  sourceId: string | null;
  schema: string | null;
  bucket: string | null;
  assetId: string | null;
}

export const overviewKey = {
  source: (sourceId: string) => `s:${sourceId}`,
  schema: (sourceId: string, schema: string | null) =>
    `g:${sourceId}/${schema ?? ''}`,
  bucket: (sourceId: string, schema: string | null, bucket: string) =>
    `b:${sourceId}/${schema ?? ''}/${bucket}`,
  asset: (assetId: string) => `a:${assetId}`,
};

/** A key back into its parts; null for anything that is not one. */
export function parseOverviewKey(key: string): ParsedOverviewKey | null {
  const kind = key.slice(0, 2);
  const rest = key.slice(2);
  if (!rest) return null;
  const none = { sourceId: null, schema: null, bucket: null, assetId: null };
  if (kind === 's:') return { ...none, kind: 'source', sourceId: rest };
  if (kind === 'a:') return { ...none, kind: 'asset', assetId: rest };
  // A source id is a UUID: the first slash ends it.
  const slash = rest.indexOf('/');
  if (slash <= 0) return null;
  const sourceId = rest.slice(0, slash);
  const tail = rest.slice(slash + 1);
  if (kind === 'g:') {
    return { ...none, kind: 'schema', sourceId, schema: tail || null };
  }
  if (kind === 'b:') {
    // The bucket is the last part; a schema may itself hold slashes.
    const last = tail.lastIndexOf('/');
    if (last < 0) return null;
    return {
      ...none,
      kind: 'bucket',
      sourceId,
      schema: tail.slice(0, last) || null,
      bucket: tail.slice(last + 1),
    };
  }
  return null;
}

/**
 * The name bucket of an asset: the first character of its own name (a
 * table's after its schema, a file's after its folder) — a letter, `0-9`,
 * or `#`. {@link BUCKET_SQL} is the same rule in SQL.
 */
export function bucketOf(name: string, schema: string | null): string {
  const own = schema ? name.replace(/^.*\./, '') : name.replace(/^.*\//, '');
  const first = own.charAt(0).toLowerCase();
  if (/[a-z]/.test(first)) return first;
  if (/[0-9]/.test(first)) return '0-9';
  return '#';
}

/** {@link bucketOf} over `assets a`. */
export const BUCKET_SQL = `(CASE
  WHEN lower(left(CASE WHEN a.schema_name IS NOT NULL THEN regexp_replace(a.name, '^.*\\.', '') ELSE regexp_replace(a.name, '^.*/', '') END, 1)) ~ '^[a-z]$'
    THEN lower(left(CASE WHEN a.schema_name IS NOT NULL THEN regexp_replace(a.name, '^.*\\.', '') ELSE regexp_replace(a.name, '^.*/', '') END, 1))
  WHEN left(CASE WHEN a.schema_name IS NOT NULL THEN regexp_replace(a.name, '^.*\\.', '') ELSE regexp_replace(a.name, '^.*/', '') END, 1) ~ '^[0-9]$'
    THEN '0-9'
  ELSE '#'
END)`;

/**
 * What to open when the person has opened nothing yet: everything for a small
 * workspace, the sources down to their schemas when those fit the view, the
 * sources alone otherwise. A single source is always opened. A schema above
 * {@link CLUSTER_SPLIT} is never opened by default.
 */
export function chooseDefaultExpansion(
  groups: Array<{ sourceId: string; schema: string | null; total: number }>,
): string[] {
  const sources = [...new Set(groups.map((g) => g.sourceId))];
  const total = groups.reduce((sum, g) => sum + g.total, 0);
  if (total <= SMALL_WORKSPACE) {
    const opened: string[] = [];
    for (const sourceId of sources) {
      opened.push(overviewKey.source(sourceId));
      for (const g of groups) {
        if (g.sourceId === sourceId && g.total <= CLUSTER_SPLIT) {
          opened.push(overviewKey.schema(sourceId, g.schema));
        }
      }
    }
    return opened;
  }
  if (sources.length === 1 || groups.length <= VISIBLE_TARGET) {
    return sources.map(overviewKey.source);
  }
  return [];
}

export interface OverviewNodeRow {
  k: string;
  name: string | null;
  asset_type: string | null;
  source_id?: string | null;
  schema_name?: string | null;
  source_name?: string | null;
  total: number | bigint;
  connected: number | bigint;
  findings: number | bigint;
}

export interface OverviewEdgeRow {
  from_key: string;
  to_key: string;
  count: number | bigint;
}

export interface OverviewNode {
  key: string;
  kind: OverviewNodeKind;
  label: string;
  sourceId: string;
  schema: string | null;
  bucket: string | null;
  assetId: string | null;
  assetType: string | null;
  total: number;
  connected: number;
  findings: number;
}

export interface OverviewEdge {
  from: string;
  to: string;
  count: number;
}

export interface OverviewResponse {
  total: number;
  ranked: boolean;
  expanded: string[];
  nodes: OverviewNode[];
  edges: OverviewEdge[];
}

/** The SQL rows as the response: each node named, lineage inside a node dropped. */
export function toOverviewResponse(input: {
  total: number;
  ranked: boolean;
  expanded: string[];
  nodeRows: OverviewNodeRow[];
  edgeRows: OverviewEdgeRow[];
}): OverviewResponse {
  const nodes = input.nodeRows.flatMap((row): OverviewNode[] => {
    const parsed = parseOverviewKey(row.k);
    if (!parsed) return [];
    const sourceId = parsed.sourceId ?? row.source_id ?? '';
    const schema =
      parsed.kind === 'asset' ? (row.schema_name ?? null) : parsed.schema;
    const label =
      parsed.kind === 'source'
        ? (row.source_name ?? sourceId)
        : parsed.kind === 'schema'
          ? (schema ?? '')
          : parsed.kind === 'bucket'
            ? (parsed.bucket ?? '')
            : (row.name ?? parsed.assetId ?? '');
    return [
      {
        key: row.k,
        kind: parsed.kind,
        label,
        sourceId,
        schema,
        bucket: parsed.bucket,
        assetId: parsed.assetId,
        assetType: parsed.kind === 'asset' ? (row.asset_type ?? null) : null,
        total: Number(row.total),
        connected: Number(row.connected),
        findings: Number(row.findings),
      },
    ];
  });
  const edges = input.edgeRows
    .filter((row) => row.from_key !== row.to_key)
    .map((row) => ({
      from: row.from_key,
      to: row.to_key,
      count: Number(row.count),
    }));
  return {
    total: input.total,
    ranked: input.ranked,
    expanded: input.expanded,
    nodes,
    edges,
  };
}
