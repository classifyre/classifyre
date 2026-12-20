import { randomUuid } from "@/lib/random-uuid";
import { z } from "zod";
import {
  VISUAL_QUERY_MAX_GROUPS,
  VISUAL_QUERY_MAX_JOINS,
  VISUAL_QUERY_MAX_TABLES,
  VisualQueryDismissedLinksSchema,
  VisualQueryExtrasSchema,
  VisualQueryResultSchema,
  VisualQueryGroupSchema,
  VisualQueryJoinSchema,
  VisualQueryTableSchema,
  suggestTableAlias,
  type VisualQueryExtras,
  type VisualQueryFilter,
  type VisualQueryJoin,
  type VisualQueryJoinEndpoint,
  type VisualQuerySpec,
  type VisualQueryTable,
  type VisualQueryTableMeta,
  type SchemaTableColor,
} from "@workspace/schemas/visual-query";
import { snapSchemaCoord, type JoinPatch } from "../types";
import { linkKeyTables } from "./link-key";
import { mentionsAlias, renameAliasIn } from "./sql-tokens";

export const VISUAL_SCHEMA_MAX_TABLES = 40;
export const VISUAL_SCHEMA_MAX_JOINS = 160;

const PLAIN_IDENT = /^[a-z_][a-z0-9_]*$/;

export interface CatalogTableLike {
  assetId: string;
  sqlName: string;
  columns: ReadonlyArray<{ name: string; type?: string | null }>;
}

export interface CatalogLike {
  sources?: ReadonlyArray<{ tables: ReadonlyArray<CatalogTableLike> }>;
}

export function createVisualSchemaSpecSchema(
  maxTables = VISUAL_SCHEMA_MAX_TABLES,
  maxJoins = VISUAL_SCHEMA_MAX_JOINS,
) {
  return z.object({
    tables: z
      .array(VisualQueryTableSchema)
      .max(Math.max(VISUAL_QUERY_MAX_TABLES + 4, maxTables))
      .default([]),
    joins: z
      .array(VisualQueryJoinSchema)
      .max(Math.max(VISUAL_QUERY_MAX_JOINS, maxJoins))
      .default([]),
    groups: z
      .array(VisualQueryGroupSchema)
      .max(VISUAL_QUERY_MAX_GROUPS)
      .default([]),
    dismissedLinks: VisualQueryDismissedLinksSchema,
    extras: VisualQueryExtrasSchema.optional(),
    result: VisualQueryResultSchema.optional(),
  });
}

export const VisualSchemaSpecSchema = createVisualSchemaSpecSchema();

export function makeSpecId(prefix: string): string {
  return `${prefix}_${randomUuid().slice(0, 8)}`;
}

export function buildCatalogLookup(
  catalog: CatalogLike | null,
): Map<string, VisualQueryTableMeta> | undefined {
  if (!catalog) return undefined;
  const map = new Map<string, VisualQueryTableMeta>();
  for (const src of catalog.sources ?? []) {
    for (const tbl of src.tables) {
      map.set(tbl.assetId, {
        sqlName: tbl.sqlName,
        exists: true,
        columns: tbl.columns.map((c) => ({ name: c.name, type: c.type ?? "" })),
      });
    }
  }
  return map;
}

