/**
 * Where everything on the Explore canvas stands. Deterministic and pure: the
 * same graph and the same kinds give the same picture, there is no physics
 * to settle, and it can be tested without a canvas.
 *
 * The seeds stand in a column in the middle. Lineage reads left to right:
 * what feeds them in columns to their left, one per hop, what they feed to
 * their right. When seeds feed one another (every table a starting point),
 * the band is laid out in layers instead, a column per step of the flow, so
 * no line runs through a node between its ends; worked out once per layout.
 * Everything sideways sits in labelled lanes: above the seeds
 * what is the same as them (duplicates, shared values), below them the terms
 * they share, the assets those terms bring in, the look-alikes and the plain
 * references. A lane wraps into rows, so it never grows wider than the view.
 */

import { ASSET_NODE, type XY } from "../lib/geometry";
import {
  termNodeId,
  type ExploreAsset,
  type ExploreGraph,
  type ExploreKind,
  type ExploreLane,
  type ExploreLaneLabel,
  type ExploreLink,
  type ExploreTerm,
} from "./model";

export const TERM_CHIP = { width: 176, height: 34 } as const;

/** Centre-to-centre distances. */
const COL = 260;
const ROW = 124;
const SLOT = 196;
const TERM_SLOT = TERM_CHIP.width + 28;
const TERM_ROW = 64;
const PER_ROW = 6;
/** Starting points per row: a few stand side by side, many wrap. */
const SEED_PER_ROW = 4;
const LANE_GAP = 64;
/** Room above a lane's first row for its label. */
const LABEL_SPACE = 30;

const ABOVE: readonly ExploreLane[] = ["duplicates", "similar"];
const BELOW: readonly ExploreLane[] = ["terms", "meaning", "alike", "links"];
/** The lane a sideways asset takes: the first of its kinds in this order. */
const LANE_ORDER: readonly ExploreKind[] = ["duplicates", "similar", "meaning", "alike", "links", "lineage"];

/** A node drawn other than as a bubble (a table card), by its outer size. */
export interface ExploreNodeSize {
  width: number;
  height: number;
}

/** Room between two table cards stacked in one lineage column. */
const CARD_GAP = 36;
/** Room between lineage columns of cards, for the column lines to curve in. */
const CARD_COLUMN_GAP = 150;

export interface ExploreLayout {
  assets: ExploreAsset[];
  terms: ExploreTerm[];
  links: ExploreLink[];
  /** Top-left corner of each drawn asset and term node (terms keyed `term:<id>`). */
  positions: Map<string, XY>;
  lanes: ExploreLaneLabel[];
  /** The term the canvas is about, when it has one. */
  anchor?: string | null;
}

/**
 * What the chosen kinds leave on the canvas: the seeds, every asset one of
 * those kinds reached (and that a line still touches), the terms that tie
 * two or more of them together, and the lines between what is left. An
 * asset only another kind reached stays hidden, even when a line of a chosen
 * kind runs to it.
 */
export function visibleGraph(graph: ExploreGraph, kinds: ReadonlySet<ExploreKind>): ExploreGraph {
  const anchor = graph.anchor ? termNodeId(graph.anchor) : null;
  const toAnchor = (l: ExploreLink) => anchor !== null && (l.target === anchor || l.source === anchor);
  let links = graph.links.filter((l) => kinds.has(l.kind) || toAnchor(l));
  const degree = new Map<string, number>();
  for (const l of links) {
    degree.set(l.source, (degree.get(l.source) ?? 0) + 1);
    degree.set(l.target, (degree.get(l.target) ?? 0) + 1);
  }
  // A term ties two assets together, or says what a starting point is about.
  const seeds = new Set(graph.assets.filter((a) => a.side === "seed").map((a) => a.id));
  const seedTerms = new Set(links.filter((l) => seeds.has(l.source) && l.target.startsWith("term:")).map((l) => l.target));
  const terms = graph.terms.filter(
    (t) => (degree.get(termNodeId(t.id)) ?? 0) >= 2 || seedTerms.has(termNodeId(t.id)) || termNodeId(t.id) === anchor,
  );
  const termIds = new Set(terms.map((t) => termNodeId(t.id)));
  links = links.filter((l) => (!l.source.startsWith("term:") || termIds.has(l.source)) && (!l.target.startsWith("term:") || termIds.has(l.target)));
  const touched = new Set(links.flatMap((l) => [l.source, l.target]));
  const carriers = new Set(links.filter(toAnchor).map((l) => (l.target === anchor ? l.source : l.target)));
  const assets = graph.assets.filter(
    (a) => a.side === "seed" || (touched.has(a.id) && (a.kinds.some((k) => kinds.has(k)) || carriers.has(a.id))),
  );
  const assetIds = new Set(assets.map((a) => a.id));
  links = links.filter((l) => (assetIds.has(l.source) || termIds.has(l.source)) && (assetIds.has(l.target) || termIds.has(l.target)));
  return { assets, terms, links, anchor: graph.anchor };
}

