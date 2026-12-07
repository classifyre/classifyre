"use client";

import * as React from "react";
import {
  ChevronsDownUp,
  Compass,
  ExternalLink,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  Network,
  X,
} from "lucide-react";
import type { ExploreOverviewNodeDto, ExploreOverviewResponseDto } from "@workspace/api-client";
import { Button, EmptyState, Switch } from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { usePanZoom } from "@/components/graph-explorer/use-pan-zoom";
import { useContainerSize } from "@/components/graph-explorer/use-container-size";
import { useTranslation } from "@/hooks/use-translation";
import {
  CHIP_W,
  MOSAIC_HEAD,
  MOSAIC_IN,
  PLATE_HEADER,
  layoutOverview,
  type OverviewItem,
  type OverviewLayout,
  type OverviewPlate,
  type OverviewRibbon,
} from "@/lib/discover-layout";

const HIT_CELL = 64;
/** A closed group this wide on screen, in the middle of the view, opens by itself. */
const ZOOM_OPEN_SHARE = 0.45;

type Selected = { type: "node"; key: string } | { type: "region"; key: string };
type Hover = { kind: "item"; key: string; x: number; y: number } | { kind: "ribbon"; index: number; x: number; y: number };

export interface OverviewMapProps {
  data: ExploreOverviewResponseDto | null;
  loading: boolean;
  error: string | null;
  sourceNames: ReadonlyMap<string, string>;
  connectedOnly: boolean;
  onConnectedOnly: (value: boolean) => void;
  /** Bumped when the question changes: the map fits everything again. */
  fitToken: number;
  onOpen: (key: string) => void;
  onCollapse: (key: string) => void;
  onCollapseAll: () => void;
  onShowInList: (sourceId: string, schema?: string | null) => void;
  onExplore: (assetIds: string[]) => void;
  onOpenAsset: (assetId: string) => void;
  /** More in the header (the saved views). */
  actions?: React.ReactNode;
}

interface Palette {
  ink: string;
  paper: string;
  ground: string;
  muted: string;
  accent: string;
  accentInk: string;
  red: string;
  font: string;
}

/** The app's own tokens, read again only when the theme changes. */
function usePalette() {
  const cache = React.useRef<{ theme: string; palette: Palette } | null>(null);
  return React.useCallback((): Palette => {
    const theme = document.documentElement.className;
    if (cache.current?.theme === theme) return cache.current.palette;
    const s = getComputedStyle(document.documentElement);
    const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
    const palette = {
      ink: v("--foreground", "#0a0a0a"),
      paper: v("--card", "#ffffff"),
      ground: v("--background", "#f5f5f5"),
      muted: v("--muted-foreground", "#3a3a3a"),
      accent: v("--accent", "#b7ff00"),
      accentInk: v("--accent-foreground", "#0a0a0a"),
      red: v("--destructive", "#ff2b2b"),
      font: v("--font-mono", "ui-monospace, monospace"),
    };
    cache.current = { theme, palette };
    return palette;
  }, []);
}

/** A table's own name, a file's own name: what a tile is called up close. */
const shortName = (label: string, schema: string | null) =>
  schema ? label.replace(/^.*\./, "") : label.replace(/^.*\//, "");

function buildHitGrid(layout: OverviewLayout) {
  const grid = new Map<string, OverviewItem[]>();
  for (const c of layout.items) {
    for (let gx = Math.floor(c.x / HIT_CELL); gx <= Math.floor((c.x + c.w) / HIT_CELL); gx++) {
      for (let gy = Math.floor(c.y / HIT_CELL); gy <= Math.floor((c.y + c.h) / HIT_CELL); gy++) {
        const k = `${gx},${gy}`;
        const list = grid.get(k);
        if (list) list.push(c);
        else grid.set(k, [c]);
      }
    }
  }
  return grid;
}

/** A flow's curve: out of the right side, into the left, level at both ends. */
function curve(path: CanvasPath, x0: number, y0: number, x1: number, y1: number) {
  const dx = Math.max(24, Math.abs(x1 - x0) / 2);
  path.moveTo(x0, y0);
  path.bezierCurveTo(x0 + dx, y0, x1 - dx, y1, x1, y1);
}

/** Where a ribbon's middle passes: its source end, its lane across each column it skips, its target end. */
const stops = (r: OverviewRibbon) => [{ x: r.x0, y: r.y0 }, ...r.via, { x: r.x1, y: r.y1 }];

/** One leg between stops: level at both ends, turning in the middle; straight along a lane. */
function leg(a: { x: number; y: number }, b: { x: number; y: number }, dir: number) {
  const dx = dir * Math.max(a.y === b.y ? 0 : 24, Math.abs(b.x - a.x) / 2);
  return { a, b, c1: { x: a.x + dx, y: a.y }, c2: { x: b.x - dx, y: b.y } };
}

interface RibbonGeo {
  path: Path2D;
  /** Points along its middle, for hovering, culling and the count chip. */
  samples: Array<{ x: number; y: number }>;
  box: { x: number; y: number; w: number; h: number };
}

function ribbonGeo(r: OverviewRibbon): RibbonGeo {
  const pts = stops(r);
  const legs = pts.slice(1).map((b, i) => leg(pts[i]!, b, r.dir));
  const h = r.width / 2;
  const path = new Path2D();
  path.moveTo(pts[0]!.x, pts[0]!.y - h);
  for (const l of legs) path.bezierCurveTo(l.c1.x, l.c1.y - h, l.c2.x, l.c2.y - h, l.b.x, l.b.y - h);
  path.lineTo(pts[pts.length - 1]!.x, pts[pts.length - 1]!.y + h);
  for (const l of [...legs].reverse()) path.bezierCurveTo(l.c2.x, l.c2.y + h, l.c1.x, l.c1.y + h, l.a.x, l.a.y + h);
  path.closePath();
  const samples: Array<{ x: number; y: number }> = [];
  for (const l of legs) {
    for (let s = 0; s <= 16; s++) {
      const t = s / 16;
      const u = 1 - t;
      const at = (p: number, q: number, v: number, w: number) => u * u * u * p + 3 * u * u * t * q + 3 * u * t * t * v + t * t * t * w;
      samples.push({ x: at(l.a.x, l.c1.x, l.c2.x, l.b.x), y: at(l.a.y, l.c1.y, l.c2.y, l.b.y) });
    }
  }
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of samples) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y - h);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y + h);
  }
  return { path, samples, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}

