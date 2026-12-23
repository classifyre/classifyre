/**
 * The Explore overview (Discover Assets): every asset a filter matches, as a
 * map read one level at a time. A *place* names a level:
 *
 *   (none)                    every source
 *   s:<sourceId>              a source: its schemas
 *   g:<sourceId>/<schema>     a schema (empty: none): its assets
 *
 * A level with a single choice is skipped, and one whose assets fit a screen
 * shows them at once. Nothing is dropped: what has no card is counted and
 * listed, and what the level is linked to elsewhere stands at its edge as an
 * *outside* node.
 */

/** A level of up to this many has a card for each. */
export const SHOW_ALL = 60;
/** Beyond that, this many cards: the most connected. */
export const CARDS = 40;
/** A place holding this few assets shows them, whatever its schemas. */
export const DIRECT = 40;
/** Places outside the level with a card of their own; the others share one. */
export const OUTSIDE_MAX = 12;
/** Hybrid search ranks rather than filters: the map takes this many of its best. */
export const RANKED_TOP = 2000;

export type OverviewShows = 'source' | 'schema' | 'asset';
/** `places`: the outside places beyond {@link OUTSIDE_MAX}, as one. */
export type OverviewNodeKind = OverviewShows | 'places';

export interface ParsedOverviewKey {
  kind: OverviewShows;
  sourceId: string | null;
  schema: string | null;
  assetId: string | null;
}

export const overviewKey = {
  source: (sourceId: string) => `s:${sourceId}`,
  schema: (sourceId: string, schema: string | null) =>
    `g:${sourceId}/${schema ?? ''}`,
  asset: (assetId: string) => `a:${assetId}`,
};

/** The card that stands for the outside places without one. */
const OTHER_PLACES = 'o:';

/** A key back into its parts; null for anything that is not one. */
export function parseOverviewKey(key: string): ParsedOverviewKey | null {
  const kind = key.slice(0, 2);
  const rest = key.slice(2);
  if (!rest) return null;
  const none = { sourceId: null, schema: null, assetId: null };
  if (kind === 's:') return { ...none, kind: 'source', sourceId: rest };
  if (kind === 'a:') return { ...none, kind: 'asset', assetId: rest };
  if (kind !== 'g:') return null;
  // A source id is a UUID: the first slash ends it.
  const slash = rest.indexOf('/');
  if (slash <= 0) return null;
  return {
    ...none,
    kind: 'schema',
    sourceId: rest.slice(0, slash),
    schema: rest.slice(slash + 1) || null,
  };
}

/** The matching assets of one schema of one source. */
export interface LevelGroup {
  sourceId: string;
  sourceName: string;
  sourceType: string;
  schema: string | null;
  total: number;
  connected: number;
  findings: number;
}

export interface OverviewStep {
  key: string;
  kind: 'source' | 'schema';
  label: string;
}

export interface OverviewLevel {
  /** The place shown; null for all of it. */
  at: string | null;
  shows: OverviewShows;
  sourceId: string | null;
  /** The schema shown (null: assets without one); undefined for every schema. */
  schema: string | null | undefined;
  trail: OverviewStep[];
}

/** Which level an address means, for what the filter matches. */
export function resolveLevel(
  at: string | null | undefined,
  groups: LevelGroup[],
  sourceNames: ReadonlyMap<string, string> = new Map(),
): OverviewLevel {
  const asked = at ? parseOverviewKey(at) : null;
  const sources = new Set(groups.map((g) => g.sourceId));
  const only = sources.size === 1 ? groups[0].sourceId : null;
  const sourceId = asked && asked.kind !== 'asset' ? asked.sourceId : only;
  const fits = (list: LevelGroup[]) =>
    list.reduce((sum, g) => sum + g.total, 0) <= DIRECT;

  if (!sourceId) {
    return {
      at: null,
      shows: fits(groups) ? 'asset' : 'source',
      sourceId: null,
      schema: undefined,
      trail: [],
    };
  }

  const inside = groups.filter((g) => g.sourceId === sourceId);
  const source: OverviewStep = {
    key: overviewKey.source(sourceId),
    kind: 'source',
    label: inside[0]?.sourceName ?? sourceNames.get(sourceId) ?? sourceId,
  };
  const unnamedOnly = inside.length === 1 && inside[0].schema === null;
  if (asked?.kind === 'schema' && !(asked.schema === null && unnamedOnly)) {
    const key = overviewKey.schema(sourceId, asked.schema);
    return {
      at: key,
      shows: 'asset',
      sourceId,
      schema: asked.schema,
      trail: [source, { key, kind: 'schema', label: asked.schema ?? '' }],
    };
  }
  return {
    at: source.key,
    shows: inside.length <= 1 || fits(inside) ? 'asset' : 'schema',
    sourceId,
    schema: undefined,
    trail: [source],
  };
}