/**
 * `sizeOf` names the nodes drawn as cards (Explore's table cards with
 * columns on): those stack by their heights, and the lineage columns widen
 * to fit them. Without it, or when it names none, the picture is exactly
 * the bubbles' one.
 */
export function layoutExplore(
  graph: ExploreGraph,
  kinds: ReadonlySet<ExploreKind>,
  sizeOf?: (id: string) => ExploreNodeSize | null,
): ExploreLayout {
  const shown = visibleGraph(graph, kinds);
  const positions = new Map<string, XY>();
  const lanes: ExploreLaneLabel[] = [];
  const placeAsset = (id: string, centre: XY) =>
    positions.set(id, { x: centre.x - ASSET_NODE.cx, y: centre.y - ASSET_NODE.cy });

  const byLabel = (a: ExploreAsset, b: ExploreAsset) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
  const seeds = shown.assets.filter((a) => a.side === "seed");
  const directed = kinds.has("lineage") || kinds.has("links");
  const columns = new Map<string, ExploreAsset[]>();
  const sideways = new Map<ExploreLane, ExploreAsset[]>();
  for (const a of shown.assets) {
    if (a.side === "seed") continue;
    if (directed && (a.side === "up" || a.side === "down")) {
      const key = `${a.side}:${a.depth}`;
      columns.set(key, [...(columns.get(key) ?? []), a]);
      continue;
    }
    const kind = LANE_ORDER.find((k) => kinds.has(k) && a.kinds.includes(k)) ?? "links";
    const lane: ExploreLane = kind === "lineage" ? "links" : kind;
    sideways.set(lane, [...(sideways.get(lane) ?? []), a]);
  }

  // Who is linked to whom, to order each lane by where its partners stand.
  const partners = new Map<string, string[]>();
  for (const l of shown.links) {
    partners.set(l.source, [...(partners.get(l.source) ?? []), l.target]);
    partners.set(l.target, [...(partners.get(l.target) ?? []), l.source]);
  }
  const centreX = (id: string): number | null => {
    const p = positions.get(id);
    if (!p) return null;
    return id.startsWith("term:") ? p.x + TERM_CHIP.width / 2 : p.x + ASSET_NODE.cx;
  };
  /** The mean x of what a node is linked to and already placed: lines then run short and straight. */
  const barycentre = (id: string): number => {
    const xs = (partners.get(id) ?? []).map(centreX).filter((x): x is number => x !== null);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
  };
  const byBarycentre = <T>(items: T[], idOf: (item: T) => string, tie: (a: T, b: T) => number) =>
    items
      .map((item) => ({ item, x: barycentre(idOf(item)) }))
      .sort((a, b) => a.x - b.x || tie(a.item, b.item))
      .map(({ item }) => item);

  // The band in the middle: the seeds in rows, the lineage columns either side.
  const cards = new Map<string, ExploreNodeSize>();
  if (sizeOf) {
    for (const a of seeds) {
      const size = sizeOf(a.id);
      if (size) cards.set(a.id, size);
    }
    for (const list of columns.values()) {
      for (const a of list) {
        const size = sizeOf(a.id);
        if (size) cards.set(a.id, size);
      }
    }
  }
  // Starting points that feed each other (every table a seed, say) would
  // stand in one row with their lines running through the ones between:
  // then the whole band is laid out in layers, the way the data flows.
  const ranks = seeds.length > 1 ? bandRanks(seeds, columns, shown.links) : null;
  const bandHalf = ranks
    ? placeLayeredBand({ ranks, cards, positions, partners, placeAsset, byLabel, assets: shown.assets })
    : cards.size
      ? placeCardBand({ seeds, columns, cards, positions, partners, byLabel })
      : placeBubbleBand({ seeds, columns, placeAsset, byLabel });

  // Terms that tie the most first when nothing is placed to order them by.
  const termDegree = new Map<string, number>();
  for (const l of shown.links) {
    if (l.target.startsWith("term:")) termDegree.set(l.target, (termDegree.get(l.target) ?? 0) + 1);
  }
  const byDegree = (a: ExploreTerm, b: ExploreTerm) =>
    (termDegree.get(termNodeId(b.id)) ?? 0) - (termDegree.get(termNodeId(a.id)) ?? 0) || a.name.localeCompare(b.name);
  let terms = [...shown.terms].sort(byDegree);

  /**
   * Lay a lane out in rows from `edge` outwards (`dir` -1 up, +1 down);
   * returns the far edge of the lane.
   */
  const lane = (
    name: ExploreLane,
    ids: string[],
    edge: number,
    dir: 1 | -1,
    item: { slot: number; row: number; height: number; place: (id: string, centre: XY) => void },
  ): number => {
    if (!ids.length) return edge;
    const rows: string[][] = [];
    for (let i = 0; i < ids.length; i += PER_ROW) rows.push(ids.slice(i, i + PER_ROW));
    const height = LABEL_SPACE + (rows.length - 1) * item.row + item.height;
    const top = dir === 1 ? edge + LANE_GAP : edge - LANE_GAP - height;
    rows.forEach((row, r) => {
      const y = top + LABEL_SPACE + r * item.row + item.height / 2;
      // A row of odd length would put its middle node straight above or below
      // the seeds, and its line would run under the names: stagger it.
      const shift = row.length % 2 === 1 ? item.slot / 2 : 0;
      row.forEach((id, i) => item.place(id, { x: (i - (row.length - 1) / 2) * item.slot + shift, y }));
    });
    const widest = Math.min(ids.length, PER_ROW);
    lanes.push({ lane: name, position: { x: -((widest - 1) / 2) * item.slot - item.slot / 2 + 12, y: top } });
    return dir === 1 ? top + height : top;
  };
  const assetItem = { slot: SLOT, row: ROW, height: ASSET_NODE.height, place: placeAsset };
  const termItem = {
    slot: TERM_SLOT,
    row: TERM_ROW,
    height: TERM_CHIP.height,
    place: (id: string, c: XY) => positions.set(id, { x: c.x - TERM_CHIP.width / 2, y: c.y - TERM_CHIP.height / 2 }),
  };

  // Lanes are placed outwards from the band, each ordered by where what it
  // links to already stands, so a lane's lines fan out instead of crossing.
  const laneAssets = (name: ExploreLane) =>
    byBarycentre(sideways.get(name) ?? [], (a) => a.id, byLabel).map((a) => a.id);
  let up = -bandHalf;
  for (const name of ABOVE) {
    up = lane(name, laneAssets(name), up, -1, assetItem);
  }
  let down = bandHalf;
  for (const name of BELOW) {
    if (name === "terms") {
      terms = byBarycentre(terms, (t) => termNodeId(t.id), byDegree);
      down = lane(name, terms.map((t) => termNodeId(t.id)), down, 1, termItem);
    } else {
      down = lane(name, laneAssets(name), down, 1, assetItem);
    }
  }

  return { ...shown, terms, positions, lanes };
}

