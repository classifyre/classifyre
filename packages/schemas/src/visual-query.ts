import { z } from "zod";

// ─────────────────────────────────────────────────────────────────────────────
// Visual query: the canvas spec (tables, joins, filters) behind the SQL
// workbench and the Data Product builder, and its deterministic SQL generator.
//
// Self-contained single file with no extension-less relative imports: the API
// loads this file directly under Node type-stripping at runtime.
// ─────────────────────────────────────────────────────────────────────────────

export const VISUAL_QUERY_MAX_TABLES = 12;
export const VISUAL_QUERY_MAX_SOURCES = 8;
export const VISUAL_QUERY_MAX_JOINS = 48;
export const VISUAL_QUERY_MAX_FILTERS_PER_TABLE = 32;
export const VISUAL_QUERY_MAX_GROUPS = 24;

export const SCHEMA_TABLE_COLORS = [
  "gray",
  "green",
  "amber",
  "blue",
  "violet",
  "pink",
  "yellow",
  "red",
] as const;
export type SchemaTableColor = (typeof SCHEMA_TABLE_COLORS)[number];

export const VISUAL_QUERY_JOIN_TYPES = [
  "INNER",
  "LEFT",
  "RIGHT",
  "FULL",
] as const;
export type VisualQueryJoinType = (typeof VISUAL_QUERY_JOIN_TYPES)[number];

export const VISUAL_QUERY_CARDINALITIES = ["1-1", "1-N", "N-1", "N-N"] as const;
export type VisualQueryCardinality =
  (typeof VISUAL_QUERY_CARDINALITIES)[number];

export const VISUAL_QUERY_JOIN_ORIGINS = ["manual", "fk", "inferred"] as const;
export type VisualQueryJoinOrigin = (typeof VISUAL_QUERY_JOIN_ORIGINS)[number];

export const VISUAL_QUERY_FILTER_OPS = [
  "=",
  "!=",
  "<",
  "<=",
  ">",
  ">=",
  "LIKE",
  "ILIKE",
  "IN",
  "NOT IN",
  "IS NULL",
  "IS NOT NULL",
] as const;
export type VisualQueryFilterOp = (typeof VISUAL_QUERY_FILTER_OPS)[number];

const ScalarFilterValueSchema = z.union([
  z.string().max(1000),
  z.number().finite(),
  z.boolean(),
]);

export const VisualQueryFilterSchema = z.strictObject({
  id: z.string().min(1).max(64).optional(),
  column: z.string().min(1).max(255),
  op: z.enum(VISUAL_QUERY_FILTER_OPS),
  value: ScalarFilterValueSchema.nullable().optional(),
  values: z.array(ScalarFilterValueSchema).max(100).optional(),
});
export type VisualQueryFilter = z.infer<typeof VisualQueryFilterSchema>;

export const VisualQueryTableSchema = z.strictObject({
  id: z.string().min(1).max(64),
  assetId: z.string().min(1).max(128),
  sqlName: z.string().min(1).max(255),
  alias: z.string().min(1).max(64),
  x: z.number().finite(),
  y: z.number().finite(),
  keep: z.array(z.string().min(1).max(255)).max(500),
  filters: z
    .array(VisualQueryFilterSchema)
    .max(VISUAL_QUERY_MAX_FILTERS_PER_TABLE)
    .default([]),
  color: z.enum(SCHEMA_TABLE_COLORS).optional(),
  height: z.number().finite().min(120).max(960).optional(),
  collapsed: z.boolean().optional(),
  hidden: z.boolean().optional(),
  /** Output names of kept columns that are not called what the column is. */
  names: z
    .record(z.string().min(1).max(255), z.string().min(1).max(255))
    .optional(),
});
export type VisualQueryTable = z.infer<typeof VisualQueryTableSchema>;

export const VisualQueryJoinEndpointSchema = z.strictObject({
  tableId: z.string().min(1).max(64),
  column: z.string().min(1).max(255),
});
export type VisualQueryJoinEndpoint = z.infer<
  typeof VisualQueryJoinEndpointSchema
>;

export const VisualQueryJoinSchema = z.strictObject({
  id: z.string().min(1).max(64),
  left: VisualQueryJoinEndpointSchema,
  right: VisualQueryJoinEndpointSchema,
  type: z.enum(VISUAL_QUERY_JOIN_TYPES).default("INNER"),
  cardinality: z.enum(VISUAL_QUERY_CARDINALITIES).optional(),
  constraintName: z.string().min(1).max(255).optional(),
  origin: z.enum(VISUAL_QUERY_JOIN_ORIGINS).optional(),
});
export type VisualQueryJoin = z.infer<typeof VisualQueryJoinSchema>;

