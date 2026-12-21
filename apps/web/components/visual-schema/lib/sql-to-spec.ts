import {
  EMPTY_VISUAL_QUERY_SPEC,
  VISUAL_QUERY_MAX_FILTERS_PER_TABLE,
  formatSqlLiteral,
  isReservedSqlWord,
  quoteSqlIdent,
  suggestTableAlias,
  visualQueryOutputs,
  type VisualQueryExtras,
  type VisualQueryFilter,
  type VisualQueryFilterOp,
  type VisualQueryJoin,
  type VisualQueryJoinType,
  type VisualQuerySpec,
  type VisualQueryTable,
} from "@workspace/schemas/visual-query";
import { snapSchemaCoord } from "../types";
import { SqlSyntaxError, isName, isOp, isWord, tokenizeSql, type SqlToken } from "./sql-tokens";
import { makeSpecId, type CatalogLike, type CatalogTableLike } from "./spec-reducer";

/**
 * Reads a SELECT back onto the canvas: its tables, links, columns and filters.
 * What the canvas does not draw but the generator can keep (computed columns,
 * other conditions, GROUP BY, ORDER BY, LIMIT) goes into `extras` as it was
 * written, with its columns tied to their table. A query whose meaning the
 * generator could not give back is refused, with the reason.
 */

export type SqlMapReason =
  | "empty"
  | "syntax"
  | "not_select"
  | "with"
  | "set"
  | "subquery"
  | "from"
  | "table"
  | "column"
  | "ambiguous"
  | "join"
  | "unlinked"
  | "condition"
  | "too_many";

export type SqlToSpecResult =
  | { ok: true; spec: VisualQuerySpec; hasComments: boolean }
  | { ok: false; reason: SqlMapReason; detail?: string };

class Unmappable extends Error {
  constructor(
    readonly reason: SqlMapReason,
    readonly detail?: string,
  ) {
    super(reason);
  }
}

/** How deep each token sits in brackets and CASE … END. */
function depths(tokens: readonly SqlToken[]): number[] {
  let depth = 0;
  const out = tokens.map((token) => {
    if (token.kind === "op" && ")]}".includes(token.value)) depth -= 1;
    const own = depth;
    if (isWord(token, "end") && depth > 0) depth -= 1;
    if (token.kind === "op" && "([{".includes(token.value)) depth += 1;
    if (isWord(token, "case")) depth += 1;
    if (depth < 0) throw new Unmappable("syntax");
    return own;
  });
  if (depth !== 0) throw new Unmappable("syntax");
  return out;
}

/** Splits at a separator outside brackets; the AND of a BETWEEN is no split. */
function splitTop(
  tokens: readonly SqlToken[],
  separates: (token: SqlToken) => boolean,
): SqlToken[][] {
  const at = depths(tokens);
  const parts: SqlToken[][] = [[]];
  let between = false;
  tokens.forEach((token, i) => {
    if (at[i] === 0 && isWord(token, "between")) between = true;
    else if (at[i] === 0 && between && isWord(token, "and")) between = false;
    else if (at[i] === 0 && separates(token)) {
      parts.push([]);
      return;
    }
    parts.at(-1)!.push(token);
  });
  return parts;
}

const byComma = (tokens: readonly SqlToken[]) => splitTop(tokens, (t) => isOp(t, ","));

/** The conditions a list of ANDs is made of; one with an OR stays whole. */
function conjuncts(tokens: readonly SqlToken[]): SqlToken[][] {
  const inner = unwrap(tokens);
  const at = depths(inner);
  if (inner.some((t, i) => at[i] === 0 && isWord(t, "or"))) return [[...tokens]];
  const parts = splitTop(inner, (t) => isWord(t, "and"));
  if (parts.some((part) => part.length === 0)) throw new Unmappable("syntax");
  return parts.length === 1 ? [inner] : parts.flatMap(conjuncts);
}

/** Without brackets around the whole of it. */
function unwrap(tokens: readonly SqlToken[]): SqlToken[] {
  let inner = [...tokens];
  while (inner.length > 2 && isOp(inner[0], "(") && isOp(inner.at(-1), ")")) {
    const at = depths(inner);
    if (at.slice(1, -1).some((depth) => depth === 0)) break;
    inner = inner.slice(1, -1);
  }
  return inner;
}