export function addTablesToSpec(
  spec: VisualQuerySpec,
  tables: ReadonlyArray<CatalogTableLike>,
  options: {
    maxTables: number;
    positions?: ReadonlyArray<{ x: number; y: number }>;
    colStepX?: number;
    colStepY?: number;
  },
): { spec: VisualQuerySpec; created: VisualQueryTable[] } | null {
  const remaining = Math.max(0, options.maxTables - spec.tables.length);
  if (remaining === 0 || tables.length === 0) return null;

  const stepX = options.colStepX ?? 300;
  const stepY = options.colStepY ?? 260;
  const batch = tables.slice(0, remaining);
  const taken = new Set(spec.tables.map((t) => t.alias.toLowerCase()));
  const nextTables = [...spec.tables];
  const created: VisualQueryTable[] = [];
  // Cards already on the canvas, the result table included once it was moved.
  const occupied: { x: number; y: number }[] = [
    ...spec.tables,
    ...(spec.result?.x !== undefined && spec.result?.y !== undefined
      ? [{ x: spec.result.x, y: spec.result.y }]
      : []),
  ];
  const freeSlot = (): { x: number; y: number } => {
    for (let slot = 0; ; slot++) {
      const x = 60 + (slot % 3) * stepX;
      const y = 60 + Math.floor(slot / 3) * stepY;
      const clear = occupied.every(
        (card) => Math.abs(card.x - x) >= stepX || Math.abs(card.y - y) >= stepY,
      );
      if (clear) return { x, y };
    }
  };

  batch.forEach((tbl, idx) => {
    const alias = suggestTableAlias(tbl.sqlName, taken);
    taken.add(alias.toLowerCase());
    const pos = options.positions?.[idx] ?? freeSlot();
    occupied.push(pos);
    const entry: VisualQueryTable = {
      id: makeSpecId("tbl"),
      assetId: tbl.assetId,
      sqlName: tbl.sqlName,
      alias,
      x: snapSchemaCoord(pos.x),
      y: snapSchemaCoord(pos.y),
      keep: tbl.columns.slice(0, 8).map((c) => c.name),
      filters: [],
    };
    nextTables.push(entry);
    created.push(entry);
  });

  return {
    spec: { ...spec, tables: nextTables },
    created,
  };
}

/** Without what is empty, so that a canvas without extras has none. */
export function withExtras(
  spec: VisualQuerySpec,
  extras: VisualQueryExtras | undefined,
): VisualQuerySpec {
  const { extras: _, ...rest } = spec;
  const kept: VisualQueryExtras = {
    ...(extras?.distinct ? { distinct: true } : {}),
    ...(extras?.select?.length ? { select: extras.select } : {}),
    ...(extras?.where?.length ? { where: extras.where } : {}),
    ...(extras?.groupByKept ? { groupByKept: true } : {}),
    ...(extras?.tail ? { tail: extras.tail } : {}),
  };
  return Object.keys(kept).length ? { ...rest, extras: kept } : rest;
}

/** The kept SQL that does not read from these tables. */
function extrasWithout(
  extras: VisualQueryExtras | undefined,
  aliases: readonly string[],
): VisualQueryExtras | undefined {
  if (!extras) return undefined;
  const stays = (text: string) => !aliases.some((alias) => mentionsAlias(text, alias));
  return {
    ...extras,
    select: extras.select?.filter(stays),
    where: extras.where?.filter(stays),
    tail: extras.tail && stays(extras.tail) ? extras.tail : undefined,
  };
}

export function removeTablesFromSpec(
  spec: VisualQuerySpec,
  tableIds: readonly string[],
): VisualQuerySpec | null {
  const ids = new Set(tableIds);
  if (ids.size === 0) return null;
  const left = withExtras(
    spec,
    extrasWithout(
      spec.extras,
      spec.tables.filter((t) => ids.has(t.id)).map((t) => t.alias),
    ),
  );
  return {
    ...left,
    tables: spec.tables.filter((t) => !ids.has(t.id)),
    joins: spec.joins.filter(
      (j) => !ids.has(j.left.tableId) && !ids.has(j.right.tableId),
    ),
    ...(spec.dismissedLinks
      ? {
          dismissedLinks: spec.dismissedLinks.filter(
            (key) => !linkKeyTables(key).some((id) => ids.has(id)),
          ),
        }
      : {}),
  };
}

