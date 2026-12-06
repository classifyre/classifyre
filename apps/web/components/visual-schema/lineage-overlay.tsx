"use client";

import * as React from "react";
import { Compass, X } from "lucide-react";
import type { Edge } from "@xyflow/react";
import type { DataRequestTable } from "@workspace/schemas/data-request";
import {
  columnKey,
  columnPath,
  type ExploreColumnFlowEdge,
  type ExploreColumnLink,
  type ExploreGraph,
} from "@workspace/case-board/explore";
import { colHandleId } from "@workspace/case-board/table/geometry";
import { ColumnTrace, useColumnsFor } from "@/components/explore/explore-columns";
import { useExploreWords } from "@/components/explore/use-explore-words";
import { useTranslation } from "@/hooks/use-translation";
import type { QueryCatalogTable } from "@/lib/data-query";
import { toColumnLinks } from "@/lib/explore";
import { useNsPath } from "@/lib/ns-path";
import type { SchemaTableLineage } from "./schema-table-actions-context";

/**
 * Column lineage over Visual Schema's tables: which column of one table is
 * computed from which column of another, drawn as Explore draws it. Read
 * only: a lineage line is never a join, never in the spec, never in the SQL.
 * Clicking a column with lineage lights its path (both ways) and shows its
 * trace in the inspector; "Show path only" hides the tables off it.
 *
 * Three parts: the state (the workspace holds it, so the inspector can show
 * the trace), the lines and row marks the canvas draws, and the trace.
 */

/** Lineage edges' ids, apart from joins' (`lin:<column link id>`). */
const LINEAGE_EDGE_PREFIX = "lin:";

export const isLineageEdgeId = (id: string) => id.startsWith(LINEAGE_EDGE_PREFIX);

export interface LineageColumn {
  assetId: string;
  column: string;
}

export interface LineageState {
  on: boolean;
  toggle: () => void;
  /** The column whose path is lit. */
  selected: LineageColumn | null;
  /** Click on a column: select it, or let go of it when it is the one selected. */
  select: (assetId: string, column: string) => void;
  /** Go to another column, or to none (the trace's links, Clear). */
  show: (column: LineageColumn | null) => void;
  isolate: boolean;
  setIsolate: (on: boolean) => void;
  /** What the API answered for the tables on the canvas; null until read. */
  res: ReturnType<typeof useColumnsFor>;
  links: ExploreColumnLink[];
}

export function useLineageState(tables: readonly DataRequestTable[]): LineageState {
  const [on, setOn] = React.useState(true);
  const [selected, setSelected] = React.useState<LineageColumn | null>(null);
  const [isolate, setIsolate] = React.useState(false);
  const assetIds = React.useMemo(() => tables.map((tbl) => tbl.assetId), [tables]);
  const res = useColumnsFor(assetIds, assetIds.length > 1);
  const links = React.useMemo(() => (res ? toColumnLinks(res) : []), [res]);

  // A column whose table left the canvas lets go.
  React.useEffect(() => {
    if (selected && !assetIds.includes(selected.assetId)) setSelected(null);
  }, [assetIds, selected]);
  React.useEffect(() => {
    if (!selected || !on) setIsolate(false);
  }, [on, selected]);

  const select = React.useCallback((assetId: string, column: string) => {
    setSelected((current) =>
      current && current.assetId === assetId && current.column.toLowerCase() === column.toLowerCase()
        ? null
        : { assetId, column },
    );
  }, []);
  const toggle = React.useCallback(() => setOn((v) => !v), []);

  return React.useMemo(
    () => ({
      on,
      toggle,
      selected: on ? selected : null,
      select,
      show: setSelected,
      isolate,
      setIsolate,
      res,
      links,
    }),
    [isolate, links, on, res, select, selected, toggle],
  );
}