// ── Clauses ─────────────────────────────────────────────────────────────────

const TAIL_CLAUSES = ["group", "having", "window", "qualify", "order", "limit", "offset"];

interface Clauses {
  distinct: boolean;
  select: SqlToken[];
  from: SqlToken[];
  where: SqlToken[];
  tail: SqlToken[];
}

function clausesOf(tokens: readonly SqlToken[]): Clauses {
  if (isWord(tokens[0], "with")) throw new Unmappable("with");
  if (!isWord(tokens[0], "select")) throw new Unmappable("not_select");
  const at = depths(tokens);
  tokens.forEach((token, i) => {
    if (at[i] === 0 && isWord(token, "union", "intersect", "except")) {
      throw new Unmappable("set");
    }
    if (at[i] === 0 && isOp(token, ";")) throw new Unmappable("not_select");
    // Whatever reads rows inside brackets is a query of its own.
    if (i > 0 && isWord(token, "select", "with", "values", "pivot", "unpivot")) {
      throw new Unmappable("subquery");
    }
    if (isWord(token, "from") && isOp(tokens[i - 1], "(")) {
      throw new Unmappable("subquery");
    }
  });
  const find = (after: number, ...words: string[]) => {
    const i = tokens.findIndex(
      (t, j) =>
        j >= after &&
        at[j] === 0 &&
        isWord(t, ...words) &&
        // `IS DISTINCT FROM` compares.
        !(t.value === "from" && isWord(tokens[j - 1], "distinct")),
    );
    return i < 0 ? tokens.length : i;
  };
  const from = find(0, "from");
  if (from === tokens.length) throw new Unmappable("from");
  const where = find(from, "where");
  const tail = find(from, ...TAIL_CLAUSES);
  if (where < tokens.length && where > tail) throw new Unmappable("syntax");
  let start = 1;
  const distinct = isWord(tokens[1], "distinct");
  if (distinct || isWord(tokens[1], "all")) start = 2;
  if (distinct && isWord(tokens[2], "on")) throw new Unmappable("not_select");
  return {
    distinct,
    select: tokens.slice(start, from),
    from: tokens.slice(from + 1, Math.min(where, tail)),
    where: tokens.slice(where + 1, Math.max(where + 1, tail)),
    tail: tokens.slice(tail),
  };
}

// ── FROM ────────────────────────────────────────────────────────────────────

interface Placed {
  table: CatalogTableLike;
  alias: string;
  /** Written without one: its columns may go by the whole table name. */
  bare: boolean;
}

interface Step {
  placed: Placed;
  type: VisualQueryJoinType;
  on: SqlToken[] | null;
  using: string[];
}

const JOIN_WORDS = ["join", "inner", "left", "right", "full"];
const OTHER_JOINS = ["natural", "asof", "semi", "anti", "positional", "lateral"];