/** Links that were suggested and turned down: they are not asked about again. */
export function dismissLinksInSpec(
  spec: VisualQuerySpec,
  keys: readonly string[],
): VisualQuerySpec | null {
  const known = new Set(spec.dismissedLinks);
  const added = keys.filter((key) => !known.has(key));
  if (added.length === 0) return null;
  return { ...spec, dismissedLinks: [...known, ...added] };
}

export function moveTablesInSpec(
  spec: VisualQuerySpec,
  updates: Record<string, { x: number; y: number }>,
): VisualQuerySpec | null {
  let changed = false;
  const nextTables = spec.tables.map((t) => {
    const u = updates[t.id];
    if (!u) return t;
    const sx = snapSchemaCoord(u.x);
    const sy = snapSchemaCoord(u.y);
    if (t.x === sx && t.y === sy) return t;
    changed = true;
    return { ...t, x: sx, y: sy };
  });
  if (!changed) return null;
  return { ...spec, tables: nextTables };
}

export function resizeTableInSpec(
  spec: VisualQuerySpec,
  tableId: string,
  height: number,
): VisualQuerySpec {
  const clamped = Math.max(120, Math.min(960, Math.round(height)));
  return {
    ...spec,
    tables: spec.tables.map((t) =>
      t.id === tableId ? { ...t, height: clamped } : t,
    ),
  };
}

export function setTableColorInSpec(
  spec: VisualQuerySpec,
  tableIds: readonly string[],
  color: SchemaTableColor | undefined,
): VisualQuerySpec | null {
  const ids = new Set(tableIds);
  if (ids.size === 0) return null;
  return {
    ...spec,
    tables: spec.tables.map((t) => {
      if (!ids.has(t.id)) return t;
      const next = { ...t };
      if (color) next.color = color;
      else delete next.color;
      return next;
    }),
  };
}

export function toggleTableCollapsedInSpec(
  spec: VisualQuerySpec,
  tableId: string,
): VisualQuerySpec {
  return {
    ...spec,
    tables: spec.tables.map((t) =>
      t.id === tableId ? { ...t, collapsed: !t.collapsed } : t,
    ),
  };
}

export function setTablesCollapsedInSpec(
  spec: VisualQuerySpec,
  tableIds: readonly string[],
  collapsed: boolean,
): VisualQuerySpec | null {
  const ids = new Set(tableIds);
  if (ids.size === 0) return null;
  return {
    ...spec,
    tables: spec.tables.map((t) =>
      ids.has(t.id) ? { ...t, collapsed } : t,
    ),
  };
}

export function setTablesHiddenInSpec(
  spec: VisualQuerySpec,
  tableIds: readonly string[],
  hidden: boolean,
): VisualQuerySpec | null {
  const ids = new Set(tableIds);
  if (ids.size === 0) return null;
  return {
    ...spec,
    tables: spec.tables.map((t) => (ids.has(t.id) ? { ...t, hidden } : t)),
  };
}

export function renameTableAliasInSpec(
  spec: VisualQuerySpec,
  tableId: string,
  alias: string,
): VisualQuerySpec | null {
  const clean = alias.trim().toLowerCase();
  if (!PLAIN_IDENT.test(clean)) return null;
  const clash = spec.tables.some(
    (t) => t.id !== tableId && t.alias.toLowerCase() === clean,
  );
  if (clash) return null;
  const before = spec.tables.find((t) => t.id === tableId)?.alias;
  const { extras } = spec;
  const renamed = (text: string) =>
    before ? renameAliasIn(text, before, clean) : text;
  return {
    ...withExtras(
      spec,
      extras && {
        ...extras,
        select: extras.select?.map(renamed),
        where: extras.where?.map(renamed),
        tail: extras.tail ? renamed(extras.tail) : undefined,
      },
    ),
    tables: spec.tables.map((t) =>
      t.id === tableId ? { ...t, alias: clean } : t,
    ),
  };
}

