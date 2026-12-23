import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api";
import type { ExploreOverviewEdgeDto, ExploreOverviewNodeDto } from "@workspace/api-client";
import { layeredLayout } from "@workspace/schemas/case-board";

/**
 * Where everything goes on one level of the Discover Assets map. What lineage
 * ties together runs left to right (ELK's layered layout), with the places
 * outside the level at its edges: those that feed it left, those it feeds
 * right. Cards with the same links stand together in one frame with one arrow
 * for all of them, instead of forty lines side by side. What has no lineage
 * here is a grid under the flow, and the card for whatever has none of its own
 * comes last.
 */

/** Every card is this big, so a level reads as one table of names. */
export const CARD_W = 240;
export const CARD_H = 92;
const GAP_X = 24;
const GAP_Y = 20;
/** Between the flow and the grid: room for the grid's heading. */
export const SECTION_GAP = 64;
/** As many cards across as stay readable on a laptop's canvas. */
const MAX_COLS = 5;
/** A flow higher than this, and higher than wide, is laid out in more columns. */
const TALL = 1100;
/** The card that stands for what has none of its own. */
export const MORE_KEY = "more:";

/** Fewer than this with the same links are drawn each with its own. */
const FRAME_MIN = 4;
const FRAME_PAD = 14;
/** Room for what the frame says about its cards. */
const FRAME_HEAD = 30;

const LABEL_H = 20;
const labelWidth = (count: number) => 14 + 8 * count.toLocaleString().length;

export interface MapPoint {
  x: number;
  y: number;
}

