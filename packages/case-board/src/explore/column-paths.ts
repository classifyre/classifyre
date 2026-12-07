/**
 * Column lineage, as a path: from one column, everything it is computed from
 * (upstream, as far as the canvas knows) and everything computed from it
 * (downstream). Column names are compared case-folded, as the API does: the
 * catalog says ORDERS.ID where the view's SQL said id. Pure: no React.
 */

import type { TableCardColumn } from "../table/table-card";
import type { ExploreAsset, ExploreColumnLink } from "./model";

/** One column of one asset, as a key: `<assetId>::<column, lower-cased>`. */
export const columnKey = (assetId: string, column: string): string => `${assetId}::${column.toLowerCase()}`;

export interface ColumnPathStep {
  link: ExploreColumnLink;
  /** Hops from the column asked about: 1 is a direct input or output. */
  depth: number;
}

export interface ColumnPath {
  /** The column asked about (`columnKey`). */
  origin: string;
  /** Every column on the path, the one asked about included (keys: `columnKey`). */
  columns: Set<string>;
  /** Every column link on the path. */
  links: Set<string>;
  /** Every asset a column on the path belongs to. */
  assets: Set<string>;
  /** What it is computed from, nearest first. */
  upstream: ColumnPathStep[];
  /** What is computed from it, nearest first. */
  downstream: ColumnPathStep[];
}

/**
 * Walk a column's lineage both ways over the links the canvas has. Each way
 * is walked on its own (an upstream's other outputs are not on the path),
 * and a cycle stops where it closes.
 */
export function columnPath(links: readonly ExploreColumnLink[], assetId: string, column: string): ColumnPath {
  const into = new Map<string, ExploreColumnLink[]>();
  const outOf = new Map<string, ExploreColumnLink[]>();
  for (const l of links) {
    const t = columnKey(l.target, l.targetColumn);
    const s = columnKey(l.source, l.sourceColumn);
    into.set(t, [...(into.get(t) ?? []), l]);
    outOf.set(s, [...(outOf.get(s) ?? []), l]);
  }
  const start = columnKey(assetId, column);
  const columns = new Set<string>([start]);
  const linkIds = new Set<string>();
  const assets = new Set<string>([assetId]);

  const walk = (edges: Map<string, ExploreColumnLink[]>, next: (l: ExploreColumnLink) => [string, string]) => {
    const steps: ColumnPathStep[] = [];
    const seen = new Set<string>([start]);
    const walked = new Set<string>();
    let frontier = [start];
    for (let depth = 1; frontier.length > 0; depth++) {
      const after: string[] = [];
      for (const key of frontier) {
        for (const l of edges.get(key) ?? []) {
          if (walked.has(l.id)) continue;
          walked.add(l.id);
          steps.push({ link: l, depth });
          linkIds.add(l.id);
          const [id, col] = next(l);
          const k = columnKey(id, col);
          columns.add(k);
          assets.add(id);
          if (!seen.has(k)) {
            seen.add(k);
            after.push(k);
          }
        }
      }
      frontier = after;
    }
    return steps;
  };

  const upstream = walk(into, (l) => [l.source, l.sourceColumn]);
  const downstream = walk(outOf, (l) => [l.target, l.targetColumn]);
  return { origin: start, columns, links: linkIds, assets, upstream, downstream };
}

/** Per asset, the columns any link names (lower-cased). */
export function linkedColumns(links: readonly ExploreColumnLink[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (id: string, col: string) => {
    const set = out.get(id) ?? new Set<string>();
    set.add(col.toLowerCase());
    out.set(id, set);
  };
  for (const l of links) {
    add(l.source, l.sourceColumn);
    add(l.target, l.targetColumn);
  }
  return out;
}

export interface CardColumns {
  /** What the card draws, in this order. */
  shown: TableCardColumn[];
  /** How many are folded under "+N more". */
  folded: number;
}

/**
 * Which columns a table card shows. Folded: the ones lineage names, then the
 * keys, in the order the scan read them; the rest wait under "+N more".
 * Unfolded: every column. A column a link names that the scan did not record
 * (an upstream not scanned yet, a stale scan) is still drawn, so the line
 * has somewhere to land.
 */
export function cardColumns(
  asset: Pick<ExploreAsset, "columns">,
  linked: ReadonlySet<string> | undefined,
  expanded: boolean,
  fromLinks: readonly string[] = [],
): CardColumns {
  const all = [...(asset.columns ?? [])];
  const known = new Set(all.map((c) => c.name.toLowerCase()));
  for (const name of fromLinks) {
    if (!known.has(name.toLowerCase())) {
      known.add(name.toLowerCase());
      all.push({ name });
    }
  }
  if (expanded) return { shown: all, folded: 0 };
  // No column lineage picks any: the table's first columns, keys first.
  if (!linked?.size && !fromLinks.length) {
    const ordered = [...all.filter((c) => c.isPrimaryKey), ...all.filter((c) => !c.isPrimaryKey)];
    const shown = ordered.slice(0, CARD_PREVIEW_COLUMNS);
    return { shown, folded: all.length - shown.length };
  }
  const shown = all.filter((c) => linked?.has(c.name.toLowerCase()) || c.isPrimaryKey);
  return { shown, folded: all.length - shown.length };
}

/** Columns a table card shows when no column lineage picks them. */
export const CARD_PREVIEW_COLUMNS = 8;

/**
 * How an asset is drawn on Explore's canvas: on the lineage band (a starting
 * point, upstream or downstream), a table is a card with its columns and
 * anything else a card with its name; an upstream not scanned yet is a
 * column card only when column lines name its columns. Sideways assets
 * (duplicates, look-alikes) and the rest are square nodes (null).
 */
export function cardKind(
  asset: Pick<ExploreAsset, "side" | "columns" | "external">,
  linked: ReadonlySet<string> | undefined,
): "columns" | "plain" | null {
  if (asset.side !== "seed" && asset.side !== "up" && asset.side !== "down") return null;
  if ((asset.columns?.length ?? 0) > 0 || (linked?.size ?? 0) > 0) return "columns";
  return asset.external ? null : "plain";
}