export function toggleColumnInSpec(
  spec: VisualQuerySpec,
  tableId: string,
  column: string,
): VisualQuerySpec {
  return {
    ...spec,
    tables: spec.tables.map((t) => {
      if (t.id !== tableId) return t;
      const has = t.keep.includes(column);
      return {
        ...t,
        keep: has ? t.keep.filter((c) => c !== column) : [...t.keep, column],
      };
    }),
  };
}

export function setTableColumnsInSpec(
  spec: VisualQuerySpec,
  tableId: string,
  columns: readonly string[],
): VisualQuerySpec {
  return {
    ...spec,
    tables: spec.tables.map((t) =>
      t.id === tableId ? { ...t, keep: [...columns] } : t,
    ),
  };
}

export function setTablesColumnsInSpec(
  spec: VisualQuerySpec,
  updates: Record<string, readonly string[]>,
): VisualQuerySpec | null {
  const keys = Object.keys(updates);
  if (keys.length === 0) return null;
  return {
    ...spec,
    tables: spec.tables.map((t) => {
      const next = updates[t.id];
      return next ? { ...t, keep: [...next] } : t;
    }),
  };
}

export function addFilterInSpec(
  spec: VisualQuerySpec,
  tableId: string,
  filter: VisualQueryFilter,
): VisualQuerySpec {
  const withId: VisualQueryFilter = {
    ...filter,
    id: filter.id ?? makeSpecId("flt"),
  };
  return {
    ...spec,
    tables: spec.tables.map((t) =>
      t.id === tableId ? { ...t, filters: [...t.filters, withId] } : t,
    ),
  };
}

export function removeFilterInSpec(
  spec: VisualQuerySpec,
  tableId: string,
  indexOrId: number | string,
): VisualQuerySpec {
  return {
    ...spec,
    tables: spec.tables.map((t) => {
      if (t.id !== tableId) return t;
      const filters =
        typeof indexOrId === "number"
          ? t.filters.filter((_, i) => i !== indexOrId)
          : t.filters.filter((f) => f.id !== indexOrId);
      return { ...t, filters };
    }),
  };
}

export function addJoinsToSpec(
  spec: VisualQuerySpec,
  batch: ReadonlyArray<{
    left: VisualQueryJoinEndpoint;
    right: VisualQueryJoinEndpoint;
    options?: JoinPatch;
  }>,
): { spec: VisualQuerySpec; created: VisualQueryJoin[] } | null {
  const nextJoins = [...spec.joins];
  const created: VisualQueryJoin[] = [];

  for (const item of batch) {
    if (item.left.tableId === item.right.tableId) continue;
    const duplicate = nextJoins.some(
      (j) =>
        (j.left.tableId === item.left.tableId &&
          j.left.column === item.left.column &&
          j.right.tableId === item.right.tableId &&
          j.right.column === item.right.column) ||
        (j.left.tableId === item.right.tableId &&
          j.left.column === item.right.column &&
          j.right.tableId === item.left.tableId &&
          j.right.column === item.left.column),
    );
    if (duplicate) continue;
    const join: VisualQueryJoin = {
      id: makeSpecId("jn"),
      left: item.left,
      right: item.right,
      type: item.options?.type ?? "INNER",
      ...(item.options?.cardinality
        ? { cardinality: item.options.cardinality }
        : {}),
      ...(item.options?.origin ? { origin: item.options.origin } : {}),
      ...(item.options?.constraintName
        ? { constraintName: item.options.constraintName }
        : {}),
    };
    nextJoins.push(join);
    created.push(join);
  }

  if (created.length === 0) return null;
  return {
    spec: { ...spec, joins: nextJoins },
    created,
  };
}

export function updateJoinInSpec(
  spec: VisualQuerySpec,
  joinId: string,
  patch: JoinPatch,
): VisualQuerySpec {
  return {
    ...spec,
    joins: spec.joins.map((j) => {
      if (j.id !== joinId) return j;
      const next: VisualQueryJoin = { ...j, ...patch };
      if ("cardinality" in patch && patch.cardinality === undefined) {
        delete next.cardinality;
      }
      return next;
    }),
  };
}