function readFrom(
  tokens: readonly SqlToken[],
  byName: ReadonlyMap<string, CatalogTableLike>,
): { root: Placed; steps: Step[] } {
  let i = 0;
  const aliases = new Set<string>();

  const readTable = (): Placed => {
    if (isOp(tokens[i], "(")) throw new Unmappable("subquery");
    if (isWord(tokens[i], ...OTHER_JOINS)) {
      throw new Unmappable("join", tokens[i]!.text.toUpperCase());
    }
    const parts: string[] = [];
    while (tokens[i] && (tokens[i]!.kind === "word" || tokens[i]!.kind === "quoted")) {
      parts.push(...tokens[i]!.value.toLowerCase().split("."));
      i += 1;
      if (!isOp(tokens[i], ".")) break;
      i += 1;
    }
    const name = parts.join(".");
    if (!name || isOp(tokens[i], "(")) throw new Unmappable("from");
    const table = byName.get(name);
    if (!table) throw new Unmappable("table", name);
    const as = isWord(tokens[i], "as");
    if (as) i += 1;
    let alias: string | null = null;
    if (isName(tokens[i]) && (as || !isWord(tokens[i], ...OTHER_JOINS))) {
      alias = tokens[i]!.value.toLowerCase();
      i += 1;
    } else if (as) throw new Unmappable("syntax");
    const bare = alias === null;
    alias ??= parts.at(-1)!;
    // An alias the generator could not write would break what refers to it.
    if (!/^[a-z_][a-z0-9_]*$/.test(alias) || isReservedSqlWord(alias)) {
      if (!bare) throw new Unmappable("from");
      alias = suggestTableAlias(name, aliases);
    }
    if (aliases.has(alias)) throw new Unmappable("from");
    aliases.add(alias);
    return { table, alias, bare };
  };

  const root = readTable();
  const steps: Step[] = [];
  const at = depths(tokens);
  while (i < tokens.length) {
    let type: VisualQueryJoinType = "INNER";
    let linked = true;
    if (isOp(tokens[i], ",")) {
      linked = false;
      i += 1;
    } else if (isWord(tokens[i], "cross")) {
      linked = false;
      i += 1;
      if (!isWord(tokens[i], "join")) throw new Unmappable("syntax");
      i += 1;
    } else if (isWord(tokens[i], ...JOIN_WORDS)) {
      if (isWord(tokens[i], "left", "right", "full")) {
        type = tokens[i]!.value.toUpperCase() as VisualQueryJoinType;
        i += 1;
        if (isWord(tokens[i], "outer")) i += 1;
      } else if (isWord(tokens[i], "inner")) i += 1;
      if (!isWord(tokens[i], "join")) {
        throw new Unmappable("join", tokens[i]?.text.toUpperCase());
      }
      i += 1;
    } else if (isWord(tokens[i], ...OTHER_JOINS)) {
      throw new Unmappable("join", tokens[i]!.text.toUpperCase());
    } else throw new Unmappable("syntax");

    const placed = readTable();
    const step: Step = { placed, type, on: null, using: [] };
    if (linked && isWord(tokens[i], "on")) {
      const start = (i += 1);
      while (
        i < tokens.length &&
        !(
          at[i] === 0 &&
          (isOp(tokens[i], ",") || isWord(tokens[i], "cross", ...JOIN_WORDS, ...OTHER_JOINS)) &&
          // left(x, 2) is a function.
          !isOp(tokens[i + 1], "(")
        )
      ) {
        i += 1;
      }
      step.on = tokens.slice(start, i);
      if (!step.on.length) throw new Unmappable("syntax");
    } else if (linked && isWord(tokens[i], "using")) {
      i += 1;
      if (!isOp(tokens[i], "(")) throw new Unmappable("syntax");
      i += 1;
      while (tokens[i] && !isOp(tokens[i], ")")) {
        if (!isOp(tokens[i], ",")) step.using.push(tokens[i]!.value.toLowerCase());
        i += 1;
      }
      i += 1;
    } else if (linked) throw new Unmappable("syntax");
    steps.push(step);
  }
  return { root, steps };
}

// ── Columns ─────────────────────────────────────────────────────────────────

interface ColumnRef {
  placed: Placed;
  column: string;
}

class Columns {
  constructor(private readonly placed: readonly Placed[]) {}

  /** The column of a table under its own spelling. */
  of(placed: Placed, name: string): string | null {
    const key = name.toLowerCase();
    return placed.table.columns.find((c) => c.name.toLowerCase() === key)?.name ?? null;
  }

  /** The tables that have a column of this name. */
  owners(name: string, among: readonly Placed[] = this.placed): ColumnRef[] {
    return among.flatMap((placed) => {
      const column = this.of(placed, name);
      return column ? [{ placed, column }] : [];
    });
  }

  /**
   * The column reference that starts at `i`, and how many tokens it takes.
   * Null when it is something else: a function, a type, an output name.
   */
  at(tokens: readonly SqlToken[], i: number): { ref: ColumnRef; length: number } | null {
    if (!isName(tokens[i]) || isOp(tokens[i - 1], ".")) return null;
    const parts = [tokens[i]!];
    let j = i + 1;
    while (isOp(tokens[j], ".") && (tokens[j + 1]?.kind === "word" || tokens[j + 1]?.kind === "quoted")) {
      parts.push(tokens[j + 1]!);
      j += 2;
    }
    if (isOp(tokens[j], "(")) return null;
    const length = j - i;
    const names = parts.map((p) => p.value.toLowerCase());
    if (names.length === 1) {
      const owners = this.owners(names[0]!);
      if (owners.length > 1) throw new Unmappable("ambiguous", parts[0]!.value);
      return owners[0] ? { ref: owners[0], length } : null;
    }
    for (const placed of this.placed) {
      const qualifiers = [placed.alias];
      if (placed.bare) {
        const path = placed.table.sqlName.toLowerCase().split(".");
        qualifiers.push(path.at(-1)!, path.slice(-2).join("."), path.join("."));
      }
      // The longest way to name the table wins; what follows is the column.
      for (const qualifier of [...new Set(qualifiers)].sort((a, b) => b.length - a.length)) {
        const size = qualifier.split(".").length;
        if (names.slice(0, size).join(".") !== qualifier || names.length <= size) continue;
        const column = this.of(placed, names[size]!);
        if (!column) throw new Unmappable("column", `${placed.alias}.${parts[size]!.value}`);
        // Anything past the column is a field inside it.
        return { ref: { placed, column }, length: size * 2 + 1 };
      }
    }
    return null;
  }

