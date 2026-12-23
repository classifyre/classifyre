"use client";

import * as React from "react";
import { useViewportStore, type Node, type NodeProps } from "@xyflow/react";
import { BookOpen, ChevronsDownUp, CornerUpLeft, UserRound } from "lucide-react";
import { cn } from "@workspace/ui/lib/utils";
import { AssetNode, type NodeBadge } from "../components/asset-node";
import { Ports } from "../components/ports";
import { useLod } from "../hooks/use-lod";
import type { RoundShape } from "../lib/geometry";
import { LOD_ZOOM_THRESHOLD } from "../table/geometry";
import { TableCard, TableCardFooter, type TableCardColumn } from "../table/table-card";
import { useExploreCanvas } from "./canvas-context";
import { columnKey } from "./column-paths";
import { TERM_CHIP } from "./layout";
import { EXPLORE_KIND_STROKE, type ExploreAsset, type ExploreTerm } from "./model";

export type ExploreNodeData =
  | { node: "asset"; asset: ExploreAsset; round: RoundShape }
  | {
      node: "table";
      asset: ExploreAsset;
      /** What the card draws: the lineage columns and keys, or all of them. */
      columns: TableCardColumn[];
      /** Folded under "+N more". */
      folded: number;
      expanded: boolean;
    }
  | { node: "term"; term: ExploreTerm; count: number; anchor?: boolean }
  | { node: "lane"; text: string };

export type ExploreFlowNode = Node<ExploreNodeData>;

const SIDE_MARK = { up: "↑", down: "↓" } as const;

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * An asset: the board's own asset node. The starting points wear the lime
 * ring; every other asset carries one dot per kind of connection that
 * reached it. Corner badges say which are already evidence in a case and
 * which answer a watch, and one from another source carries that source's
 * name; a double click dives into it.
 */
export const ExploreAssetNode = React.memo(function ExploreAssetNode({ data, selected }: NodeProps<ExploreFlowNode>) {
  const lod = useLod();
  const canvas = useExploreCanvas();
  if (data.node !== "asset") return null;
  const a = data.asset;
  const seed = a.side === "seed";
  const placed = a.side === "up" || a.side === "down";
  const where = placed ? canvas.words.where(a.side as "up" | "down", a.depth) : null;
  const cases = a.cases ?? [];
  const watches = a.watches ?? [];
  const chip = lod === "chip";
  const topRight: NodeBadge | null =
    placed && !chip ? { text: `${SIDE_MARK[a.side as "up" | "down"]}${a.depth}`, title: where ?? "" } : null;
  const topLeft: NodeBadge | null =
    cases.length && !chip
      ? {
          text: cases.length > 1 ? `${canvas.words.caseMark} ${cases.length}` : canvas.words.caseMark,
          title: `${canvas.words.inCase}: ${cases.join(", ")}`,
          accent: true,
        }
      : null;
  const bottomRight: NodeBadge | null =
    watches.length && !chip
      ? {
          text: watches.length > 1 ? `${canvas.words.watchMark} ${watches.length}` : canvas.words.watchMark,
          title: `${canvas.words.watched}: ${watches.join(", ")}`,
        }
      : null;
  const bottomLeft: NodeBadge | null =
    a.foreign && !a.external && !chip
      ? {
          text: shorten(a.sourceName ?? canvas.words.elsewhere, 14),
          title: `${canvas.words.elsewhere}: ${a.sourceName ?? ""}`,
        }
      : null;
  const kinds = a.kinds.map((k) => canvas.words.kinds[k]);
  return (
    <AssetNode
      testId="explore-asset"
      label={a.label}
      title={[a.label, a.sourceName, where, kinds.join(", "), seed || a.external ? null : canvas.words.walk]
        .filter(Boolean)
        .join(" · ")}
      Icon={canvas.iconFor(a.assetType)}
      lod={lod}
      inCase={seed}
      selected={!!selected}
      missing={false}
      ghost={!!a.external}
      dots={
        seed
          ? undefined
          : a.kinds.map((k) => ({ id: k, color: EXPLORE_KIND_STROKE[k], title: canvas.words.kinds[k] }))
      }
      topRight={topRight}
      topLeft={topLeft}
      bottomRight={bottomRight}
      bottomLeft={bottomLeft}
      readOnly={!canvas.canLink}
      linkable={canvas.canLink && !a.external}
    />
  );
});

/**
 * A table on the lineage band, drawn as Visual Schema draws one: its columns
 * with a handle each side, so lineage runs column to column. The starting
 * points keep their lime ring; the corner marks of the bubble (hops, cases,
 * watches, other source) sit in the header. Clicking a column with lineage
 * lights its path; a double click dives into the table, as for a bubble.
 */
