import type {
  ExploreOverviewEdgeDto,
  ExploreOverviewNodeDto,
  ExploreOverviewResponseDto,
} from "@workspace/api-client";

/**
 * Where everything goes on the Discover Assets map: a floor plan of the
 * estate, laid out deterministically (no physics: tens of thousands of
 * assets lay out in milliseconds, and the same answer always looks the same).
 *
 * - What is opened becomes a **plate** (source ⊃ schema ⊃ name bucket).
 * - **Lineage is lifted** to the level it can be drawn at without crossing a
 *   plate: a link between two assets becomes a flow between the two siblings
 *   that hold them inside their closest common plate. Flows between assets
 *   stay lines; every other flow is a **ribbon**, summed.
 * - Siblings that lineage ties together on a plate are a **layered flow**
 *   (Sugiyama): cycles broken at their lighter link, columns by how far
 *   downstream, lane placeholders for flows that skip a column, barycentre
 *   sweeps against crossings, each sibling pulled level with what it joins.
 *   In a flow a closed group is a **card** sized by what it holds, and an
 *   asset a **chip** with its name inside, so names never collide and lines
 *   meet chips at their sides.
 * - What has no flow on its plate goes into one **mosaic** (a squarified
 *   treemap, Bruls et al. 2000): a closed group is a flat cell sized by what
 *   it holds; assets are grouped by the word their names share, one cell
 *   per word, tiles inside.
 * - Flows, opened sub-plates and the mosaic are **skyline-packed** at the
 *   width that fills a 16:10 screen best.
 * - Ribbons are stacked where they meet a block (**Sankey ports**), widest
 *   for the most links, so their ends never overlap.
 */

export const TILE = 8;
/** Tiles in a mosaic cell, centre to centre. */
const PITCH = 11;
/** An asset in a flow: its name inside. */
export const CHIP_W = 112;
export const CHIP_H = 13;
const CHIP_GAP = 4;
const TILE_COL_GAP = 48;
const BLOCK_COL_GAP = 96;
/** A column of chips taller than this wraps into several, side by side. */
const LAYER_WRAP = 30;
/** A flow of chips wider than this many columns folds into bands, one under the other. */
const FOLD = 14;
const GAP = 16;
const PAD = 14;
const PLATE_MIN_W = 180;
export const PLATE_HEADER = 28;
/** The shape a packed area aims for: a screen's, 16:10. */
const ASPECT = 1.6;
/** The biggest closed group on the map takes about this much room. */
const BLOCK_AREA_MAX = 30_000;
const CARD_MIN_W = 120;
const CARD_MIN_H = 56;
const CARD_ASPECT = 1.5;
/** A flat cell of the mosaic is never smaller than this, so its name fits. */
const FLAT_MIN_W = 72;
const FLAT_MIN_H = 34;
/** A mosaic cell of tiles: its caption, and its inner margin. */
export const MOSAIC_HEAD = 16;
export const MOSAIC_IN = 6;
/** The gap between two mosaic cells. */
const GUTTER = 4;
/** A word shared by fewer names than this has no cell of its own. */
const GROUP_MIN = 3;
const RIBBON_MAX = 24;
/** The room a flow's lane takes in a column it skips: the widest ribbon, and a margin. */
const LANE = RIBBON_MAX + 8;
const RIBBON_MIN = 1.5;

export interface OverviewItem {
  node: ExploreOverviewNodeDto;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The plate it sits on; null at the top. */
  region: string | null;
  /**
   * card: a closed group in a flow; flat: a closed group in the mosaic;
   * chip: an asset in a flow, its name inside; tile: an asset in the mosaic.
   */
  shape: "card" | "flat" | "chip" | "tile";
}

export interface OverviewPlate {
  key: string;
  kind: "source" | "schema" | "bucket";
  sourceId: string;
  schema: string | null;
  bucket: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  /** Assets on it, and how many of them have lineage. */
  total: number;
  connected: number;
}

/** A mosaic cell of assets whose names share a word (label null: the rest). */
export interface OverviewGroup {
  region: string | null;
  label: string | null;
  /** Whether it shows its word: not when it is the plate's only cell. */
  caption: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  total: number;
  connected: number;
}

export interface OverviewEdge {
  from: OverviewItem;
  to: OverviewItem;
  count: number;
}

/** Lineage between two siblings of a plate, summed; stacked at both ends. */
export interface OverviewRibbon {
  fromKey: string;
  toKey: string;
  region: string | null;
  count: number;
  width: number;
  /** 1 when it runs with the columns (out of the source's right side, into the target's left); -1 against them. */
  dir: 1 | -1;
  /** Middle of its end at the source, and at the target. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Where it runs straight across the columns it skips, in its lane. */
  via: Array<{ x: number; y: number }>;
  /** Every item whose lineage runs through it. */
  touches: Set<string>;
}