export function removeJoinFromSpec(
  spec: VisualQuerySpec,
  joinId: string,
): VisualQuerySpec {
  return {
    ...spec,
    joins: spec.joins.filter((j) => j.id !== joinId),
  };
}

export function removeTableJoinsFromSpec(
  spec: VisualQuerySpec,
  tableIds: readonly string[],
): VisualQuerySpec | null {
  const ids = new Set(tableIds);
  const nextJoins = spec.joins.filter(
    (j) => !ids.has(j.left.tableId) && !ids.has(j.right.tableId),
  );
  if (nextJoins.length === spec.joins.length) return null;
  return { ...spec, joins: nextJoins };
}

/**
 * Security sanitization: strip columns, filters, and joins referencing columns
 * not visible in the caller's governance-filtered catalog, and optionally prune
 * missing tables or cap counts.
 */
export function sanitizeSpecAgainstCatalog(
  spec: VisualQuerySpec,
  catalog: CatalogLike | null,
  options?: {
    dropMissingTables?: boolean;
    maxTables?: number;
    maxJoins?: number;
  },
): VisualQuerySpec {
  const dropMissing = options?.dropMissingTables ?? true;
  const cappedTables =
    options?.maxTables !== undefined
      ? spec.tables.slice(0, options.maxTables)
      : spec.tables;

  const tablesByAsset = new Map<string, CatalogTableLike>();
  if (catalog) {
    for (const src of catalog.sources ?? []) {
      for (const tbl of src.tables) tablesByAsset.set(tbl.assetId, tbl);
    }
  }

  const keptTables: VisualQueryTable[] = [];
  const validColsByTableId = new Map<string, Set<string>>();
  const keptTableIds = new Set<string>();

  for (const tbl of cappedTables) {
    const cat = catalog ? tablesByAsset.get(tbl.assetId) : undefined;
    if (catalog && !cat && dropMissing) continue;

    keptTableIds.add(tbl.id);
    if (!cat) {
      keptTables.push(tbl);
      continue;
    }

    const validCols = new Set(cat.columns.map((c) => c.name.toLowerCase()));
    validColsByTableId.set(tbl.id, validCols);
    keptTables.push({
      ...tbl,
      sqlName: cat.sqlName,
      keep: tbl.keep.filter((c) => validCols.has(c.toLowerCase())),
      filters: tbl.filters.filter((f) => validCols.has(f.column.toLowerCase())),
    });
  }

  let keptJoins = spec.joins.filter((j) => {
    if (!keptTableIds.has(j.left.tableId) || !keptTableIds.has(j.right.tableId)) {
      return false;
    }
    const leftCols = validColsByTableId.get(j.left.tableId);
    const rightCols = validColsByTableId.get(j.right.tableId);
    if (leftCols && !leftCols.has(j.left.column.toLowerCase())) return false;
    if (rightCols && !rightCols.has(j.right.column.toLowerCase())) return false;
    return true;
  });

  if (options?.maxJoins !== undefined) {
    keptJoins = keptJoins.slice(0, options.maxJoins);
  }

  const extras = withExtras(
    spec,
    extrasWithout(
      spec.extras,
      spec.tables.filter((t) => !keptTableIds.has(t.id)).map((t) => t.alias),
    ),
  ).extras;

  return {
    tables: keptTables,
    joins: keptJoins,
    groups: spec.groups ?? [],
    ...(extras ? { extras } : {}),
    ...(spec.result ? { result: spec.result } : {}),
    ...(spec.dismissedLinks
      ? {
          dismissedLinks: spec.dismissedLinks.filter((key) =>
            linkKeyTables(key).every((id) => keptTableIds.has(id)),
          ),
        }
      : {}),
  };
}
