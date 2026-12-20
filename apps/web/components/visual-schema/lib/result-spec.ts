import {
  VISUAL_QUERY_MAX_RESULT_COLUMNS,
  resultTypeFits,
  visualQueryOutputs,
  type VisualQueryOutput,
  type VisualQueryResultColumn,
  type VisualQueryResultType,
  type VisualQuerySpec,
  type VisualQueryTable,
} from "@workspace/schemas/visual-query";
import {
  calcSql,
  isAggregateItem,
  readAggregate,
  readTail,
  withAlias,
  writeTail,
  type AggregateFn,
  type ResultCalc,
  type ResultOrdering,
} from "./result-calc";
import { withExtras, type CatalogLike } from "./spec-reducer";

/**
 * The result table: what the query returns, as rows people can describe,
 * reorder, link and calculate. It overlays the query: a row is linked to an
 * output by name, and every change here is a change of kept columns, renames
 * and calculated columns. `spec.result` holds only what SQL cannot (order,
 * descriptions, expected types, examples, terms, rows nothing feeds yet) and
 * is created on the first change made here.
 */

export type ResultSource =
  | { kind: "column"; tableId: string; column: string }
  | {
      kind: "aggregate";
      fn: AggregateFn;
      tableId?: string;
      column?: string;
      text: string;
    }
  | { kind: "formula"; text: string }
  | { kind: "sql" }
  | { kind: "none" };

export interface ResultRow {
  name: string;
  declared: boolean;
  description?: string;
  type?: VisualQueryResultType;
  examples?: string[];
  term?: VisualQueryResultColumn["term"];
  source: ResultSource;
  /** The SQL type of what feeds it, when known. */
  actualType: string | null;
  /** It is expected to hold something its source's type cannot. */
  typeMismatch: boolean;
}

export type ResultEdit =
  | { spec: VisualQuerySpec }
  | { error: "duplicate_name" | "invalid_name" | "too_many" };

export interface ResultColumnPatch {
  name?: string;
  description?: string | null;
  type?: VisualQueryResultType | null;
  examples?: string[];
  term?: VisualQueryResultColumn["term"] | null;
}

export interface DeclaredColumnInput {
  name: string;
  description?: string;
  type?: VisualQueryResultType;
  examples?: string[];
  term?: VisualQueryResultColumn["term"];
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function catalogTypes(
  catalog: CatalogLike | null,
): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (const source of catalog?.sources ?? []) {
    for (const table of source.tables) {
      out.set(
        table.assetId,
        new Map(table.columns.map((c) => [c.name.toLowerCase(), c.type ?? ""])),
      );
    }
  }
  return out;
}

function sourceOf(output: VisualQueryOutput, spec: VisualQuerySpec): ResultSource {
  if (output.source.kind === "column") return output.source;
  const text = output.source.text;
  const aggregate = readAggregate(text, spec);
  return aggregate ? { kind: "aggregate", ...aggregate, text } : { kind: "formula", text };
}

function typeOf(
  source: ResultSource,
  spec: VisualQuerySpec,
  types: Map<string, Map<string, string>>,
): string | null {
  const columnType = (tableId?: string, column?: string) => {
    const table = spec.tables.find((t) => t.id === tableId);
    if (!table || !column) return null;
    return types.get(table.assetId)?.get(column.toLowerCase()) || null;
  };
  if (source.kind === "column") return columnType(source.tableId, source.column);
  if (source.kind !== "aggregate") return null;
  if (source.fn === "count" || source.fn === "count_distinct") return "BIGINT";
  if (source.fn === "avg") return "DOUBLE";
  return columnType(source.tableId, source.column);
}

function toRow(
  column: VisualQueryResultColumn | undefined,
  name: string,
  source: ResultSource,
  actualType: string | null,
): ResultRow {
  const type = column?.type;
  return {
    name,
    declared: Boolean(column?.declared),
    ...(column?.description ? { description: column.description } : {}),
    ...(type ? { type } : {}),
    ...(column?.examples?.length ? { examples: column.examples } : {}),
    ...(column?.term ? { term: column.term } : {}),
    source,
    actualType,
    typeMismatch: Boolean(type) && !resultTypeFits(type, actualType),
  };
}