export interface OverviewNode {
  key: string;
  kind: OverviewNodeKind;
  label: string;
  sourceId: string;
  sourceName: string;
  schema: string | null;
  assetId: string | null;
  /** An asset's kind, a source's type. */
  assetType: string | null;
  /** Matching assets inside (1 for an asset); for `places`, how many places. */
  total: number;
  /** Of those, how many have lineage. */
  connected: number;
  /** Of those, how many have open findings; for an asset, its open findings. */
  findings: number;
  /** For an asset: the assets that feed it, and that it feeds, shown or not. */
  upstream: number;
  downstream: number;
  /** Not on this level, but linked to something that is. */
  outside: boolean;
}

export interface OverviewEdge {
  from: string;
  to: string;
  count: number;
}

export interface OverviewCounts {
  total: number;
  connected: number;
  findings: number;
}

export interface OverviewResponse {
  total: number;
  ranked: boolean;
  at: string | null;
  shows: OverviewShows;
  trail: OverviewStep[];
  level: OverviewCounts;
  nodes: OverviewNode[];
  rest: OverviewNode[];
  more: number;
  edges: OverviewEdge[];
}

export const sumCounts = (list: OverviewCounts[]): OverviewCounts =>
  list.reduce(
    (sum, g) => ({
      total: sum.total + g.total,
      connected: sum.connected + g.connected,
      findings: sum.findings + g.findings,
    }),
    { total: 0, connected: 0, findings: 0 },
  );

/** A source or a schema as a node, from the groups it holds. */
export function groupNode(
  kind: 'source' | 'schema',
  groups: LevelGroup[],
  outside: boolean,
): OverviewNode {
  const { sourceId, sourceName, sourceType, schema } = groups[0];
  const isSource = kind === 'source';
  return {
    key: isSource
      ? overviewKey.source(sourceId)
      : overviewKey.schema(sourceId, schema),
    kind,
    label: isSource ? sourceName : (schema ?? ''),
    sourceId,
    sourceName,
    schema: isSource ? null : schema,
    assetId: null,
    assetType: isSource ? sourceType : null,
    ...sumCounts(groups),
    upstream: 0,
    downstream: 0,
    outside,
  };
}

/** The groups that get a card, the most connected first when not all do. */
export function chooseGroups(nodes: OverviewNode[]): {
  cards: OverviewNode[];
  rest: OverviewNode[];
} {
  if (nodes.length <= SHOW_ALL) return { cards: nodes, rest: [] };
  const ranked = [...nodes].sort(
    (a, b) =>
      b.connected - a.connected ||
      b.total - a.total ||
      a.label.localeCompare(b.label),
  );
  return { cards: ranked.slice(0, CARDS), rest: ranked.slice(CARDS) };
}

/**
 * The links between cards that touch the level, and the cards they leave: an
 * outside place no shown link reaches goes, and those beyond
 * {@link OUTSIDE_MAX} (the least linked) become one, their links summed.
 */
export function shownEdges(
  nodes: OverviewNode[],
  edges: OverviewEdge[],
): { nodes: OverviewNode[]; edges: OverviewEdge[] } {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const kept = edges.filter((e) => {
    const from = byKey.get(e.from);
    const to = byKey.get(e.to);
    return from && to && from !== to && !(from.outside && to.outside);
  });
  const links = new Map<string, number>();
  for (const e of kept) {
    for (const key of [e.from, e.to]) {
      if (byKey.get(key)!.outside) {
        links.set(key, (links.get(key) ?? 0) + e.count);
      }
    }
  }
  const inside = nodes.filter((n) => !n.outside);
  const outside = nodes
    .filter((n) => links.has(n.key))
    .sort((a, b) => links.get(b.key)! - links.get(a.key)!);
  if (outside.length <= OUTSIDE_MAX) {
    return { nodes: [...inside, ...outside], edges: kept };
  }

  const own = outside.slice(0, OUTSIDE_MAX - 1);
  const folded = outside.slice(OUTSIDE_MAX - 1);
  const foldedKeys = new Set(folded.map((n) => n.key));
  const summed = new Map<string, OverviewEdge>();
  for (const e of kept) {
    const from = foldedKeys.has(e.from) ? OTHER_PLACES : e.from;
    const to = foldedKeys.has(e.to) ? OTHER_PLACES : e.to;
    const id = `${from}>${to}`;
    const known = summed.get(id);
    if (known) known.count += e.count;
    else summed.set(id, { from, to, count: e.count });
  }
  const others: OverviewNode = {
    ...folded[0],
    key: OTHER_PLACES,
    kind: 'places',
    label: '',
    sourceId: '',
    sourceName: '',
    schema: null,
    assetType: null,
    total: folded.length,
    connected: 0,
    findings: 0,
  };
  return { nodes: [...inside, ...own, others], edges: [...summed.values()] };
}
