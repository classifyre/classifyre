import { createStore } from "zustand/vanilla";
import {
  EMPTY_VISUAL_QUERY_SPEC,
  generateVisualQuerySql,
  type VisualQueryExtras,
  type VisualQueryFilter,
  type VisualQueryJoin,
  type VisualQueryJoinEndpoint,
  type VisualQuerySpec,
  type VisualQueryTable,
  type VisualQuerySqlDiagnostic,
  type SchemaTableColor,
} from "@workspace/schemas/visual-query";
import type { QueryCatalog, QueryCatalogTable } from "@/lib/data-query";
import type { JoinPatch } from "@/components/visual-schema/types";
import {
  addFilterInSpec,
  addJoinsToSpec,
  addTablesToSpec,
  buildCatalogLookup,
  dismissLinksInSpec,
  moveTablesInSpec,
  removeFilterInSpec,
  removeJoinFromSpec,
  removeTableJoinsFromSpec,
  removeTablesFromSpec,
  renameTableAliasInSpec,
  resizeTableInSpec,
  sanitizeSpecAgainstCatalog as sanitizeSpec,
  setTableColorInSpec,
  setTableColumnsInSpec,
  setTablesCollapsedInSpec,
  setTablesColumnsInSpec,
  setTablesHiddenInSpec,
  toggleColumnInSpec,
  toggleTableCollapsedInSpec,
  updateJoinInSpec,
  VISUAL_SCHEMA_MAX_JOINS,
  VISUAL_SCHEMA_MAX_TABLES,
  VisualSchemaSpecSchema,
  withExtras,
} from "@/components/visual-schema/lib/spec-reducer";

export const QUERY_SCHEMA_MAX_TABLES = VISUAL_SCHEMA_MAX_TABLES;
export const QUERY_SCHEMA_AUTO_PLACE_THRESHOLD = 25;
const MAX_HISTORY = 50;

export function querySchemaStorageKey(
  namespaceSlug: string,
  scopeKey: string,
  userId?: string | null,
): string {
  const userPart = userId ? `:${userId}` : "";
  return `classifyre:query-schema:${namespaceSlug}${userPart}:${scopeKey}`;
}

/**
 * Security sanitization: prune any tables no longer in the caller's catalog
 * and any columns/filters/joins referencing columns no longer visible to the
 * caller (e.g. columns hidden or restricted by governance since last visit).
 */
export function sanitizeSpecAgainstCatalog(
  spec: VisualQuerySpec,
  catalog: QueryCatalog | null,
): VisualQuerySpec {
  if (!catalog) return spec;
  return sanitizeSpec(spec, catalog, { dropMissingTables: true });
}

export interface QuerySchemaState {
  catalog: QueryCatalog | null;
  spec: VisualQuerySpec;
  sql: string;
  diagnostics: VisualQuerySqlDiagnostic[];
  undoStack: VisualQuerySpec[];
  redoStack: VisualQuerySpec[];
  initialized: boolean;

  setCatalog: (catalog: QueryCatalog | null) => void;
  markInitialized: () => void;
  addTables: (
    tables: QueryCatalogTable[],
    positions?: Array<{ x: number; y: number }>,
  ) => VisualQueryTable[];
  removeTables: (tableIds: string[]) => void;
  moveTables: (updates: Record<string, { x: number; y: number }>) => void;
  resizeTable: (tableId: string, height: number) => void;
  setTableColor: (
    tableIds: string[],
    color: SchemaTableColor | undefined,
  ) => void;
  toggleTableCollapsed: (tableId: string) => void;
  setTablesCollapsed: (tableIds: string[], collapsed: boolean) => void;
  setTablesHidden: (tableIds: string[], hidden: boolean) => void;
  renameAlias: (tableId: string, alias: string) => boolean;
  toggleColumn: (tableId: string, column: string) => void;
  setTableColumns: (tableId: string, columns: string[]) => void;
  setTablesColumns: (updates: Record<string, string[]>) => void;
  addFilter: (tableId: string, filter: VisualQueryFilter) => void;
  removeFilter: (tableId: string, indexOrId: number | string) => void;
  addJoin: (
    left: VisualQueryJoinEndpoint,
    right: VisualQueryJoinEndpoint,
    options?: JoinPatch,
  ) => VisualQueryJoin | null;
  addJoins: (
    joins: Array<{
      left: VisualQueryJoinEndpoint;
      right: VisualQueryJoinEndpoint;
      options?: JoinPatch;
    }>,
  ) => VisualQueryJoin[];
  dismissLinks: (keys: string[]) => void;
  updateJoin: (joinId: string, patch: JoinPatch) => void;
  removeJoin: (joinId: string) => void;
  removeTableJoins: (tableIds: string[]) => void;
  applyLayout: (positions: Record<string, { x: number; y: number }>) => void;
  clearCanvas: () => void;
  importSpec: (nextSpec: VisualQuerySpec) => VisualQuerySpec | null;
  /** The canvas a query typed by hand stands for. */
  applySpec: (nextSpec: VisualQuerySpec, recordUndo?: boolean) => void;
  /** The SQL the canvas keeps but does not draw. */
  setExtras: (extras: VisualQueryExtras | undefined) => void;
  undo: () => void;
  redo: () => void;
}