/**
 * The rows of the result table. Stored columns come first, in their order,
 * then outputs the result does not name. For typed SQL the canvas cannot
 * draw (`writtenInSql`), the rows are what that SQL returns (`described`).
 */
export function resultRows(
  spec: VisualQuerySpec,
  catalog: CatalogLike | null,
  described?: { name: string; type: string }[] | null,
  writtenInSql = false,
): ResultRow[] {
  const stored = spec.result?.columns ?? [];
  const storedOf = (name: string) => stored.find((c) => same(c.name, name));

  if (writtenInSql) {
    const outputs = described ?? [];
    const has = (name: string) => outputs.some((o) => same(o.name, name));
    return [
      ...stored
        .filter((c) => has(c.name) || c.declared)
        .map((c) => {
          const out = outputs.find((o) => same(o.name, c.name));
          return toRow(c, out?.name ?? c.name, out ? { kind: "sql" } : { kind: "none" }, out?.type || null);
        }),
      ...outputs
        .filter((o) => !storedOf(o.name))
        .map((o) => toRow(undefined, o.name, { kind: "sql" }, o.type || null)),
    ];
  }

  const types = catalogTypes(catalog);
  const outputs = visualQueryOutputs(spec);
  const describedType = (name: string) =>
    described?.find((d) => same(d.name, name))?.type || null;
  const rowOf = (column: VisualQueryResultColumn | undefined, output: VisualQueryOutput) => {
    const source = sourceOf(output, spec);
    return toRow(
      column,
      output.name,
      source,
      typeOf(source, spec, types) ?? describedType(output.name),
    );
  };
  const rows: ResultRow[] = [];
  for (const column of stored) {
    const output = outputs.find((o) => same(o.name, column.name));
    if (output) rows.push(rowOf(column, output));
    else if (column.declared) rows.push(toRow(column, column.name, { kind: "none" }, null));
  }
  for (const output of outputs) {
    if (!storedOf(output.name)) rows.push(rowOf(undefined, output));
  }
  return rows;
}

export function hasDeclaredColumns(spec: VisualQuerySpec): boolean {
  return Boolean(spec.result?.columns.some((c) => c.declared));
}

/**
 * The stored columns brought in line with the query: outputs it does not name
 * are added (picked), picked columns nothing returns any more are dropped,
 * declared ones always stay.
 */
export function reconcileResult(input: VisualQuerySpec): VisualQuerySpec {
  if (!input.result) return input;
  const spec = groupedWhenNeeded(input) as VisualQuerySpec & {
    result: NonNullable<VisualQuerySpec["result"]>;
  };
  const outputs = visualQueryOutputs(spec);
  const isOutput = (name: string) => outputs.some((o) => same(o.name, name));
  const kept: VisualQueryResultColumn[] = [];
  for (const column of spec.result.columns) {
    if (kept.some((k) => same(k.name, column.name))) continue;
    if (column.declared || isOutput(column.name)) kept.push(column);
  }
  for (const output of outputs) {
    if (!kept.some((k) => same(k.name, output.name))) kept.push({ name: output.name });
  }
  const unchanged =
    kept.length === spec.result.columns.length &&
    kept.every((column, i) => column === spec.result!.columns[i]);
  if (unchanged) return spec;
  return {
    ...spec,
    result: { ...spec.result, columns: kept.slice(0, VISUAL_QUERY_MAX_RESULT_COLUMNS) },
  };
}

/**
 * A count or sum beside a plain column needs the rows grouped by that column,
 * however the column got there (linked, ticked, dropped in). A window function
 * does not, and a GROUP BY written in SQL is left as written.
 */