  /** A condition or column that is nothing but one column. */
  only(tokens: readonly SqlToken[]): ColumnRef | null {
    const found = tokens.length ? this.at(tokens, 0) : null;
    return found && found.length === tokens.length ? found.ref : null;
  }
}

const written = (ref: ColumnRef) => `${ref.placed.alias}.${quoteSqlIdent(ref.column)}`;

/**
 * Tokens back as text, as they were spaced but on one line, with every column
 * tied to its table: it has to hold when more tables join in.
 */
function textOf(
  tokens: readonly SqlToken[],
  columns: Columns,
  outputNames: ReadonlySet<string> = new Set(),
): string {
  let out = "";
  let i = 0;
  let last: SqlToken | null = null;
  while (i < tokens.length) {
    const token = tokens[i]!;
    const previous = tokens[i - 1];
    if (last && token.start > last.end) out += " ";
    const single = !isOp(tokens[i + 1], ".");
    // Not a column where a name or a unit stands: AS date, x::date,
    // INTERVAL 1 day, extract(year FROM …), or an output name.
    const other =
      single &&
      (isWord(previous, "as") ||
        isOp(previous, "::") ||
        previous?.kind === "number" ||
        previous?.kind === "string" ||
        (isOp(previous, "(") && isWord(tokens[i + 1], "from")) ||
        outputNames.has(token.value.toLowerCase()));
    const found = other ? null : columns.at(tokens, i);
    if (found) {
      out += written(found.ref);
      i += found.length;
    } else {
      out += token.text;
      i += 1;
    }
    last = tokens[i - 1]!;
  }
  return out;
}

// ── SELECT ──────────────────────────────────────────────────────────────────

interface Picked {
  placed: Placed;
  column: string;
  name?: string;
}

interface Selected {
  picked: Picked[];
  extra: string[];
  /** Kept columns and calculated items in the order the SELECT names them. */
  order: ({ kind: "column"; placed: Placed; column: string } | { kind: "expression"; item: string })[];
  /** Per item: the column it is, or what it computes; and its output name. */
  items: { ref: ColumnRef | null; text: string; name: string | null }[];
}

function readSelect(
  tokens: readonly SqlToken[],
  columns: Columns,
  placed: readonly Placed[],
): Selected {
  const out: Selected = { picked: [], extra: [], order: [], items: [] };
  const pick = (ref: ColumnRef, name?: string): boolean => {
    if (out.picked.some((p) => p.placed === ref.placed && p.column === ref.column)) return false;
    out.picked.push({ ...ref, ...(name && name !== ref.column ? { name } : {}) });
    out.order.push({ kind: "column", placed: ref.placed, column: ref.column });
    return true;
  };
  for (const item of byComma(tokens)) {
    if (!item.length) throw new Unmappable("syntax");
    const star = item.length === 1 && isOp(item[0], "*") ? placed : null;
    const own =
      item.length === 3 && isOp(item[1], ".") && isOp(item[2], "*")
        ? placed.filter((p) => p.alias === item[0]!.value.toLowerCase())
        : null;
    if (star || own?.length) {
      for (const p of star ?? own!) {
        for (const c of p.table.columns) pick({ placed: p, column: c.name });
      }
      out.items.push({ ref: null, text: "*", name: null });
      continue;
    }
    const hasAs = isWord(item.at(-2), "as");
    const last = item.at(-1)!;
    const bareName =
      !hasAs &&
      item.length > 1 &&
      isName(last) &&
      !isOp(item.at(-2), ".") &&
      !isOp(item.at(-2), "::") &&
      !(item.at(-2)!.kind === "op" && !isOp(item.at(-2), ")") && !isOp(item.at(-2), "]"));
    const body = hasAs ? item.slice(0, -2) : bareName ? item.slice(0, -1) : item;
    const name =
      hasAs || bareName ? (last.kind === "quoted" ? last.value : last.text) : null;
    if (!body.length) throw new Unmappable("syntax");
    const ref = columns.only(body);
    const text = textOf(body, columns);
    if (!ref || !pick(ref, name ?? undefined)) {
      const written = name ? `${text} AS ${quoteSqlIdent(name)}` : text;
      out.extra.push(written);
      out.order.push({ kind: "expression", item: written });
    }
    out.items.push({ ref, text, name });
  }
  return out;
}