function loadFromStorage(storageKey: string | null): VisualQuerySpec | null {
  if (!storageKey || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = VisualSchemaSpecSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function saveToStorage(storageKey: string | null, spec: VisualQuerySpec): void {
  if (!storageKey || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(spec));
  } catch {
    // Ignore storage quota failures
  }
}

export function createQuerySchemaStore(options: {
  storageKey?: string | null;
  initialCatalog?: QueryCatalog | null;
  /** A canvas kept on the server; it wins over the browser's own copy. */
  initialSpec?: VisualQuerySpec | null;
  maxTables?: number;
  /**
   * Drop tables and columns this person cannot see. A canvas several people
   * work on keeps them, or opening it would delete a colleague's tables.
   */
  prune?: boolean;
} = {}) {
  const storageKey = options.storageKey ?? null;
  const maxTables = options.maxTables ?? QUERY_SCHEMA_MAX_TABLES;
  const prune = (spec: VisualQuerySpec, catalog: QueryCatalog | null) =>
    options.prune === false ? spec : sanitizeSpecAgainstCatalog(spec, catalog);
  const restored = options.initialSpec ?? loadFromStorage(storageKey);
  const initialCatalog = options.initialCatalog ?? null;
  const startSpec = restored
    ? prune(restored, initialCatalog)
    : EMPTY_VISUAL_QUERY_SPEC;
  const initialGen = generateVisualQuerySql(
    startSpec,
    buildCatalogLookup(initialCatalog),
    { maxTables },
  );

  return createStore<QuerySchemaState>((set, get) => {
    const commitSpec = (nextSpec: VisualQuerySpec, recordUndo = true) => {
      const s = get();
      const gen = generateVisualQuerySql(nextSpec, buildCatalogLookup(s.catalog), {
        maxTables,
      });
      set({
        spec: nextSpec,
        sql: gen.sql,
        diagnostics: gen.diagnostics,
        undoStack: recordUndo
          ? [...s.undoStack.slice(-(MAX_HISTORY - 1)), s.spec]
          : s.undoStack,
        redoStack: recordUndo ? [] : s.redoStack,
      });
      saveToStorage(storageKey, nextSpec);
    };

    return {
      catalog: initialCatalog,
      spec: startSpec,
      sql: initialGen.sql,
      diagnostics: initialGen.diagnostics,
      undoStack: [],
      redoStack: [],
      initialized: restored !== null && startSpec.tables.length > 0,

      setCatalog: (catalog) => {
        const s = get();
        const sanitized = prune(s.spec, catalog);
        const gen = generateVisualQuerySql(sanitized, buildCatalogLookup(catalog), {
          maxTables,
        });
        set({
          catalog,
          spec: sanitized,
          sql: gen.sql,
          diagnostics: gen.diagnostics,
        });
        if (sanitized !== s.spec) {
          saveToStorage(storageKey, sanitized);
        }
      },

      markInitialized: () => set({ initialized: true }),

      addTables: (tables, positions) => {
        const res = addTablesToSpec(get().spec, tables, {
          maxTables,
          positions,
          colStepX: 320,
          colStepY: 280,
        });
        if (!res) return [];
        commitSpec(res.spec);
        return res.created;
      },

      removeTables: (tableIds) => {
        const next = removeTablesFromSpec(get().spec, tableIds);
        if (next) commitSpec(next);
      },

      moveTables: (updates) => {
        const next = moveTablesInSpec(get().spec, updates);
        if (next) commitSpec(next);
      },

      resizeTable: (tableId, height) => {
        commitSpec(resizeTableInSpec(get().spec, tableId, height));
      },

      setTableColor: (tableIds, color) => {
        const next = setTableColorInSpec(get().spec, tableIds, color);
        if (next) commitSpec(next);
      },

      toggleTableCollapsed: (tableId) => {
        commitSpec(toggleTableCollapsedInSpec(get().spec, tableId));
      },

      setTablesCollapsed: (tableIds, collapsed) => {
        const next = setTablesCollapsedInSpec(get().spec, tableIds, collapsed);
        if (next) commitSpec(next);
      },

      setTablesHidden: (tableIds, hidden) => {
        const next = setTablesHiddenInSpec(get().spec, tableIds, hidden);
        if (next) commitSpec(next);
      },

      renameAlias: (tableId, alias) => {
        const next = renameTableAliasInSpec(get().spec, tableId, alias);
        if (!next) return false;
        commitSpec(next);
        return true;
      },

      toggleColumn: (tableId, column) => {
        commitSpec(toggleColumnInSpec(get().spec, tableId, column));
      },

      setTableColumns: (tableId, columns) => {
        commitSpec(setTableColumnsInSpec(get().spec, tableId, columns));
      },

      setTablesColumns: (updates) => {
        const next = setTablesColumnsInSpec(get().spec, updates);
        if (next) commitSpec(next);
      },

      addFilter: (tableId, filter) => {
        commitSpec(addFilterInSpec(get().spec, tableId, filter));
      },

      removeFilter: (tableId, indexOrId) => {
        commitSpec(removeFilterInSpec(get().spec, tableId, indexOrId));
      },

      addJoin: (left, right, options) => {
        const created = get().addJoins([{ left, right, options }]);
        return created[0] ?? null;
      },

      addJoins: (batch) => {
        const res = addJoinsToSpec(get().spec, batch);
        if (!res) return [];
        commitSpec(res.spec);
        return res.created;
      },

      dismissLinks: (keys) => {
        const next = dismissLinksInSpec(get().spec, keys);
        if (next) commitSpec(next);
      },

      updateJoin: (joinId, patch) => {
        commitSpec(updateJoinInSpec(get().spec, joinId, patch));
      },

      removeJoin: (joinId) => {
        commitSpec(removeJoinFromSpec(get().spec, joinId));
      },

      removeTableJoins: (tableIds) => {
        const next = removeTableJoinsFromSpec(get().spec, tableIds);
        if (next) commitSpec(next);
      },

      applyLayout: (positions) => {
        get().moveTables(positions);
      },

      clearCanvas: () => {
        const s = get();
        if (s.spec.tables.length === 0 && s.spec.joins.length === 0) return;
        commitSpec({
          ...withExtras(s.spec, undefined),
          tables: [],
          joins: [],
          dismissedLinks: undefined,
        });
      },

      importSpec: (nextSpec) => {
        const s = get();
        const parsed = VisualSchemaSpecSchema.safeParse(nextSpec);
        if (!parsed.success) return null;
        const sanitized = sanitizeSpec(parsed.data, s.catalog, {
          dropMissingTables: true,
          maxTables,
          maxJoins: VISUAL_SCHEMA_MAX_JOINS,
        });
        commitSpec(sanitized);
        return sanitized;
      },

      applySpec: (nextSpec, recordUndo = true) => commitSpec(nextSpec, recordUndo),

      setExtras: (extras) => commitSpec(withExtras(get().spec, extras)),

      undo: () => {
        const s = get();
        if (s.undoStack.length === 0) return;
        const previous = s.undoStack[s.undoStack.length - 1]!;
        const gen = generateVisualQuerySql(previous, buildCatalogLookup(s.catalog), {
          maxTables,
        });
        set({
          spec: previous,
          sql: gen.sql,
          diagnostics: gen.diagnostics,
          undoStack: s.undoStack.slice(0, -1),
          redoStack: [...s.redoStack.slice(-(MAX_HISTORY - 1)), s.spec],
        });
        saveToStorage(storageKey, previous);
      },

      redo: () => {
        const s = get();
        if (s.redoStack.length === 0) return;
        const next = s.redoStack[s.redoStack.length - 1]!;
        const gen = generateVisualQuerySql(next, buildCatalogLookup(s.catalog), {
          maxTables,
        });
        set({
          spec: next,
          sql: gen.sql,
          diagnostics: gen.diagnostics,
          undoStack: [...s.undoStack.slice(-(MAX_HISTORY - 1)), s.spec],
          redoStack: s.redoStack.slice(0, -1),
        });
        saveToStorage(storageKey, next);
      },
    };
  });
}

export type QuerySchemaStoreApi = ReturnType<typeof createQuerySchemaStore>;