export interface OverviewLayout {
  width: number;
  height: number;
  items: OverviewItem[];
  plates: OverviewPlate[];
  groups: OverviewGroup[];
  /** Lineage between two tiles of one plate, drawn as a line. */
  links: OverviewEdge[];
  ribbons: OverviewRibbon[];
  /** Every lineage edge between two drawn items, for hover; by item key. */
  edges: OverviewEdge[];
  edgesOf: Map<string, OverviewEdge[]>;
  byKey: Map<string, OverviewItem>;
}

/** The API's name bucket (explore-overview.ts `bucketOf`): same rule, same answer. */
export function bucketOf(name: string, schema: string | null): string {
  const own = schema ? name.replace(/^.*\./, "") : name.replace(/^.*\//, "");
  const first = own.charAt(0).toLowerCase();
  if (/[a-z]/.test(first)) return first;
  if (/[0-9]/.test(first)) return "0-9";
  return "#";
}

interface Placed {
  w: number;
  h: number;
  place: (x: number, y: number) => void;
}

/**
 * Skyline (bottom-left) packing: each block goes where it ends lowest, then
 * furthest left, so short blocks stack in the gap beside a tall one. Blocks
 * keep the order given; one wider than `binW` starts at the left edge.
 */
export function skyline(
  blocks: ReadonlyArray<{ w: number; h: number }>,
  binW: number,
): { spots: Array<{ x: number; y: number }>; w: number; h: number } {
  const W = binW + GAP;
  let sky: Array<{ x: number; y: number; w: number }> = [{ x: 0, y: 0, w: Infinity }];
  const spots: Array<{ x: number; y: number }> = [];
  let right = 0;
  let bottom = 0;
  for (const b of blocks) {
    const bw = b.w + GAP;
    const bh = b.h + GAP;
    let bestX = 0;
    let bestY = Infinity;
    for (let i = 0; i < sky.length; i++) {
      const x = sky[i]!.x;
      if (x > 0 && x + bw > W) break;
      let y = 0;
      for (let j = i; j < sky.length && sky[j]!.x < x + bw; j++) y = Math.max(y, sky[j]!.y);
      if (y < bestY) {
        bestY = y;
        bestX = x;
      }
    }
    spots.push({ x: bestX, y: bestY });
    const x0 = bestX;
    const x1 = bestX + bw;
    const next: typeof sky = [];
    for (const s of sky) {
      const s1 = s.x + s.w;
      if (s1 <= x0 || s.x >= x1) {
        next.push(s);
        continue;
      }
      if (s.x < x0) next.push({ x: s.x, y: s.y, w: x0 - s.x });
      if (s1 > x1) next.push({ x: x1, y: s.y, w: s1 - x1 });
    }
    next.push({ x: x0, y: bestY + bh, w: bw });
    next.sort((p, q) => p.x - q.x);
    sky = [];
    for (const s of next) {
      const last = sky[sky.length - 1];
      if (last && last.y === s.y && last.x + last.w === s.x) last.w += s.w;
      else sky.push({ ...s });
    }
    right = Math.max(right, x1 - GAP);
    bottom = Math.max(bottom, bestY + bh - GAP);
  }
  return { spots, w: right, h: bottom };
}

/** Pack parts at the width whose 16:10 frame they fill best. */
function pack(parts: Placed[]): Placed {
  if (!parts.length) return { w: 0, h: 0, place: () => {} };
  if (parts.length === 1) return parts[0]!;
  const area = parts.reduce((s, b) => s + (b.w + GAP) * (b.h + GAP), 0);
  const widest = Math.max(...parts.map((b) => b.w));
  const base = Math.max(widest, Math.sqrt(area * ASPECT));
  let best: ReturnType<typeof skyline> | null = null;
  let bestScore = Infinity;
  for (const factor of [1, 1.25, 1.5, 2, 3]) {
    const tried = skyline(parts, base * factor);
    // The frame's area: the packed box fitted into 16:10. Smaller fills more of it.
    const score = Math.max(tried.w, tried.h * ASPECT) * Math.max(tried.w / ASPECT, tried.h);
    if (score < bestScore - 1e-6) {
      best = tried;
      bestScore = score;
    }
  }
  const { spots, w, h } = best!;
  return { w, h, place: (ox, oy) => parts.forEach((b, i) => b.place(ox + spots[i]!.x, oy + spots[i]!.y)) };
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Squarified treemap (Bruls, Huizing, van Wijk 2000): areas, biggest first,
 * laid in rows along the shorter side, a row closed when the next area would
 * make its cells less square. Returns one rect per area, in the order given.
 */
export function squarify(areas: readonly number[], W: number, H: number): Rect[] {
  const total = areas.reduce((a, b) => a + b, 0);
  const scale = total > 0 ? (W * H) / total : 0;
  const out: Rect[] = [];
  let x = 0;
  let y = 0;
  let w = W;
  let h = H;
  let row: number[] = [];
  const worst = (list: number[], side: number) => {
    let sum = 0;
    let max = 0;
    let min = Infinity;
    for (const a of list) {
      sum += a;
      max = Math.max(max, a);
      min = Math.min(min, a);
    }
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  const lay = (list: number[]) => {
    const sum = list.reduce((a, b) => a + b, 0);
    if (w >= h) {
      const cw = sum / h;
      let yy = y;
      for (const a of list) {
        out.push({ x, y: yy, w: cw, h: a / cw });
        yy += a / cw;
      }
      x += cw;
      w -= cw;
    } else {
      const rh = sum / w;
      let xx = x;
      for (const a of list) {
        out.push({ x: xx, y, w: a / rh, h: rh });
        xx += a / rh;
      }
      y += rh;
      h -= rh;
    }
  };
  for (const raw of areas) {
    const a = raw * scale;
    const side = Math.min(w, h);
    if (!row.length || worst([...row, a], side) <= worst(row, side)) row.push(a);
    else {
      lay(row);
      row = [a];
    }
  }
  if (row.length) lay(row);
  return out;
}

/** A name's own part: a table's name without its schema, a file's without its folder. */
const ownName = (label: string, schema: string | null) =>
  (schema ? label.replace(/^.*\./, "") : label.replace(/^.*\//, "")).toLowerCase();

/**
 * The word a set of names is grouped by: each name's first word, or its
 * second when nearly every name starts with the same one (stg_orders,
 * stg_clicks). Words not shared by enough names, and numbers, go to the rest.
 */
export function nameWords(names: readonly string[]): Array<string | null> {
  const words = names.map((n) => n.split(/[^a-z0-9]+/i).filter(Boolean));
  const firsts = new Map<string, number>();
  for (const w of words) if (w[0]) firsts.set(w[0], (firsts.get(w[0]) ?? 0) + 1);
  const common = [...firsts.entries()].find(([, n]) => n >= 0.8 * names.length && names.length >= GROUP_MIN)?.[0];
  const picked = words.map((w) => {
    const word = common && w[0] === common && w[1] ? w[1] : w[0];
    return word && /[a-z]/i.test(word) ? word.toLowerCase() : null;
  });
  const counts = new Map<string, number>();
  for (const w of picked) if (w) counts.set(w, (counts.get(w) ?? 0) + 1);
  return picked.map((w) => (w && counts.get(w)! >= GROUP_MIN ? w : null));
}

/** A sibling on a plate: a tile, a closed block, or an opened plate. */
interface Elem extends Placed {
  key: string;
  tile: boolean;
  plate: boolean;
  connected: number;
  total: number;
  /** What it stands for, when it is not a plate. */
  node: ExploreOverviewNodeDto | null;
}

interface Pair {
  a: number;
  b: number;
  count: number;
}

/**
 * The links that set the columns: a cycle is broken at its lighter link. A
 * depth-first walk starts from what feeds most and follows the heaviest
 * links first; a link back onto the walk's own path is set aside.
 */
function acyclic(n: number, pairs: Pair[]): Pair[] {
  const out: number[][] = Array.from({ length: n }, () => []);
  const balance = new Float64Array(n);
  pairs.forEach((p, i) => {
    out[p.a]!.push(i);
    balance[p.a] = balance[p.a]! + p.count;
    balance[p.b] = balance[p.b]! - p.count;
  });
  for (const list of out) list.sort((p, q) => pairs[q]!.count - pairs[p]!.count);
  const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => balance[q]! - balance[p]!);
  const state = new Uint8Array(n);
  const kept: Pair[] = [];
  for (const start of order) {
    if (state[start]) continue;
    state[start] = 1;
    const stack: Array<[number, number]> = [[start, 0]];
    while (stack.length) {
      const top = stack[stack.length - 1]!;
      const list = out[top[0]]!;
      if (top[1] >= list.length) {
        state[top[0]] = 2;
        stack.pop();
        continue;
      }
      const pair = pairs[list[top[1]++]!]!;
      if (state[pair.b] === 1) continue;
      kept.push(pair);
      if (state[pair.b] === 0) {
        state[pair.b] = 1;
        stack.push([pair.b, 0]);
      }
    }
  }
  return kept;
}

/**
 * A layered flow (Sugiyama): cycles broken, longest-path columns, a lane
 * placeholder in every column a flow skips, barycentre sweeps against
 * crossings, then each element pulled level with what it connects to.
 * `route` hears where each skipping flow's lane runs.
 */
function layered(
  elems: Elem[],
  pairs: Pair[],
  route?: (from: string, to: string, via: Array<{ x: number; y: number }>) => void,
): Placed {
  const n = elems.length;
  const tiles = elems.every((e) => e.tile);
  // Longest path from the inputs, over the links that set the columns.
  const next: number[][] = elems.map(() => []);
  const indeg = elems.map(() => 0);
  for (const { a, b } of acyclic(n, pairs)) {
    next[a]!.push(b);
    indeg[b]!++;
  }
  const layer = elems.map(() => 0);
  const queue: number[] = [];
  indeg.forEach((d, i) => d === 0 && queue.push(i));
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]!;
    for (const j of next[i]!) {
      layer[j] = Math.max(layer[j]!, layer[i]! + 1);
      if (--indeg[j]! === 0) queue.push(j);
    }
  }

  // Sizes, links, and a lane placeholder in each column a block-to-block flow skips.
  const w = elems.map((e) => e.w);
  const h = elems.map((e) => e.h);
  const succ: Array<Array<[number, number]>> = elems.map(() => []);
  const pred: Array<Array<[number, number]>> = elems.map(() => []);
  const join = (a: number, b: number, count: number) => {
    succ[a]!.push([b, count]);
    pred[b]!.push([a, count]);
  };
  const lanes: Array<{ pair: Pair; nodes: number[] }> = [];
  for (const p of pairs) {
    const span = layer[p.b]! - layer[p.a]!;
    if (tiles || span <= 1) {
      join(p.a, p.b, p.count);
      continue;
    }
    const nodes: number[] = [];
    let prev = p.a;
    for (let l = layer[p.a]! + 1; l < layer[p.b]!; l++) {
      const d = layer.length;
      layer.push(l);
      w.push(0);
      h.push(LANE);
      succ.push([]);
      pred.push([]);
      join(prev, d, p.count);
      nodes.push(d);
      prev = d;
    }
    join(prev, p.b, p.count);
    lanes.push({ pair: p, nodes });
  }
  const N = layer.length;
  const layers: number[][] = [];
  layer.forEach((l, i) => (layers[l] ??= []).push(i));
  const dense = layers.filter(Boolean);

  // Barycentre sweeps, down then up, against crossings.
  const pos = new Float64Array(N);
  const reindex = (members: number[]) => members.forEach((i, k) => (pos[i] = k));
  dense.forEach(reindex);
  const bary = (i: number, nb: Array<Array<[number, number]>>) => {
    let sum = 0;
    let weight = 0;
    for (const [j, c] of nb[i]!) {
      sum += pos[j]! * c;
      weight += c;
    }
    return weight ? sum / weight : pos[i]!;
  };
  const sortBy = (members: number[], nb: Array<Array<[number, number]>>) => {
    const key = new Map(members.map((i) => [i, bary(i, nb)]));
    members.sort((p, q) => key.get(p)! - key.get(q)!);
    reindex(members);
  };
  for (let sweep = 0; sweep < 4; sweep++) {
    if (sweep % 2 === 0) for (let l = 1; l < dense.length; l++) sortBy(dense[l]!, pred);
    else for (let l = dense.length - 2; l >= 0; l--) sortBy(dense[l]!, succ);
  }

  // Columns: a tall column of tiles wraps into several.
  const cols: number[][] = [];
  let wrapped = false;
  for (const members of dense) {
    if (tiles && members.length > LAYER_WRAP) {
      wrapped = true;
      for (let s = 0; s < members.length; s += LAYER_WRAP) cols.push(members.slice(s, s + LAYER_WRAP));
    } else cols.push(members);
  }
  const gapX = tiles ? TILE_COL_GAP : BLOCK_COL_GAP;
  const gapY = tiles ? CHIP_GAP : GAP;
  const colW = cols.map((c) => Math.max(...c.map((i) => w[i]!)));
  const y = new Float64Array(N);
  const colH = cols.map((c) => c.reduce((s, i) => s + h[i]!, 0) + gapY * (c.length - 1));
  const tallest = Math.max(...colH);
  cols.forEach((c, k) => {
    let top = (tallest - colH[k]!) / 2;
    for (const i of c) {
      y[i] = top;
      top += h[i]! + gapY;
    }
  });
  // Level with what it connects to, in column order, never overlapping.
  if (!wrapped && N <= 5000) {
    const centre = (i: number) => y[i]! + h[i]! / 2;
    const align = (c: number[], nb: Array<Array<[number, number]>>) => {
      let bottom = -Infinity;
      for (const i of c) {
        let sum = 0;
        let weight = 0;
        for (const [j, c2] of nb[i]!) {
          sum += centre(j) * c2;
          weight += c2;
        }
        const want = weight ? sum / weight - h[i]! / 2 : y[i]!;
        y[i] = Math.max(want, bottom + gapY);
        bottom = y[i]! + h[i]!;
      }
    };
    for (let round = 0; round < 2; round++) {
      for (let k = 1; k < cols.length; k++) align(cols[k]!, pred);
      for (let k = cols.length - 2; k >= 0; k--) align(cols[k]!, succ);
    }
    let top = Infinity;
    for (let i = 0; i < N; i++) top = Math.min(top, y[i]!);
    for (let i = 0; i < N; i++) y[i] = y[i]! - top;
  }
  let height = 0;
  for (let i = 0; i < N; i++) height = Math.max(height, y[i]! + h[i]!);

  // A long flow of tiles folds into bands, one under the other.
  const colX: number[] = [];
  const colY: number[] = [];
  const colOf = new Int32Array(N);
  let x = 0;
  let width = 0;
  cols.forEach((c, k) => {
    if (tiles && k > 0 && k % FOLD === 0) x = 0;
    colX.push(x);
    colY.push(tiles ? Math.floor(k / FOLD) * (height + TILE_COL_GAP) : 0);
    for (const i of c) colOf[i] = k;
    x += colW[k]! + gapX;
    width = Math.max(width, x - gapX);
  });
  const bands = tiles ? Math.ceil(cols.length / FOLD) : 1;
  return {
    w: width,
    h: bands * height + (bands - 1) * TILE_COL_GAP,
    place: (ox, oy) => {
      cols.forEach((c, k) => {
        for (const i of c) if (i < n) elems[i]!.place(ox + colX[k]!, oy + colY[k]! + y[i]!);
      });
      // A lane runs straight across each column it skips, level with its placeholder.
      for (const { pair, nodes } of lanes) {
        const via: Array<{ x: number; y: number }> = [];
        for (const d of nodes) {
          const k = colOf[d]!;
          const ly = oy + colY[k]! + y[d]! + LANE / 2;
          via.push({ x: ox + colX[k]!, y: ly }, { x: ox + colX[k]! + colW[k]!, y: ly });
        }
        route?.(elems[pair.a]!.key, elems[pair.b]!.key, via);
      }
    },
  };
}

const ROOT = "";
const schemaPath = (sourceId: string, schema: string | null) => `${sourceId}/${schema ?? ""}`;
const depthOf = (key: string) => (key.startsWith("s:") ? 0 : key.startsWith("g:") ? 1 : 2);

export function layoutOverview(data: ExploreOverviewResponseDto): OverviewLayout {
  const expanded = new Set(data.expanded);
  const items: OverviewItem[] = [];
  const plates: OverviewPlate[] = [];
  const groups: OverviewGroup[] = [];
  const byKey = new Map<string, OverviewItem>();
  const rectOf = new Map<string, { x: number; y: number; w: number; h: number }>();
  const routes = new Map<string, Array<{ x: number; y: number }>>();
  const route = (from: string, to: string, via: Array<{ x: number; y: number }>) => routes.set(`${from}>${to}`, via);

  // ── Which plate each node sits on ───────────────────────────────────────
  const parentOfRegion = (key: string): string | null => {
    if (key.startsWith("b:")) {
      const rest = key.slice(2);
      return `g:${rest.slice(0, rest.lastIndexOf("/"))}`;
    }
    if (key.startsWith("g:")) return `s:${key.slice(2, key.indexOf("/"))}`;
    return null;
  };
  const regionOf = (node: ExploreOverviewNodeDto): string | null => {
    if (node.kind === "source") return null;
    if (node.kind === "schema") return `s:${node.sourceId}`;
    if (node.kind === "bucket") return `g:${schemaPath(node.sourceId, node.schema)}`;
    const path = schemaPath(node.sourceId, node.schema);
    const bucket = `b:${path}/${bucketOf(node.label, node.schema)}`;
    if (expanded.has(bucket)) return bucket;
    if (expanded.has(`g:${path}`)) return `g:${path}`;
    return `s:${node.sourceId}`;
  };

  const members = new Map<string | null, ExploreOverviewNodeDto[]>();
  const subRegions = new Map<string | null, Set<string>>();
  const nodeRegion = new Map<string, string | null>();
  const addRegion = (key: string) => {
    let child: string | null = key;
    while (child) {
      const parent = parentOfRegion(child);
      const set = subRegions.get(parent) ?? new Set<string>();
      if (set.has(child)) break;
      set.add(child);
      subRegions.set(parent, set);
      child = parent;
    }
  };
  for (const node of data.nodes) {
    const region = regionOf(node);
    nodeRegion.set(node.key, region);
    const list = members.get(region) ?? [];
    list.push(node);
    members.set(region, list);
    if (region) addRegion(region);
  }
  const parentOf = (key: string): string | null =>
    nodeRegion.has(key) ? nodeRegion.get(key)! : parentOfRegion(key);

  // ── Lineage, lifted to the siblings it runs between ─────────────────────
  interface Sibling {
    a: string;
    b: string;
    count: number;
    edges: ExploreOverviewEdgeDto[];
  }
  const siblings = new Map<string, Map<string, Sibling>>();
  const up = (key: string) => {
    const out = [key];
    let p = parentOf(key);
    while (p !== null) {
      out.push(p);
      p = parentOfRegion(p);
    }
    return out;
  };
  for (const e of data.edges) {
    if (!nodeRegion.has(e.from) || !nodeRegion.has(e.to) || e.from === e.to) continue;
    const A = up(e.from);
    const B = up(e.to);
    const inB = new Set(B);
    for (let i = 0; i < A.length; i++) {
      const parent = i + 1 < A.length ? A[i + 1]! : null;
      if (parent !== null && !inB.has(parent)) continue;
      const a = A[i]!;
      const b = parent === null ? B[B.length - 1]! : B[B.indexOf(parent) - 1]!;
      if (a === b) break;
      const at = parent ?? ROOT;
      const map = siblings.get(at) ?? new Map<string, Sibling>();
      siblings.set(at, map);
      const pair = `${a}>${b}`;
      const s = map.get(pair) ?? { a, b, count: 0, edges: [] };
      s.count += e.count;
      s.edges.push(e);
      map.set(pair, s);
      break;
    }
  }

  // ── Sizes: a closed group takes room for what it holds, the same everywhere ──
  let biggest = 1;
  for (const n of data.nodes) if (n.kind !== "asset") biggest = Math.max(biggest, n.total);
  const areaOf = (total: number) => (BLOCK_AREA_MAX * total) / biggest;

  const plateStats = new Map<string, { total: number; connected: number }>();
  const statsOf = (key: string): { total: number; connected: number } => {
    const known = plateStats.get(key);
    if (known) return known;
    const s = { total: 0, connected: 0 };
    for (const n of members.get(key) ?? []) {
      s.total += n.total;
      s.connected += n.connected;
    }
    for (const sub of subRegions.get(key) ?? []) {
      const inner = statsOf(sub);
      s.total += inner.total;
      s.connected += inner.connected;
    }
    plateStats.set(key, s);
    return s;
  };

  const pushItem = (item: OverviewItem) => {
    items.push(item);
    byKey.set(item.node.key, item);
    rectOf.set(item.node.key, item);
  };
  const chipElem = (node: ExploreOverviewNodeDto, region: string | null): Elem => ({
    key: node.key,
    tile: true,
    plate: false,
    connected: node.connected,
    total: node.total,
    node,
    w: CHIP_W,
    h: CHIP_H,
    place: (x, y) => pushItem({ node, x, y, w: CHIP_W, h: CHIP_H, region, shape: "chip" }),
  });
  const cardElem = (node: ExploreOverviewNodeDto, region: string | null): Elem => {
    const area = areaOf(node.total);
    const w = Math.round(Math.max(CARD_MIN_W, Math.sqrt(area * CARD_ASPECT)));
    const h = Math.round(Math.max(CARD_MIN_H, area / w));
    return {
      key: node.key,
      tile: false,
      plate: false,
      connected: node.connected,
      total: node.total,
      node,
      w,
      h,
      place: (x, y) => pushItem({ node, x, y, w, h, region, shape: "card" }),
    };
  };
  const plateElem = (key: string): Elem => {
    const content = arrange(key);
    const w = Math.max(content.w, PLATE_MIN_W) + 2 * PAD;
    const h = PLATE_HEADER + PAD + content.h + PAD;
    const kind = key.startsWith("s:") ? "source" : key.startsWith("g:") ? "schema" : "bucket";
    const rest = key.slice(2);
    const slash = rest.indexOf("/");
    const sourceId = slash < 0 ? rest : rest.slice(0, slash);
    const tail = slash < 0 ? "" : rest.slice(slash + 1);
    const schema = kind === "schema" ? tail || null : kind === "bucket" ? tail.slice(0, tail.lastIndexOf("/")) || null : null;
    const bucket = kind === "bucket" ? tail.slice(tail.lastIndexOf("/") + 1) : null;
    const stats = statsOf(key);
    return {
      key,
      tile: false,
      plate: true,
      node: null,
      connected: stats.connected,
      total: stats.total,
      w,
      h,
      place: (x, y) => {
        plates.push({ key, kind, sourceId, schema, bucket, x, y, w, h, depth: depthOf(key), ...stats });
        rectOf.set(key, { x, y, w, h });
        content.place(x + PAD, y + PLATE_HEADER + PAD);
      },
    };
  };
  /**
   * What has no flow on a plate, as one squarified treemap: a closed group
   * is a flat cell sized by what it holds; assets go into one cell per word
   * their names share, tiles in a grid inside. The treemap grows until every
   * cell fits what it holds.
   */
  const mosaic = (nodes: ExploreOverviewNodeDto[], region: string | null): Placed => {
    interface Cell {
      weight: number;
      fits: (w: number, h: number) => boolean;
      place: (r: Rect) => void;
    }
    const cells: Cell[] = [];
    const flatMin = FLAT_MIN_W * FLAT_MIN_H * 1.4;
    for (const node of nodes) {
      if (node.kind === "asset") continue;
      cells.push({
        weight: Math.max(flatMin, areaOf(node.total)),
        fits: (w, h) => w >= FLAT_MIN_W && h >= FLAT_MIN_H,
        place: (r) => pushItem({ node, ...r, region, shape: "flat" }),
      });
    }
    const assets = nodes.filter((n) => n.kind === "asset");
    if (assets.length) {
      const words = nameWords(assets.map((n) => ownName(n.label, n.schema)));
      const byWord = new Map<string | null, ExploreOverviewNodeDto[]>();
      assets.forEach((n, i) => {
        const list = byWord.get(words[i]!) ?? [];
        list.push(n);
        byWord.set(words[i]!, list);
      });
      const captioned = byWord.size > 1 || cells.length > 0;
      for (const [label, list] of byWord) {
        // With lineage first, then by name.
        list.sort((a, b) => (b.connected > 0 ? 1 : 0) - (a.connected > 0 ? 1 : 0) || (a.label < b.label ? -1 : 1));
        const head = captioned ? MOSAIC_HEAD : MOSAIC_IN;
        const grid = (w: number) => {
          const cols = Math.max(1, Math.floor((w - 2 * MOSAIC_IN + PITCH - TILE) / PITCH));
          return { cols, h: head + Math.ceil(list.length / cols) * PITCH - (PITCH - TILE) + MOSAIC_IN };
        };
        const side = Math.ceil(Math.sqrt(list.length));
        const natural = { w: 2 * MOSAIC_IN + side * PITCH, h: grid(2 * MOSAIC_IN + side * PITCH).h };
        cells.push({
          weight: Math.max(natural.w, captioned ? FLAT_MIN_W : 0) * natural.h * 1.15,
          fits: (w, h) => (!captioned || w >= FLAT_MIN_W - GUTTER) && grid(w).h <= h,
          place: (r) => {
            const connected = list.reduce((acc, n) => acc + (n.connected > 0 ? 1 : 0), 0);
            groups.push({ region, label, caption: captioned, ...r, total: list.length, connected });
            const { cols } = grid(r.w);
            list.forEach((node, i) => {
              const x = r.x + MOSAIC_IN + (i % cols) * PITCH;
              const y = r.y + head + Math.floor(i / cols) * PITCH;
              pushItem({ node, x, y, w: TILE, h: TILE, region, shape: "tile" });
            });
          },
        });
      }
    }
    if (!cells.length) return { w: 0, h: 0, place: () => {} };
    cells.sort((a, b) => b.weight - a.weight);
    const weights = cells.map((c) => c.weight);
    const sum = weights.reduce((a, b) => a + b, 0);
    let grow = 1;
    let rects: Rect[] = [];
    let W = 0;
    let H = 0;
    for (let attempt = 0; attempt < 24; attempt++) {
      W = Math.sqrt(sum * grow * ASPECT);
      H = (sum * grow) / W;
      // One cell alone keeps its own shape.
      if (cells.length === 1) {
        const c = cells[0]!;
        W = Math.sqrt(c.weight * grow * ASPECT);
        H = (c.weight * grow) / W;
      }
      rects = squarify(weights, W, H).map((r) => ({ x: r.x, y: r.y, w: r.w - GUTTER, h: r.h - GUTTER }));
      if (rects.every((r, i) => cells[i]!.fits(r.w, r.h))) break;
      grow *= 1.12;
    }
    return {
      w: Math.ceil(W - GUTTER),
      h: Math.ceil(H - GUTTER),
      place: (ox, oy) => cells.forEach((c, i) => c.place({ ...rects[i]!, x: ox + rects[i]!.x, y: oy + rects[i]!.y })),
    };
  };

  /** A plate's contents (or the map's): its flows, the plates nothing ties here, then the mosaic. */
  function arrange(region: string | null): Placed {
    const elems: Elem[] = [];
    for (const node of members.get(region) ?? []) {
      elems.push(node.kind === "asset" ? chipElem(node, region) : cardElem(node, region));
    }
    for (const key of subRegions.get(region) ?? []) elems.push(plateElem(key));
    if (!elems.length) return { w: 0, h: 0, place: () => {} };

    const index = new Map(elems.map((e, i) => [e.key, i]));
    const pairs: Pair[] = [];
    for (const s of siblings.get(region ?? ROOT)?.values() ?? []) {
      const a = index.get(s.a);
      const b = index.get(s.b);
      if (a !== undefined && b !== undefined && a !== b) pairs.push({ a, b, count: s.count });
    }
    // Flows: the parts lineage ties together on this plate.
    const root = elems.map((_, i) => i);
    const find = (i: number): number => {
      while (root[i] !== i) {
        root[i] = root[root[i]!]!;
        i = root[i]!;
      }
      return i;
    };
    for (const { a, b } of pairs) root[find(a)] = find(b);
    const linked = new Set<number>();
    for (const { a, b } of pairs) {
      linked.add(a);
      linked.add(b);
    }
    const comps = new Map<number, number[]>();
    for (const i of linked) {
      const r = find(i);
      const list = comps.get(r) ?? [];
      list.push(i);
      comps.set(r, list);
    }
    const pairsOf = new Map<number, Pair[]>();
    for (const p of pairs) {
      const r = find(p.a);
      const list = pairsOf.get(r) ?? [];
      list.push(p);
      pairsOf.set(r, list);
    }
    const flows = [...comps.entries()]
      .map(([r, list]) => {
        const local = new Map(list.map((i, k) => [i, k]));
        const placed = layered(
          list.map((i) => elems[i]!),
          (pairsOf.get(r) ?? []).map((p) => ({ a: local.get(p.a)!, b: local.get(p.b)!, count: p.count })),
          route,
        );
        return placed;
      })
      .sort((p, q) => q.w * q.h - p.w * p.h);

    const loose: Elem[] = [];
    const still: ExploreOverviewNodeDto[] = [];
    elems.forEach((e, i) => {
      if (linked.has(i)) return;
      if (e.plate) loose.push(e);
      else still.push(e.node!);
    });
    loose.sort((a, b) => b.h - a.h || b.w - a.w);
    const parts: Placed[] = [...flows, ...loose];
    if (still.length) parts.push(mosaic(still, region));
    return pack(parts);
  }

  const map = arrange(null);
  map.place(0, 0);
  // Outer plates first, so inner ones are drawn over them.
  plates.sort((a, b) => a.depth - b.depth);

  // ── Links, ribbons and their ports ──────────────────────────────────────
  const links: OverviewEdge[] = [];
  const ribbons: OverviewRibbon[] = [];
  const isTile = (key: string) => byKey.get(key)?.node.kind === "asset";
  for (const [at, pairs] of siblings) {
    const region = at === ROOT ? null : at;
    const local: OverviewRibbon[] = [];
    for (const s of pairs.values()) {
      const ra = rectOf.get(s.a);
      const rb = rectOf.get(s.b);
      if (!ra || !rb) continue;
      if (isTile(s.a) && isTile(s.b)) {
        links.push({ from: byKey.get(s.a)!, to: byKey.get(s.b)!, count: s.count });
        continue;
      }
      const touches = new Set<string>([s.a, s.b]);
      for (const e of s.edges) {
        touches.add(e.from);
        touches.add(e.to);
      }
      // Against the columns (a cycle's lighter way), it runs between the near sides.
      const dir = rb.x + rb.w <= ra.x ? -1 : 1;
      const x0 = dir > 0 ? ra.x + ra.w : ra.x;
      const x1 = dir > 0 ? rb.x : rb.x + rb.w;
      const via = dir > 0 ? (routes.get(`${s.a}>${s.b}`) ?? []) : [];
      local.push({ fromKey: s.a, toKey: s.b, region, count: s.count, width: 0, dir, x0, y0: 0, x1, y1: 0, via, touches });
    }
    if (!local.length) continue;
    // Each end sits on one side of its block: out of the right with the
    // columns, out of the left against them.
    interface End {
      ribbon: OverviewRibbon;
      out: boolean;
    }
    const sides = new Map<string, End[]>();
    for (const r of local) {
      for (const out of [true, false]) {
        const key = out ? r.fromKey : r.toKey;
        const right = out === r.dir > 0;
        const side = `${key}|${right ? "R" : "L"}`;
        const list = sides.get(side) ?? [];
        list.push({ ribbon: r, out });
        sides.set(side, list);
      }
    }
    // Widths: one scale per plate, so every ribbon fits the side it uses.
    let scale = RIBBON_MAX / Math.max(...local.map((r) => r.count));
    for (const [side, list] of sides) {
      const sum = list.reduce((acc, e) => acc + e.ribbon.count, 0);
      scale = Math.min(scale, (0.8 * rectOf.get(side.slice(0, side.lastIndexOf("|")))!.h) / sum);
    }
    for (const r of local) r.width = Math.max(RIBBON_MIN, r.count * scale);
    // Ports: stacked down each side in the order of what is at the other end.
    const centreY = (key: string) => rectOf.get(key)!.y + rectOf.get(key)!.h / 2;
    for (const [side, list] of sides) {
      const key = side.slice(0, side.lastIndexOf("|"));
      // What is at the other end: the lane it enters first, or the block itself.
      const other = (e: End) => {
        const via = e.ribbon.via;
        if (via.length) return e.out ? via[0]!.y : via[via.length - 1]!.y;
        return centreY(e.out ? e.ribbon.toKey : e.ribbon.fromKey);
      };
      list.sort((p, q) => other(p) - other(q));
      let at = centreY(key) - list.reduce((acc, e) => acc + e.ribbon.width, 0) / 2;
      for (const e of list) {
        if (e.out) e.ribbon.y0 = at + e.ribbon.width / 2;
        else e.ribbon.y1 = at + e.ribbon.width / 2;
        at += e.ribbon.width;
      }
    }
    ribbons.push(...local);
  }

  const edges: OverviewEdge[] = [];
  const edgesOf = new Map<string, OverviewEdge[]>();
  for (const e of data.edges) {
    const from = byKey.get(e.from);
    const to = byKey.get(e.to);
    if (!from || !to || from === to) continue;
    const edge = { from, to, count: e.count };
    edges.push(edge);
    for (const key of [e.from, e.to]) {
      const list = edgesOf.get(key) ?? [];
      list.push(edge);
      edgesOf.set(key, list);
    }
  }

  return { width: map.w, height: map.h, items, plates, groups, links, ribbons, edges, edgesOf, byKey };
}