// ── Conditions ──────────────────────────────────────────────────────────────

function equality(
  tokens: readonly SqlToken[],
  columns: Columns,
): { left: ColumnRef; right: ColumnRef } | null {
  const eq = tokens.findIndex((t) => isOp(t, "=") || isOp(t, "=="));
  if (eq < 0) return null;
  const left = columns.only(tokens.slice(0, eq));
  const right = columns.only(tokens.slice(eq + 1));
  return left && right && left.placed !== right.placed ? { left, right } : null;
}

function literalOf(tokens: readonly SqlToken[]): string | number | boolean | null {
  const negative = isOp(tokens[0], "-");
  const rest = negative ? tokens.slice(1) : tokens;
  if (rest.length !== 1) return null;
  const token = rest[0]!;
  if (token.kind === "number") {
    const value = Number(token.value.replace(/_/g, ""));
    return Number.isFinite(value) ? (negative ? -value : value) : null;
  }
  if (negative) return null;
  if (token.kind === "string") return token.value;
  if (isWord(token, "true", "false")) return token.value === "true";
  return null;
}

/** A condition the canvas has a filter for; null when it has none. */
function filterOf(
  tokens: readonly SqlToken[],
  columns: Columns,
): { ref: ColumnRef; filter: VisualQueryFilter } | null {
  const start = tokens.length ? columns.at(tokens, 0) : null;
  if (!start) return null;
  const { ref } = start;
  let rest = tokens.slice(start.length);
  const type = ref.placed.table.columns.find((c) => c.name === ref.column)?.type ?? null;
  const filter = (op: VisualQueryFilterOp, more: Partial<VisualQueryFilter> = {}) => ({
    ref,
    filter: { id: makeSpecId("flt"), column: ref.column, op, ...more },
  });
  /** The generator writes a value by the column's type; it must stay the same. */
  const same = (value: string | number | boolean, as: string | null) => {
    const back = formatSqlLiteral(value, as);
    if ("error" in back) return false;
    const kind = back.literal.startsWith("'") ? "string" : typeof value;
    return kind === typeof value;
  };

  if (isWord(rest[0], "is")) {
    const not = isWord(rest[1], "not");
    const end = not ? 2 : 1;
    return rest.length === end + 1 && isWord(rest[end], "null")
      ? filter(not ? "IS NOT NULL" : "IS NULL")
      : null;
  }
  const not = isWord(rest[0], "not");
  if (not) rest = rest.slice(1);
  if (isWord(rest[0], "in") && isOp(rest[1], "(") && isOp(rest.at(-1), ")")) {
    const values = byComma(rest.slice(2, -1)).map(literalOf);
    if (!values.length || values.length > 100) return null;
    if (values.some((v) => v === null || !same(v, type))) return null;
    return filter(not ? "NOT IN" : "IN", { values: values as (string | number | boolean)[] });
  }
  if (not) return null;
  const op = rest[0]?.value === "<>" ? "!=" : rest[0]?.value === "==" ? "=" : rest[0]?.value;
  const value = literalOf(rest.slice(1));
  if (value === null || (typeof value === "string" && value.length > 1000)) return null;
  if (rest[0]?.kind === "op" && ["=", "!=", "<", "<=", ">", ">="].includes(op!)) {
    return same(value, type) ? filter(op as VisualQueryFilterOp, { value }) : null;
  }
  if (isWord(rest[0], "like", "ilike") && typeof value === "string") {
    return filter(op!.toUpperCase() as VisualQueryFilterOp, { value });
  }
  return null;
}