export const VisualQueryGroupSchema = z.strictObject({
  id: z.string().min(1).max(64),
  label: z.string().max(120),
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().finite().min(80).max(4000),
  h: z.number().finite().min(60).max(4000),
  color: z.enum(SCHEMA_TABLE_COLORS).optional(),
});
export type VisualQueryGroup = z.infer<typeof VisualQueryGroupSchema>;

/**
 * Links that were suggested between two columns and turned down, as keys
 * (`<table id>:<column><-><table id>:<column>`): not asked about again. They
 * never reach the SQL.
 */
export const VisualQueryDismissedLinksSchema = z
  .array(z.string().min(1).max(700))
  .max(400)
  .optional();

/**
 * What a query says beyond tables, links, kept columns and filters: SQL the
 * canvas does not draw but keeps. Every piece names tables by their alias.
 */
export const VisualQueryExtrasSchema = z.strictObject({
  distinct: z.boolean().optional(),
  /** Computed columns, each with its output name: `sum(o.total) AS revenue`. */
  select: z.array(z.string().min(1).max(4000)).max(200).optional(),
  /** Conditions every row must meet, besides the filters. */
  where: z.array(z.string().min(1).max(4000)).max(100).optional(),
  /** Group by every kept column, whichever they are. */
  groupByKept: z.boolean().optional(),
  /** Everything after that: `HAVING … ORDER BY … LIMIT …`. */
  tail: z.string().min(1).max(8000).optional(),
});
export type VisualQueryExtras = z.infer<typeof VisualQueryExtrasSchema>;

/** What a result column is expected to hold. */
export const VISUAL_QUERY_RESULT_TYPES = [
  "any",
  "text",
  "integer",
  "decimal",
  "date",
  "timestamp",
  "boolean",
] as const;
export type VisualQueryResultType = (typeof VISUAL_QUERY_RESULT_TYPES)[number];
export const VISUAL_QUERY_MAX_RESULT_COLUMNS = 200;

/**
 * One column of what the query returns, as people describe it. It is linked
 * to the query's output by name; `declared` columns were written about (or
 * asked for) and stay when nothing feeds them, the others exist only because
 * a column is picked.
 */
export const VisualQueryResultColumnSchema = z.strictObject({
  name: z.string().min(1).max(255),
  declared: z.boolean().optional(),
  description: z.string().max(2000).optional(),
  type: z.enum(VISUAL_QUERY_RESULT_TYPES).optional(),
  examples: z.array(z.string().min(1).max(200)).max(5).optional(),
  term: z
    .strictObject({
      id: z.string().min(1).max(64),
      key: z.string().min(1).max(255),
      term: z.string().min(1).max(255),
    })
    .optional(),
});
export type VisualQueryResultColumn = z.infer<
  typeof VisualQueryResultColumnSchema
>;

/** The result table: its place on the canvas and its columns, in output order. */
export const VisualQueryResultSchema = z.strictObject({
  x: z.number().finite().optional(),
  y: z.number().finite().optional(),
  columns: z
    .array(VisualQueryResultColumnSchema)
    .max(VISUAL_QUERY_MAX_RESULT_COLUMNS)
    .default([]),
});
export type VisualQueryResult = z.infer<typeof VisualQueryResultSchema>;

/** A declared column as a Data Product checks it: the port's contract. */
export interface VisualQueryContractColumn {
  name: string;
  type?: VisualQueryResultType;
  description?: string;
  termId?: string;
}

/** The columns someone asked for, in the result table's order. */
export function declaredResultColumns(
  spec:
    | { result?: { columns: readonly VisualQueryResultColumn[] } }
    | null
    | undefined,
): VisualQueryContractColumn[] {
  return (spec?.result?.columns ?? [])
    .filter((column) => column.declared)
    .map((column) => ({
      name: column.name,
      ...(column.type ? { type: column.type } : {}),
      ...(column.description?.trim()
        ? { description: column.description.trim() }
        : {}),
      ...(column.term?.id ? { termId: column.term.id } : {}),
    }));
}