/** Cards with the same links, in one frame. */
export interface MapFrame {
  id: string;
  keys: string[];
  /** Linked only to places outside the level, or all linked to the same cards. */
  kind: "outside" | "same";
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MapEdge {
  id: string;
  /** A card's key, or the frame it stands in. */
  from: string;
  to: string;
  count: number;
  /** The links between cards this one line stands for. */
  links: ExploreOverviewEdgeDto[];
  /** From the source's side to the target's, through its bends. */
  points: MapPoint[];
  /** The middle of its count, when it has one to show. */
  label: MapPoint | null;
}

export interface MapLayout {
  at: Map<string, MapPoint>;
  frames: MapFrame[];
  edges: MapEdge[];
  /** Where the heading of the grid goes; null when there is no flow above it, or no grid. */
  gridTop: number | null;
  width: number;
  height: number;
}

export interface MapLevel {
  nodes: ExploreOverviewNodeDto[];
  edges: ExploreOverviewEdgeDto[];
  /** How many of the level have no card. */
  more: number;
}

export type RunElk = (graph: ElkNode) => Promise<ElkNode | null>;

/** What the flow is laid out from: a card, or a frame of cards. */
interface Unit {
  id: string;
  width: number;
  height: number;
  side?: "FIRST" | "LAST";
  frame?: { kind: MapFrame["kind"]; keys: string[]; cols: number };
}
type UnitEdge = Pick<MapEdge, "from" | "to" | "count" | "links">;

const edgeId = (e: { from: string; to: string }) => `${e.from}>${e.to}`;

/** The side an outside place stands on: where most of its links run. */
function outsideSide(key: string, edges: ExploreOverviewEdgeDto[]): "FIRST" | "LAST" {
  let feeds = 0;
  for (const e of edges) {
    if (e.from === key) feeds += e.count;
    else if (e.to === key) feeds -= e.count;
  }
  return feeds >= 0 ? "FIRST" : "LAST";
}

/** The flow's cards, those with the same links put together, and the links between them. */
function toUnits(nodes: ExploreOverviewNodeDto[], edges: ExploreOverviewEdgeDto[]): { units: Unit[]; between: UnitEdge[] } {
  const outside = new Set(nodes.filter((n) => n.outside).map((n) => n.key));
  const near = new Map(nodes.map((n) => [n.key, { up: [] as string[], down: [] as string[] }]));
  for (const e of edges) {
    near.get(e.to)?.up.push(e.from);
    near.get(e.from)?.down.push(e.to);
  }
  const alike = new Map<string, ExploreOverviewNodeDto[]>();
  for (const n of nodes) {
    const { up, down } = near.get(n.key)!;
    // A source or schema keeps its own arrow: how much it feeds is what is read there.
    const signature = n.outside || n.kind !== "asset"
      ? n.key
      : [...up, ...down].every((key) => outside.has(key))
        ? "outside"
        : `${up.sort().join()}>${down.sort().join()}`;
    alike.set(signature, [...(alike.get(signature) ?? []), n]);
  }
  const unitOf = new Map<string, string>();
  const units: Unit[] = [];
  for (const [signature, group] of alike) {
    if (group.length < FRAME_MIN) {
      for (const n of group) {
        unitOf.set(n.key, n.key);
        units.push({ id: n.key, width: CARD_W, height: CARD_H, side: n.outside ? outsideSide(n.key, edges) : undefined });
      }
      continue;
    }
    const id = `frame:${group[0]!.key}`;
    const cols = Math.max(1, Math.round(Math.sqrt(group.length * 0.4)));
    const rows = Math.ceil(group.length / cols);
    const keys = [...group]
      .sort((a, b) => ownName(a.label, a.schema).localeCompare(ownName(b.label, b.schema), undefined, { numeric: true }))
      .map((n) => n.key);
    for (const key of keys) unitOf.set(key, id);
    units.push({
      id,
      width: 2 * FRAME_PAD + cols * (CARD_W + GAP_Y) - GAP_Y,
      height: FRAME_HEAD + FRAME_PAD + rows * (CARD_H + GAP_Y) - GAP_Y,
      frame: { kind: signature === "outside" ? "outside" : "same", keys, cols },
    });
  }
  const between = new Map<string, UnitEdge>();
  for (const e of edges) {
    const from = unitOf.get(e.from);
    const to = unitOf.get(e.to);
    if (!from || !to) continue;
    const line = between.get(edgeId({ from, to })) ?? { from, to, count: 0, links: [] };
    line.count += e.count;
    line.links.push(e);
    between.set(edgeId(line), line);
  }
  return { units, between: [...between.values()] };
}

/** `split`: how many columns a column of cards is dealt into, staggered. */
function elkGraph(units: Unit[], edges: UnitEdge[], split = 1): ElkNode {
  return {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": String(GAP_Y),
      "elk.spacing.edgeNode": "14",
      "elk.spacing.edgeEdge": "10",
      "elk.layered.spacing.nodeNodeBetweenLayers": "56",
      "elk.layered.spacing.edgeNodeBetweenLayers": "18",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "10",
      "elk.spacing.componentComponent": "36",
      // Network simplex takes seconds on a tangle of 40 cards; this, half a second.
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      // One port a side: forty links into a table read as one line that splits.
      "elk.layered.mergeEdges": "true",
      ...(split > 1 ? { "elk.layered.layerUnzipping.strategy": "ALTERNATING" } : {}),
      "elk.separateConnectedComponents": "true",
      "elk.aspectRatio": "1.5",
      "elk.padding": "[top=0,left=0,bottom=0,right=0]",
    },
    children: units.map(({ id, width, height, side }) => ({
      id,
      width,
      height,
      layoutOptions: {
        ...(side ? { "elk.layered.layering.layerConstraint": side } : {}),
        ...(split > 1
          ? { "elk.layered.layerUnzipping.layerSplit": String(split), "elk.layered.layerUnzipping.resetOnLongEdges": "false" }
          : {}),
      },
    })),
    edges: edges.map((e) => ({
      id: edgeId(e),
      sources: [e.from],
      targets: [e.to],
      ...(e.count > 1
        ? {
            labels: [
              {
                text: String(e.count),
                width: labelWidth(e.count),
                height: LABEL_H,
                layoutOptions: { "elk.edgeLabels.inline": "true" },
              },
            ],
          }
        : {}),
    })),
  };
}

/** The flow without ELK: the shared columns, each link straight from side to side. */
function plainFlow(units: Unit[], edges: UnitEdge[]) {
  const size = new Map(units.map((u) => [u.id, u]));
  const at = layeredLayout(
    units.map(({ id, width, height }) => ({ id, width, height })),
    edges.map((e) => ({ id: edgeId(e), source: e.from, target: e.to })),
    { x: 0, y: 0 },
  );
  const lines = edges.map((e): MapEdge => {
    const a = at.get(e.from)!;
    const b = at.get(e.to)!;
    const points = [
      { x: a.x + size.get(e.from)!.width, y: a.y + size.get(e.from)!.height / 2 },
      { x: b.x, y: b.y + size.get(e.to)!.height / 2 },
    ];
    const label = { x: (points[0]!.x + points[1]!.x) / 2, y: (points[0]!.y + points[1]!.y) / 2 };
    return { id: edgeId(e), ...e, points, label: e.count > 1 ? label : null };
  });
  return { at, lines };
}

