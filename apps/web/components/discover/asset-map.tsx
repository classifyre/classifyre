"use client";

import "@xyflow/react/dist/base.css";
import * as React from "react";
import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type OnMove,
  type Viewport,
} from "@xyflow/react";
import { CornerLeftUp, Maximize2, Minus, Plus } from "lucide-react";
import type { ExploreOverviewNodeDto, ExploreOverviewResponseDto } from "@workspace/api-client";
import { cn } from "@workspace/ui/lib/utils";
import { runElk } from "@/components/case-board/hooks/elk-layout";
import { useTranslation } from "@/hooks/use-translation";
import { CARD_H, CARD_W, MORE_KEY, layoutMap, pathOf, type MapLayout } from "@/lib/asset-map";
import type { CardStrip } from "@/lib/map-overlay";
import {
  MAP_EDGE_TYPES,
  MAP_NODE_TYPES,
  type CardState,
  type MapFlowEdge,
  type MapFlowNode,
} from "./asset-map-nodes";

const PAD = 28;
/** Under the level: the zoom buttons stand there. */
const PAD_BOTTOM = 76;
/** A level opens no smaller than this: names first, the rest is a pan away. */
const READABLE = 0.72;
const LARGEST = 1.1;
/** Zoomed in this far, the card under the pointer opens. */
const ENTER_ZOOM = 2;
/** Zoomed out to this share of the whole level, the level above comes back. */
const LEAVE_SHARE = 0.65;
/** A trackpad keeps rolling after a level opened: only a pause ends the gesture. */
const SETTLE_MS = 350;

export interface AssetMapProps {
  data: ExploreOverviewResponseDto;
  /** Leave out what has no lineage here. */
  lineageOnly: boolean;
  selected: string | null;
  /** What is laid over the cards, by key. */
  strips?: Map<string, CardStrip>;
  /** An asset's strip in words. */
  says?: (strip: CardStrip) => string;
  /** Cards to light instead of the selected one's lineage. */
  highlight?: Set<string> | null;
  onSelect: (key: string | null) => void;
  onEnter: (node: ExploreOverviewNodeDto) => void;
  /** Back up a level; absent at the top. */
  onUp?: () => void;
  onMore: () => void;
  className?: string;
}

/**
 * One level of Discover Assets: a card per source, schema or asset, lineage
 * running left to right between them, and at the edges what the level is
 * linked to elsewhere. Click a card to light everything upstream and
 * downstream of it; open it with its arrow, a double click, or by zooming in.
 */
export function AssetMap(props: AssetMapProps) {
  return (
    <div className={cn("relative overflow-hidden bg-background", props.className)} data-testid="discover-map">
      <ReactFlowProvider>
        <MapCanvas {...props} />
      </ReactFlowProvider>
    </div>
  );
}

interface Drawn {
  data: ExploreOverviewResponseDto;
  layout: MapLayout;
}