function groupedWhenNeeded(spec: VisualQuerySpec): VisualQuerySpec {
  if (spec.extras?.groupByKept) return spec;
  if (/\bgroup\s+by\b/i.test(spec.extras?.tail ?? "")) return spec;
  const aggregates = (spec.extras?.select ?? []).some(
    (item) => isAggregateItem(item) && !/\bover\s*\(/i.test(item),
  );
  if (!aggregates || !spec.tables.some((t) => t.keep.length > 0)) return spec;
  return withExtras(spec, { ...spec.extras, groupByKept: true });
}

/** The spec with a stored result: every output as a picked column. */
function ensureResult(spec: VisualQuerySpec): VisualQuerySpec {
  if (spec.result) return spec;
  return {
    ...spec,
    result: { columns: visualQueryOutputs(spec).map((o) => ({ name: o.name })) },
  };
}

function setColumns(
  spec: VisualQuerySpec,
  columns: VisualQueryResultColumn[],
): VisualQuerySpec {
  const withResult = ensureResult(spec);
  return { ...withResult, result: { ...withResult.result!, columns } };
}

function storedColumns(spec: VisualQuerySpec): VisualQueryResultColumn[] {
  return ensureResult(spec).result!.columns;
}

function rowNames(spec: VisualQuerySpec): string[] {
  return resultRows(spec, null).map((r) => r.name);
}

function validName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed ? trimmed : null;
}

function updateTable(
  spec: VisualQuerySpec,
  tableId: string,
  update: (table: VisualQueryTable) => VisualQueryTable,
): VisualQuerySpec {
  return {
    ...spec,
    tables: spec.tables.map((t) => (t.id === tableId ? update(t) : t)),
  };
}

function setName(
  table: VisualQueryTable,
  column: string,
  name: string | null,
): VisualQueryTable {
  const names = Object.fromEntries(
    Object.entries(table.names ?? {}).filter(([col]) => !same(col, column)),
  );
  if (name !== null && name !== column) names[column] = name;
  const { names: _old, ...rest } = table;
  return Object.keys(names).length ? { ...rest, names } : rest;
}

/** Turn grouping on when an aggregate came in, off when the last one went. */
function syncGrouping(
  before: VisualQuerySpec,
  after: VisualQuerySpec,
): VisualQuerySpec {
  const had = (before.extras?.select ?? []).some(isAggregateItem);
  const has = (after.extras?.select ?? []).some(isAggregateItem);
  if (has === had) return after;
  const anyKept = after.tables.some((t) => t.keep.length > 0);
  return withExtras(after, {
    ...after.extras,
    groupByKept: has && anyKept ? true : undefined,
  });
}

/** Take away what feeds the output called `name`; the row itself stays. */
function dropSource(spec: VisualQuerySpec, name: string): VisualQuerySpec {
  const output = visualQueryOutputs(spec).find((o) => same(o.name, name));
  if (!output) return spec;
  if (output.source.kind === "column") {
    const { tableId, column } = output.source;
    return updateTable(spec, tableId, (t) =>
      setName({ ...t, keep: t.keep.filter((c) => c !== column) }, column, null),
    );
  }
  const text = output.source.text;
  return withExtras(spec, {
    ...spec.extras,
    select: (spec.extras?.select ?? []).filter((item) => item !== text),
  });
}

function markDeclared(
  spec: VisualQuerySpec,
  name: string,
  patch: Partial<VisualQueryResultColumn> = {},
): VisualQuerySpec {
  return setColumns(
    spec,
    storedColumns(spec).map((c) =>
      same(c.name, name) ? { ...c, ...patch, declared: true } : c,
    ),
  );
}

/** Add rows someone asked for; nothing feeds them yet. */
export function addResultColumns(
  spec: VisualQuerySpec,
  names: string[],
): ResultEdit {
  const taken = rowNames(spec);
  const added: string[] = [];
  for (const raw of names) {
    const name = validName(raw);
    if (!name) return { error: "invalid_name" };
    if ([...taken, ...added].some((n) => same(n, name))) return { error: "duplicate_name" };
    added.push(name);
  }
  if (taken.length + added.length > VISUAL_QUERY_MAX_RESULT_COLUMNS) {
    return { error: "too_many" };
  }
  const columns = [
    ...storedColumns(spec),
    ...added.map((name) => ({ name, declared: true })),
  ];
  return { spec: reconcileResult(setColumns(spec, columns)) };
}