/** The lines, row marks and hidden tables the canvas draws for the state. */
export function useLineageOverlay({
  state,
  tables,
  catalogByAsset,
  positions,
}: {
  state: LineageState;
  /** The tables drawn now. */
  tables: readonly DataRequestTable[];
  catalogByAsset: Map<string, QueryCatalogTable>;
  /** Where a table stands now, dragging included. */
  positions: (table: DataRequestTable) => { x: number; y: number };
}) {
  const words = useExploreWords();
  const { links, selected, select, isolate } = state;

  // A table per asset (the first, when one is placed twice) and the names its card draws.
  const tableByAsset = React.useMemo(() => {
    const out = new Map<string, { table: DataRequestTable; names: Map<string, string> }>();
    for (const table of tables) {
      if (out.has(table.assetId)) continue;
      const catalogTable = catalogByAsset.get(table.assetId);
      const names = catalogTable ? catalogTable.columns.map((c) => c.name) : table.keep;
      out.set(table.assetId, { table, names: new Map(names.map((n) => [n.toLowerCase(), n])) });
    }
    return out;
  }, [catalogByAsset, tables]);

  // Lines with both ends on the canvas, on a column each card draws.
  const drawn = React.useMemo(
    () =>
      links.filter(
        (l) =>
          tableByAsset.get(l.source)?.names.has(l.sourceColumn.toLowerCase()) &&
          tableByAsset.get(l.target)?.names.has(l.targetColumn.toLowerCase()),
      ),
    [links, tableByAsset],
  );
  const linked = React.useMemo(() => {
    const out = new Set<string>();
    for (const l of drawn) {
      out.add(columnKey(l.source, l.sourceColumn));
      out.add(columnKey(l.target, l.targetColumn));
    }
    return out;
  }, [drawn]);

  const active = state.on && drawn.length > 0;
  const path = React.useMemo(
    () => (active && selected ? columnPath(links, selected.assetId, selected.column) : null),
    [active, links, selected],
  );

  const actions = React.useMemo<SchemaTableLineage | null>(
    () =>
      active
        ? {
            has: (assetId, column) => linked.has(columnKey(assetId, column)),
            rowClassName: (assetId, column) => {
              if (!path) return undefined;
              const key = columnKey(assetId, column);
              if (key === path.origin) return "cb-col-origin";
              return path.columns.has(key) ? "cb-col-path" : undefined;
            },
            handleClassName: (assetId, column) => {
              const key = columnKey(assetId, column);
              if (path?.columns.has(key)) return "vs-col-handle-joined";
              return linked.has(key) ? "vs-col-handle-lineage" : undefined;
            },
            trail: () => null,
            onColumnClick: select,
          }
        : null,
    [active, linked, path, select],
  );

  const edges = React.useMemo<Edge[]>(() => {
    if (!active) return [];
    // Path only: the other columns' lines go too.
    const lines = path && isolate ? drawn.filter((l) => path.links.has(l.id)) : drawn;
    return lines.map((l): ExploreColumnFlowEdge => {
      const source = tableByAsset.get(l.source)!;
      const target = tableByAsset.get(l.target)!;
      const rightwards = positions(source.table).x <= positions(target.table).x;
      const onPath = !!path?.links.has(l.id);
      return {
        id: `${LINEAGE_EDGE_PREFIX}${l.id}`,
        type: "explore-column",
        source: source.table.id,
        target: target.table.id,
        sourceHandle: colHandleId(rightwards ? "r" : "l", source.names.get(l.sourceColumn.toLowerCase())!),
        targetHandle: colHandleId(rightwards ? "l" : "r", target.names.get(l.targetColumn.toLowerCase())!),
        data: { column: l, onPath, words },
        className: path && !onPath ? "vs-dim" : undefined,
        zIndex: onPath ? 2 : 0,
        selectable: false,
        deletable: false,
        reconnectable: false,
      };
    }) as Edge[];
  }, [active, drawn, isolate, path, positions, tableByAsset, words]);

  // Path only: the tables off it step out of the canvas.
  const hiddenTableIds = React.useMemo(() => {
    const out = new Set<string>();
    if (!path || !isolate) return out;
    for (const table of tables) if (!path.assets.has(table.assetId)) out.add(table.id);
    return out;
  }, [isolate, path, tables]);

  const onEdgeClick = React.useCallback(
    (edge: Edge) => {
      if (!isLineageEdgeId(edge.id)) return false;
      const column = (edge as ExploreColumnFlowEdge).data?.column;
      if (column) select(column.target, column.targetColumn);
      return true;
    },
    [select],
  );

  return {
    toolbar: { on: state.on, count: drawn.length, onToggle: state.toggle },
    actions,
    edges,
    hiddenTableIds,
    onEdgeClick,
  };
}

/** The selected column's trace, as Explore's Details shows it, for the inspector. */
export function LineageTrace({
  state,
  tables,
}: {
  state: LineageState;
  tables: readonly DataRequestTable[];
}) {
  const { t } = useTranslation();
  const nsPath = useNsPath();
  const { selected } = state;
  const graph = React.useMemo<ExploreGraph>(() => {
    const seen = new Set<string>();
    const assets: ExploreGraph["assets"] = [];
    for (const table of tables) {
      if (seen.has(table.assetId)) continue;
      seen.add(table.assetId);
      assets.push({ id: table.assetId, label: table.sqlName, side: "seed", depth: 0, kinds: [] });
    }
    return { assets, terms: [], links: [], columnLinks: state.links };
  }, [state.links, tables]);
  const pathAssets = React.useMemo(
    () => (selected ? [...columnPath(state.links, selected.assetId, selected.column).assets] : []),
    [selected, state.links],
  );
  if (!selected) return null;
  return (
    <div className="relative h-full overflow-y-auto" data-testid="vs-lineage-trace">
      <button
        type="button"
        onClick={() => state.show(null)}
        className="absolute top-3 right-3 rounded-[3px] p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={t("visualSchema.lineage.close")}
      >
        <X className="size-3.5" />
      </button>
      <ColumnTrace
        key={`${selected.assetId}:${selected.column}`}
        graph={graph}
        columns={state.res}
        assetId={selected.assetId}
        column={selected.column}
        isolate={state.isolate}
        onIsolate={state.setIsolate}
        onClear={() => state.show(null)}
        onSelectColumn={(assetId, column) => state.show({ assetId, column })}
        openHref={(id) => nsPath(`/assets/${id}`)}
        footer={
          <a
            href={nsPath(`/explore?seeds=${pathAssets.slice(0, 10).join(",")}`)}
            className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground hover:underline"
            data-testid="vs-lineage-open-explore"
          >
            <Compass className="size-3" aria-hidden />
            {t("visualSchema.lineage.openInExplore")}
          </a>
        }
      />
    </div>
  );
}