/** Keys it does not know (comment pins of older exports) are dropped. */
export const VisualQuerySpecSchema = z.object({
  tables: z
    .array(VisualQueryTableSchema)
    .max(VISUAL_QUERY_MAX_TABLES + 4)
    .default([]),
  joins: z.array(VisualQueryJoinSchema).max(VISUAL_QUERY_MAX_JOINS).default([]),
  groups: z
    .array(VisualQueryGroupSchema)
    .max(VISUAL_QUERY_MAX_GROUPS)
    .default([]),
  dismissedLinks: VisualQueryDismissedLinksSchema,
  extras: VisualQueryExtrasSchema.optional(),
  result: VisualQueryResultSchema.optional(),
});
export type VisualQuerySpec = z.infer<typeof VisualQuerySpecSchema>;

export const EMPTY_VISUAL_QUERY_SPEC: VisualQuerySpec = {
  tables: [],
  joins: [],
  groups: [],
};

// ─────────────────────────────────────────────────────────────────────────────
// SQL generation
// ─────────────────────────────────────────────────────────────────────────────

export type VisualQuerySqlDiagnosticCode =
  | "no_tables"
  | "no_columns"
  | "too_many_tables"
  | "too_many_sources"
  | "table_missing"
  | "invalid_table_name"
  | "invalid_alias"
  | "duplicate_alias"
  | "invalid_join"
  | "disconnected_table"
  | "unknown_column"
  | "invalid_filter_value"
  | "unlinked_result_column";

export interface VisualQuerySqlDiagnostic {
  level: "error" | "warning";
  code: VisualQuerySqlDiagnosticCode;
  message: string;
  tableId?: string;
  joinId?: string;
  column?: string;
}

export interface VisualQueryTableColumnMeta {
  name: string;
  type?: string | null;
}

export interface VisualQueryTableMeta {
  sqlName?: string;
  exists?: boolean;
  columns?: readonly VisualQueryTableColumnMeta[];
}

export type VisualQueryTableLookup =
  | ReadonlyMap<string, VisualQueryTableMeta>
  | Readonly<Record<string, VisualQueryTableMeta | undefined>>
  | ((assetId: string) => VisualQueryTableMeta | null | undefined);

export interface GenerateVisualQuerySqlResult {
  sql: string;
  diagnostics: VisualQuerySqlDiagnostic[];
}

const PLAIN_IDENT = /^[a-z_][a-z0-9_]*$/;
const THREE_PART_TABLE =
  /^[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/;
const NUMERIC_LITERAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/** Common SQL/DuckDB reserved words that must be double-quoted as column or alias identifiers. */
const SQL_RESERVED_WORDS = new Set([
  "all",
  "alter",
  "analyze",
  "and",
  "any",
  "array",
  "as",
  "asc",
  "asymmetric",
  "both",
  "by",
  "case",
  "cast",
  "check",
  "collate",
  "column",
  "constraint",
  "create",
  "cross",
  "current_catalog",
  "current_date",
  "current_role",
  "current_time",
  "current_timestamp",
  "current_user",
  "default",
  "deferrable",
  "desc",
  "distinct",
  "do",
  "else",
  "end",
  "except",
  "false",
  "fetch",
  "for",
  "foreign",
  "from",
  "full",
  "grant",
  "group",
  "having",
  "in",
  "initially",
  "inner",
  "intersect",
  "into",
  "is",
  "join",
  "lateral",
  "leading",
  "left",
  "like",
  "limit",
  "localtime",
  "localtimestamp",
  "natural",
  "not",
  "null",
  "offset",
  "on",
  "only",
  "or",
  "order",
  "outer",
  "over",
  "placing",
  "primary",
  "references",
  "returning",
  "right",
  "select",
  "session_user",
  "similar",
  "some",
  "symmetric",
  "table",
  "then",
  "to",
  "trailing",
  "true",
  "union",
  "unique",
  "user",
  "using",
  "values",
  "variadic",
  "when",
  "where",
  "window",
  "with",
]);

/** Words that cannot be a table alias or a bare column name. */
export function isReservedSqlWord(word: string): boolean {
  return SQL_RESERVED_WORDS.has(word.toLowerCase());
}

/** The name a kept column goes by in the result, when it is not its own. */
export function outputNameOf(
  table: VisualQueryTable,
  column: string,
): string | undefined {
  if (!table.names) return undefined;
  const key = column.toLowerCase();
  const name = Object.entries(table.names).find(
    ([col]) => col.toLowerCase() === key,
  )?.[1];
  return name && name !== column ? name : undefined;
}

/**
 * The output name of one SELECT item, from a trailing `AS name`: an unquoted
 * name as SQL folds it (lower case), a quoted one as written. Null without one.
 */
export function selectItemName(item: string): string | null {
  const quoted = /\bas\s+"((?:[^"]|"")+)"\s*$/i.exec(item);
  if (quoted) return quoted[1]!.replace(/""/g, '"');
  const plain = /\bas\s+([a-z_][a-z0-9_$]*)\s*$/i.exec(item);
  return plain ? plain[1]!.toLowerCase() : null;
}