/** Rename or describe a row; whatever is said about it makes it declared. */
export function updateResultColumn(
  spec: VisualQuerySpec,
  name: string,
  patch: ResultColumnPatch,
): ResultEdit {
  let next = reconcileResult(ensureResult(spec));
  let current = name;
  if (patch.name !== undefined) {
    const renamed = validName(patch.name);
    if (!renamed) return { error: "invalid_name" };
    if (
      !same(renamed, name) &&
      rowNames(next).some((n) => same(n, renamed))
    ) {
      return { error: "duplicate_name" };
    }
    next = renameSource(next, name, renamed);
    next = setColumns(
      next,
      storedColumns(next).map((c) => (same(c.name, name) ? { ...c, name: renamed } : c)),
    );
    current = renamed;
  }
  next = setColumns(
    next,
    storedColumns(next).map((c) => {
      if (!same(c.name, current)) return c;
      const out: VisualQueryResultColumn = { ...c, declared: true };
      if (patch.description !== undefined) {
        if (patch.description?.trim()) out.description = patch.description.trim();
        else delete out.description;
      }
      if (patch.type !== undefined) {
        if (patch.type) out.type = patch.type;
        else delete out.type;
      }
      if (patch.examples !== undefined) {
        const examples = patch.examples.map((e) => e.trim()).filter(Boolean).slice(0, 5);
        if (examples.length) out.examples = examples;
        else delete out.examples;
      }
      if (patch.term !== undefined) {
        if (patch.term) out.term = patch.term;
        else delete out.term;
      }
      return out;
    }),
  );
  return { spec: reconcileResult(next) };
}

function renameSource(
  spec: VisualQuerySpec,
  from: string,
  to: string,
): VisualQuerySpec {
  let next = spec;
  const output = visualQueryOutputs(spec).find((o) => same(o.name, from));
  if (output?.source.kind === "column") {
    const { tableId, column } = output.source;
    next = updateTable(next, tableId, (t) => setName(t, column, to));
  } else if (output?.source.kind === "expression") {
    const text = output.source.text;
    next = withExtras(next, {
      ...next.extras,
      select: (next.extras?.select ?? []).map((item) =>
        item === text ? withAlias(item, to) : item,
      ),
    });
  }
  const ordering = readTail(next.extras?.tail);
  if (ordering?.sort.some((s) => same(s.name, from))) {
    next = withExtras(next, {
      ...next.extras,
      tail: writeTail({
        ...ordering,
        sort: ordering.sort.map((s) => (same(s.name, from) ? { ...s, name: to } : s)),
      }),
    });
  }
  return next;
}

/** Remove a row and what feeds it. */
export function removeResultColumn(
  spec: VisualQuerySpec,
  name: string,
): VisualQuerySpec {
  const withResult = ensureResult(spec);
  const dropped = dropSource(withResult, name);
  const next = setColumns(
    dropped,
    storedColumns(dropped).filter((c) => !same(c.name, name)),
  );
  return reconcileResult(syncGrouping(withResult, next));
}

export function moveResultColumn(
  spec: VisualQuerySpec,
  name: string,
  toIndex: number,
): VisualQuerySpec {
  const columns = [...storedColumns(reconcileResult(ensureResult(spec)))];
  const from = columns.findIndex((c) => same(c.name, name));
  if (from < 0) return spec;
  const [moved] = columns.splice(from, 1);
  columns.splice(Math.max(0, Math.min(toIndex, columns.length)), 0, moved!);
  return setColumns(spec, columns);
}

/**
 * Feed a row from one column of a table on the canvas. The column is kept
 * under the row's name; a row it fed before loses it (and goes, if it was
 * only picked).
 */
export function linkResultColumn(
  spec: VisualQuerySpec,
  name: string,
  source: { tableId: string; column: string },
): VisualQuerySpec {
  const withResult = reconcileResult(ensureResult(spec));
  let next = dropSource(withResult, name);
  next = updateTable(next, source.tableId, (t) =>
    setName(
      { ...t, keep: t.keep.includes(source.column) ? t.keep : [...t.keep, source.column] },
      source.column,
      name,
    ),
  );
  if (!storedColumns(next).some((c) => same(c.name, name))) {
    next = setColumns(next, [...storedColumns(next), { name, declared: true }]);
  }
  return reconcileResult(syncGrouping(withResult, next));
}

