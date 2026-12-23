"use client";

import * as React from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  useViewportStore,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { ArrowDownRight, ArrowUpLeft, ChevronRight, CircleAlert, Copy, Layers, ListTree, Waypoints } from "lucide-react";
import type { ExploreOverviewNodeDto } from "@workspace/api-client";
import { SourceIcon } from "@workspace/ui/components/source-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useTranslation } from "@/hooks/use-translation";
import { ownName, type MapFrame, type MapPoint } from "@/lib/asset-map";
import { getAssetKindIcon } from "@/lib/asset-kind";
import { DUPLICATE_COLOR, type CardStrip } from "@/lib/map-overlay";

/** Below this zoom a card is its name alone, as large on screen as before. */
const NAME_ONLY = 0.7;

export type CardState = "plain" | "selected" | "lit" | "dim";

export type CardFlowNode = Node<
  {
    node: ExploreOverviewNodeDto;
    state: CardState;
    /** What is laid over the map says about it. */
    strip?: CardStrip;
    /** The strip in words, for an asset: its terms. */
    says?: string;
    onEnter: (node: ExploreOverviewNodeDto) => void;
  },
  "card"
>;
export type MoreFlowNode = Node<{ count: number; shows: "source" | "schema" | "asset"; state: CardState }, "more">;
export type HeadingFlowNode = Node<{ text: string }, "heading">;
export type FrameFlowNode = Node<{ count: number; kind: MapFrame["kind"] }, "frame">;
export type MapFlowNode = CardFlowNode | MoreFlowNode | HeadingFlowNode | FrameFlowNode;
export type MapFlowEdge = Edge<{ points: MapPoint[]; label: MapPoint | null; count: number; state: CardState }, "lineage">;

/** What a card is called, in words the reader has. */
export function useNodeName() {
  const { t } = useTranslation();
  return React.useCallback(
    (n: ExploreOverviewNodeDto) =>
      n.kind === "places"
        ? t("assets.discover.morePlaces", { count: n.total.toLocaleString() })
        : n.kind === "schema"
          ? (n.schema ?? t("assets.schemaNone"))
          : n.kind === "asset"
            ? ownName(n.label, n.schema)
            : n.label,
    [t],
  );
}

/** What it is, and where: a source's type, an asset's kind and home. */
export function useNodePlace() {
  const { t } = useTranslation();
  return React.useCallback(
    (n: ExploreOverviewNodeDto) => {
      if (n.kind === "asset") return [n.assetType?.toLowerCase().replaceAll("_", " "), n.schema ?? n.sourceName].filter(Boolean).join(" · ");
      if (n.kind === "schema") return `${t("assets.discover.kind.schema")} · ${n.sourceName}`;
      if (n.kind === "source") return t("assets.discover.kind.source");
      return "";
    },
    [t],
  );
}

export function NodeIcon({ node, className }: { node: ExploreOverviewNodeDto; className?: string }) {
  if (node.kind === "source") return <SourceIcon source={node.assetType ?? ""} className={className} />;
  const Icon = node.kind === "asset" ? getAssetKindIcon(node.assetType ?? undefined) : node.kind === "schema" ? Layers : Waypoints;
  return <Icon className={className} aria-hidden />;
}

/** How many open findings: a number to read, never a colour to drown in. */
export function FindingsMark({ count, title }: { count: number; title: string }) {
  if (!count) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 tabular-nums" title={title}>
      <CircleAlert className="size-3 text-destructive" aria-hidden />
      {count.toLocaleString()}
    </span>
  );
}

const hidden = "!size-px !min-h-0 !min-w-0 !border-0 !bg-transparent !opacity-0";

const frame = (state: CardState, dashed: boolean) =>
  cn(
    "flex size-full flex-col rounded-[4px] border-2 bg-card text-foreground transition-opacity",
    dashed && "border-dashed bg-background",
    state === "plain" && "border-border",
    state === "lit" && "border-foreground",
    state === "selected" && "border-foreground bg-accent text-accent-foreground",
    state === "dim" && "border-border opacity-25",
  );

/** Text that keeps its size on screen while the card shrinks; 0 at reading distance. */
const useNameSize = () =>
  useViewportStore((s) => {
    const zoom = s.transform[2];
    return zoom >= NAME_ONLY ? 0 : Math.min(32, Math.round(13 / zoom));
  });