function MapCanvas({ data, lineageOnly, selected, strips, says, highlight, onSelect, onEnter, onUp, onMore }: AssetMapProps) {
  const { t } = useTranslation();
  const rf = useReactFlow();
  const frameRef = React.useRef<HTMLDivElement>(null);

  // ── Layout: the last level stays until the next one is placed ─────────────
  const [drawn, setDrawn] = React.useState<Drawn | null>(null);
  React.useEffect(() => {
    let live = true;
    const linked = new Set(data.edges.flatMap((e) => [e.from, e.to]));
    const nodes = lineageOnly ? data.nodes.filter((n) => linked.has(n.key)) : data.nodes;
    void layoutMap({ nodes, edges: data.edges, more: data.more }, runElk).then((layout) => {
      if (live) setDrawn({ data: { ...data, nodes }, layout });
    });
    return () => {
      live = false;
    };
  }, [data, lineageOnly]);

  // ── The view: as much of the level as stays readable ──────────────────────
  const [cropped, setCropped] = React.useState(false);
  const whole = React.useRef(1);
  const opened = React.useRef<Viewport | null>(null);
  const show = React.useCallback(
    (layout: MapLayout, readable: boolean, duration = 0) => {
      const box = frameRef.current?.getBoundingClientRect();
      if (!box?.width || !layout.width) return;
      const fit = Math.min((box.width - 2 * PAD) / layout.width, (box.height - PAD - PAD_BOTTOM) / layout.height);
      whole.current = Math.min(LARGEST, fit);
      const zoom = Math.min(LARGEST, readable ? Math.max(READABLE, fit) : fit);
      const start = (outer: number, inner: number) => Math.max(PAD, (outer - inner * zoom) / 2);
      // Too high to show whole: open level with where the flow begins, not on the blank above it.
      let y = start(box.height - PAD_BOTTOM + PAD, layout.height);
      const flow = [...layout.at].filter(([key, p]) => key !== MORE_KEY && (layout.gridTop === null || p.y < layout.gridTop));
      const first = Math.min(...flow.map(([, p]) => p.x));
      const begin = flow.filter(([, p]) => p.x === first).map(([, p]) => p.y);
      const middle = ((Math.min(...begin) + Math.max(...begin) + CARD_H) / 2) * zoom;
      if (begin.length && layout.height * zoom > box.height - PAD - PAD_BOTTOM) {
        y = Math.min(PAD, Math.max(box.height - PAD_BOTTOM - layout.height * zoom, box.height / 2 - middle));
      }
      setCropped(fit < READABLE);
      opened.current = { x: start(box.width, layout.width), y, zoom };
      void rf.setViewport(opened.current, { duration });
    },
    [rf],
  );
  const bringIn = React.useCallback(
    (key: string, duration: number) => {
      const at = drawn?.layout.at.get(key);
      const box = frameRef.current?.getBoundingClientRect();
      if (!at || !box) return;
      const { x, y, zoom } = rf.getViewport();
      const left = at.x * zoom + x;
      const top = at.y * zoom + y;
      const inView = left >= 0 && top >= 0 && left + CARD_W * zoom <= box.width && top + CARD_H * zoom <= box.height;
      if (!inView) void rf.setCenter(at.x + CARD_W / 2, at.y + CARD_H / 2, { zoom: Math.max(zoom, READABLE), duration });
    },
    [drawn, rf],
  );

  // Rolling on from the gesture that opened this level does not count.
  const armed = React.useRef(false);
  const restoring = React.useRef(false);
  const settle = React.useRef(0);
  const disarm = React.useCallback(() => {
    armed.current = false;
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => (armed.current = true), SETTLE_MS);
  }, []);
  React.useEffect(() => () => window.clearTimeout(settle.current), []);

  const selectedRef = React.useRef(selected);
  selectedRef.current = selected;
  React.useLayoutEffect(() => {
    if (!drawn) return;
    show(drawn.layout, true);
    disarm();
    if (selectedRef.current) bringIn(selectedRef.current, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn]);
  // The legend above, or the window, changed the room: fit again, unless someone moved the map.
  React.useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !drawn) return;
    let height = frame.clientHeight;
    let width = frame.clientWidth;
    const observer = new ResizeObserver(() => {
      if (frame.clientHeight === height && frame.clientWidth === width) return;
      height = frame.clientHeight;
      width = frame.clientWidth;
      const now = rf.getViewport();
      const then = opened.current;
      if (then && Math.hypot(now.x - then.x, now.y - then.y) < 1 && Math.abs(now.zoom - then.zoom) < 0.001) show(drawn.layout, true);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [drawn, rf, show]);
  React.useEffect(() => {
    if (selected) bringIn(selected, 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  // ── Zooming through the levels ────────────────────────────────────────────
  const onMove: OnMove = (event, { zoom }) => {
    // Moved by the page, not a person.
    if (!event || !drawn || restoring.current) return;
    if (!armed.current) {
      // The rest of the roll that led here: the level stays as it opened.
      if (event.type === "wheel" && opened.current) {
        disarm();
        // Setting the view moves it, which calls this again.
        restoring.current = true;
        void rf.setViewport(opened.current);
        restoring.current = false;
      }
      return;
    }
    if (zoom >= ENTER_ZOOM && "clientX" in event) {
      const p = rf.screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const under = drawn.data.nodes.find((n) => {
        const at = drawn.layout.at.get(n.key);
        return at && n.kind !== "places" && p.x >= at.x && p.x <= at.x + CARD_W && p.y >= at.y && p.y <= at.y + CARD_H;
      });
      if (under) {
        disarm();
        onEnter(under);
      }
    } else if (onUp && zoom <= whole.current * LEAVE_SHARE) {
      disarm();
      onUp();
    }
  };

  // ── What is drawn ─────────────────────────────────────────────────────────
  const path = React.useMemo(
    () => highlight ?? (selected && drawn?.layout.at.has(selected) ? pathOf(selected, drawn.data.edges) : null),
    [drawn, highlight, selected],
  );
  const enterRef = React.useRef(onEnter);
  enterRef.current = onEnter;
  const enter = React.useCallback((node: ExploreOverviewNodeDto) => enterRef.current(node), []);

  const nodes = React.useMemo<MapFlowNode[]>(() => {
    if (!drawn) return [];
    const { layout } = drawn;
    const state = (key: string): CardState =>
      !path ? "plain" : key === selected ? "selected" : path.has(key) ? "lit" : "dim";
    const fixed = { width: CARD_W, height: CARD_H, draggable: false, connectable: false } as const;
    // Frames first: their cards are drawn over them.
    const out: MapFlowNode[] = layout.frames.map((f) => ({
      id: f.id,
      type: "frame",
      position: { x: f.x, y: f.y },
      width: f.width,
      height: f.height,
      draggable: false,
      selectable: false,
      zIndex: -1,
      style: { pointerEvents: "none" },
      data: { count: f.keys.length, kind: f.kind },
    }));
    for (const node of drawn.data.nodes) {
      const strip = strips?.get(node.key);
      out.push({
        id: node.key,
        type: "card",
        position: layout.at.get(node.key)!,
        ...fixed,
        data: {
          node,
          state: state(node.key),
          strip,
          says: strip && node.kind === "asset" ? says?.(strip) : undefined,
          onEnter: enter,
        },
      });
    }
    const more = layout.at.get(MORE_KEY);
    if (more) {
      out.push({
        id: MORE_KEY,
        type: "more",
        position: more,
        ...fixed,
        data: { count: drawn.data.more, shows: drawn.data.shows, state: path ? "dim" : "plain" },
      });
    }
    if (layout.gridTop !== null && drawn.data.nodes.some((n) => layout.at.get(n.key)!.y >= layout.gridTop!)) {
      out.push({
        id: "heading",
        type: "heading",
        position: { x: 0, y: layout.gridTop - 28 },
        width: 400,
        height: 20,
        draggable: false,
        selectable: false,
        data: { text: t("assets.discover.noLineageHere") },
      });
    }
    return out;
  }, [drawn, enter, path, says, selected, strips, t]);

  const edges = React.useMemo<MapFlowEdge[]>(
    () =>
      (drawn?.layout.edges ?? []).map((e) => {
        const lit = path && !highlight ? e.links.filter((l) => path.has(l.from) && path.has(l.to)) : [];
        return {
          id: e.id,
          type: "lineage",
          source: e.from,
          target: e.to,
          zIndex: lit.length ? 1 : 0,
          data: {
            points: e.points,
            label: e.label,
            // Of a line for many cards, only what the selected one is part of.
            count: lit.length ? lit.reduce((sum, l) => sum + l.count, 0) : e.count,
            state: !path ? "plain" : lit.length ? "lit" : "dim",
          },
        };
      }),
    [drawn, highlight, path],
  );

  return (
    <div ref={frameRef} className="absolute inset-0">
      <ReactFlow<MapFlowNode, MapFlowEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={MAP_NODE_TYPES}
        edgeTypes={MAP_EDGE_TYPES}
        onNodeClick={(_, n) => {
          if (n.type === "more") onMore();
          else if (n.type === "card") onSelect(n.id === selected ? null : n.id);
        }}
        onNodeDoubleClick={(_, n) => {
          if (n.type === "card" && n.data.node.kind !== "places") onEnter(n.data.node);
        }}
        onPaneClick={() => onSelect(null)}
        onMove={onMove}
        minZoom={0.08}
        maxZoom={2.2}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} />
        {cropped && (
          <MiniMap
            pannable
            zoomable
            position="bottom-right"
            className="!m-3 overflow-hidden rounded-[4px] !border-2 !border-border !bg-card"
            style={{ width: 132, height: 92 }}
            nodeColor={(n) => (n.type === "card" ? "var(--foreground)" : "transparent")}
          />
        )}
        <Panel position="bottom-left">
          <div className="flex items-center gap-0.5 rounded-[4px] border-2 border-border bg-card p-1">
            {onUp && (
              <DockButton label={t("assets.discover.up")} onClick={onUp}>
                <CornerLeftUp className="size-4" aria-hidden />
              </DockButton>
            )}
            <DockButton label={t("assets.discover.zoomOut")} onClick={() => void rf.zoomOut({ duration: 150 })}>
              <Minus className="size-4" aria-hidden />
            </DockButton>
            <DockButton label={t("assets.discover.zoomIn")} onClick={() => void rf.zoomIn({ duration: 150 })}>
              <Plus className="size-4" aria-hidden />
            </DockButton>
            <DockButton label={t("assets.discover.fit")} onClick={() => drawn && show(drawn.layout, false, 200)}>
              <Maximize2 className="size-4" aria-hidden />
            </DockButton>
          </div>
        </Panel>
      </ReactFlow>
    </div>
  );
}

function DockButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex size-8 items-center justify-center rounded-[3px] hover:bg-muted"
    >
      {children}
    </button>
  );
}
