"use client";

import * as React from "react";
import { BaseEdge, getBezierPath, type Edge, type EdgeProps } from "@xyflow/react";
import { EdgeLabel, EdgeText } from "../components/edge-label";
import { useEdgeGeometry } from "../hooks/use-edge-geometry";
import { useLabelsVisible } from "../hooks/use-lod";
import { ENGLISH_WORDS, useExploreCanvas, useExploreCanvasOptional, type ExploreWords } from "./canvas-context";
import { EXPLORE_KIND_DASH, EXPLORE_KIND_STROKE, type ColumnTransform, type ExploreColumnLink, type ExploreLink } from "./model";

export type ExploreFlowEdge = Edge<{ link: ExploreLink; bend?: number }>;

/**
 * A link and its reason, drawn the way its kind's legend mark is (see
 * EXPLORE_KIND_DASH): lineage solid with an arrow, scored matches dashed
 * and fainter the weaker they are, a link a person drew amber and solid.
 * The words lie along the line when zoomed in, and show on hover at any
 * zoom.
 */
export const ExploreEdge = React.memo(function ExploreEdge({ id, source, target, data, selected }: EdgeProps<ExploreFlowEdge>) {
  const labelsVisible = useLabelsVisible();
  const { hoveredLinkId, words } = useExploreCanvas();
  const g = useEdgeGeometry(source, target, data?.bend);
  const link = data?.link;
  if (!g || !link) return null;
  const hovered = hoveredLinkId === id;
  const color = selected ? "var(--cb-select)" : link.manual ? "var(--cb-manual)" : EXPLORE_KIND_STROKE[link.kind];
  const strength = link.strength == null ? 1 : Math.max(0.55, Math.min(1, link.strength));
  const marker = link.directed ? (link.manual ? "url(#cb-arrow-manual)" : "url(#cb-arrow-ink)") : undefined;
  return (
    <>
      <BaseEdge
        id={id}
        path={g.path}
        interactionWidth={14}
        markerEnd={marker}
        style={{
          stroke: color,
          strokeWidth: selected || hovered ? 2.5 : link.manual ? 2 : 1.5,
          strokeDasharray: link.manual ? undefined : EXPLORE_KIND_DASH[link.kind],
          opacity: selected || hovered ? 1 : strength,
        }}
      />
      {labelsVisible && !hovered && !selected && g.length > 90 && link.label && (
        <EdgeText x={g.labelX} y={g.labelY} angle={g.angle} className="text-muted-foreground">
          {link.label}
        </EdgeText>
      )}
      {(hovered || selected) && link.label && (
        <EdgeLabel x={g.labelX} y={g.labelY} className="max-w-[260px] font-mono">
          {link.label}
          {link.manual && <span className="ml-1 text-[var(--cb-manual)]">· {words.yours}</span>}
        </EdgeLabel>
      )}
    </>
  );
});

export type ExploreColumnFlowEdge = Edge<{
  column: ExploreColumnLink;
  onPath: boolean;
  /** Outside Explore's canvas: the words to label it with. */
  words?: ExploreWords;
}>;

/** How each way a value can come from its inputs is drawn. */
export const COLUMN_TRANSFORM_DASH: Record<ColumnTransform, string | undefined> = {
  IDENTITY: undefined,
  TRANSFORMED: undefined,
  AGGREGATED: "6 3",
  MAPPED: "2 3",
};

const percent = (n: number | null | undefined) => (n == null ? null : `${Math.round(n * 100)}%`);

/**
 * One column feeding another: a curve from the upstream column's handle to
 * the downstream one's, solid for a copy or a transformation, dashed for an
 * aggregate, dotted for a mapping. On the selected column's path it is drawn
 * in the selection colour with the functions on the way as a chip; on hover
 * it says what feeds what, how it was learned and how sure that is.
 */
export const ExploreColumnEdge = React.memo(function ExploreColumnEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<ExploreColumnFlowEdge>) {
  // Also drawn on Visual Schema's canvas, which is not Explore's: words in data then.
  const canvas = useExploreCanvasOptional();
  const words = data?.words ?? canvas?.words ?? ENGLISH_WORDS;
  const hoveredLinkId = canvas?.hoveredLinkId ?? null;
  const labelsVisible = useLabelsVisible();
  const link = data?.column;
  if (!link) return null;
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const hovered = hoveredLinkId === id;
  const lit = selected || hovered || data.onPath;
  const steps = [...(link.steps ?? [])].reverse();
  const chip = steps.length ? steps.join(" → ") : link.type === "IDENTITY" ? null : words.transforms[link.type];
  const confidence = percent(link.confidence);
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={12}
        markerEnd={lit ? "url(#cb-arrow-select)" : "url(#cb-arrow-ink)"}
        style={{
          stroke: lit ? "var(--cb-select)" : EXPLORE_KIND_STROKE.lineage,
          strokeWidth: lit ? 2.25 : 1.25,
          strokeDasharray: COLUMN_TRANSFORM_DASH[link.type],
          opacity: lit ? 1 : Math.max(0.45, Math.min(0.85, link.confidence ?? 0.85)),
        }}
      />
      {(hovered || selected) && (
        <EdgeLabel x={labelX} y={labelY} className="max-w-[320px] font-mono">
          {link.sourceColumn} {steps.length ? `→ ${steps.join(" → ")} ` : ""}→ {link.targetColumn}
          <span className="ml-1 text-muted-foreground">
            · {words.transforms[link.type]}
            {link.method ? ` · ${link.method.toLowerCase().replace(/_/g, " ")}` : ""}
            {confidence ? ` · ${confidence}` : ""}
          </span>
        </EdgeLabel>
      )}
      {!hovered && !selected && data.onPath && labelsVisible && chip && (
        <EdgeLabel x={labelX} y={labelY} className="font-mono text-[10px]">
          {chip}
        </EdgeLabel>
      )}
    </>
  );
});

export const EXPLORE_EDGE_TYPES = { explore: ExploreEdge, "explore-column": ExploreColumnEdge };
