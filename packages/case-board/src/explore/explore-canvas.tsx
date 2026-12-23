"use client";

import * as React from "react";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  getViewportForBounds,
  useReactFlow,
  useViewportStore,
  useReactFlowStoreApi,
  type Connection,
  type NodeChangeset,
} from "@xyflow/react";
import { FileText, Map as MapIcon, Maximize2, CornerLeftUp, Minus, Plus, ScanSearch, type LucideIcon } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import { EdgeMarkers } from "../components/markers";
import { ASSET_NODE, ASSET_ROUND, EVIDENCE_ROUND, SOURCE_PORT, TARGET_PORT, type XY } from "../lib/geometry";
import { colHandleId, SCHEMA_TABLE_WIDTH, tableCardHeight } from "../table/geometry";
import { ENGLISH_WORDS, ExploreCanvasProvider, type ExploreCanvasState, type ExploreWords } from "./canvas-context";
import { cardColumns, cardKind, columnKey, columnPath, linkedColumns, type CardColumns } from "./column-paths";
import { EXPLORE_EDGE_TYPES, type ExploreColumnFlowEdge, type ExploreFlowEdge } from "./edges";
import { layoutExplore, TERM_CHIP } from "./layout";
import {
  termNodeId,
  type ExploreColumnLink,
  type ExploreGraph,
  type ExploreKind,
  type ExploreSelection,
} from "./model";
import { EXPLORE_NODE_TYPES, type ExploreFlowNode } from "./nodes";

const FIT = { padding: "5.4%", maxZoom: 1, duration: 200 } as const;
/** Below this a card's columns cannot be read: a canvas from one asset opens no smaller. */
const READABLE = 0.72;
// Every node's size is known up front, so React Flow never measures one.
const ASSET_SIZE = { width: ASSET_NODE.width, height: ASSET_NODE.height };
const TERM_SIZE = { width: TERM_CHIP.width, height: TERM_CHIP.height };
const LANE_SIZE = { width: 360, height: 16 };
const defaultIcon = () => FileText;
/** The board's own "step back" class. */
const dim = (on: boolean) => (on ? "cb-dim" : undefined);

/** What a counter lit up: one kind of connection, or what a case holds or a watch answers. */
export type ExploreSpotlight = ExploreKind | "cases" | "watches";

/** What a right click landed on: an asset, a term, a line, or the empty canvas. */
export type ExploreMenuTarget = ExploreSelection | { type: "pane" };