/** One SELECT item of the query and the name it goes by in the result. */
export interface VisualQueryOutput {
  name: string;
  item: string;
  source:
    | { kind: "column"; tableId: string; column: string }
    | { kind: "expression"; text: string };
}

/**
 * What the query returns, in the order the canvas writes it without a result
 * table: kept columns table by table, then the calculated ones. A column kept
 * on two tables under the same name goes by `<alias>_<column>`.
 */
export function visualQueryOutputs(spec: VisualQuerySpec): VisualQueryOutput[] {
  const counts = new Map<string, number>();
  for (const table of spec.tables) {
    for (const col of table.keep) {
      const key = col.toLowerCase();
      // A renamed column does not take its own name.
      if (!outputNameOf(table, col))
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const outputs: VisualQueryOutput[] = [];
  for (const table of spec.tables) {
    const alias = table.alias.trim().toLowerCase();
    for (const column of table.keep) {
      const ref = `${alias}.${quoteSqlIdent(column)}`;
      const source = { kind: "column" as const, tableId: table.id, column };
      const renamed = outputNameOf(table, column);
      if (renamed) {
        outputs.push({
          name: renamed,
          item: `${ref} AS ${quoteSqlIdent(renamed)}`,
          source,
        });
      } else if ((counts.get(column.toLowerCase()) ?? 0) > 1) {
        const name = `${alias}_${column}`;
        outputs.push({
          name,
          item: `${ref} AS ${quoteSqlIdent(name)}`,
          source,
        });
      } else {
        outputs.push({ name: column, item: ref, source });
      }
    }
  }
  for (const item of spec.extras?.select ?? []) {
    outputs.push({
      name: selectItemName(item) ?? item,
      item,
      source: { kind: "expression", text: item },
    });
  }
  return outputs;
}

/** The SELECT items in the order the result table puts them. */
function orderedOutputs(spec: VisualQuerySpec): VisualQueryOutput[] {
  const outputs = visualQueryOutputs(spec);
  const columns = spec.result?.columns ?? [];
  if (columns.length === 0) return outputs;
  const at = new Map<string, number>();
  columns.forEach((c, index) => {
    const key = c.name.toLowerCase();
    if (!at.has(key)) at.set(key, index);
  });
  return outputs
    .map((output, index) => ({
      output,
      index,
      rank: at.get(output.name.toLowerCase()),
    }))
    .sort((a, b) =>
      a.rank !== undefined && b.rank !== undefined
        ? a.rank - b.rank
        : a.rank !== undefined
          ? -1
          : b.rank !== undefined
            ? 1
            : a.index - b.index,
    )
    .map(({ output }) => output);
}

type ResultTypeFamily = Exclude<VisualQueryResultType, "any">;

function resultTypeFamily(rawType: string): ResultTypeFamily | null {
  const t = rawType.trim().toLowerCase();
  if (/^(bool|boolean)\b/.test(t)) return "boolean";
  if (/^(timestamp|datetime|timestamptz)/.test(t)) return "timestamp";
  if (/^date(32|64)?\b/.test(t)) return "date";
  if (/^(u?(tiny|small|big|huge)?int(eger)?\d*|u?bigint|int[248])\b/.test(t))
    return "integer";
  // Arrow writes `decimal128(10, 2)`, `halffloat`, `large_string`.
  if (/^(numeric|decimal\d*|real|(half)?float\d*|double|number)\b/.test(t))
    return "decimal";
  if (
    /^(char|character|varchar|text|(large_)?string(_view)?|uuid|json|jsonb|enum|bpchar|name|citext)\b/.test(
      t,
    )
  )
    return "text";
  return null;
}

/**
 * Whether a column of this SQL type can be what a result column is expected
 * to hold. A whole number is a number; an unknown type is given the benefit
 * of the doubt.
 */
export function resultTypeFits(
  expected: VisualQueryResultType | undefined,
  actual: string | null | undefined,
): boolean {
  if (!expected || expected === "any" || !actual) return true;
  const family = resultTypeFamily(actual);
  if (!family) return true;
  if (expected === "decimal")
    return family === "decimal" || family === "integer";
  return family === expected;
}

function resolveLookup(
  lookup: VisualQueryTableLookup | undefined,
  assetId: string,
): VisualQueryTableMeta | null | undefined {
  if (!lookup) return undefined;
  if (typeof lookup === "function") return lookup(assetId);
  if (lookup instanceof Map) return lookup.get(assetId);
  return (lookup as Readonly<Record<string, VisualQueryTableMeta | undefined>>)[
    assetId
  ];
}

/** Quote a column or output alias only when not a plain lower-case identifier or when reserved. */
export function quoteSqlIdent(name: string): string {
  if (PLAIN_IDENT.test(name) && !SQL_RESERVED_WORDS.has(name)) {
    return name;
  }
  return `"${name.replace(/"/g, '""')}"`;
}

/** Derive a deterministic, safe short alias for a table's sqlName (avoiding taken aliases). */
export function suggestTableAlias(
  sqlName: string,
  taken: ReadonlySet<string>,
): string {
  const leaf = (sqlName.split(".").pop() ?? "t")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
  const base = leaf.length > 0 && /^[a-z]/.test(leaf) ? leaf[0]! : "t";
  if (!taken.has(base) && !SQL_RESERVED_WORDS.has(base)) return base;
  const word =
    leaf.length > 0 && /^[a-z_]/.test(leaf) ? leaf.slice(0, 12) : "tbl";
  if (!taken.has(word) && !SQL_RESERVED_WORDS.has(word)) return word;
  for (let i = 2; i < 100; i += 1) {
    const candidate = `${base}${i}`;
    if (!taken.has(candidate) && !SQL_RESERVED_WORDS.has(candidate)) {
      return candidate;
    }
  }
  return `t_${taken.size + 1}`;
}

function classifyColumnType(
  rawType?: string | null,
): "number" | "boolean" | "string" {
  if (!rawType) return "string";
  const t = rawType.trim().toLowerCase().split("(")[0]?.trim() ?? "";
  if (t === "bool" || t === "boolean") {
    return "boolean";
  }
  if (
    t === "int" ||
    t === "int2" ||
    t === "int4" ||
    t === "int8" ||
    t === "integer" ||
    t === "bigint" ||
    t === "smallint" ||
    t === "tinyint" ||
    t === "hugeint" ||
    t === "uinteger" ||
    t === "ubigint" ||
    t === "usmallint" ||
    t === "utinyint" ||
    t === "decimal" ||
    t === "numeric" ||
    t === "real" ||
    t === "float" ||
    t === "float4" ||
    t === "float8" ||
    t === "double" ||
    t === "double precision" ||
    t === "number"
  ) {
    return "number";
  }
  return "string";
}

export function formatSqlLiteral(
  value: string | number | boolean,
  rawType?: string | null,
): { literal: string } | { error: string } {
  const kind = classifyColumnType(rawType);
  if (kind === "number") {
    if (typeof value === "number") {
      if (!Number.isFinite(value))
        return { error: "Filter value must be a finite number." };
      return { literal: String(value) };
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (
        trimmed &&
        NUMERIC_LITERAL.test(trimmed) &&
        Number.isFinite(Number(trimmed))
      ) {
        return { literal: trimmed };
      }
    }
    return { error: `Expected a numeric value, got "${String(value)}".` };
  }
  if (kind === "boolean") {
    if (typeof value === "boolean")
      return { literal: value ? "TRUE" : "FALSE" };
    if (typeof value === "number" && (value === 0 || value === 1)) {
      return { literal: value === 1 ? "TRUE" : "FALSE" };
    }
    if (typeof value === "string") {
      const lower = value.trim().toLowerCase();
      if (lower === "true" || lower === "1" || lower === "yes")
        return { literal: "TRUE" };
      if (lower === "false" || lower === "0" || lower === "no")
        return { literal: "FALSE" };
    }
    return {
      error: `Expected a boolean value (true/false), got "${String(value)}".`,
    };
  }
  const text = String(value).replace(/\0/g, "");
  return { literal: `'${text.replace(/'/g, "''")}'` };
}

export interface GenerateVisualQuerySqlOptions {
  /** Override max table limit (e.g. for Data Query explore mode). Defaults to VISUAL_QUERY_MAX_TABLES. */
  maxTables?: number;
  /** What the query calls a table instead of its three-part name: the inputs of a workflow. */
  nameOf?: (assetId: string) => string | undefined;
}

export function generateVisualQuerySql(
  spec: VisualQuerySpec,
  lookup?: VisualQueryTableLookup,
  options?: GenerateVisualQuerySqlOptions,
): GenerateVisualQuerySqlResult {
  const diagnostics: VisualQuerySqlDiagnostic[] = [];
  const maxTables = options?.maxTables ?? VISUAL_QUERY_MAX_TABLES;

  if (!spec.tables.length) {
    diagnostics.push({
      level: "error",
      code: "no_tables",
      message: "Place at least one table on the canvas.",
    });
    return { sql: "", diagnostics };
  }

  if (spec.tables.length > maxTables) {
    diagnostics.push({
      level: "error",
      code: "too_many_tables",
      message: `A query can include at most ${maxTables} tables.`,
    });
  }

  const tablesById = new Map<string, VisualQueryTable>();
  const resolvedSqlName = new Map<string, string>();
  const colTypesByTable = new Map<string, Map<string, string | null>>();
  const knownColsByTable = new Map<string, Set<string>>();
  const seenAliases = new Set<string>();
  const sources = new Set<string>();

  for (const table of spec.tables) {
    tablesById.set(table.id, table);

    const meta = resolveLookup(lookup, table.assetId);
    if (lookup && (!meta || meta.exists === false)) {
      diagnostics.push({
        level: "error",
        code: "table_missing",
        tableId: table.id,
        message: `Table ${table.sqlName} no longer exists in the catalog.`,
      });
    }

    const given = options?.nameOf?.(table.assetId);
    const sqlName = given
      ? quoteSqlIdent(given)
      : (meta?.sqlName ?? table.sqlName).trim().toLowerCase();
    resolvedSqlName.set(table.id, sqlName);

    if (given) {
      // One flat name: how many sources it stands for is not this query's concern.
    } else if (!THREE_PART_TABLE.test(sqlName)) {
      diagnostics.push({
        level: "error",
        code: "invalid_table_name",
        tableId: table.id,
        message: `Table name "${sqlName}" must be an unquoted three-part identifier (source.schema.table).`,
      });
    } else {
      const src = sqlName.split(".")[0];
      if (src) sources.add(src);
    }

    const alias = table.alias.trim().toLowerCase();
    if (!PLAIN_IDENT.test(alias) || SQL_RESERVED_WORDS.has(alias)) {
      diagnostics.push({
        level: "error",
        code: "invalid_alias",
        tableId: table.id,
        message: `Alias "${table.alias}" is not a valid SQL alias.`,
      });
    } else if (seenAliases.has(alias)) {
      diagnostics.push({
        level: "error",
        code: "duplicate_alias",
        tableId: table.id,
        message: `Duplicate table alias "${alias}".`,
      });
    } else {
      seenAliases.add(alias);
    }

    if (meta?.columns) {
      const typeMap = new Map<string, string | null>();
      const colSet = new Set<string>();
      for (const col of meta.columns) {
        typeMap.set(col.name.toLowerCase(), col.type ?? null);
        colSet.add(col.name.toLowerCase());
      }
      colTypesByTable.set(table.id, typeMap);
      knownColsByTable.set(table.id, colSet);
    }
  }

  if (sources.size > VISUAL_QUERY_MAX_SOURCES) {
    diagnostics.push({
      level: "error",
      code: "too_many_sources",
      message: `A query can read from at most ${VISUAL_QUERY_MAX_SOURCES} sources (found ${sources.size}).`,
    });
  }

  // Validate joins and build BFS join order from spec.tables[0].
  const validJoins: VisualQueryJoin[] = [];
  for (const join of spec.joins) {
    const leftTable = tablesById.get(join.left.tableId);
    const rightTable = tablesById.get(join.right.tableId);
    if (!leftTable || !rightTable) {
      diagnostics.push({
        level: "error",
        code: "invalid_join",
        joinId: join.id,
        message: "Join references a table that is not on the canvas.",
      });
      continue;
    }
    if (leftTable.id === rightTable.id) {
      diagnostics.push({
        level: "error",
        code: "invalid_join",
        joinId: join.id,
        message:
          "A table cannot join directly to itself; place a second copy of the table to self-join.",
      });
      continue;
    }
    if (!join.left.column.trim() || !join.right.column.trim()) {
      diagnostics.push({
        level: "error",
        code: "invalid_join",
        joinId: join.id,
        message: "Join must specify a column on both sides.",
      });
      continue;
    }
    validJoins.push(join);
  }

  const root = spec.tables[0]!;
  const visited = new Set<string>([root.id]);
  const usedJoinIds = new Set<string>();
  const queue: string[] = [root.id];

  interface JoinStep {
    table: VisualQueryTable;
    type: VisualQueryJoinType;
    conditions: {
      leftAlias: string;
      leftColumn: string;
      rightAlias: string;
      rightColumn: string;
    }[];
  }
  const joinSteps: JoinStep[] = [];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    // Find unvisited neighbor table IDs in deterministic spec.joins order
    const neighborIds: string[] = [];
    for (const join of validJoins) {
      if (usedJoinIds.has(join.id)) continue;
      let nextId: string | null = null;
      if (join.left.tableId === currentId && !visited.has(join.right.tableId)) {
        nextId = join.right.tableId;
      } else if (
        join.right.tableId === currentId &&
        !visited.has(join.left.tableId)
      ) {
        nextId = join.left.tableId;
      }
      if (nextId && !neighborIds.includes(nextId)) {
        neighborIds.push(nextId);
      }
    }

    for (const nextId of neighborIds) {
      // Collect every unused join between nextId and ANY already-visited table
      // so multi-column joins between the same pair become one ON with AND,
      // and cycle joins are attached deterministically too.
      const attachedJoins: VisualQueryJoin[] = [];
      for (const join of validJoins) {
        if (usedJoinIds.has(join.id)) continue;
        const connectsNextToVisited =
          (join.left.tableId === nextId && visited.has(join.right.tableId)) ||
          (join.right.tableId === nextId && visited.has(join.left.tableId));
        if (connectsNextToVisited) {
          attachedJoins.push(join);
          usedJoinIds.add(join.id);
        }
      }

      visited.add(nextId);
      queue.push(nextId);

      const targetTable = tablesById.get(nextId)!;
      const joinType: VisualQueryJoinType = attachedJoins[0]?.type ?? "INNER";
      const conditions = attachedJoins.map((j) => {
        // Order condition deterministically: already-visited side on the left, newly joined table on the right
        const leftIsTarget = j.left.tableId === nextId;
        const lhs = leftIsTarget ? j.right : j.left;
        const rhs = leftIsTarget ? j.left : j.right;
        return {
          leftAlias: tablesById.get(lhs.tableId)!.alias.trim().toLowerCase(),
          leftColumn: lhs.column,
          rightAlias: tablesById.get(rhs.tableId)!.alias.trim().toLowerCase(),
          rightColumn: rhs.column,
        };
      });
      joinSteps.push({ table: targetTable, type: joinType, conditions });
    }
  }

  for (const table of spec.tables) {
    if (!visited.has(table.id)) {
      diagnostics.push({
        level: "error",
        code: "disconnected_table",
        tableId: table.id,
        message: `Table ${resolvedSqlName.get(table.id) ?? table.sqlName} is not joined to the other tables.`,
      });
    }
  }

  // Kept columns the catalog does not know
  for (const table of spec.tables) {
    const knownCols = knownColsByTable.get(table.id);
    if (!knownCols) continue;
    for (const col of table.keep) {
      if (!knownCols.has(col.toLowerCase())) {
        diagnostics.push({
          level: "warning",
          code: "unknown_column",
          tableId: table.id,
          column: col,
          message: `Column "${col}" was not found on ${resolvedSqlName.get(table.id) ?? table.sqlName}.`,
        });
      }
    }
  }

  const outputs = orderedOutputs(spec);
  const selectItems = outputs.map((o) => o.item);
  const keptRefs = spec.tables.flatMap((table) =>
    table.keep.map(
      (col) => `${table.alias.trim().toLowerCase()}.${quoteSqlIdent(col)}`,
    ),
  );
  const outputNames = new Set(outputs.map((o) => o.name.toLowerCase()));
  for (const column of spec.result?.columns ?? []) {
    if (column.declared && !outputNames.has(column.name.toLowerCase())) {
      diagnostics.push({
        level: "warning",
        code: "unlinked_result_column",
        column: column.name,
        message: `Nothing feeds the result column "${column.name}" yet.`,
      });
    }
  }

  if (selectItems.length === 0) {
    diagnostics.push({
      level: "error",
      code: "no_columns",
      message: "Select at least one column to include in the dataset.",
    });
  }

  // WHERE clauses
  const whereItems: string[] = [];
  for (const table of spec.tables) {
    const alias = table.alias.trim().toLowerCase();
    const typeMap = colTypesByTable.get(table.id);
    const knownCols = knownColsByTable.get(table.id);
    for (const filter of table.filters) {
      if (knownCols && !knownCols.has(filter.column.toLowerCase())) {
        diagnostics.push({
          level: "warning",
          code: "unknown_column",
          tableId: table.id,
          column: filter.column,
          message: `Filter column "${filter.column}" was not found on ${resolvedSqlName.get(table.id) ?? table.sqlName}.`,
        });
      }
      const colRef = `${alias}.${quoteSqlIdent(filter.column)}`;
      const colType = typeMap?.get(filter.column.toLowerCase()) ?? null;

      if (filter.op === "IS NULL" || filter.op === "IS NOT NULL") {
        whereItems.push(`${colRef} ${filter.op}`);
        continue;
      }

      if (filter.op === "IN" || filter.op === "NOT IN") {
        const rawList =
          filter.values && filter.values.length > 0
            ? filter.values
            : filter.value !== undefined && filter.value !== null
              ? [filter.value]
              : [];
        if (rawList.length === 0) {
          diagnostics.push({
            level: "error",
            code: "invalid_filter_value",
            tableId: table.id,
            column: filter.column,
            message: `Filter on ${filter.column} (${filter.op}) needs at least one value.`,
          });
          continue;
        }
        const formatted: string[] = [];
        let ok = true;
        for (const item of rawList) {
          const res = formatSqlLiteral(item, colType);
          if ("error" in res) {
            diagnostics.push({
              level: "error",
              code: "invalid_filter_value",
              tableId: table.id,
              column: filter.column,
              message: `Filter on ${filter.column}: ${res.error}`,
            });
            ok = false;
            break;
          }
          formatted.push(res.literal);
        }
        if (ok) {
          whereItems.push(`${colRef} ${filter.op} (${formatted.join(", ")})`);
        }
        continue;
      }

      if (filter.value === undefined || filter.value === null) {
        diagnostics.push({
          level: "error",
          code: "invalid_filter_value",
          tableId: table.id,
          column: filter.column,
          message: `Filter on ${filter.column} (${filter.op}) needs a value.`,
        });
        continue;
      }

      const effectiveType =
        filter.op === "LIKE" || filter.op === "ILIKE" ? "string" : colType;
      const res = formatSqlLiteral(filter.value, effectiveType);
      if ("error" in res) {
        diagnostics.push({
          level: "error",
          code: "invalid_filter_value",
          tableId: table.id,
          column: filter.column,
          message: `Filter on ${filter.column}: ${res.error}`,
        });
        continue;
      }
      whereItems.push(`${colRef} ${filter.op} ${res.literal}`);
    }
  }

  whereItems.push(...(spec.extras?.where ?? []));

  if (diagnostics.some((d) => d.level === "error")) {
    return { sql: "", diagnostics };
  }

  const lines: string[] = [
    spec.extras?.distinct ? "SELECT DISTINCT" : "SELECT",
    selectItems.map((item) => `  ${item}`).join(",\n"),
    `FROM ${resolvedSqlName.get(root.id)!} ${root.alias.trim().toLowerCase()}`,
  ];

  for (const step of joinSteps) {
    const targetSqlName = resolvedSqlName.get(step.table.id)!;
    const targetAlias = step.table.alias.trim().toLowerCase();
    const joinClause =
      step.type === "FULL" ? "FULL OUTER JOIN" : `${step.type} JOIN`;
    lines.push(`${joinClause} ${targetSqlName} ${targetAlias}`);
    step.conditions.forEach((cond, idx) => {
      const prefix = idx === 0 ? "  ON" : "  AND";
      lines.push(
        `${prefix} ${cond.leftAlias}.${quoteSqlIdent(cond.leftColumn)} = ${cond.rightAlias}.${quoteSqlIdent(cond.rightColumn)}`,
      );
    });
  }

  if (whereItems.length > 0) {
    lines.push("WHERE");
    whereItems.forEach((clause, idx) => {
      lines.push(idx === 0 ? `  ${clause}` : `  AND ${clause}`);
    });
  }

  if (spec.extras?.groupByKept && keptRefs.length > 0) {
    lines.push(`GROUP BY ${keptRefs.join(", ")}`);
  }
  if (spec.extras?.tail) lines.push(spec.extras.tail);

  return {
    sql: lines.join("\n"),
    diagnostics,
  };
}

export const SCHEMA_TABLE_COLOR_HEX: Readonly<
  Record<SchemaTableColor, string>
> = {
  gray: "#737373",
  green: "#16a34a",
  amber: "#d97706",
  blue: "#2563eb",
  violet: "#7c3aed",
  pink: "#db2777",
  yellow: "#eab308",
  red: "#dc2626",
};