/** Colours along a card's foot; thicker while the card is only its name. */
function Strip({ strip, height }: { strip: CardStrip | undefined; height: number }) {
  if (!strip?.bands.length) return null;
  return (
    <div className="flex w-full shrink-0 gap-px" style={{ height }} data-testid="map-strip" aria-hidden>
      {strip.bands.map((band, i) => (
        <span key={i} style={{ width: `${band.share * 100}%`, minWidth: 4, backgroundColor: band.color }} />
      ))}
    </div>
  );
}

const MapCard = React.memo(function MapCard({ data }: NodeProps<CardFlowNode>) {
  const { t } = useTranslation();
  const nameOf = useNodeName();
  const placeOf = useNodePlace();
  const nameSize = useNameSize();
  const { node, state, strip, says, onEnter } = data;
  const name = nameOf(node);
  const isAsset = node.kind === "asset";
  const quiet = state === "selected" ? "" : "text-muted-foreground";
  return (
    <div
      className={cn(frame(state, node.outside), "cursor-pointer overflow-hidden")}
      title={[isAsset ? node.label : name, says].filter(Boolean).join("\n")}
      data-testid="map-card"
      data-key={node.key}
      data-state={state}
      data-outside={node.outside || undefined}
    >
      <Handle type="target" position={Position.Left} className={hidden} isConnectable={false} />
      <Handle type="source" position={Position.Right} className={hidden} isConnectable={false} />
      {nameSize ? (
        <span
          className="m-auto line-clamp-2 break-all px-2 text-center font-mono font-bold leading-tight"
          style={{ fontSize: nameSize }}
        >
          {name}
        </span>
      ) : (
        <>
          <div className="flex min-h-0 flex-1 items-start gap-2 px-2.5 pt-2">
            <NodeIcon node={node} className="mt-0.5 size-4 shrink-0" />
            <span className="line-clamp-2 min-w-0 flex-1 break-all font-mono text-[13px] font-bold leading-[1.25]">{name}</span>
            {node.kind !== "places" && (
              <button
                type="button"
                className="nodrag nopan -mr-1 -mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-[3px] hover:bg-foreground hover:text-background"
                aria-label={t("assets.discover.openName", { name })}
                title={t(isAsset ? "assets.discover.explore" : "assets.discover.open")}
                onClick={(e) => {
                  e.stopPropagation();
                  onEnter(node);
                }}
              >
                <ChevronRight className="size-4" aria-hidden />
              </button>
            )}
          </div>
          <div className={cn("truncate px-2.5 text-[11px] leading-tight", quiet)}>{says || placeOf(node)}</div>
          <div className="flex items-center gap-3 px-2.5 pb-2 pt-1 font-mono text-[11px]">
            {isAsset ? (
              <>
                <span className="flex items-center gap-0.5 tabular-nums" title={t("assets.discover.feeds", { count: node.upstream })}>
                  <ArrowDownRight className="size-3" aria-hidden />
                  {node.upstream.toLocaleString()}
                </span>
                <span className="flex items-center gap-0.5 tabular-nums" title={t("assets.discover.fedBy", { count: node.downstream })}>
                  <ArrowUpLeft className="size-3 rotate-90" aria-hidden />
                  {node.downstream.toLocaleString()}
                </span>
              </>
            ) : (
              node.kind !== "places" && (
                <span className="tabular-nums">{t("assets.discover.assetCount", { count: node.total.toLocaleString() })}</span>
              )
            )}
            {!!strip?.duplicates && (
              <span
                className="flex items-center gap-1 tabular-nums"
                title={isAsset ? t("assets.discover.overlay.has") : t("assets.discover.overlay.onCard", { count: strip.duplicates.toLocaleString() })}
              >
                <Copy className="size-3" style={{ color: DUPLICATE_COLOR }} aria-hidden />
                {!isAsset && strip.duplicates.toLocaleString()}
              </span>
            )}
            <span className="ml-auto">
              <FindingsMark
                count={node.findings}
                title={t(isAsset ? "assets.discover.openFindings" : "assets.discover.findings", { count: node.findings.toLocaleString() })}
              />
            </span>
          </div>
        </>
      )}
      <Strip strip={strip} height={nameSize ? Math.round(nameSize * 0.6) : 6} />
    </div>
  );
});