// ── Order of joins ──────────────────────────────────────────────────────────

interface Link {
  /** The joined table, by its place in the query. */
  target: number;
  type: VisualQueryJoinType;
  other: number;
}

/**
 * The generator joins breadth first from the first table. That changes nothing
 * for inner joins, and nothing for left joins that keep their conditions.
 */
function keepsMeaning(links: readonly Link[], count: number): boolean {
  if (links.every((l) => l.type === "INNER")) return true;
  const visited = new Set([0]);
  const used = new Set<Link>();
  const queue = [0];
  const order: number[] = [];
  const conditions = new Map<number, Set<Link>>();
  while (queue.length) {
    const current = queue.shift()!;
    const next = new Set<number>();
    for (const link of links) {
      if (used.has(link)) continue;
      if (link.target === current && !visited.has(link.other)) next.add(link.other);
      if (link.other === current && !visited.has(link.target)) next.add(link.target);
    }
    for (const table of next) {
      const own = links.filter(
        (l) =>
          !used.has(l) &&
          ((l.target === table && visited.has(l.other)) ||
            (l.other === table && visited.has(l.target))),
      );
      own.forEach((l) => used.add(l));
      conditions.set(table, new Set(own));
      visited.add(table);
      order.push(table);
      queue.push(table);
    }
  }
  for (let table = 1; table < count; table += 1) {
    const before = links.filter((l) => l.target === table);
    const after = conditions.get(table);
    if (!after || after.size !== before.length || before.some((l) => !after.has(l))) return false;
  }
  return (
    links.every((l) => l.type === "INNER" || l.type === "LEFT") ||
    order.every((table, i) => table === i + 1)
  );
}

// ── The whole ───────────────────────────────────────────────────────────────

function groupsByPicked(group: readonly SqlToken[], selected: Selected, columns: Columns): boolean {
  const refs = byComma(group).map((item) => {
    const position = item.length === 1 && item[0]!.kind === "number" ? Number(item[0]!.value) : 0;
    if (position > 0) return selected.items[position - 1]?.ref ?? null;
    return columns.only(item);
  });
  if (refs.some((ref) => ref === null)) return false;
  const key = (ref: ColumnRef) => written(ref);
  const grouped = new Set(refs.map((ref) => key(ref!)));
  return (
    grouped.size === selected.picked.length &&
    selected.picked.every((picked) => grouped.has(key(picked)))
  );
}

/** What follows the WHERE: grouping by the picked columns is the canvas's own. */
function readTail(
  tail: readonly SqlToken[],
  selected: Selected,
  columns: Columns,
): Pick<VisualQueryExtras, "groupByKept" | "tail"> {
  const at = depths(tail);
  const starts = tail.flatMap((t, i) => (at[i] === 0 && isWord(t, ...TAIL_CLAUSES) ? [i] : []));
  const outputNames = new Set(
    selected.items.flatMap((item) => (item.name ? [item.name.toLowerCase()] : [])),
  );
  const lines: string[] = [];
  let groupByKept = false;
  starts.forEach((start, n) => {
    const clause = tail.slice(start, starts[n + 1] ?? tail.length);
    const keyword = clause[0]!.value;
    const by = isWord(clause[1], "by");
    if (keyword === "group" && by && groupsByPicked(clause.slice(2), selected, columns)) {
      groupByKept = true;
      return;
    }
    if ((keyword === "group" || keyword === "order") && by) {
      // A position counts columns of this SELECT; the canvas may reorder them.
      const items = byComma(clause.slice(2)).map((item) => {
        const first = item[0];
        const target =
          first?.kind === "number" ? selected.items[Number(first.value) - 1] : undefined;
        if (first?.kind !== "number") return textOf(item, columns, outputNames);
        if (!target || target.text === "*") throw new Unmappable("column", first.text);
        const what =
          keyword === "order" && target.name ? quoteSqlIdent(target.name) : target.text;
        return [what, textOf(item.slice(1), columns)].filter(Boolean).join(" ");
      });
      lines.push(`${keyword.toUpperCase()} BY ${items.join(", ")}`);
      return;
    }
    lines.push(textOf(clause, columns, outputNames));
  });
  return {
    ...(groupByKept ? { groupByKept } : {}),
    ...(lines.length ? { tail: lines.join("\n") } : {}),
  };
}

