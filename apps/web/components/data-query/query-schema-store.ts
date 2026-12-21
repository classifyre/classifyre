import { createStore } from "zustand/vanilla";
import {
  EMPTY_VISUAL_QUERY_SPEC,
  generateVisualQuerySql,
  visualQueryOutputs,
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
import {
  addResultColumns as addResultColumnsToSpec,
  calculateResultColumn as calculateInSpec,
  hasDeclaredColumns,
  linkResultColumn as linkInSpec,
  mergeDeclaredColumns as mergeDeclaredInSpec,
  moveResultColumn as moveColumnInSpec,
  moveResultNode as moveNodeInSpec,
  reconcileResult,
  removeResultColumn as removeColumnInSpec,
  setResultDistinct as setDistinctInSpec,
  setResultOrdering as setOrderingInSpec,
  unlinkResultColumn as unlinkInSpec,
  updateResultColumn as updateColumnInSpec,
  type DeclaredColumnInput,
  type ResultColumnPatch,
  type ResultEdit,
} from "@/components/visual-schema/lib/result-spec";
import type {
  ResultCalc,
  ResultOrdering,
} from "@/components/visual-schema/lib/result-calc";
import {
  applyResultLinks,
  planResultLinks,
  type LinkCatalog,
  type LinkTarget,
} from "@/components/visual-schema/lib/link-result";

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
  /** Rows of the result table with several candidates: which one? */
  resultChoices: Record<string, LinkTarget[]>;
  /** What the last automatic linking did, for the canvas to say. */
  resultNotice: { linked: number; total: number; at: number } | null;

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

  addResultColumns: (names: string[]) => ResultEditError | null;
  updateResultColumn: (
    name: string,
    patch: ResultColumnPatch,
  ) => ResultEditError | null;
  removeResultColumn: (name: string) => void;
  moveResultColumn: (name: string, toIndex: number) => void;
  linkResultColumn: (name: string, target: LinkTarget) => void;
  unlinkResultColumn: (name: string) => void;
  calculateResultColumn: (name: string, calc: ResultCalc) => void;
  setResultOrdering: (ordering: ResultOrdering) => void;
  setResultDistinct: (on: boolean) => void;
  moveResultNode: (x: number, y: number) => void;
  /** Link the rows nothing feeds yet; how many of them it could. */
  linkResultColumns: () => { linked: number; total: number };
  mergeDeclaredColumns: (
    columns: DeclaredColumnInput[],
    remove?: string[],
  ) => void;
}

export type ResultEditError = Extract<ResultEdit, { error: string }>["error"];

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
    const commitSpec = (rawSpec: VisualQuerySpec, recordUndo = true) => {
      const s = get();
      const nextSpec = reconcileResult(rawSpec);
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
        resultChoices: pruneChoices(s.resultChoices, nextSpec),
      });
      saveToStorage(storageKey, nextSpec);
    };

    /** Link what can be linked; remember the rest as choices. */
    const planLinks = (spec: VisualQuerySpec) => {
      const plan = planResultLinks(spec, get().catalog as LinkCatalog | null);
      const total = plan.linked.length + plan.choices.length + plan.unmatched.length;
      return {
        spec: applyResultLinks(spec, plan.linked),
        choices: Object.fromEntries(plan.choices.map((c) => [c.name, c.options])),
        report: { linked: plan.linked.length, total },
      };
    };

    const edited = (edit: ResultEdit): ResultEditError | null => {
      if ("error" in edit) return edit.error;
      commitSpec(edit.spec);
      return null;
    };

    return {
      catalog: initialCatalog,
      spec: startSpec,
      sql: initialGen.sql,
      diagnostics: initialGen.diagnostics,
      undoStack: [],
      redoStack: [],
      initialized: restored !== null && startSpec.tables.length > 0,
      resultChoices: {},
      resultNotice: null,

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
        const before = get().spec;
        const res = addTablesToSpec(before, tables, {
          maxTables,
          positions,
          colStepX: 320,
          colStepY: 280,
        });
        if (!res) return [];
        if (!hasDeclaredColumns(before)) {
          commitSpec(res.spec);
          return res.created;
        }
        // The result says what it needs: new tables only feed it.
        const created = new Set(res.created.map((t) => t.id));
        const bare = {
          ...res.spec,
          tables: res.spec.tables.map((t) =>
            created.has(t.id) ? { ...t, keep: [] } : t,
          ),
        };
        const { spec, choices, report } = planLinks(bare);
        commitSpec(spec);
        set({
          resultChoices: { ...get().resultChoices, ...choices },
          resultNotice: { ...report, at: Date.now() },
        });
        return res.created.map(
          (t) => get().spec.tables.find((own) => own.id === t.id) ?? t,
        );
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

      addResultColumns: (names) =>
        edited(addResultColumnsToSpec(get().spec, names)),

      updateResultColumn: (name, patch) =>
        edited(updateColumnInSpec(get().spec, name, patch)),

      removeResultColumn: (name) =>
        commitSpec(removeColumnInSpec(get().spec, name)),

      moveResultColumn: (name, toIndex) =>
        commitSpec(moveColumnInSpec(get().spec, name, toIndex)),

      linkResultColumn: (name, target) => {
        commitSpec(linkInSpec(get().spec, name, target));
        const { [name]: _done, ...rest } = get().resultChoices;
        set({ resultChoices: rest });
      },

      unlinkResultColumn: (name) =>
        commitSpec(unlinkInSpec(get().spec, name)),

      calculateResultColumn: (name, calc) => {
        commitSpec(calculateInSpec(get().spec, name, calc));
        const { [name]: _done, ...rest } = get().resultChoices;
        set({ resultChoices: rest });
      },

      setResultOrdering: (ordering) =>
        commitSpec(setOrderingInSpec(get().spec, ordering)),

      setResultDistinct: (on) =>
        commitSpec(setDistinctInSpec(get().spec, on)),

      moveResultNode: (x, y) => commitSpec(moveNodeInSpec(get().spec, x, y)),

      linkResultColumns: () => {
        const { spec, choices, report } = planLinks(get().spec);
        if (report.linked > 0) commitSpec(spec);
        set({ resultChoices: choices, resultNotice: { ...report, at: Date.now() } });
        return report;
      },

      mergeDeclaredColumns: (columns, remove) =>
        commitSpec(mergeDeclaredInSpec(get().spec, columns, remove)),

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

/**
 * Choices only for rows that still need a source, among tables still on the
 * canvas: a row something feeds now, or a table that left, takes its choice
 * with it.
 */
function pruneChoices(
  choices: Record<string, LinkTarget[]>,
  spec: VisualQuerySpec,
): Record<string, LinkTarget[]> {
  const names = Object.keys(choices);
  if (names.length === 0) return choices;
  const rows = new Set(
    (spec.result?.columns ?? []).map((c) => c.name.toLowerCase()),
  );
  const fed = new Set(visualQueryOutputs(spec).map((o) => o.name.toLowerCase()));
  const tables = new Set(spec.tables.map((t) => t.id));
  const next: Record<string, LinkTarget[]> = {};
  for (const name of names) {
    const key = name.toLowerCase();
    if (!rows.has(key) || fed.has(key)) continue;
    const targets = choices[name]!.filter((t) => tables.has(t.tableId));
    if (targets.length) next[name] = targets;
  }
  const same =
    Object.keys(next).length === names.length &&
    names.every((n) => next[n]?.length === choices[n]!.length);
  return same ? choices : next;
}

export type QuerySchemaStoreApi = ReturnType<typeof createQuerySchemaStore>;