const bubbleSize: ExploreNodeSize = { width: ASSET_NODE.width, height: ASSET_NODE.height };

/**
 * A layer (column) per step of the flow for every node of the band, or null
 * when no lineage runs between two seeds (the usual rows then do). Upstream
 * starts at minus its hops and downstream at plus, seeds at nought; every
 * directed line then pushes its target at least one layer right of its
 * source, and what only feeds is pulled up to just before what it feeds, so
 * no line skips a layer it need not. Bounded passes keep a loop finite.
 */
export function bandRanks(
  seeds: readonly ExploreAsset[],
  columns: ReadonlyMap<string, readonly ExploreAsset[]>,
  links: readonly ExploreLink[],
): Map<string, number> | null {
  const rank = new Map<string, number>();
  for (const a of seeds) rank.set(a.id, 0);
  for (const [key, list] of columns) {
    const [side, depth] = key.split(":") as ["up" | "down", string];
    for (const a of list) rank.set(a.id, (side === "up" ? -1 : 1) * Number(depth));
  }
  // Lineage only: a reference (a foreign key, a mention) points somewhere
  // but moves no data, so it does not set the columns.
  const flows = links.filter(
    (l) =>
      l.directed &&
      l.kind === "lineage" &&
      l.source !== l.target &&
      rank.has(l.source) &&
      rank.has(l.target),
  );
  const seedIds = new Set(seeds.map((a) => a.id));
  if (!flows.some((l) => seedIds.has(l.source) && seedIds.has(l.target))) return null;

  const passes = rank.size + 1;
  for (let i = 0; i < passes; i++) {
    let moved = false;
    for (const l of flows) {
      const want = rank.get(l.source)! + 1;
      if (rank.get(l.target)! < want) {
        rank.set(l.target, want);
        moved = true;
      }
    }
    if (!moved) break;
  }
  const fed = new Set(flows.map((l) => l.target));
  for (let i = 0; i < passes; i++) {
    let moved = false;
    for (const id of rank.keys()) {
      if (fed.has(id)) continue;
      const next = flows.filter((l) => l.source === id).map((l) => rank.get(l.target)!);
      if (!next.length) continue;
      const want = Math.min(...next) - 1;
      if (want > rank.get(id)!) {
        rank.set(id, want);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return rank;
}

/**
 * The band in layers (see bandRanks): a column per layer, centred on the
 * canvas, each a stack ordered by where what it is linked to stands, swept
 * left to right and back so lines run short and cross less. Cards stack by
 * their heights, bubbles a row apart. Returns half the band's height.
 */
function placeLayeredBand({
  ranks,
  cards,
  positions,
  partners,
  placeAsset,
  byLabel,
  assets,
}: {
  ranks: Map<string, number>;
  cards: Map<string, ExploreNodeSize>;
  positions: Map<string, XY>;
  partners: Map<string, string[]>;
  placeAsset: (id: string, centre: XY) => void;
  byLabel: (a: ExploreAsset, b: ExploreAsset) => number;
  assets: readonly ExploreAsset[];
}): number {
  const card = (id: string) => cards.get(id);
  const height = (id: string) => card(id)?.height ?? ROW - CARD_GAP;
  const widest = Math.max(...[...cards.values()].map((c) => c.width), ASSET_NODE.width);
  const step = cards.size ? Math.max(COL, widest + CARD_COLUMN_GAP) : COL;
  const byId = new Map(assets.map((a) => [a.id, a]));
  const layers = new Map<number, ExploreAsset[]>();
  for (const [id, r] of ranks) layers.set(r, [...(layers.get(r) ?? []), byId.get(id)!]);
  const order = [...layers.keys()].sort((a, b) => a - b);
  const mid = (order[0]! + order[order.length - 1]!) / 2;

  const centreY = new Map<string, number>();
  const stack = (r: number, list: ExploreAsset[]) => {
    const x = (r - mid) * step;
    const total = list.reduce((t, a) => t + height(a.id), 0) + CARD_GAP * Math.max(0, list.length - 1);
    let y = -total / 2;
    for (const a of list) {
      const h = height(a.id);
      const size = card(a.id);
      if (size) positions.set(a.id, { x: x - size.width / 2, y });
      else placeAsset(a.id, { x, y: y + h / 2 });
      centreY.set(a.id, y + h / 2);
      y += h + CARD_GAP;
    }
    layers.set(r, list);
    return total / 2;
  };
  const sorted = (list: ExploreAsset[]) =>
    list
      .map((a) => {
        const ys = (partners.get(a.id) ?? []).map((p) => centreY.get(p)).filter((y): y is number => y !== undefined);
        return { a, y: ys.length ? ys.reduce((t, y) => t + y, 0) / ys.length : 0 };
      })
      .sort((p, q) => p.y - q.y || byLabel(p.a, q.a))
      .map(({ a }) => a);

  // Left to right by what is placed already, then back by both sides.
  for (const r of order) stack(r, sorted(layers.get(r)!.sort(byLabel)));
  let half = 0;
  for (const r of [...order].reverse()) half = Math.max(half, stack(r, sorted(layers.get(r)!)));
  return cards.size ? half : half - (ROW - CARD_GAP - ASSET_NODE.height) / 2;
}

/** The band as bubbles: seeds in rows of four, a column per hop at fixed spacing. */
function placeBubbleBand({
  seeds,
  columns,
  placeAsset,
  byLabel,
}: {
  seeds: ExploreAsset[];
  columns: Map<string, ExploreAsset[]>;
  placeAsset: (id: string, centre: XY) => void;
  byLabel: (a: ExploreAsset, b: ExploreAsset) => number;
}): number {
  const seedRows: ExploreAsset[][] = [];
  for (let i = 0; i < seeds.length; i += SEED_PER_ROW) seedRows.push(seeds.slice(i, i + SEED_PER_ROW));
  seedRows.forEach((row, r) => {
    const y = (r - (seedRows.length - 1) / 2) * ROW;
    row.forEach((a, i) => placeAsset(a.id, { x: (i - (row.length - 1) / 2) * SLOT, y }));
  });
  const seedHalfWidth = ((Math.min(seeds.length, SEED_PER_ROW) - 1) / 2) * SLOT;
  let tallest = seedRows.length;
  for (const [key, list] of columns) {
    const [side, depth] = key.split(":") as ["up" | "down", string];
    list.sort(byLabel);
    const x = (side === "up" ? -1 : 1) * (seedHalfWidth + Number(depth) * COL);
    list.forEach((a, i) => placeAsset(a.id, { x, y: (i - (list.length - 1) / 2) * ROW }));
    tallest = Math.max(tallest, list.length);
  }
  return ((tallest - 1) / 2) * ROW + ASSET_NODE.height / 2;
}

/**
 * The band with table cards in it. Every node is placed by its top-left
 * corner from its real size: the seeds in rows, each lineage column a stack
 * centred on the band, as wide as its widest card plus room for the column
 * lines to curve. Columns nearest the seeds go first, and each orders its
 * stack by where what it is linked to already stands, so lines run short
 * and cross less. Returns half the band's height.
 */
function placeCardBand({
  seeds,
  columns,
  cards,
  positions,
  partners,
  byLabel,
}: {
  seeds: ExploreAsset[];
  columns: Map<string, ExploreAsset[]>;
  cards: Map<string, ExploreNodeSize>;
  positions: Map<string, XY>;
  partners: Map<string, string[]>;
  byLabel: (a: ExploreAsset, b: ExploreAsset) => number;
}): number {
  const size = (id: string) => cards.get(id) ?? bubbleSize;
  const widest = Math.max(...[...cards.values()].map((c) => c.width), ASSET_NODE.width);
  const slot = widest + 48;
  const colStep = Math.max(COL, widest + CARD_COLUMN_GAP);

  // Seeds: rows of four, each row as tall as its tallest card.
  const seedRows: ExploreAsset[][] = [];
  for (let i = 0; i < seeds.length; i += SEED_PER_ROW) seedRows.push(seeds.slice(i, i + SEED_PER_ROW));
  const rowHeights = seedRows.map((row) => Math.max(...row.map((a) => size(a.id).height)));
  const seedsHeight = rowHeights.reduce((t, h) => t + h, 0) + CARD_GAP * Math.max(0, seedRows.length - 1);
  let top = -seedsHeight / 2;
  seedRows.forEach((row, r) => {
    row.forEach((a, i) => {
      const s = size(a.id);
      const cx = (i - (row.length - 1) / 2) * slot;
      positions.set(a.id, { x: cx - s.width / 2, y: top + (rowHeights[r]! - s.height) / 2 });
    });
    top += rowHeights[r]! + CARD_GAP;
  });
  const seedHalfWidth = ((Math.min(seeds.length, SEED_PER_ROW) - 1) / 2) * slot;
  let half = seedsHeight / 2;

  const centreY = (id: string): number | null => {
    const p = positions.get(id);
    return p ? p.y + size(id).height / 2 : null;
  };
  const order = [...columns.keys()].sort((a, b) => Number(a.split(":")[1]) - Number(b.split(":")[1]) || a.localeCompare(b));
  for (const key of order) {
    const [side, depth] = key.split(":") as ["up" | "down", string];
    const list = columns
      .get(key)!
      .map((a) => {
        const ys = (partners.get(a.id) ?? []).map(centreY).filter((y): y is number => y !== null);
        return { a, y: ys.length ? ys.reduce((t, y) => t + y, 0) / ys.length : 0 };
      })
      .sort((p, q) => p.y - q.y || byLabel(p.a, q.a))
      .map(({ a }) => a);
    const x = (side === "up" ? -1 : 1) * (seedHalfWidth + Number(depth) * colStep);
    const height = list.reduce((t, a) => t + size(a.id).height, 0) + CARD_GAP * Math.max(0, list.length - 1);
    let y = -height / 2;
    for (const a of list) {
      const s = size(a.id);
      positions.set(a.id, { x: x - s.width / 2, y });
      y += s.height + CARD_GAP;
    }
    half = Math.max(half, height / 2);
  }
  return half;
}