function build(
  sql: string,
  previous: VisualQuerySpec,
  catalog: CatalogLike,
  maxTables: number,
): { spec: VisualQuerySpec; hasComments: boolean } {
  const { tokens, hasComments } = tokenizeSql(sql);
  while (isOp(tokens.at(-1), ";")) tokens.pop();
  if (!tokens.length) throw new Unmappable("empty");

  const byName = new Map<string, CatalogTableLike>();
  for (const source of catalog.sources ?? []) {
    for (const table of source.tables) byName.set(table.sqlName.toLowerCase(), table);
  }
  const clauses = clausesOf(tokens);
  const { root, steps } = readFrom(clauses.from, byName);
  const placed = [root, ...steps.map((s) => s.placed)];
  if (placed.length > maxTables) throw new Unmappable("too_many", String(maxTables));
  const columns = new Columns(placed);

  // Links, and what else the joins and the WHERE ask for.
  const links: (Link & { left: ColumnRef; right: ColumnRef })[] = [];
  const asked = clauses.where.length ? conjuncts(clauses.where) : [];
  const outer = steps.some((s) => s.type === "RIGHT" || s.type === "FULL");
  steps.forEach((step, index) => {
    const target = index + 1;
    const earlier = placed.slice(0, target);
    const before = links.length;
    const link = (a: ColumnRef, b: ColumnRef): boolean => {
      const [own, other] = a.placed === step.placed ? [a, b] : [b, a];
      const place = earlier.indexOf(other.placed);
      if (own.placed !== step.placed || place < 0) return false;
      links.push({ target, other: place, type: step.type, left: other, right: own });
      return true;
    };
    for (const name of step.using) {
      const own = columns.of(step.placed, name);
      const others = columns.owners(name, earlier);
      if (!own || !others.length) throw new Unmappable("column", name);
      if (others.length > 1) throw new Unmappable("ambiguous", name);
      link({ placed: step.placed, column: own }, others[0]!);
    }
    for (const condition of step.on ? conjuncts(step.on) : []) {
      const pair = equality(condition, columns);
      if (pair && link(pair.left, pair.right)) continue;
      // An inner join's other conditions filter its rows; an outer one's do not.
      if (step.type !== "INNER" || outer) throw new Unmappable("condition");
      asked.push(condition);
    }
    if (!step.on && !step.using.length) {
      // FROM a, b WHERE a.id = b.id
      for (let i = asked.length - 1; i >= 0; i -= 1) {
        const pair = equality(asked[i]!, columns);
        if (pair && link(pair.left, pair.right)) asked.splice(i, 1);
      }
      if (outer) throw new Unmappable("join", "CROSS");
    }
    if (links.length === before) throw new Unmappable("unlinked", step.placed.table.sqlName);
  });
  if (!keepsMeaning(links, placed.length)) throw new Unmappable("condition");

  const selected = readSelect(clauses.select, columns, placed);
  const filters = new Map<Placed, VisualQueryFilter[]>();
  const where: string[] = [];
  for (const condition of asked) {
    const found = filterOf(condition, columns);
    const own = found ? (filters.get(found.ref.placed) ?? []) : [];
    if (found && own.length < VISUAL_QUERY_MAX_FILTERS_PER_TABLE) {
      filters.set(found.ref.placed, [...own, found.filter]);
      continue;
    }
    const at = depths(condition);
    const either = condition.some((t, i) => at[i] === 0 && isWord(t, "or"));
    const text = textOf(condition, columns);
    where.push(either ? `(${text})` : text);
  }

  // The canvas keeps what it has: the same table stays the same card.
  const left = [...previous.tables];
  const takePrevious = (p: Placed): VisualQueryTable | undefined => {
    const own = left.filter((t) => t.assetId === p.table.assetId);
    const match = own.find((t) => t.alias.toLowerCase() === p.alias) ?? own[0];
    if (match) left.splice(left.indexOf(match), 1);
    return match;
  };
  const before = placed.map(takePrevious);
  const right = Math.max(0, ...before.flatMap((t) => (t ? [t.x + 320] : [])));
  let fresh = 0;
  const tables = placed.map((p, index): VisualQueryTable => {
    const known = before[index];
    const picked = selected.picked.filter((c) => c.placed === p);
    const names = Object.fromEntries(
      picked.flatMap((c) => (c.name ? [[c.column, c.name] as const] : [])),
    );
    const own = (filters.get(p) ?? []).map((f) => {
      const same = known?.filters.find(
        (k) =>
          k.column === f.column &&
          k.op === f.op &&
          k.value === f.value &&
          JSON.stringify(k.values) === JSON.stringify(f.values),
      );
      return same ?? f;
    });
    const { names: _names, ...rest } = known ?? {
      id: makeSpecId("tbl"),
      assetId: p.table.assetId,
      x: snapSchemaCoord((right || 60) + (fresh % 3) * 320),
      y: snapSchemaCoord(60 + Math.floor(fresh / 3) * 260),
    };
    if (!known) fresh += 1;
    return {
      ...rest,
      sqlName: p.table.sqlName,
      alias: p.alias,
      keep: picked.map((c) => c.column).slice(0, 500),
      filters: own,
      ...(Object.keys(names).length ? { names } : {}),
    };
  });
  const joins = links.map((l): VisualQueryJoin => {
    const ends = [
      { tableId: tables[l.other]!.id, column: l.left.column },
      { tableId: tables[l.target]!.id, column: l.right.column },
    ] as const;
    const is = (a: VisualQueryJoin["left"], b: VisualQueryJoin["left"]) =>
      a.tableId === b.tableId && a.column.toLowerCase() === b.column.toLowerCase();
    const known = previous.joins.find(
      (j) => (is(j.left, ends[0]) && is(j.right, ends[1])) || (is(j.left, ends[1]) && is(j.right, ends[0])),
    );
    return known
      ? { ...known, type: l.type }
      : { id: makeSpecId("jn"), left: ends[0], right: ends[1], type: l.type, origin: "manual" };
  });
  const extras: VisualQueryExtras = {
    ...(clauses.distinct ? { distinct: true } : {}),
    ...(selected.extra.length ? { select: selected.extra } : {}),
    ...(where.length ? { where } : {}),
    ...readTail(clauses.tail, selected, columns),
  };
  const { extras: _extras, ...kept } = previous;
  const spec: VisualQuerySpec = {
    ...kept,
    tables,
    joins,
    ...(Object.keys(extras).length ? { extras } : {}),
  };
  return { hasComments, spec: previous.result ? { ...spec, result: followSelect(spec, selected, placed) } : spec };
}