/**
 * Discover Assets: every asset the list under it matches, as a floor plan.
 * Opened sources, schemas and name groups are plates; closed ones are
 * blocks of squares, one square for the same number of assets everywhere,
 * inked where they have lineage; assets are tiles. Lineage runs as ribbons
 * between neighbours on a plate, wider for more links, and as thin lines
 * between tiles. Hover anything to light the flows it is part of.
 */
export function OverviewMap({
  data,
  loading,
  error,
  sourceNames,
  connectedOnly,
  onConnectedOnly,
  fitToken,
  onOpen,
  onCollapse,
  onCollapseAll,
  onShowInList,
  onExplore,
  onOpenAsset,
  actions,
}: OverviewMapProps) {
  const { t } = useTranslation();
  const containerRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const size = useContainerSize(containerRef);
  const { elementRef, transformRef, version, screenToWorld, fitBBox, beginPan } = usePanZoom({ minK: 0.005, maxK: 6 });
  const palette = usePalette();

  const layout = React.useMemo(() => (data ? layoutOverview(data) : null), [data]);
  const grid = React.useMemo(() => (layout ? buildHitGrid(layout) : null), [layout]);
  const ribbonGeos = React.useMemo(() => layout?.ribbons.map(ribbonGeo) ?? [], [layout]);
  const plateByKey = React.useMemo(() => new Map(layout?.plates.map((p) => [p.key, p]) ?? []), [layout]);

  const [hover, setHover] = React.useState<Hover | null>(null);
  const [selected, setSelected] = React.useState<Selected | null>(null);
  const pendingFocus = React.useRef<string | null>(null);
  const fittedToken = React.useRef<number | null>(null);
  const autoOpened = React.useRef(new Set<string>());

  const open = React.useCallback(
    (key: string) => {
      pendingFocus.current = key;
      autoOpened.current.add(key);
      setSelected(null);
      onOpen(key);
    },
    [onOpen],
  );

  // A new answer: fit the plate just opened, or everything for a new question.
  React.useEffect(() => {
    if (!layout) return;
    const focus = pendingFocus.current;
    const plate = focus ? layout.plates.find((r) => r.key === focus) : null;
    if (plate) {
      pendingFocus.current = null;
      fitBBox({ x: plate.x - 40, y: plate.y - 40, w: plate.w + 80, h: plate.h + 80 });
    } else if (fittedToken.current !== fitToken) {
      fittedToken.current = fitToken;
      autoOpened.current.clear();
      fitBBox({ x: -30, y: -30, w: layout.width + 60, h: layout.height + 60 });
    }
    setSelected((s) => (s && (s.type === "region" ? layout.plates.some((r) => r.key === s.key) : layout.byKey.has(s.key)) ? s : null));
    setHover(null);
  }, [layout, fitToken, fitBBox, size.width, size.height]);

  // ── Hit testing ─────────────────────────────────────────────────────────
  const hitItem = React.useCallback(
    (wx: number, wy: number): OverviewItem | null => {
      if (!grid) return null;
      const list = grid.get(`${Math.floor(wx / HIT_CELL)},${Math.floor(wy / HIT_CELL)}`) ?? [];
      const slack = 3 / transformRef.current.k;
      for (const c of list) {
        const s = c.node.kind === "asset" ? slack : 0;
        if (wx >= c.x - s && wx <= c.x + c.w + s && wy >= c.y - s && wy <= c.y + c.h + s) return c;
      }
      return null;
    },
    [grid, transformRef],
  );
  const hitRibbon = React.useCallback(
    (wx: number, wy: number): number | null => {
      if (!layout) return null;
      const slack = 3 / transformRef.current.k;
      let best: number | null = null;
      let bestD = Infinity;
      layout.ribbons.forEach((r, i) => {
        const g = ribbonGeos[i]!;
        if (wx < g.box.x - slack || wx > g.box.x + g.box.w + slack || wy < g.box.y - slack || wy > g.box.y + g.box.h + slack) return;
        for (const p of g.samples) {
          const d = Math.hypot(p.x - wx, p.y - wy) - r.width / 2;
          if (d <= slack && d < bestD) {
            best = i;
            bestD = d;
          }
        }
      });
      return best;
    },
    [layout, ribbonGeos, transformRef],
  );
  const hitPlateHeader = React.useCallback(
    (wx: number, wy: number): OverviewPlate | null => {
      if (!layout) return null;
      for (let i = layout.plates.length - 1; i >= 0; i--) {
        const r = layout.plates[i]!;
        if (wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + PLATE_HEADER) return r;
      }
      return null;
    },
    [layout],
  );

  // ── Names ───────────────────────────────────────────────────────────────
  const regionLabel = React.useCallback(
    (r: { kind: string; sourceId: string; schema: string | null; bucket: string | null }) =>
      r.kind === "source"
        ? (sourceNames.get(r.sourceId) ?? r.sourceId.slice(0, 8))
        : r.kind === "schema"
          ? (r.schema ?? t("assets.schemaNone"))
          : t("assets.discover.bucket", { letter: (r.bucket ?? "").toUpperCase() }),
    [sourceNames, t],
  );
  const nodeLabel = React.useCallback(
    (n: ExploreOverviewNodeDto) =>
      n.kind === "asset" ? n.label : n.kind === "source" ? (sourceNames.get(n.sourceId) ?? n.label) : regionLabel(n),
    [regionLabel, sourceNames],
  );
  const keyLabel = React.useCallback(
    (key: string) => {
      const item = layout?.byKey.get(key);
      if (item) return item.node.kind === "asset" ? shortName(item.node.label, item.node.schema) : nodeLabel(item.node);
      const plate = plateByKey.get(key);
      return plate ? regionLabel(plate) : key;
    },
    [layout, nodeLabel, plateByKey, regionLabel],
  );

  // ── What is lit: the hovered or selected thing and every flow it is part of ──
  const lit = React.useMemo(() => {
    if (!layout) return null;
    const ribbons = new Set<number>();
    const items = new Set<string>();
    let focusKey: string | null = null;
    if (hover?.kind === "ribbon") {
      ribbons.add(hover.index);
      const r = layout.ribbons[hover.index];
      if (r) {
        items.add(r.fromKey);
        items.add(r.toKey);
      }
    } else {
      focusKey = hover?.kind === "item" ? hover.key : selected?.type === "node" ? selected.key : null;
      const plate = !focusKey && selected?.type === "region" ? selected.key : null;
      if (focusKey) {
        items.add(focusKey);
        layout.ribbons.forEach((r, i) => r.touches.has(focusKey!) && ribbons.add(i));
        for (const e of layout.edgesOf.get(focusKey) ?? []) {
          items.add(e.from.node.key);
          items.add(e.to.node.key);
        }
      } else if (plate) {
        layout.ribbons.forEach((r, i) => (r.fromKey === plate || r.toKey === plate) && ribbons.add(i));
      }
    }
    if (!ribbons.size && !items.size) return null;
    return { ribbons, items, focusKey };
  }, [hover, layout, selected]);

  // ── Drawing ─────────────────────────────────────────────────────────────
  const draw = React.useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const W = size.width;
    const H = size.height;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const c = palette();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (!layout) return;
    const { x: tx, y: ty, k } = transformRef.current;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * tx, dpr * ty);
    const view = { x0: -tx / k, y0: -ty / k, x1: (W - tx) / k, y1: (H - ty) / k };
    const seen = (x: number, y: number, w: number, h: number) =>
      x + w >= view.x0 && x <= view.x1 && y + h >= view.y0 && y <= view.y1;
    const px = 1 / k;
    /** World-sized type, drawn only when it is readable. */
    const text = (s: string, x: number, y: number, size: number, opts: { weight?: number; color?: string; align?: CanvasTextAlign; max?: number } = {}) => {
      if (size * k < 7) return;
      ctx.font = `${opts.weight ?? 400} ${size}px ${c.font}`;
      ctx.fillStyle = opts.color ?? c.ink;
      ctx.textAlign = opts.align ?? "left";
      ctx.textBaseline = "middle";
      let shown = s;
      if (opts.max !== undefined) while (shown.length > 2 && ctx.measureText(shown).width > opts.max) shown = `${shown.slice(0, -2)}…`;
      ctx.fillText(shown, x, y);
    };
    /** A name cut in the middle to `n` characters, so its start and its number both stay. */
    const fit = (name: string, n: number) =>
      name.length <= n ? name : n <= 3 ? name.slice(0, n) : `${name.slice(0, Math.ceil((n - 1) / 2))}…${name.slice(name.length - Math.floor((n - 1) / 2))}`;
    const tag = (count: number, x: number, y: number) => {
      const label = count.toLocaleString();
      ctx.font = `700 9px ${c.font}`;
      const w = Math.max(18, ctx.measureText(label).width + 8);
      ctx.fillStyle = c.red;
      ctx.fillRect(x - w, y, w, 13);
      text(label, x - w / 2, y + 6.5, 9, { weight: 700, color: "#ffffff", align: "center" });
      return w;
    };

    // Plates: the opened sources, schemas and name groups.
    for (const p of layout.plates) {
      if (!seen(p.x, p.y, p.w, p.h)) continue;
      const picked = selected?.type === "region" && selected.key === p.key;
      ctx.fillStyle = p.depth === 0 ? c.paper : c.ground;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = (p.depth === 0 ? 2 : 1.25) * px * (picked ? 1.6 : 1);
      ctx.strokeRect(p.x, p.y, p.w, p.h);
      if (p.depth === 0) {
        ctx.fillStyle = picked ? c.accent : c.ink;
        ctx.fillRect(p.x, p.y, p.w, PLATE_HEADER);
      } else {
        if (picked) {
          ctx.fillStyle = c.accent;
          ctx.fillRect(p.x, p.y, p.w, PLATE_HEADER);
        }
        ctx.beginPath();
        ctx.moveTo(p.x, p.y + PLATE_HEADER);
        ctx.lineTo(p.x + p.w, p.y + PLATE_HEADER);
        ctx.lineWidth = px;
        ctx.stroke();
      }
      const onInk = p.depth === 0 && !picked;
      const headColor = onInk ? c.paper : c.ink;
      const stats = p.total.toLocaleString();
      ctx.font = `400 10px ${c.font}`;
      const statsW = ctx.measureText(stats).width;
      text(regionLabel(p), p.x + 12, p.y + PLATE_HEADER / 2, p.depth === 0 ? 13 : 12, {
        weight: 700,
        color: headColor,
        max: p.w - 36 - statsW,
      });
      if (p.w - statsW > 90) text(stats, p.x + p.w - 12, p.y + PLATE_HEADER / 2, 10, { color: headColor, align: "right" });
    }

    // Ribbons: the flows between neighbours, under everything they join.
    const dim = !!lit;
    layout.ribbons.forEach((r, i) => {
      const g = ribbonGeos[i]!;
      if (!seen(g.box.x, g.box.y, g.box.w, g.box.h)) return;
      const on = lit?.ribbons.has(i);
      ctx.globalAlpha = on ? 1 : dim ? 0.07 : 0.2;
      ctx.fillStyle = on ? c.accent : c.ink;
      ctx.fill(g.path);
      if (on) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = c.ink;
        ctx.lineWidth = px;
        ctx.stroke(g.path);
      }
    });
    ctx.globalAlpha = 1;

    // Lines between chips of one flow, under the chips: they never cross a name.
    const linkPath = new Path2D();
    let linkCount = 0;
    for (const l of layout.links) {
      const a = l.from;
      const b = l.to;
      if (!seen(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x) + a.w, Math.abs(b.y - a.y) + a.h)) continue;
      curve(linkPath, a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2);
      linkCount++;
    }
    if (linkCount) {
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = Math.max(px, 0.6);
      ctx.globalAlpha = dim ? 0.06 : Math.min(0.5, Math.max(0.15, 0.5 * Math.sqrt(250 / linkCount)));
      ctx.stroke(linkPath);
      ctx.globalAlpha = 1;
    }

    // The lit lines of what is hovered or selected: still under the chips, cased so they read.
    const focus = lit?.focusKey ?? null;
    if (lit && focus) {
      const path = new Path2D();
      // A link a lit ribbon already carries is not drawn twice.
      const carried = new Set<string>();
      for (const i of lit.ribbons) carried.add(`${layout.ribbons[i]!.fromKey}>${layout.ribbons[i]!.toKey}`);
      for (const e of layout.edgesOf.get(focus) ?? []) {
        if (carried.has(`${e.from.node.key}>${e.to.node.key}`)) continue;
        curve(path, e.from.x + e.from.w, e.from.y + e.from.h / 2, e.to.x, e.to.y + e.to.h / 2);
      }
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 4 * px;
      ctx.stroke(path);
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 2 * px;
      ctx.stroke(path);
    }

    const isOn = (key: string) => !!lit?.items.has(key) || (selected?.type === "node" && selected.key === key);

    /**
     * A label scaled to its cell, as a treemap labels its cells: as big as
     * the cell allows, never under readable, with a halo so it reads over tiles.
     */
    const cellLabel = (name: string, count: string, cx: number, cy: number, w: number, h: number, color: string, halo: boolean) => {
      const size = Math.min((w * 0.86) / (Math.max(name.length, count.length) * 0.62), h * 0.3);
      if (size * k < 9) return;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      const lines: Array<[string, number, number, number]> = [
        [name, size, 700, cy - size * 0.35],
        [count, size * 0.55, 400, cy + size * 0.55],
      ];
      for (const [s2, f, weight, y] of lines) {
        ctx.font = `${weight} ${f}px ${c.font}`;
        if (halo) {
          ctx.strokeStyle = c.paper;
          ctx.lineWidth = f * 0.35;
          ctx.strokeText(s2, cx, y);
        }
        ctx.fillStyle = color;
        ctx.fillText(s2, cx, y);
      }
      ctx.textAlign = "left";
    };

    // The mosaic's cells of assets: a quiet card each, the word their names share.
    const captionReadable = 8 * k >= 7;
    for (const g of layout.groups) {
      if (!seen(g.x, g.y, g.w, g.h)) continue;
      ctx.fillStyle = c.paper;
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = c.muted;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = Math.max(px, 0.5);
      ctx.strokeRect(g.x, g.y, g.w, g.h);
      ctx.globalAlpha = 1;
      if (!g.caption || !captionReadable) continue;
      const word = g.label ?? t("assets.discover.otherNames");
      const count = g.total.toLocaleString();
      ctx.font = `700 8px ${c.font}`;
      const room = g.w - 2 * MOSAIC_IN;
      const wordW = Math.min(ctx.measureText(word).width, room - count.length * 5 - 6);
      text(word, g.x + MOSAIC_IN, g.y + MOSAIC_HEAD / 2 + 1, 8, { weight: 700, max: wordW + 0.5 });
      text(count, g.x + MOSAIC_IN + wordW + 6, g.y + MOSAIC_HEAD / 2 + 1, 8, { color: c.muted });
    }

    // Closed groups: a card in a flow, a flat cell in the mosaic.
    for (const b of layout.items) {
      if ((b.shape !== "card" && b.shape !== "flat") || !seen(b.x, b.y, b.w, b.h)) continue;
      const on = isOn(b.node.key);
      const card = b.shape === "card";
      ctx.fillStyle = on ? c.accent : card ? c.paper : c.ground;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = card || on ? c.ink : c.muted;
      ctx.globalAlpha = card || on ? 1 : 0.35;
      ctx.lineWidth = Math.max(px * (card ? (on ? 2.5 : 1.5) : 1), 0.6);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.globalAlpha = 1;
      const ink = on ? c.accentInk : c.ink;
      const findingsW = b.node.findings > 0 ? tag(b.node.findings, b.x + b.w - 6, b.y + 6) + 6 : 0;
      if (card) {
        text(nodeLabel(b.node), b.x + 10, b.y + 14, 11, { weight: 700, color: ink, max: b.w - 20 - findingsW });
        // The count, large: what the card's size already says, in figures.
        const big = Math.max(14, Math.min(40, b.h * 0.36));
        text(b.node.total.toLocaleString(), b.x + 10, b.y + b.h - 8 - big / 2, big, { weight: 700, color: ink, max: b.w - 20 });
      } else {
        // A flat cell: its name as big as the cell allows, quieter than a card's.
        cellLabel(nodeLabel(b.node), b.node.total.toLocaleString(), b.x + b.w / 2, b.y + b.h / 2, b.w, b.h, on ? c.accentInk : c.muted, false);
      }
    }

    // Assets in a flow: chips with their names inside; a stripe for lineage, red for findings.
    const chips = new Path2D();
    const stripes = new Path2D();
    const redStripes = new Path2D();
    const named: OverviewItem[] = [];
    const readable = 7 * k >= 6.5;
    for (const it of layout.items) {
      if (it.shape !== "chip" || !seen(it.x, it.y, it.w, it.h)) continue;
      chips.rect(it.x, it.y, it.w, it.h);
      (it.node.findings > 0 ? redStripes : stripes).rect(it.x, it.y, 3, it.h);
      if (readable) named.push(it);
    }
    // Solid, so no line ever shows through a name; only the ink fades when something else is lit.
    ctx.fillStyle = c.paper;
    ctx.fill(chips);
    ctx.globalAlpha = dim ? 0.55 : 1;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = Math.max(px, 0.5);
    ctx.stroke(chips);
    ctx.fillStyle = c.ink;
    ctx.fill(stripes);
    ctx.fillStyle = c.red;
    ctx.fill(redStripes);
    const chipChars = Math.floor((CHIP_W - 10) / (7 * 0.6));
    if (named.length && named.length < 4000) {
      ctx.font = `400 7px ${c.font}`;
      ctx.fillStyle = c.ink;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      for (const it of named) ctx.fillText(fit(shortName(it.node.label, it.node.schema), chipChars), it.x + 6, it.y + it.h / 2 + 0.5);
    }
    ctx.globalAlpha = 1;

    // Assets in the mosaic: inked with lineage, grey without, red with open findings.
    const tileInk = new Path2D();
    const tileGrey = new Path2D();
    const tileRed = new Path2D();
    for (const it of layout.items) {
      if (it.shape !== "tile" || !seen(it.x, it.y, it.w, it.h)) continue;
      (it.node.findings > 0 ? tileRed : it.node.connected > 0 ? tileInk : tileGrey).rect(it.x, it.y, it.w, it.h);
    }
    ctx.fillStyle = c.ink;
    ctx.fill(tileInk);
    ctx.fillStyle = c.red;
    ctx.fill(tileRed);
    ctx.globalAlpha = (dim ? 0.55 : 1) * 0.3;
    ctx.fillStyle = c.muted;
    ctx.fill(tileGrey);
    ctx.globalAlpha = 1;

    // Zoomed out, a cell's word is written large over its tiles; close up, its caption takes over.
    if (!captionReadable) {
      for (const g of layout.groups) {
        if (!g.caption || !seen(g.x, g.y, g.w, g.h)) continue;
        cellLabel(g.label ?? t("assets.discover.otherNames"), g.total.toLocaleString(), g.x + g.w / 2, g.y + g.h / 2, g.w, g.h, c.ink, true);
      }
    }

    if (lit) {
      // What the lit flows reach, in the accent.
      for (const key of lit.items) {
        const it = layout.byKey.get(key);
        if (!it || it.shape === "card" || it.shape === "flat") continue;
        ctx.fillStyle = c.accent;
        ctx.strokeStyle = c.ink;
        ctx.lineWidth = 1.5 * px;
        if (it.shape === "chip") {
          ctx.fillRect(it.x, it.y, it.w, it.h);
          ctx.strokeRect(it.x, it.y, it.w, it.h);
          if (readable) {
            ctx.font = `700 7px ${c.font}`;
            ctx.fillStyle = c.accentInk;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(fit(shortName(it.node.label, it.node.schema), chipChars), it.x + 6, it.y + it.h / 2 + 0.5);
          }
        } else {
          ctx.fillRect(it.x - 1, it.y - 1, it.w + 2, it.h + 2);
          ctx.strokeRect(it.x - 1, it.y - 1, it.w + 2, it.h + 2);
        }
      }
      if (focus) {
        const it = layout.byKey.get(focus);
        if (it) {
          ctx.strokeStyle = c.ink;
          ctx.lineWidth = 2 * px;
          ctx.strokeRect(it.x - 4 * px - 1, it.y - 4 * px - 1, it.w + 8 * px + 2, it.h + 8 * px + 2);
        }
      }
      // How many links each lit ribbon stands for, at its middle, and which way it runs.
      for (const i of lit.ribbons) {
        const r = layout.ribbons[i]!;
        const a = Math.max(5 * px, Math.min(r.width / 2 + 3 * px, 14 * px));
        ctx.beginPath();
        ctx.moveTo(r.x1, r.y1);
        ctx.lineTo(r.x1 - r.dir * a, r.y1 - a);
        ctx.lineTo(r.x1 - r.dir * a, r.y1 + a);
        ctx.closePath();
        ctx.fillStyle = c.ink;
        ctx.fill();
        const samples = ribbonGeos[i]!.samples;
        const m = samples[Math.floor(samples.length / 2)]!;
        const label = r.count.toLocaleString();
        ctx.font = `700 ${10 * px}px ${c.font}`;
        const w = ctx.measureText(label).width + 10 * px;
        ctx.fillStyle = c.ink;
        ctx.fillRect(m.x - w / 2, m.y - 8 * px, w, 16 * px);
        ctx.fillStyle = c.accent;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, m.x, m.y);
      }
    }
    ctx.textAlign = "left";
  }, [layout, lit, nodeLabel, palette, regionLabel, ribbonGeos, selected, size.height, size.width, t, transformRef]);

  const raf = React.useRef(0);
  React.useEffect(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf.current);
  }, [draw, version]);

  // Zooming far into a closed group opens it once the view settles there.
  React.useEffect(() => {
    if (!layout) return;
    const timer = window.setTimeout(() => {
      const { x, y, k } = transformRef.current;
      const c = hitItem((size.width / 2 - x) / k, (size.height / 2 - y) / k);
      if (c && c.node.kind !== "asset" && c.w * k >= size.width * ZOOM_OPEN_SHARE && !autoOpened.current.has(c.node.key)) open(c.node.key);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [version, layout, hitItem, open, size.height, size.width, transformRef]);

  // ── Pointer ─────────────────────────────────────────────────────────────
  const down = React.useRef<{ x: number; y: number } | null>(null);
  const lastClick = React.useRef<{ key: string; at: number }>({ key: "", at: 0 });

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    down.current = { x: e.clientX, y: e.clientY };
    beginPan(e);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = down.current;
    down.current = null;
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) return;
    const w = screenToWorld(e.clientX, e.clientY);
    const item = hitItem(w.x, w.y);
    const plate = item ? null : hitPlateHeader(w.x, w.y);
    const key = item?.node.key ?? (plate ? `plate:${plate.key}` : "");
    const now = performance.now();
    const double = key && lastClick.current.key === key && now - lastClick.current.at < 350;
    lastClick.current = { key, at: now };
    if (double && item) {
      if (item.node.kind === "asset" && item.node.assetId) onExplore([item.node.assetId]);
      else open(item.node.key);
      return;
    }
    if (item) setSelected({ type: "node", key: item.node.key });
    else if (plate) setSelected({ type: "region", key: plate.key });
    else setSelected(null);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (down.current) return;
    const w = screenToWorld(e.clientX, e.clientY);
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const item = hitItem(w.x, w.y);
    if (item) {
      setHover((h) => (h?.kind === "item" && h.key === item.node.key ? { ...h, x, y } : { kind: "item", key: item.node.key, x, y }));
      return;
    }
    const ribbon = hitRibbon(w.x, w.y);
    setHover(ribbon === null ? null : { kind: "ribbon", index: ribbon, x, y });
  };

  const setCanvas = React.useCallback(
    (el: HTMLCanvasElement | null) => {
      canvasRef.current = el;
      (elementRef as React.MutableRefObject<HTMLElement | null>).current = el;
    },
    [elementRef],
  );

  // ── Chrome ──────────────────────────────────────────────────────────────
  const hovered = hover?.kind === "item" && layout ? layout.byKey.get(hover.key) : null;
  const hoveredRibbon = hover?.kind === "ribbon" && layout ? layout.ribbons[hover.index] : null;
  const pickedNode = selected?.type === "node" && layout ? layout.byKey.get(selected.key)?.node : null;
  const pickedRegion = selected?.type === "region" ? plateByKey.get(selected.key) : null;
  const shownConnected = data?.nodes.reduce((acc, n) => acc + n.connected, 0) ?? 0;
  const regionParent = (key: string) => layout?.byKey.get(key)?.region ?? null;

  return (
    <div className="space-y-3" data-testid="discover-map">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex h-9 min-w-0 items-center gap-2 pr-2">
          <Network className="size-4 shrink-0" aria-hidden />
          <span className="font-mono text-xs font-bold uppercase tracking-[0.12em]">{t("assets.discover.title")}</span>
          {data && (
            <span className="truncate font-mono text-xs text-muted-foreground" data-testid="discover-summary">
              {data.ranked
                ? t("assets.discover.ranked", { count: data.total.toLocaleString() })
                : t("assets.discover.summary", {
                    count: data.total.toLocaleString(),
                    connected: shownConnected.toLocaleString(),
                    share: `${Math.round((100 * shownConnected) / Math.max(1, data.total))}%`,
                  })}
            </span>
          )}
          {loading && <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" aria-label={t("assets.loading")} />}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {actions}
          <label className="flex h-9 cursor-pointer items-center gap-2 rounded-[4px] border-2 border-border px-3 text-sm">
            <Switch checked={connectedOnly} onCheckedChange={onConnectedOnly} data-testid="discover-lineage-only" />
            {t("assets.discover.lineageOnly")}
          </label>
          <Button
            size="sm"
            variant="outline"
            className="h-9 gap-1.5 rounded-[4px] border-2"
            onClick={() => {
              setSelected(null);
              onCollapseAll();
            }}
            disabled={!data?.expanded.length}
          >
            <ChevronsDownUp className="size-3.5" aria-hidden />
            {t("assets.discover.collapseAll")}
          </Button>
          <Button
            size="icon"
            variant="outline"
            className="size-9 rounded-[4px] border-2"
            aria-label={t("assets.discover.fit")}
            onClick={() => layout && fitBBox({ x: -30, y: -30, w: layout.width + 60, h: layout.height + 60 })}
          >
            <Maximize2 className="size-3.5" aria-hidden />
          </Button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative h-[min(72vh,780px)] min-h-[480px] overflow-hidden rounded-[4px] border-2 border-border bg-background"
      >
        <canvas
          ref={setCanvas}
          className={cn("absolute inset-0 size-full touch-none", hovered ? "cursor-pointer" : "cursor-grab")}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHover(null)}
          data-testid="discover-canvas"
        />

        {error && (
          <div className="absolute inset-x-4 top-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            {error}
          </div>
        )}
        {data && data.total === 0 && !loading && (
          <div className="absolute inset-0 flex items-center justify-center">
            <EmptyState icon={Network} title={t("assets.discover.emptyTitle")} description={t("assets.discover.emptyHint")} />
          </div>
        )}
        {!data && !error && (
          <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden />
          </div>
        )}

        {hover && (hovered || hoveredRibbon) && !pickedNode && (
          <div
            className="pointer-events-none absolute z-10 max-w-[320px] rounded-[4px] border-2 border-foreground bg-background px-2.5 py-1.5 font-mono text-[11px]"
            style={{ left: Math.min(hover.x + 14, size.width - 330), top: hover.y + 14 }}
            data-testid="discover-tooltip"
          >
            {hovered ? (
              <>
                <div className="truncate font-bold">{nodeLabel(hovered.node)}</div>
                <div className="text-muted-foreground">
                  {hovered.node.kind === "asset"
                    ? hovered.node.connected
                      ? t("assets.discover.hasLineage")
                      : t("assets.discover.noLineage")
                    : t("assets.discover.counts", {
                        total: hovered.node.total.toLocaleString(),
                        connected: hovered.node.connected.toLocaleString(),
                      })}
                </div>
              </>
            ) : (
              <>
                <div className="truncate font-bold">
                  {keyLabel(hoveredRibbon!.fromKey)} → {keyLabel(hoveredRibbon!.toKey)}
                </div>
                <div className="text-muted-foreground">
                  {t("assets.discover.ribbonLinks", { count: hoveredRibbon!.count.toLocaleString() })}
                </div>
              </>
            )}
          </div>
        )}

        {(pickedNode || pickedRegion) && (
          <div
            className="absolute right-3 top-3 z-20 w-[300px] rounded-[4px] border-2 border-foreground bg-background p-3"
            data-testid="discover-card"
          >
            <div className="mb-2 flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  {t(`assets.discover.kind.${pickedNode ? pickedNode.kind : pickedRegion!.kind}` as never)}
                </div>
                <div className="break-words text-sm font-bold">
                  {pickedNode ? nodeLabel(pickedNode) : regionLabel(pickedRegion!)}
                </div>
              </div>
              <button type="button" aria-label={t("assets.discover.close")} onClick={() => setSelected(null)}>
                <X className="size-4" />
              </button>
            </div>
            {pickedNode && pickedNode.kind !== "asset" && (
              <p className="mb-3 font-mono text-[11px] text-muted-foreground">
                {t("assets.discover.counts", {
                  total: pickedNode.total.toLocaleString(),
                  connected: pickedNode.connected.toLocaleString(),
                })}
                {pickedNode.findings > 0 && ` · ${t("assets.discover.findings", { count: pickedNode.findings.toLocaleString() })}`}
              </p>
            )}
            {pickedNode?.kind === "asset" && (
              <p className="mb-3 font-mono text-[11px] text-muted-foreground">
                {[
                  sourceNames.get(pickedNode.sourceId),
                  pickedNode.schema,
                  pickedNode.connected ? t("assets.discover.hasLineage") : t("assets.discover.noLineage"),
                  pickedNode.findings ? t("assets.discover.findings", { count: "1" }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {pickedRegion && (
              <p className="mb-3 font-mono text-[11px] text-muted-foreground">
                {t("assets.discover.counts", {
                  total: pickedRegion.total.toLocaleString(),
                  connected: pickedRegion.connected.toLocaleString(),
                })}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {pickedNode && pickedNode.kind !== "asset" && (
                <Button size="sm" className="h-8 gap-1.5" onClick={() => open(pickedNode.key)}>
                  <Maximize2 className="size-3.5" aria-hidden />
                  {t("assets.discover.open")}
                </Button>
              )}
              {pickedNode?.kind === "asset" && pickedNode.assetId && (
                <>
                  <Button size="sm" className="h-8 gap-1.5" onClick={() => onExplore([pickedNode.assetId!])}>
                    <Compass className="size-3.5" aria-hidden />
                    {t("assets.discover.explore")}
                  </Button>
                  <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => onOpenAsset(pickedNode.assetId!)}>
                    <ExternalLink className="size-3.5" aria-hidden />
                    {t("assets.discover.openAsset")}
                  </Button>
                </>
              )}
              {(pickedRegion || (pickedNode && pickedNode.kind !== "asset" && pickedNode.kind !== "bucket")) && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5"
                  onClick={() => {
                    const target = pickedRegion ?? pickedNode!;
                    onShowInList(target.sourceId, target.kind === "source" ? undefined : target.schema);
                  }}
                >
                  <List className="size-3.5" aria-hidden />
                  {t("assets.discover.showInList")}
                </Button>
              )}
              {(pickedRegion || (pickedNode && regionParent(pickedNode.key))) && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1.5"
                  onClick={() => {
                    const key = pickedRegion ? pickedRegion.key : regionParent(pickedNode!.key);
                    setSelected(null);
                    if (key) onCollapse(key);
                  }}
                >
                  <Minimize2 className="size-3.5" aria-hidden />
                  {pickedRegion ? t("assets.discover.collapse") : t("assets.discover.collapseParent")}
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[4px] border border-border bg-background/90 px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 bg-foreground" /> {t("assets.discover.legendLinked")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 bg-muted-foreground/30" /> {t("assets.discover.legendAlone")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-5 bg-foreground/25" /> {t("assets.discover.legendBundle")}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 bg-destructive" /> {t("assets.discover.legendFindings")}
          </span>
          <span>{t("assets.discover.legendOpen")}</span>
        </div>
      </div>
    </div>
  );
}
