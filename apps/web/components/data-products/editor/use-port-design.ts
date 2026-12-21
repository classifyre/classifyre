"use client";

import * as React from "react";
import { useStore } from "zustand";
import {
  VISUAL_QUERY_MAX_TABLES,
  generateVisualQuerySql,
  type VisualQueryExtras,
  type VisualQueryJoin,
  type VisualQuerySpec,
  type VisualQuerySqlDiagnostic,
  type VisualQueryTable,
} from "@workspace/schemas/visual-query";
import {
  createQuerySchemaStore,
  type QuerySchemaStoreApi,
} from "@/components/data-query/query-schema-store";
import { buildCatalogLookup } from "@/components/visual-schema/lib/spec-reducer";
import {
  sqlToSpec,
  type SqlToSpecResult,
} from "@/components/visual-schema/lib/sql-to-spec";
import type { QueryCatalog } from "@/lib/data-query";

/** Typing settles before the canvas follows. */
const FOLLOW_AFTER_MS = 500;
const LIMIT = { maxTables: VISUAL_QUERY_MAX_TABLES };

export interface PortDesignStart {
  spec: VisualQuerySpec;
  sql: string;
  /** The SQL was typed, not written by the canvas. */
  sqlEdited: boolean;
}

/** The canvas and the SQL as they were, to put back (undo) or come back to (redo). */
export interface PortDesignSnapshot {
  spec: VisualQuerySpec;
  typed: string | null;
}

export interface PortDesign {
  store: QuerySchemaStoreApi;
  spec: VisualQuerySpec;
  /** What the port serves: typed SQL, or what the canvas writes. */
  sql: string;
  diagnostics: VisualQuerySqlDiagnostic[];
  /** Problems of the canvas, while it is what writes the SQL. */
  errors: VisualQuerySqlDiagnostic[];
  typed: string | null;
  /** How the typed SQL reads on the canvas; null while the canvas writes it. */
  mapping: SqlToSpecResult | null;
  type: (sql: string) => void;
  /** Replace SQL immediately (e.g. from the AI assistant) and update the canvas right away. */
  applySql: (sql: string) => void;
  /** Let the canvas write the SQL again. */
  rebuild: () => void;
  setExtras: (extras: VisualQueryExtras | undefined) => void;
  /** What the canvas and the SQL are right now. */
  snapshot: () => PortDesignSnapshot;
  /** Put the canvas and the SQL back the way a snapshot had them. */
  restore: (snapshot: PortDesignSnapshot) => void;
}

/**
 * The canvas and the SQL of one output port, kept in step both ways. The
 * canvas writes the SQL; SQL that is typed is read back onto the canvas and
 * stays as typed until the canvas changes the query. Only SQL the canvas
 * cannot stand for (a WITH, a UNION) is on its own.
 */