export const ExploreTableNode = React.memo(function ExploreTableNode({ data, selected }: NodeProps<ExploreFlowNode>) {
  const canvas = useExploreCanvas();
  const compact = useViewportStore((s) => s.transform[2] < LOD_ZOOM_THRESHOLD);
  if (data.node !== "table") return null;
  const a = data.asset;
  const cols = canvas.columns;
  const seed = a.side === "seed";
  const placed = a.side === "up" || a.side === "down";
  const where = placed ? canvas.words.where(a.side as "up" | "down", a.depth) : null;
  const parts = a.label.split(".");
  const title = parts[parts.length - 1] ?? a.label;
  const prefix = parts.slice(0, -1).join(".") || undefined;
  const Icon = canvas.iconFor(a.assetType);
  const path = cols?.path ?? null;
  const key = (c: TableCardColumn) => columnKey(a.id, c.name);
  const cases = a.cases ?? [];
  const watches = a.watches ?? [];
  const marks = (
    <>
      {placed && (
        <span className="shrink-0 font-mono text-[10px] font-bold text-muted-foreground" title={where ?? ""}>
          {SIDE_MARK[a.side as "up" | "down"]}
          {a.depth}
        </span>
      )}
      {cases.length > 0 && (
        <span
          className="shrink-0 rounded-[3px] bg-[var(--cb-evidence)] px-1 font-mono text-[9px] font-bold text-background"
          title={`${canvas.words.inCase}: ${cases.join(", ")}`}
        >
          {canvas.words.caseMark}
        </span>
      )}
      {watches.length > 0 && (
        <span
          className="shrink-0 rounded-[3px] border border-border px-1 font-mono text-[9px] font-bold"
          title={`${canvas.words.watched}: ${watches.join(", ")}`}
        >
          {canvas.words.watchMark}
        </span>
      )}
    </>
  );
  return (
    <>
      <TableCard
        title={title}
        fullName={[a.label, a.sourceName, where, seed || a.external ? null : canvas.words.walk]
          .filter(Boolean)
          .join(" · ")}
        prefix={prefix}
        meta={a.foreign && a.sourceName ? shorten(a.sourceName, 18) : undefined}
        icon={<Icon className="h-3.5 w-3.5" aria-hidden />}
        marks={marks}
        accentColor={seed ? "var(--cb-evidence)" : a.external ? "var(--cb-edge)" : "var(--foreground)"}
        columns={data.columns}
        compact={compact}
        compactFill
        selected={!!selected}
        fixedWidth
        className={cn(
          seed && "ring-2 ring-[var(--cb-evidence)] ring-offset-2 ring-offset-background",
          a.external && "border-dashed opacity-80",
        )}
        testId="explore-table"
        dataAttributes={{ "data-asset-id": a.id }}
        footer={
          data.folded > 0 || data.expanded ? (
            <TableCardFooter onClick={cols ? () => cols.onToggleExpanded(a.id) : undefined} testId="explore-table-more">
              {data.expanded ? (
                <>
                  <ChevronsDownUp className="h-3 w-3" aria-hidden />
                  {canvas.words.fewerColumns}
                </>
              ) : (
                canvas.words.moreColumns(data.folded)
              )}
            </TableCardFooter>
          ) : undefined
        }
        rowTestId={(c) => `explore-col-${c.name}`}
        rowClassName={(c) =>
          cn(
            path && (path.columns.has(key(c)) ? "cb-col-path" : "cb-col-dim"),
            path && key(c) === path.origin && "cb-col-origin",
          )
        }
        nameClassName={(c) => (cols?.linked.has(key(c)) ? "font-semibold" : undefined)}
        columnTrail={(c) =>
          cols?.continues.has(key(c)) ? (
            <span
              title={canvas.words.continues}
              className="shrink-0 text-muted-foreground"
              data-testid="explore-col-continues"
            >
              <CornerUpLeft className="h-3 w-3" aria-hidden />
            </span>
          ) : null
        }
        handleClassName={(c) =>
          cn(
            cols?.linked.has(key(c)) ? "vs-col-handle-lineage" : "!opacity-0",
            path?.columns.has(key(c)) && "vs-col-handle-joined",
          )
        }
        onColumnClick={
          cols
            ? (c, e) => {
                if (!cols.linked.has(key(c))) return;
                e.stopPropagation();
                cols.onColumn(a.id, c.name);
              }
            : undefined
        }
      />
      {/* Table-level lines (a link, a duplicate) end on the card's border; links are pulled from top or bottom. */}
      <Ports connectable={canvas.canLink && !a.external} hidden={!canvas.canLink} quiet={["left", "right"]} />
    </>
  );
});

/**
 * A glossary term two or more assets share, drawn between them: the reason
 * they are tied, in words, instead of a bare line.
 */
export const ExploreTermNode = React.memo(function ExploreTermNode({ data, selected }: NodeProps<ExploreFlowNode>) {
  const canvas = useExploreCanvas();
  const lod = useLod();
  if (data.node !== "term") return null;
  const entity = data.term.kind === "ENTITY";
  const Icon = entity ? UserRound : BookOpen;
  const what = entity ? canvas.words.entity : canvas.words.concept;
  return (
    <div
      className={cn(
        "relative flex items-center gap-1.5 rounded-[4px] border-2 bg-card px-2.5 text-foreground",
        lod === "chip" ? "text-[22px] font-bold" : "text-[11.5px] font-semibold",
        // The term the canvas is about wears the starting points' ring.
        data.anchor && "ring-2 ring-[var(--cb-select)] ring-offset-2 ring-offset-background",
      )}
      style={{
        width: TERM_CHIP.width,
        height: TERM_CHIP.height,
        borderColor: selected ? "var(--cb-select)" : EXPLORE_KIND_STROKE.meaning,
      }}
      title={`${what}: ${data.term.name} · ${data.count}`}
      data-testid="explore-term"
    >
      {lod !== "chip" && <Icon className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />}
      <span className="min-w-0 flex-1 truncate">{data.term.name}</span>
      {lod !== "chip" && <span className="font-mono text-[10px] text-muted-foreground">{data.count}</span>}
      <Ports connectable={false} hidden />
    </div>
  );
});

/** A lane's name, above its first row. Not interactive. */
export const ExploreLaneNode = React.memo(function ExploreLaneNode({ data }: NodeProps<ExploreFlowNode>) {
  const lod = useLod();
  if (data.node !== "lane" || lod === "chip") return null;
  return (
    <span className="pointer-events-none whitespace-nowrap font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
      {data.text}
    </span>
  );
});

export const EXPLORE_NODE_TYPES = {
  "explore-asset": ExploreAssetNode,
  "explore-table": ExploreTableNode,
  "explore-term": ExploreTermNode,
  "explore-lane": ExploreLaneNode,
};