/**
 * The result table in the order the typed SELECT names its items. Columns
 * nothing feeds any more but that were written about stay, after them.
 */
function followSelect(
  spec: VisualQuerySpec,
  selected: Selected,
  placed: readonly Placed[],
): NonNullable<VisualQuerySpec["result"]> {
  const result = spec.result!;
  const outputs = visualQueryOutputs(spec);
  const names: string[] = [];
  for (const entry of selected.order) {
    const output =
      entry.kind === "expression"
        ? outputs.find((o) => o.source.kind === "expression" && o.item === entry.item)
        : outputs.find(
            (o) =>
              o.source.kind === "column" &&
              o.source.tableId === spec.tables[placed.indexOf(entry.placed)]?.id &&
              o.source.column === entry.column,
          );
    if (output && !names.some((n) => n.toLowerCase() === output.name.toLowerCase())) {
      names.push(output.name);
    }
  }
  const stored = (name: string) =>
    result.columns.find((c) => c.name.toLowerCase() === name.toLowerCase());
  const columns = [
    ...names.map((name) => stored(name) ?? { name }),
    ...result.columns.filter(
      (c) => c.declared && !names.some((n) => n.toLowerCase() === c.name.toLowerCase()),
    ),
  ];
  return { ...result, columns };
}

export function sqlToSpec(
  sql: string,
  previous: VisualQuerySpec = EMPTY_VISUAL_QUERY_SPEC,
  catalog: CatalogLike,
  options: { maxTables?: number } = {},
): SqlToSpecResult {
  try {
    return { ok: true, ...build(sql, previous, catalog, options.maxTables ?? 12) };
  } catch (error) {
    if (error instanceof Unmappable) {
      return {
        ok: false,
        reason: error.reason,
        ...(error.detail ? { detail: error.detail } : {}),
      };
    }
    if (error instanceof SqlSyntaxError) return { ok: false, reason: "syntax" };
    throw error;
  }
}