export function usePortDesign(
  catalog: QueryCatalog | null,
  start: PortDesignStart,
): PortDesign {
  const [opened] = React.useState(() => {
    const mapping =
      start.sqlEdited && catalog
        ? sqlToSpec(start.sql, start.spec, catalog, LIMIT)
        : null;
    const store = createQuerySchemaStore({
      initialCatalog: catalog,
      initialSpec: mapping?.ok ? mapping.spec : start.spec,
      maxTables: VISUAL_QUERY_MAX_TABLES,
      prune: false,
    });
    return { store, mapping };
  });
  const { store } = opened;
  const spec = useStore(store, (s) => s.spec);
  const canvasSql = useStore(store, (s) => s.sql);
  const diagnostics = useStore(store, (s) => s.diagnostics);

  const [typed, setTyped] = React.useState<string | null>(
    start.sqlEdited ? start.sql : null,
  );
  const [mapping, setMapping] = React.useState(opened.mapping);
  /** What the canvas writes while it stands for the typed SQL. */
  const standsFor = React.useRef<string | null>(
    opened.mapping?.ok ? store.getState().sql : null,
  );
  const following = React.useRef(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  /** Cards that were here before: retyping a join puts them back in place. */
  const known = React.useRef({
    tables: new Map<string, VisualQueryTable>(),
    joins: new Map<string, VisualQueryJoin>(),
  });

  const follow = React.useCallback(
    (sql: string, recordUndo: boolean) => {
      const state = store.getState();
      if (!state.catalog) return;
      const { tables, joins } = known.current;
      state.spec.tables.forEach((table) => tables.set(table.id, table));
      state.spec.joins.forEach((join) => joins.set(join.id, join));
      const result = sqlToSpec(
        sql,
        {
          ...state.spec,
          tables: [
            ...state.spec.tables,
            ...[...tables.values()].filter(
              (t) => !state.spec.tables.some((own) => own.id === t.id),
            ),
          ],
          joins: [
            ...state.spec.joins,
            ...[...joins.values()].filter(
              (j) => !state.spec.joins.some((own) => own.id === j.id),
            ),
          ],
        },
        state.catalog,
        LIMIT,
      );
      setMapping(result);
      if (!result.ok) return;
      const next = generateVisualQuerySql(
        result.spec,
        buildCatalogLookup(state.catalog),
        LIMIT,
      );
      following.current = true;
      // The same query: the canvas stays as it is, undo included.
      if (next.sql !== state.sql) state.applySpec(result.spec, recordUndo);
      following.current = false;
      standsFor.current = store.getState().sql;
    },
    [store],
  );

  // A query changed on the canvas is written by the canvas again.
  React.useEffect(
    () =>
      store.subscribe((state, before) => {
        if (following.current || standsFor.current === null) return;
        if (state.sql === standsFor.current) return;
        if (state.spec === before.spec) {
          // A refreshed catalog writes some values differently.
          standsFor.current = state.sql;
          return;
        }
        standsFor.current = null;
        setTyped(null);
        setMapping(null);
      }),
    [store],
  );

  const now = React.useRef({ typed, mapping });
  now.current = { typed, mapping };
  React.useEffect(() => {
    if (!catalog) return;
    if (store.getState().catalog !== catalog)
      store.getState().setCatalog(catalog);
    // The catalog arrived after the SQL, or knows a table it did not before.
    const { typed: sql, mapping: last } = now.current;
    if (sql !== null && !last?.ok) follow(sql, false);
  }, [catalog, store, follow]);

  React.useEffect(() => () => clearTimeout(timer.current), []);

  const type = React.useCallback(
    (sql: string) => {
      standsFor.current = null;
      setTyped(sql);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => follow(sql, true), FOLLOW_AFTER_MS);
    },
    [follow],
  );
  const applySql = React.useCallback(
    (sql: string) => {
      clearTimeout(timer.current);
      standsFor.current = null;
      setTyped(sql);
      follow(sql, true);
    },
    [follow],
  );
  const rebuild = React.useCallback(() => {
    clearTimeout(timer.current);
    standsFor.current = null;
    setTyped(null);
    setMapping(null);
  }, []);
  const setExtras = React.useCallback(
    (extras: VisualQueryExtras | undefined) =>
      store.getState().setExtras(extras),
    [store],
  );

  const snapshot = React.useCallback(
    (): PortDesignSnapshot => ({
      spec: store.getState().spec,
      typed: now.current.typed,
    }),
    [store],
  );
  const restore = React.useCallback(
    (previous: PortDesignSnapshot) => {
      clearTimeout(timer.current);
      store.getState().applySpec(previous.spec, true);
      standsFor.current = null;
      if (previous.typed === null) {
        setTyped(null);
        setMapping(null);
      } else {
        setTyped(previous.typed);
        follow(previous.typed, false);
      }
    },
    [store, follow],
  );

  return {
    store,
    spec,
    sql: typed ?? canvasSql,
    diagnostics,
    errors:
      typed === null ? diagnostics.filter((d) => d.level === "error") : [],
    typed,
    mapping: typed === null ? null : mapping,
    type,
    applySql,
    rebuild,
    setExtras,
    snapshot,
    restore,
  };
}