/** Take away what feeds a row: a declared row stays and needs a source. */
export function unlinkResultColumn(
  spec: VisualQuerySpec,
  name: string,
): VisualQuerySpec {
  const withResult = reconcileResult(ensureResult(spec));
  return reconcileResult(syncGrouping(withResult, dropSource(withResult, name)));
}

/** Feed a row from a calculation instead. */
export function calculateResultColumn(
  spec: VisualQuerySpec,
  name: string,
  calc: ResultCalc,
): VisualQuerySpec {
  const withResult = reconcileResult(ensureResult(spec));
  let next = markDeclared(dropSource(withResult, name), name);
  if (!storedColumns(next).some((c) => same(c.name, name))) {
    next = setColumns(next, [...storedColumns(next), { name, declared: true }]);
  }
  next = withExtras(next, {
    ...next.extras,
    select: [...(next.extras?.select ?? []), calcSql(calc, name, next)],
  });
  const added = "formula" in calc ? isAggregateItem(calc.formula) : true;
  if (added) {
    const anyKept = next.tables.some((t) => t.keep.length > 0);
    next = withExtras(next, { ...next.extras, groupByKept: anyKept || undefined });
    return reconcileResult(next);
  }
  return reconcileResult(syncGrouping(withResult, next));
}

export function setResultOrdering(
  spec: VisualQuerySpec,
  ordering: ResultOrdering,
): VisualQuerySpec {
  return withExtras(spec, { ...spec.extras, tail: writeTail(ordering) });
}

export function setResultDistinct(
  spec: VisualQuerySpec,
  on: boolean,
): VisualQuerySpec {
  return withExtras(spec, { ...spec.extras, distinct: on || undefined });
}

export function moveResultNode(
  spec: VisualQuerySpec,
  x: number,
  y: number,
): VisualQuerySpec {
  const withResult = reconcileResult(ensureResult(spec));
  return { ...withResult, result: { ...withResult.result!, x, y } };
}

/**
 * Columns the assistant (or a paste) says the result needs: updated by name,
 * added when missing, removed only when named in `remove`.
 */
export function mergeDeclaredColumns(
  spec: VisualQuerySpec,
  columns: DeclaredColumnInput[],
  remove: string[] = [],
): VisualQuerySpec {
  let next = reconcileResult(ensureResult(spec));
  for (const name of remove) next = removeResultColumn(next, name);
  const stored = [...storedColumns(next)];
  for (const input of columns) {
    const name = validName(input.name);
    if (!name) continue;
    const patch: Partial<VisualQueryResultColumn> = {
      ...(input.description?.trim() ? { description: input.description.trim() } : {}),
      ...(input.type ? { type: input.type } : {}),
      ...(input.examples?.length ? { examples: input.examples.slice(0, 5) } : {}),
      ...(input.term ? { term: input.term } : {}),
    };
    const at = stored.findIndex((c) => same(c.name, name));
    if (at >= 0) stored[at] = { ...stored[at]!, ...patch, declared: true };
    else if (stored.length < VISUAL_QUERY_MAX_RESULT_COLUMNS)
      stored.push({ name, declared: true, ...patch });
  }
  return reconcileResult(setColumns(next, stored));
}

/** A declared column as the Data Product preview checks it. */
export interface ResultContractInput {
  name: string;
  type?: VisualQueryResultType;
  description?: string;
  termId?: string;
}

/** The columns someone asked for, as the port's contract to check. */
export function resultContractOf(spec: VisualQuerySpec): ResultContractInput[] {
  return (spec.result?.columns ?? [])
    .filter((column) => column.declared)
    .map((column) => ({
      name: column.name,
      ...(column.type ? { type: column.type } : {}),
      ...(column.description?.trim() ? { description: column.description.trim() } : {}),
      ...(column.term?.id ? { termId: column.term.id } : {}),
    }));
}

/** What each result column means, by name, where it was described. */
export function resultDescriptionsOf(spec: VisualQuerySpec): Record<string, string> {
  return Object.fromEntries(
    (spec.result?.columns ?? []).flatMap((column) =>
      column.description?.trim() ? [[column.name, column.description.trim()]] : [],
    ),
  );
}