function elkFlow(result: ElkNode, edges: UnitEdge[]) {
  const at = new Map((result.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]));
  const routed = new Map(((result.edges ?? []) as ElkExtendedEdge[]).map((e) => [e.id, e]));
  const lines = edges.flatMap((e): MapEdge[] => {
    const found = routed.get(edgeId(e));
    const section = found?.sections?.[0];
    if (!section) return [];
    const label = found?.labels?.[0];
    return [
      {
        id: edgeId(e),
        ...e,
        points: [section.startPoint, ...(section.bendPoints ?? []), section.endPoint],
        label:
          label?.x !== undefined && label.y !== undefined
            ? { x: label.x + (label.width ?? 0) / 2, y: label.y + (label.height ?? 0) / 2 }
            : null,
      },
    ];
  });
  return { at, lines };
}

export async function layoutMap(level: MapLevel, run: RunElk): Promise<MapLayout> {
  const linked = new Set(level.edges.flatMap((e) => [e.from, e.to]));
  const flow = level.nodes.filter((n) => linked.has(n.key));
  const grid = level.nodes.filter((n) => !linked.has(n.key)).map((n) => n.key);
  if (level.more > 0) grid.push(MORE_KEY);

  const at = new Map<string, MapPoint>();
  const frames: MapFrame[] = [];
  let edges: MapEdge[] = [];
  let width = 0;
  let height = 0;
  if (flow.length) {
    const { units, between } = toUnits(flow, level.edges);
    let result = await run(elkGraph(units, between));
    // A column nobody can take in is dealt into three.
    if (result && (result.height ?? 0) > TALL && result.height! > (result.width ?? 0)) {
      const dealt = await run(elkGraph(units, between, 3));
      if (dealt && dealt.height! < result.height!) result = dealt;
    }
    const placed = result ? elkFlow(result, between) : plainFlow(units, between);
    edges = placed.lines;
    for (const unit of units) {
      const p = placed.at.get(unit.id);
      if (!p) continue;
      width = Math.max(width, p.x + unit.width);
      height = Math.max(height, p.y + unit.height);
      if (!unit.frame) {
        at.set(unit.id, p);
        continue;
      }
      const { kind, keys, cols } = unit.frame;
      frames.push({ id: unit.id, kind, keys, ...p, width: unit.width, height: unit.height });
      keys.forEach((key, i) =>
        at.set(key, {
          x: p.x + FRAME_PAD + (i % cols) * (CARD_W + GAP_Y),
          y: p.y + FRAME_HEAD + Math.floor(i / cols) * (CARD_H + GAP_Y),
        }),
      );
    }
    for (const e of edges) for (const p of e.points) height = Math.max(height, p.y);
  }

  let gridTop: number | null = null;
  if (grid.length) {
    const across = flow.length ? Math.floor((width + GAP_X) / (CARD_W + GAP_X)) : Math.ceil(Math.sqrt(grid.length * 0.8));
    const cols = Math.max(Math.min(grid.length, 3), Math.min(MAX_COLS, across));
    // Only cards without lineage need a heading above them.
    const top = flow.length ? height + (grid[0] === MORE_KEY ? 2 * GAP_Y : SECTION_GAP) : 0;
    gridTop = flow.length && grid[0] !== MORE_KEY ? top : null;
    grid.forEach((key, i) => {
      const x = (i % cols) * (CARD_W + GAP_X);
      const y = top + Math.floor(i / cols) * (CARD_H + GAP_Y);
      at.set(key, { x, y });
      width = Math.max(width, x + CARD_W);
      height = Math.max(height, y + CARD_H);
    });
  }
  return { at, frames, edges, gridTop, width, height };
}

/**
 * Everything upstream and everything downstream of a card, itself included.
 * What else feeds the same table is not on its path.
 */
export function pathOf(key: string, edges: ReadonlyArray<{ from: string; to: string }>): Set<string> {
  const path = new Set([key]);
  for (const [near, far] of [
    ["to", "from"],
    ["from", "to"],
  ] as const) {
    const next = new Map<string, string[]>();
    for (const e of edges) next.set(e[near], [...(next.get(e[near]) ?? []), e[far]]);
    const seen = new Set([key]);
    const queue = [key];
    for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
      for (const other of next.get(k) ?? []) {
        if (seen.has(other)) continue;
        seen.add(other);
        path.add(other);
        queue.push(other);
      }
    }
  }
  return path;
}

/** A table's own name, a file's own name: what a card is called. */
export const ownName = (label: string, schema: string | null) =>
  (schema ? label.replace(/^.*\./, "") : label.replace(/^.*\//, "")) || label;

/** The source and schema a place names (`at`); the schema undefined for all of them. */
export function placeOf(at: string | null): { sourceId?: string; schema?: string | null } {
  if (!at) return {};
  const rest = at.slice(2);
  if (at.startsWith("s:")) return { sourceId: rest };
  const slash = rest.indexOf("/");
  return { sourceId: rest.slice(0, slash), schema: rest.slice(slash + 1) || null };
}
