"use client";

import * as React from "react";
import { useStore } from "zustand";
import { Redo2, Undo2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import type {
  VisualSchemaAdapter,
  VisualSchemaResultApi,
} from "@/components/visual-schema/types";
import { resultRows } from "@/components/visual-schema/lib/result-spec";
import { readTail } from "@/components/visual-schema/lib/result-calc";
import { useTranslation } from "@/hooks/use-translation";
import type { QueryCatalog } from "@/lib/data-query";
import {
  QUERY_SCHEMA_MAX_TABLES,
  type QuerySchemaStoreApi,
} from "./query-schema-store";

/**
 * The canvas over a query store: what the workbench's Visual Schema and the
 * Data Product builder both hand to `VisualSchemaWorkspace`.
 */
export function useQuerySchemaAdapter(
  store: QuerySchemaStoreApi,
  catalog: QueryCatalog | null,
  options: {
    canEdit?: boolean;
    maxTables?: number;
    onRefreshCatalog?: () => void;
    /** Show the result table: a contract to keep, or a sketch. */
    result?: QuerySchemaResultOptions;
  } = {},
): VisualSchemaAdapter {
  const {
    canEdit = true,
    maxTables = QUERY_SCHEMA_MAX_TABLES,
    onRefreshCatalog,
    result: resultOptions,
  } = options;
  const spec = useStore(store, (s) => s.spec);
  const storeSql = useStore(store, (s) => s.sql);
  const choices = useStore(store, (s) => s.resultChoices);
  const notice = useStore(store, (s) => s.resultNotice);
  const mode = resultOptions?.mode;
  const resultSql = resultOptions?.sql ?? storeSql;
  const described = resultOptions?.described;
  const writtenInSql = Boolean(resultOptions?.writtenInSql);
  const fillWithAi = resultOptions?.fillWithAi;

  const result = React.useMemo<VisualSchemaResultApi | undefined>(() => {
    if (!mode) return undefined;
    const actions = store.getState();
    const rows = resultRows(spec, catalog, described, writtenInSql);
    const ordering = readTail(spec.extras?.tail);
    return {
      mode,
      rows,
      sql: resultSql,
      writtenInSql,
      choices,
      ordering,
      tail: ordering ? null : (spec.extras?.tail ?? null),
      distinct: Boolean(spec.extras?.distinct),
      groupedBy: spec.extras?.groupByKept
        ? rows.filter((r) => r.source.kind === "column").map((r) => r.name)
        : [],
      position:
        spec.result?.x !== undefined && spec.result?.y !== undefined
          ? { x: spec.result.x, y: spec.result.y }
          : null,
      notice,
      addColumns: actions.addResultColumns,
      updateColumn: actions.updateResultColumn,
      removeColumn: actions.removeResultColumn,
      moveColumn: actions.moveResultColumn,
      link: actions.linkResultColumn,
      unlink: actions.unlinkResultColumn,
      calculate: actions.calculateResultColumn,
      setOrdering: actions.setResultOrdering,
      setDistinct: actions.setResultDistinct,
      linkAll: actions.linkResultColumns,
      moveNode: actions.moveResultNode,
      mergeDeclared: actions.mergeDeclaredColumns,
      fillWithAi,
    };
  }, [
    mode,
    store,
    spec,
    catalog,
    described,
    writtenInSql,
    resultSql,
    choices,
    notice,
    fillWithAi,
  ]);
  const diagnostics = useStore(store, (s) => s.diagnostics);
  const canUndo = useStore(store, (s) => s.undoStack.length > 0);
  const canRedo = useStore(store, (s) => s.redoStack.length > 0);

  return React.useMemo(() => {
    const actions = store.getState();
    return {
      capabilities: {
        canEdit,
        showColumnSelection: true,
        showFilters: true,
        maxTables,
        allowLockedTables: true,
      },
      spec,
      catalog,
      diagnostics,
      canUndo: canEdit && canUndo,
      canRedo: canEdit && canRedo,
      addTables: actions.addTables,
      removeTables: actions.removeTables,
      moveTables: actions.moveTables,
      resizeTable: actions.resizeTable,
      setTableColor: actions.setTableColor,
      toggleTableCollapsed: actions.toggleTableCollapsed,
      setTablesCollapsed: actions.setTablesCollapsed,
      setTablesHidden: actions.setTablesHidden,
      renameAlias: actions.renameAlias,
      toggleColumn: actions.toggleColumn,
      setTableColumns: actions.setTableColumns,
      setTablesColumns: actions.setTablesColumns,
      addFilter: actions.addFilter,
      removeFilter: actions.removeFilter,
      addJoin: actions.addJoin,
      addJoins: actions.addJoins,
      dismissLinks: actions.dismissLinks,
      updateJoin: actions.updateJoin,
      removeJoin: actions.removeJoin,
      removeTableJoins: actions.removeTableJoins,
      applyLayout: actions.applyLayout,
      clearCanvas: actions.clearCanvas,
      importSpec: actions.importSpec,
      undo: actions.undo,
      redo: actions.redo,
      onRefreshCatalog,
      result,
    };
  }, [
    result,
    store,
    canEdit,
    maxTables,
    spec,
    catalog,
    diagnostics,
    canUndo,
    canRedo,
    onRefreshCatalog,
  ]);
}

export interface QuerySchemaResultOptions {
  mode: "promise" | "sketch";
  /** What the preview runs; the canvas's own SQL when not given. */
  sql?: string;
  /** What the SQL returns, as the engine describes it. */
  described?: { name: string; type: string }[] | null;
  writtenInSql?: boolean;
  fillWithAi?: () => void;
}

/** Undo and redo over the canvas, with room for what belongs next to them. */
export function QuerySchemaHistoryBar({
  adapter,
  children,
}: {
  adapter: VisualSchemaAdapter;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-1 rounded-[6px] border-2 border-border bg-card p-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-2"
        disabled={!adapter.canUndo}
        onClick={adapter.undo}
        title={t("visualSchema.canvas.undo")}
        aria-label={t("visualSchema.canvas.undo")}
        data-testid="vs-undo"
      >
        <Undo2 className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-7 px-2"
        disabled={!adapter.canRedo}
        onClick={adapter.redo}
        title={t("visualSchema.canvas.redo")}
        aria-label={t("visualSchema.canvas.redo")}
        data-testid="vs-redo"
      >
        <Redo2 className="h-3.5 w-3.5" />
      </Button>
      {children}
    </div>
  );
}