export interface ExploreCanvasProps {
  graph: ExploreGraph;
  /** Kinds of connection to draw; the rest are left out, with what only they reach. */
  kinds: ReadonlySet<ExploreKind>;
  selection: ExploreSelection | null;
  onSelect: (selection: ExploreSelection | null) => void;
  /** Light one kind (or the cased or watched assets) and bring it into view; the rest steps back. */
  spotlight?: ExploreSpotlight | null;
  /** A double click on a neighbour: make it a starting point. */
  onWalk?: (assetId: string) => void;
  /** Zoomed out by hand to well under what shows everything: leave for the level above. */
  onZoomedOut?: () => void;
  /** Drawing a link from one asset's port to another's. Leave out to draw none. */
  onLink?: (fromAssetId: string, toAssetId: string) => void;
  iconFor?: (assetType: string | null | undefined) => LucideIcon;
  words?: ExploreWords;
  /** The view is fitted again whenever this changes (new starting points). */
  fitKey: string;
  /**
   * The wheel zooms, as on the case board (the default). Off only where a
   * page must keep scrolling over the canvas: the documentation's demos.
   */
  zoomOnScroll?: boolean;
  /** Assets a search matched: they glow and come into view, the rest steps back. */
  highlight?: ReadonlySet<string> | null;
  /**
   * A right click: what it landed on, before the context menu wrapping the
   * canvas opens (as on the case board, the caller draws the menu).
   */
  onMenuTarget?: (target: ExploreMenuTarget) => void;
  /** The caller's own controls, drawn inside the canvas (they may use React Flow's hooks). */
  overlay?: React.ReactNode;
  /**
   * Where people dragged things, by node id. Given, the caller keeps them
   * (a saved view does); left out, they last until the starting points change.
   */
  positions?: Readonly<Record<string, XY>>;
  /** A drag ended: every position moved so far, the new one included. */
  onPositionsChange?: (positions: Record<string, XY>) => void;
  /**
   * Columns on: tables on the lineage band (the starting points and what
   * feeds or reads them) are drawn as table cards with their columns, and
   * lineage runs column to column where the graph has `columnLinks`.
   */
  columns?: boolean;
  /** With columns on: leave out every asset no column line touches (the starting points stay). */
  columnsOnly?: boolean;
  /** With a column selected: draw its path alone. */
  isolate?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * The Explore canvas: the board's own nodes and lines, laid out by
 * `layoutExplore` and filtered by kind. It only draws; what is on it and
 * what a click does belong to the caller, so the app and the documentation
 * share it.
 */
export function ExploreCanvas(props: ExploreCanvasProps) {
  return (
    <div className={cn("case-board @container/board relative overflow-hidden bg-background", props.className)} style={props.style}>
      <ReactFlowProvider>
        <Canvas {...props} />
      </ReactFlowProvider>
    </div>
  );
}

function Canvas({
  graph,
  kinds,
  selection,
  onSelect,
  spotlight = null,
  onWalk,
  onZoomedOut,
  onLink,
  iconFor = defaultIcon,
  words = ENGLISH_WORDS,
  fitKey,
  highlight = null,
  onMenuTarget,
  zoomOnScroll = true,
  overlay,
  positions,
  onPositionsChange,
  columns = false,
  columnsOnly = false,
  isolate = false,
}: ExploreCanvasProps) {
  const rf = useReactFlow<ExploreFlowNode, ExploreFlowEdge>();
  const { viewportStore } = useReactFlowStoreApi();
  const [hoveredLinkId, setHoveredLinkId] = React.useState<string | null>(null);
  // Where people dragged things: the caller's, or until the starting points change.
  const controlled = positions !== undefined;
  const [moved, setMoved] = React.useState<Map<string, XY>>(() => new Map(Object.entries(positions ?? {})));
  React.useEffect(() => {
    if (controlled) setMoved(new Map(Object.entries(positions)));
  }, [controlled, positions]);
  React.useEffect(() => {
    if (!controlled) setMoved(new Map());
  }, [controlled, fitKey]);

  // ── Columns ────────────────────────────────────────────────────────────
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(() => new Set());
  const allColumnLinks = React.useMemo(() => (columns ? (graph.columnLinks ?? []) : []), [columns, graph.columnLinks]);
  const path = React.useMemo(
    () => (selection?.type === "column" ? columnPath(allColumnLinks, selection.id, selection.column) : null),
    [allColumnLinks, selection],
  );

  // What is drawn: everything, only what column lines touch, or one path.
  const shown = React.useMemo<ExploreGraph>(() => {
    if (!columns) return graph;
    let assets = graph.assets;
    let links = graph.links;
    let terms = graph.terms;
    if (columnsOnly) {
      const touched = new Set(allColumnLinks.flatMap((l) => [l.source, l.target]));
      assets = assets.filter((a) => a.side === "seed" || touched.has(a.id));
      terms = [];
    }
    const isolating = !!path && isolate;
    if (path && isolate) {
      assets = assets.filter((a) => path.assets.has(a.id));
      terms = [];
    }
    if (assets === graph.assets) return graph;
    const kept = new Set(assets.map((a) => a.id));
    links = links.filter((l) => kept.has(l.source) && kept.has(l.target));
    // The path alone: only the table-level lines its column lines stand in for
    // (they place the tables, and are drawn as those column lines).
    if (isolating) {
      const carried = new Set([...path.links].map((id) => allColumnLinks.find((c) => c.id === id)?.edgeId));
      links = links.filter((l) => carried.has(l.id));
    }
    return { ...graph, assets, links, terms };
  }, [allColumnLinks, columns, columnsOnly, graph, isolate, path]);

  // Which assets are table cards, and what each card shows.
  const cards = React.useMemo(() => {
    const out = new Map<string, CardColumns & { expanded: boolean; names: Map<string, string> }>();
    if (!columns) return out;
    const linked = linkedColumns(allColumnLinks);
    const named = new Map<string, string[]>();
    for (const l of allColumnLinks) {
      named.set(l.source, [...(named.get(l.source) ?? []), l.sourceColumn]);
      named.set(l.target, [...(named.get(l.target) ?? []), l.targetColumn]);
    }
    for (const a of shown.assets) {
      if (!cardKind(a, linked.get(a.id))) continue;
      const open = expanded.has(a.id);
      const c = cardColumns(a, linked.get(a.id), open, named.get(a.id) ?? []);
      // Lower-cased name → the name the card draws, for the lines' handle ids.
      const names = new Map(c.shown.map((col) => [col.name.toLowerCase(), col.name]));
      out.set(a.id, { ...c, expanded: open, names });
    }
    return out;
  }, [allColumnLinks, columns, expanded, shown.assets]);

  const sizeOf = React.useCallback(
    (id: string) => {
      const c = cards.get(id);
      return c ? { width: SCHEMA_TABLE_WIDTH, height: cardHeight(c) } : null;
    },
    [cards],
  );

  const layout = React.useMemo(
    () => layoutExplore(shown, kinds, cards.size ? sizeOf : undefined),
    [cards.size, kinds, shown, sizeOf],
  );

  // Column lines with both ends on a card are drawn; one end elsewhere marks the column.
  const columnState = React.useMemo(() => {
    // Path only: the other columns' lines go too.
    const onPath = (l: ExploreColumnLink) => !path || !isolate || path.links.has(l.id);
    const drawn = allColumnLinks.filter(
      (l) =>
        onPath(l) &&
        cards.get(l.source)?.names.has(l.sourceColumn.toLowerCase()) &&
        cards.get(l.target)?.names.has(l.targetColumn.toLowerCase()),
    );
    const linked = new Set<string>();
    const continues = new Set<string>();
    for (const l of drawn) {
      linked.add(columnKey(l.source, l.sourceColumn));
      linked.add(columnKey(l.target, l.targetColumn));
    }
    for (const l of allColumnLinks) {
      if (!onPath(l)) continue;
      const s = cards.has(l.source);
      const t = cards.has(l.target);
      if (s === t) continue;
      const key = s ? columnKey(l.source, l.sourceColumn) : columnKey(l.target, l.targetColumn);
      continues.add(key);
      linked.add(key);
    }
    // A table-level lineage line between two cards that have column lines is replaced by them.
    const pairs = new Set(drawn.map((l) => `${l.source}|${l.target}`));
    const replaced = new Set(drawn.map((l) => l.edgeId));
    return { drawn, linked, continues, pairs, replaced };
  }, [allColumnLinks, cards, isolate, path]);

  // Focus: with something selected or a counter lit, the rest steps back.
  const focus = React.useMemo(() => {
    const nodes = new Set<string>();
    const links = new Set<string>();
    if (selection?.type === "column") {
      // A column's path: its tables stay, every other line steps back.
      return { nodes: new Set(path?.assets ?? [selection.id]), links };
    }
    if (selection) {
      const at =
        selection.type === "term" ? termNodeId(selection.id) : selection.type === "asset" ? selection.id : null;
      for (const l of layout.links) {
        if (selection.type === "link" ? l.id === selection.id : l.source === at || l.target === at) {
          links.add(l.id);
          nodes.add(l.source);
          nodes.add(l.target);
        }
      }
      if (at) nodes.add(at);
      return { nodes, links };
    }
    if (highlight?.size) {
      for (const id of highlight) nodes.add(id);
      for (const l of layout.links) {
        if (highlight.has(l.source) && highlight.has(l.target)) links.add(l.id);
      }
      return { nodes, links };
    }
    if (!spotlight) return null;
    for (const a of layout.assets) {
      const lit =
        a.side === "seed" ||
        (spotlight === "cases"
          ? !!a.cases?.length
          : spotlight === "watches"
            ? !!a.watches?.length
            : a.kinds.includes(spotlight));
      if (lit) nodes.add(a.id);
    }
    for (const l of layout.links) {
      const lit =
        spotlight === "cases" || spotlight === "watches"
          ? nodes.has(l.source) && nodes.has(l.target)
          : l.kind === spotlight;
      if (lit) {
        links.add(l.id);
        nodes.add(l.source);
        nodes.add(l.target);
      }
    }
    return { nodes, links };
  }, [highlight, layout, path, selection, spotlight]);

  const nodes = React.useMemo<ExploreFlowNode[]>(() => {
    const termCount = new Map<string, number>();
    for (const l of layout.links) {
      if (l.target.startsWith("term:")) termCount.set(l.target, (termCount.get(l.target) ?? 0) + 1);
    }
    const at = (id: string) => moved.get(id) ?? layout.positions.get(id) ?? { x: 0, y: 0 };
    const out: ExploreFlowNode[] = [];
    for (const lane of layout.lanes) {
      out.push({
        id: `lane:${lane.lane}`,
        type: "explore-lane",
        position: lane.position,
        data: { node: "lane", text: words.lanes[lane.lane] },
        ...LANE_SIZE,
        measured: LANE_SIZE,
        className: dim(!!focus),
        selectable: false,
        draggable: false,
        connectable: false,
        focusable: false,
      });
    }
    for (const a of layout.assets) {
      const card = cards.get(a.id);
      if (card) {
        const size = { width: SCHEMA_TABLE_WIDTH, height: cardHeight(card) };
        out.push({
          id: a.id,
          type: "explore-table",
          position: at(a.id),
          data: { node: "table", asset: a, columns: card.shown, folded: card.folded, expanded: card.expanded },
          ...size,
          measured: size,
          className: cn(dim(!!focus && !focus.nodes.has(a.id)), highlight?.has(a.id) && !selection && "cb-glow"),
          selected: selection?.type === "asset" && selection.id === a.id,
        });
        continue;
      }
      out.push({
        id: a.id,
        type: "explore-asset",
        position: at(a.id),
        data: { node: "asset", asset: a, round: a.side === "seed" ? EVIDENCE_ROUND : ASSET_ROUND },
        ...ASSET_SIZE,
        measured: ASSET_SIZE,
        className: cn(dim(!!focus && !focus.nodes.has(a.id)), highlight?.has(a.id) && !selection && "cb-glow"),
        selected: selection?.type === "asset" && selection.id === a.id,
      });
    }
    for (const t of layout.terms) {
      const id = termNodeId(t.id);
      out.push({
        id,
        type: "explore-term",
        position: at(id),
        data: { node: "term", term: t, count: termCount.get(id) ?? 0, anchor: t.id === layout.anchor },
        ...TERM_SIZE,
        measured: TERM_SIZE,
        className: dim(!!focus && !focus.nodes.has(id)),
        selected: selection?.type === "term" && selection.id === t.id,
        connectable: false,
      });
    }
    return out;
  }, [cards, focus, highlight, layout, moved, selection, words]);

  const edges = React.useMemo<Array<ExploreFlowEdge | ExploreColumnFlowEdge>>(() => {
    // Several kinds between one pair bow apart instead of lying on each other.
    const seen = new Map<string, number>();
    const at = (id: string) => moved.get(id) ?? layout.positions.get(id) ?? { x: 0, y: 0 };
    const tableLines = layout.links
      .filter(
        (l) =>
          !(
            l.kind === "lineage" &&
            (columnState.replaced.has(l.id) ||
              columnState.pairs.has(`${l.source}|${l.target}`) ||
              columnState.pairs.has(`${l.target}|${l.source}`))
          ),
      )
      .map((l): ExploreFlowEdge => {
      const pair = [l.source, l.target].sort().join("|");
      const n = seen.get(pair) ?? 0;
      seen.set(pair, n + 1);
      const bend = n === 0 ? 0 : (n % 2 === 1 ? 1 : -1) * Math.ceil(n / 2);
      return {
        id: l.id,
        type: "explore",
        source: l.source,
        target: l.target,
        sourceHandle: SOURCE_PORT,
        targetHandle: TARGET_PORT,
        data: { link: l, bend },
        selected: selection?.type === "link" && selection.id === l.id,
        className: dim(!!focus && !focus.links.has(l.id)),
        deletable: false,
        reconnectable: false,
      };
    });
    // Column lines leave the side of a card facing the other card.
    const columnLines = columnState.drawn.map((l): ExploreColumnFlowEdge => {
      const s = cards.get(l.source)!;
      const t = cards.get(l.target)!;
      const rightwards = at(l.source).x <= at(l.target).x;
      const onPath = !!path?.links.has(l.id);
      return {
        id: l.id,
        type: "explore-column",
        source: l.source,
        target: l.target,
        sourceHandle: colHandleId(rightwards ? "r" : "l", s.names.get(l.sourceColumn.toLowerCase())!),
        targetHandle: colHandleId(rightwards ? "l" : "r", t.names.get(l.targetColumn.toLowerCase())!),
        data: { column: l, onPath },
        className: dim(!!path && !onPath) ?? dim(!!focus && !path && !(focus.nodes.has(l.source) && focus.nodes.has(l.target))),
        zIndex: onPath ? 2 : 1,
        deletable: false,
        reconnectable: false,
      };
    });
    return [...tableLines, ...columnLines];
  }, [cards, columnState, focus, layout, moved, path, selection]);

  // How it opens: everything, unless that is too small to read around the one
  // asset it starts from. Then that asset, and the mini-map for the rest.
  const [cropped, setCropped] = React.useState(false);
  const seeds = layout.assets.filter((a) => a.side === "seed");
  const only = seeds.length === 1 ? seeds[0]!.id : null;
  const open = React.useCallback(
    (duration: number) => {
      const { width, height } = viewportStore.getState();
      const whole = width ? getViewportForBounds(rf.getNodesBounds(rf.getNodes()), width, height, 0.01, 1, FIT.padding).zoom : 1;
      const crop = !!only && whole < READABLE;
      setCropped(crop);
      void rf.fitView(crop ? { nodes: [{ id: only }], minZoom: READABLE, maxZoom: READABLE, duration } : { ...FIT, duration });
    },
    [only, rf, viewportStore],
  );
  const openRef = React.useRef(open);
  React.useEffect(() => {
    openRef.current = open;
  }, [open]);

  // New starting points refit; toggling a kind keeps the view where it is.
  // The first time is `onInit` below; later ones wait a tick for the new
  // nodes to reach React Flow's store.
  const fitted = React.useRef(fitKey);
  React.useEffect(() => {
    if (fitted.current === fitKey) return;
    fitted.current = fitKey;
    const timer = window.setTimeout(() => openRef.current(200), 0);
    return () => window.clearTimeout(timer);
  }, [fitKey, rf]);

  // A lit counter brings what it lights into view, as on the case board.
  const spotlightNodes = React.useRef<string[]>([]);
  spotlightNodes.current = spotlight && focus && !selection ? [...focus.nodes] : [];
  React.useEffect(() => {
    const ids = spotlightNodes.current.map((id) => ({ id }));
    if (!spotlight || !ids.length) return;
    const timer = window.setTimeout(
      () => void rf.fitView({ nodes: ids, padding: "10%", maxZoom: 1, duration: 300 }),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [rf, spotlight]);

  // What a search matched comes into view the same way.
  const highlightKey = highlight ? [...highlight].sort().join(",") : "";
  React.useEffect(() => {
    if (!highlightKey) return;
    const ids = highlightKey.split(",").map((id) => ({ id }));
    const timer = window.setTimeout(
      () => void rf.fitView({ nodes: ids, padding: "11.5%", maxZoom: 1, duration: 300 }),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [highlightKey, rf]);

  // A column's path comes into view whole: on picking it, and when the canvas
  // narrows (Details opening beside it). Never zooms in, never moves a path
  // already in view.
  const pathKey = path ? [...path.assets].sort().join(",") : "";
  const paneWidth = useViewportStore((st) => st.width);
  const paneHeight = useViewportStore((st) => st.height);
  React.useEffect(() => {
    if (!pathKey) return;
    const timer = window.setTimeout(() => {
      const { width, height, transform } = viewportStore.getState();
      const [tx, ty, zoom] = transform;
      const ids = pathKey.split(",");
      const outside = ids.some((id) => {
        const n = rf.getInternalNode(id);
        if (!n) return false;
        const x = n.internals.positionAbsolute.x * zoom + tx;
        const y = n.internals.positionAbsolute.y * zoom + ty;
        const w = (n.measured.width ?? 0) * zoom;
        const h = (n.measured.height ?? 0) * zoom;
        return x < 0 || y < 0 || x + w > width || y + h > height;
      });
      if (outside) void rf.fitView({ nodes: ids.map((id) => ({ id })), padding: "6.5%", maxZoom: zoom, duration: 300 });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [pathKey, paneWidth, paneHeight, rf, viewportStore]);

  // Shown while part of the canvas is out of view on opening, unless switched.
  const [mapSwitch, setMapSwitch] = React.useState<boolean | null>(null);
  const minimap = mapSwitch ?? cropped;

  const onNodesChange = React.useCallback((changes: NodeChangeset<ExploreFlowNode>) => {
    const drags = changes.toArray().filter((c) => c.type === "position" && c.position);
    if (!drags.length) return;
    setMoved((current) => {
      const next = new Map(current);
      for (const c of drags) if (c.type === "position" && c.position) next.set(c.id, c.position);
      return next;
    });
  }, []);

  const onConnect = React.useCallback(
    (c: Connection) => {
      if (!onLink || !c.source || !c.target || c.source === c.target) return;
      if (c.source.startsWith("term:") || c.target.startsWith("term:")) return;
      onLink(c.source, c.target);
    },
    [onLink],
  );

  const onColumn = React.useCallback(
    (assetId: string, column: string) => {
      const same =
        selection?.type === "column" && selection.id === assetId && selection.column.toLowerCase() === column.toLowerCase();
      onSelect(same ? null : { type: "column", id: assetId, column });
    },
    [onSelect, selection],
  );
  const onToggleExpanded = React.useCallback((assetId: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(assetId)) next.delete(assetId);
      else next.add(assetId);
      return next;
    });
  }, []);

  const state = React.useMemo<ExploreCanvasState>(
    () => ({
      words,
      iconFor,
      hoveredLinkId,
      canLink: !!onLink,
      columns: columns
        ? { path, continues: columnState.continues, linked: columnState.linked, onColumn, onToggleExpanded }
        : null,
    }),
    [columnState, columns, hoveredLinkId, iconFor, onColumn, onLink, onToggleExpanded, path, words],
  );

  return (
    <ExploreCanvasProvider value={state}>
      <EdgeMarkers />
      <ReactFlow<ExploreFlowNode, ExploreFlowEdge | ExploreColumnFlowEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={EXPLORE_NODE_TYPES}
        edgeTypes={EXPLORE_EDGE_TYPES}
        onNodesChange={onNodesChange}
        onNodeDragStop={(_, __, dragged) => {
          if (!onPositionsChange) return;
          const next = new Map(moved);
          for (const n of dragged) next.set(n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) });
          onPositionsChange(Object.fromEntries(next));
        }}
        onConnect={onConnect}
        onNodeClick={(_, n) => {
          if (n.data.node === "asset" || n.data.node === "table") onSelect({ type: "asset", id: n.id });
          else if (n.data.node === "term") onSelect({ type: "term", id: n.data.term.id });
        }}
        onNodeDoubleClick={(_, n) => {
          if ((n.data.node === "asset" || n.data.node === "table") && !n.data.asset.external) onWalk?.(n.id);
        }}
        onEdgeClick={(_, e) => {
          // A column line traces the column it feeds.
          const column = (e as ExploreColumnFlowEdge).type === "explore-column" ? (e as ExploreColumnFlowEdge).data?.column : null;
          if (column) onColumn(column.target, column.targetColumn);
          else onSelect({ type: "link", id: e.id });
        }}
        onEdgeMouseEnter={(_, e) => setHoveredLinkId(e.id)}
        onEdgeMouseLeave={() => setHoveredLinkId(null)}
        onPaneClick={() => onSelect(null)}
        onMoveEnd={(event, { zoom }) => {
          const { width, height } = viewportStore.getState();
          if (!event || !onZoomedOut || !width) return;
          const whole = getViewportForBounds(rf.getNodesBounds(rf.getNodes()), width, height, 0.01, 1, 0).zoom;
          if (zoom <= Math.max(0.1, whole * 0.55)) onZoomedOut();
        }}
        onNodeContextMenu={(_, n) => {
          if (n.data.node === "asset" || n.data.node === "table") onMenuTarget?.({ type: "asset", id: n.id });
          else if (n.data.node === "term") onMenuTarget?.({ type: "term", id: n.data.term.id });
          else onMenuTarget?.({ type: "pane" });
        }}
        onEdgeContextMenu={(_, e) =>
          onMenuTarget?.(e.type === "explore-column" ? { type: "pane" } : { type: "link", id: e.id })
        }
        onPaneContextMenu={() => onMenuTarget?.({ type: "pane" })}
        onInit={() => openRef.current(0)}
        nodesConnectable={!!onLink}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={28}
        onError={quietColumnHandles}
        onlyRenderVisibleElements
        minZoom={0.1}
        maxZoom={2}
        zoomOnScroll={zoomOnScroll}
        preventScrolling={zoomOnScroll}
        zoomOnPinch
        panOnScroll={false}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} />
        {minimap && (
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            className="!m-3 overflow-hidden rounded-[4px] !border-2 !border-border !bg-card"
            style={{ width: 132, height: 92 }}
            nodeColor={(n) =>
              (n as ExploreFlowNode).data.node === "term"
                ? "var(--cb-violet)"
                : (n as ExploreFlowNode).data.node === "lane"
                  ? "transparent"
                  : "var(--foreground)"
            }
          />
        )}
        <Panel position="bottom-left">
          <ZoomControls words={words} minimap={minimap} onMinimap={() => setMapSwitch(!minimap)} onUp={onZoomedOut} />
        </Panel>
        {overlay}
      </ReactFlow>
    </ExploreCanvasProvider>
  );
}

function ZoomButton({
  label,
  onClick,
  active,
  wide,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  /** Only shown when the canvas is wide enough for the whole row. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "size-8 items-center justify-center rounded-[3px] hover:bg-muted",
        wide ? "hidden @3xl/board:flex" : "flex",
        active && "bg-foreground text-background hover:bg-foreground",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Moving around, bottom left as on Discover Assets' map: back up, out, in,
 * fit, fit the selection, and the mini-map.
 */
function ZoomControls({
  words,
  minimap,
  onMinimap,
  onUp,
}: {
  words: ExploreWords;
  minimap: boolean;
  onMinimap: () => void;
  onUp?: () => void;
}) {
  const rf = useReactFlow();
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const duration = reduced ? 0 : 200;
  return (
    <div className="flex items-center gap-0.5 rounded-[4px] border-2 border-border bg-card p-1" data-testid="explore-zoom">
      {onUp && (
        <ZoomButton label={words.up} onClick={onUp}>
          <CornerLeftUp className="size-4" aria-hidden />
        </ZoomButton>
      )}
      <ZoomButton label={words.zoomOut} onClick={() => void rf.zoomOut({ duration })}>
        <Minus className="size-4" aria-hidden />
      </ZoomButton>
      <ZoomButton label={words.zoomIn} onClick={() => void rf.zoomIn({ duration })}>
        <Plus className="size-4" aria-hidden />
      </ZoomButton>
      <ZoomButton label={words.fit} onClick={() => void rf.fitView({ ...FIT, duration })}>
        <Maximize2 className="size-4" aria-hidden />
      </ZoomButton>
      <ZoomButton
        wide
        label={words.zoomSelection}
        onClick={() => {
          const nodes = rf.getNodes().filter((n) => n.selected);
          if (nodes.length) void rf.fitView({ nodes, duration, padding: "11.5%", maxZoom: 1.2 });
        }}
      >
        <ScanSearch className="size-4" aria-hidden />
      </ZoomButton>
      <ZoomButton wide label={words.minimap} active={minimap} onClick={onMinimap}>
        <MapIcon className="size-4" aria-hidden />
      </ZoomButton>
    </div>
  );
}

/**
 * React Flow's warnings, less one: a bubble turning into a table card keeps
 * its node id, so for a frame its column handles are not measured yet and
 * the column lines wait (code 008). They are drawn the next frame.
 */
// The bundler inlines process.env.NODE_ENV; this package carries no node types.
declare const process: { env?: { NODE_ENV?: string } } | undefined;

function quietColumnHandles(code: string, message: string) {
  if (code === "008" && message.includes('handle id: "col:')) return;
  if (typeof process !== "undefined" && process.env?.NODE_ENV === "production") return;
  console.warn(`[React Flow]: ${message}`);
}

function cardHeight(card: CardColumns & { expanded: boolean }): number {
  return tableCardHeight(card.shown.length, { footer: card.folded > 0 || card.expanded });
}
