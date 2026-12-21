import {
  quoteSqlIdent,
  type VisualQuerySpec,
} from "@workspace/schemas/visual-query";

/**
 * Calculations on the result table, and the sort and limit of the whole
 * result. They live in the query's SQL (`extras.select`, `extras.tail`); this
 * reads the simple ones back so the canvas can show them as more than text.
 */

export type AggregateFn =
  | "count"
  | "count_distinct"
  | "sum"
  | "avg"
  | "min"
  | "max";

export const AGGREGATE_FNS: readonly AggregateFn[] = [
  "count",
  "count_distinct",
  "sum",
  "avg",
  "min",
  "max",
];

export type ResultCalc =
  | { fn: "count" }
  | { fn: Exclude<AggregateFn, "count">; tableId: string; column: string }
  | { formula: string };

export interface ResultOrdering {
  sort: { name: string; dir: "asc" | "desc" }[];
  limit: number | null;
}

const IDENT = String.raw`(?:"((?:[^"]|"")+)"|([a-z_][a-z0-9_$]*))`;
const ALIAS_AT_END = new RegExp(String.raw`\s+as\s+${IDENT}\s*$`, "i");
const COLUMN_REF = new RegExp(String.raw`^${IDENT}\.${IDENT}$`, "i");
const AGGREGATE = /^(count|sum|avg|min|max)\s*\(\s*(distinct\s+)?(.+?)\s*\)$/i;

const unquote = (quoted: string | undefined, plain: string | undefined) =>
  quoted !== undefined ? quoted.replace(/""/g, '"') : (plain ?? "");

/** A SELECT item without its trailing `AS name`. */
export function stripAlias(item: string): string {
  return item.replace(ALIAS_AT_END, "").trim();
}

/** The same SELECT item under another output name. */
export function withAlias(item: string, name: string): string {
  return `${stripAlias(item)} AS ${quoteSqlIdent(name)}`;
}

/** A simple aggregate over one column (or the rows), or null. */
export function readAggregate(
  item: string,
  spec: VisualQuerySpec,
): { fn: AggregateFn; tableId?: string; column?: string } | null {
  const match = AGGREGATE.exec(stripAlias(item));
  if (!match) return null;
  const fn = match[1]!.toLowerCase() as Exclude<AggregateFn, "count_distinct">;
  const distinct = Boolean(match[2]);
  const inner = match[3]!;
  if (inner === "*") return fn === "count" && !distinct ? { fn: "count" } : null;
  if (distinct && fn !== "count") return null;
  const ref = COLUMN_REF.exec(inner);
  if (!ref) return null;
  const alias = unquote(ref[1], ref[2]).toLowerCase();
  const table = spec.tables.find((t) => t.alias.toLowerCase() === alias);
  if (!table) return null;
  return {
    fn: distinct ? "count_distinct" : fn,
    tableId: table.id,
    column: unquote(ref[3], ref[4]),
  };
}

/** The SELECT item a calculation writes, under the row's name. */
export function calcSql(
  calc: ResultCalc,
  name: string,
  spec: VisualQuerySpec,
): string {
  const as = `AS ${quoteSqlIdent(name)}`;
  if ("formula" in calc) return `${calc.formula.trim()} ${as}`;
  if (calc.fn === "count") return `count(*) ${as}`;
  const alias =
    spec.tables.find((t) => t.id === calc.tableId)?.alias.toLowerCase() ?? "";
  const ref = `${alias}.${quoteSqlIdent(calc.column)}`;
  return calc.fn === "count_distinct"
    ? `count(DISTINCT ${ref}) ${as}`
    : `${calc.fn}(${ref}) ${as}`;
}

/**
 * Whether a SELECT item aggregates rows, so that the rest is grouped. A
 * window function (`… OVER (…)`) keeps every row and does not.
 */
export function isAggregateItem(item: string): boolean {
  return /\b(count|sum|avg|min|max)\s*\(/i.test(item) && !/\bover\s*\(/i.test(item);
}

const SORT_TERM = new RegExp(
  String.raw`\s*${IDENT}(?:\s+(asc|desc))?\s*(,|$)`,
  "iy",
);

/**
 * The sort and limit of a tail written as `ORDER BY name [ASC|DESC], …
 * [LIMIT n]`; null for anything else (HAVING, positions, table columns), which
 * stays as it was written.
 */
export function readTail(tail: string | undefined): ResultOrdering | null {
  const text = tail?.trim() ?? "";
  if (!text) return { sort: [], limit: null };
  const parts = /^(?:order\s+by\s+([\s\S]+?))?\s*(?:limit\s+(\d+))?$/i.exec(text);
  if (!parts || (!parts[1] && !parts[2])) return null;
  const sort: ResultOrdering["sort"] = [];
  if (parts[1]) {
    const list = parts[1];
    SORT_TERM.lastIndex = 0;
    while (SORT_TERM.lastIndex < list.length) {
      const term = SORT_TERM.exec(list);
      if (!term) return null;
      const quoted = term[1];
      sort.push({
        name: quoted !== undefined ? unquote(quoted, undefined) : term[2]!.toLowerCase(),
        dir: term[3]?.toLowerCase() === "desc" ? "desc" : "asc",
      });
      if (term[4] === "") break;
    }
    if (SORT_TERM.lastIndex < list.length) return null;
  }
  return { sort, limit: parts[2] ? Number(parts[2]) : null };
}

/** The tail for a sort and limit; undefined when there is neither. */
export function writeTail(ordering: ResultOrdering): string | undefined {
  const parts: string[] = [];
  if (ordering.sort.length) {
    parts.push(
      `ORDER BY ${ordering.sort
        .map((s) => `${quoteSqlIdent(s.name)} ${s.dir.toUpperCase()}`)
        .join(", ")}`,
    );
  }
  if (ordering.limit !== null) parts.push(`LIMIT ${ordering.limit}`);
  return parts.length ? parts.join(" ") : undefined;
}