const MoreCard = React.memo(function MoreCard({ data }: NodeProps<MoreFlowNode>) {
  const { t } = useTranslation();
  const nameSize = useNameSize();
  return (
    <div className={cn(frame(data.state, true), "cursor-pointer items-center justify-center gap-1 px-3 text-center")} data-testid="map-more">
      <span className="flex items-center gap-2 font-mono text-[13px] font-bold" style={nameSize ? { fontSize: nameSize } : undefined}>
        <ListTree className={nameSize ? "hidden" : "size-4"} aria-hidden />
        {t("assets.discover.more", { count: data.count.toLocaleString() })}
      </span>
      {!nameSize && <span className="text-[11px] text-muted-foreground">{t(`assets.discover.moreHint.${data.shows}`)}</span>}
    </div>
  );
});

const MapHeading = React.memo(function MapHeading({ data }: NodeProps<HeadingFlowNode>) {
  const nameSize = useNameSize();
  return (
    <span
      className="whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground"
      style={nameSize ? { fontSize: nameSize } : undefined}
    >
      {data.text}
    </span>
  );
});

const FrameBox = React.memo(function FrameBox({ data }: NodeProps<FrameFlowNode>) {
  const { t } = useTranslation();
  const nameSize = useNameSize();
  return (
    <div className="size-full rounded-[4px] border-2 border-border bg-muted/50" data-testid="map-frame">
      <Handle type="target" position={Position.Left} className={hidden} isConnectable={false} />
      <Handle type="source" position={Position.Right} className={hidden} isConnectable={false} />
      {!nameSize && (
        <div className="truncate px-3.5 pt-1.5 text-[11px] text-muted-foreground">
          {t(`assets.discover.frame.${data.kind}`, { count: data.count })}
        </div>
      )}
    </div>
  );
});

/** Straight runs with rounded corners through the points the layout routed. */
export function roundedPath(points: MapPoint[], radius = 8): string {
  const [first, ...rest] = points;
  if (!first) return "";
  let d = `M${first.x},${first.y}`;
  rest.forEach((p, i) => {
    const prev = points[i]!;
    const next = rest[i + 1];
    if (!next) {
      d += `L${p.x},${p.y}`;
      return;
    }
    const into = Math.hypot(p.x - prev.x, p.y - prev.y) || 1;
    const out = Math.hypot(next.x - p.x, next.y - p.y) || 1;
    const r = Math.min(radius, into / 2, out / 2);
    d += `L${p.x - ((p.x - prev.x) / into) * r},${p.y - ((p.y - prev.y) / into) * r}`;
    d += `Q${p.x},${p.y} ${p.x + ((next.x - p.x) / out) * r},${p.y + ((next.y - p.y) / out) * r}`;
  });
  return d;
}

/** A small arrow head lying along the last run. */
function headPath(points: MapPoint[], size: number): string {
  const tip = points[points.length - 1]!;
  const before = points[points.length - 2] ?? tip;
  const length = Math.hypot(tip.x - before.x, tip.y - before.y) || 1;
  const ux = (tip.x - before.x) / length;
  const uy = (tip.y - before.y) / length;
  const bx = tip.x - ux * size;
  const by = tip.y - uy * size;
  const half = size * 0.55;
  return `M${tip.x},${tip.y}L${bx - uy * half},${by + ux * half}L${bx + uy * half},${by - ux * half}Z`;
}

const LineageEdge = React.memo(function LineageEdge({ id, data }: EdgeProps<MapFlowEdge>) {
  const labelled = useViewportStore((s) => s.transform[2] >= 0.5);
  if (!data) return null;
  const { points, label, count, state } = data;
  const lit = state === "lit";
  const opacity = lit ? 1 : state === "dim" ? 0.08 : 0.4;
  const width = Math.min(5, 1.25 + Math.log10(count)) + (lit ? 0.75 : 0);
  return (
    <>
      <BaseEdge id={id} path={roundedPath(points)} interactionWidth={0} style={{ stroke: "var(--foreground)", strokeWidth: width, opacity }} />
      <path d={headPath(points, 7 + width)} fill="var(--foreground)" opacity={lit ? 1 : state === "dim" ? 0.08 : 0.7} />
      {label && labelled && state !== "dim" && (
        <EdgeLabelRenderer>
          <span
            className={cn(
              "nodrag nopan pointer-events-none absolute rounded-[3px] border bg-background px-1 font-mono text-[11px] font-bold leading-[18px] tabular-nums",
              lit ? "border-foreground" : "border-border",
            )}
            style={{ transform: `translate(-50%, -50%) translate(${label.x}px, ${label.y}px)`, zIndex: 2 }}
          >
            {count.toLocaleString()}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

export const MAP_NODE_TYPES = { card: MapCard, more: MoreCard, heading: MapHeading, frame: FrameBox };
export const MAP_EDGE_TYPES = { lineage: LineageEdge };
