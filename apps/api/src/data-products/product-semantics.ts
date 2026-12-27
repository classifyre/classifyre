import { randomUUID } from 'node:crypto';
import type { MaskKind } from '../data-query/column-masks';
import type { VersionBump } from './product-versions';

/**
 * The metrics of a Data Product, the keys of its tables and the links between
 * them (docs/prd/semantic_layer/01). One document per version; ports are named
 * by id, so a renamed port breaks nothing. Pure: no database, no person.
 */
export const AGGREGATIONS = [
  'sum',
  'avg',
  'min',
  'max',
  'count_rows',
  'count_distinct',
] as const;
export type Aggregation = (typeof AGGREGATIONS)[number];

export const CONDITION_OPS = [
  'in',
  'not_in',
  'gt',
  'gte',
  'lt',
  'lte',
  'is_null',
  'is_not_null',
] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

export const GRAINS = ['day', 'week', 'month', 'quarter', 'year'] as const;
export type Grain = (typeof GRAINS)[number];

export const METRIC_FORMATS = [
  'number',
  'currency',
  'percent',
  'duration',
] as const;
export type MetricFormat = (typeof METRIC_FORMATS)[number];

export const BETTER_WHEN = ['higher', 'lower', 'neither'] as const;
export type BetterWhen = (typeof BETTER_WHEN)[number];

export const CARDINALITIES = ['many_to_one', 'one_to_one'] as const;
export type Cardinality = (typeof CARDINALITIES)[number];

/** What a metric does with a column; decides which masks it survives (02 §3). */
export const USE_ROLES = [
  'amount',
  'counted',
  'distinct',
  'condition',
  'key',
] as const;
export type UseRole = (typeof USE_ROLES)[number];

export const MAX_METRICS = 200;
/** What the canvas and `VisualQuerySpec` allow. */
export const MAX_LINKED_TABLES = 12;
const MAX_LINKS = 60;
const MAX_CONDITIONS = 10;
const MAX_VALUES = 100;
const MAX_KEY = 8;
export const MAX_FORMULA = 4_000;
export const METRIC_NAME = /^[a-z][a-z0-9_]{0,62}$/;

export type ConditionValue = string | number | boolean;

export interface MetricCondition {
  column: string;
  op: ConditionOp;
  values: ConditionValue[];
}

export type Calculation =
  | {
      kind: 'simple';
      aggregation: Aggregation;
      column: string | null;
      where: MetricCondition[];
    }
  | { kind: 'formula'; sql: string };

export interface MetricUse {
  port: string;
  column: string;
  as: UseRole;
}

/** What a file said for another tool: kept and written again, never used. */
export interface KeptExtension {
  vendor_name: string;
  data: Record<string, unknown>;
}
interface Kept {
  extensions?: KeptExtension[];
}

export interface SemanticTable extends Kept {
  key: string[];
  /** From the check: when, and whether the key stays unique when hashed. */
  keyChecked: { at: string; hashSafe: boolean } | null;
  /** First choice for "by month". */
  timeColumn: string | null;
  columns: Record<
    string,
    Kept & { label?: string; description?: string; groupBy?: boolean }
  >;
  /** The business object its rows are (03 §5). */
  holds: { termKey: string; properties: Record<string, string> } | null;
}

export interface SemanticLink extends Kept {
  id: string;
  name: string;
  from: string;
  to: string;
  fromColumns: string[];
  toColumns: string[];
  cardinality: Cardinality;
  /** From the check: hashed values lead to the same rows as clear ones. */
  hashSafe: boolean;
}

export interface SemanticMetric extends Kept {
  id: string;
  name: string;
  label: string;
  description: string;
  /** Null for a metric over several tables. */
  table: string | null;
  calculation: Calculation;
  /**
   * How a file said it in the language of another tool. It calculates nothing:
   * somebody writes the formula from it, and then it is gone.
   */
  foreignFormula?: { dialect: string; expression: string };
  unit: string | null;
  format: MetricFormat;
  decimals: number;
  betterWhen: BetterWhen;
  termId: string | null;
  /** From the check: its SQL, and every column a reader needs for it. */
  sql: string | null;
  uses: MetricUse[];
}

export interface ProductSemantics extends Kept {
  tables: Record<string, SemanticTable>;
  links: SemanticLink[];
  metrics: SemanticMetric[];
}

/** An output port as the metrics see it. */
export interface SemanticPort {
  id: string;
  portName: string;
  displayName: string;
  columns: { name: string; type: string }[];
}

/** Too much, or not readable at all: it cannot even be a draft. */
export class SemanticsError extends Error {}

export const EMPTY_SEMANTICS: ProductSemantics = Object.freeze({
  tables: {},
  links: [],
  metrics: [],
});

// ── reading ──────────────────────────────────────────────────────────────

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const oneOf = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

const names = (value: unknown): string[] =>
  Array.isArray(value)
    ? [...new Set(value.map((v) => text(v, 255)).filter(Boolean))]
    : [];

/** Columns of a link: pairs, so a repeated name stays where it is. */
const pairNames = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((v) => text(v, 255)) : [];

function readCondition(raw: unknown): MetricCondition[] {
  if (!isObject(raw)) return [];
  const op = raw.op as ConditionOp;
  if (!CONDITION_OPS.includes(op)) {
    throw new SemanticsError(`There is no condition called ${String(op)}.`);
  }
  const values = Array.isArray(raw.values)
    ? raw.values.filter(
        (v): v is ConditionValue =>
          typeof v === 'string' ||
          typeof v === 'boolean' ||
          (typeof v === 'number' && Number.isFinite(v)),
      )
    : [];
  if (values.length > MAX_VALUES) {
    throw new SemanticsError(
      `A condition compares with at most ${MAX_VALUES} values.`,
    );
  }
  return [{ column: text(raw.column, 255), op, values }];
}

function readCalculation(raw: unknown): Calculation {
  if (isObject(raw) && raw.kind === 'formula') {
    const sql = typeof raw.sql === 'string' ? raw.sql.trim() : '';
    if (sql.length > MAX_FORMULA) {
      throw new SemanticsError(
        `A formula has at most ${MAX_FORMULA.toLocaleString('en')} characters.`,
      );
    }
    return { kind: 'formula', sql };
  }
  const simple = isObject(raw) ? raw : {};
  const where = Array.isArray(simple.where) ? simple.where : [];
  if (where.length > MAX_CONDITIONS) {
    throw new SemanticsError(
      `A calculation has at most ${MAX_CONDITIONS} conditions.`,
    );
  }
  const aggregation = oneOf(simple.aggregation, AGGREGATIONS, 'sum');
  return {
    kind: 'simple',
    aggregation,
    column:
      aggregation === 'count_rows' ? null : text(simple.column, 255) || null,
    where: where.flatMap(readCondition),
  };
}

function readForeign(
  metric: Record<string, unknown>,
): Pick<SemanticMetric, 'foreignFormula'> {
  const { foreignFormula: raw, calculation } = metric;
  if (!isObject(raw)) return {};
  const expression = text(raw.expression, MAX_FORMULA);
  const isWritten =
    !isObject(calculation) ||
    calculation.kind !== 'formula' ||
    text(calculation.sql, 1) !== '';
  return expression && !isWritten
    ? { foreignFormula: { dialect: text(raw.dialect, 60), expression } }
    : {};
}

const MAX_EXTENSIONS = 20;
const MAX_EXTENSION = 20_000;

function readKept(raw: Record<string, unknown>): Kept {
  if (!Array.isArray(raw.extensions)) return {};
  const extensions = raw.extensions
    .flatMap((one): KeptExtension[] => {
      if (!isObject(one) || !isObject(one.data)) return [];
      const vendor_name = text(one.vendor_name, 60);
      return vendor_name && JSON.stringify(one.data).length <= MAX_EXTENSION
        ? [{ vendor_name, data: one.data }]
        : [];
    })
    .slice(0, MAX_EXTENSIONS);
  return extensions.length ? { extensions } : {};
}

function readUses(raw: unknown): MetricUse[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((use): MetricUse[] =>
    isObject(use) &&
    typeof use.port === 'string' &&
    typeof use.column === 'string' &&
    (USE_ROLES as readonly unknown[]).includes(use.as)
      ? [{ port: use.port, column: use.column, as: use.as as UseRole }]
      : [],
  );
}

function read(value: unknown, trusted: boolean): ProductSemantics {
  const raw = isObject(value) ? value : {};
  const metrics = Array.isArray(raw.metrics) ? raw.metrics : [];
  const links = Array.isArray(raw.links) ? raw.links : [];
  const tables = isObject(raw.tables) ? raw.tables : {};
  if (metrics.length > MAX_METRICS) {
    throw new SemanticsError(
      `A Data Product has at most ${MAX_METRICS} metrics.`,
    );
  }
  if (links.length > MAX_LINKS) {
    throw new SemanticsError(`A Data Product has at most ${MAX_LINKS} links.`);
  }
  const ids = new Set<string>();
  const id = (wanted: unknown): string => {
    const given = text(wanted, 64);
    const found = given && !ids.has(given) ? given : randomUUID();
    ids.add(found);
    return found;
  };
  return {
    tables: Object.fromEntries(
      Object.entries(tables).flatMap(([port, table]) => {
        if (!isObject(table)) return [];
        const checked = isObject(table.keyChecked) ? table.keyChecked : null;
        const holds = isObject(table.holds) ? table.holds : null;
        const termKey = text(holds?.termKey, 200);
        return [
          [
            port,
            {
              key: names(table.key).slice(0, MAX_KEY),
              keyChecked:
                trusted && checked
                  ? {
                      at: text(checked.at, 40),
                      hashSafe: checked.hashSafe === true,
                    }
                  : null,
              timeColumn: text(table.timeColumn, 255) || null,
              columns: readColumns(table.columns),
              holds: termKey
                ? {
                    termKey,
                    properties: Object.fromEntries(
                      Object.entries(
                        isObject(holds?.properties) ? holds.properties : {},
                      ).flatMap(([property, column]) =>
                        text(column, 255)
                          ? [[property, text(column, 255)]]
                          : [],
                      ),
                    ),
                  }
                : null,
              ...readKept(table),
            } satisfies SemanticTable,
          ],
        ];
      }),
    ),
    links: links.filter(isObject).map((link) => ({
      id: id(link.id),
      name: text(link.name, 120),
      from: text(link.from, 64),
      to: text(link.to, 64),
      fromColumns: pairNames(link.fromColumns).slice(0, MAX_KEY),
      toColumns: pairNames(link.toColumns).slice(0, MAX_KEY),
      cardinality: oneOf(link.cardinality, CARDINALITIES, 'many_to_one'),
      hashSafe: trusted && link.hashSafe === true,
      ...readKept(link),
    })),
    metrics: metrics.filter(isObject).map((metric) => ({
      id: id(metric.id),
      name: text(metric.name, 120),
      label: text(metric.label, 120),
      description: text(metric.description, 2_000),
      table: text(metric.table, 64) || null,
      calculation: readCalculation(metric.calculation),
      unit: text(metric.unit, 40) || null,
      format: oneOf(metric.format, METRIC_FORMATS, 'number'),
      decimals:
        typeof metric.decimals === 'number' &&
        Number.isInteger(metric.decimals) &&
        metric.decimals >= 0 &&
        metric.decimals <= 6
          ? metric.decimals
          : 0,
      betterWhen: oneOf(metric.betterWhen, BETTER_WHEN, 'neither'),
      termId: text(metric.termId, 64) || null,
      ...readForeign(metric),
      sql: trusted ? text(metric.sql, MAX_FORMULA * 4) || null : null,
      uses: trusted ? readUses(metric.uses) : [],
      ...readKept(metric),
    })),
    ...readKept(raw),
  };
}

function readColumns(value: unknown): SemanticTable['columns'] {
  if (!isObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([name, raw]) => {
      if (!isObject(raw)) return [];
      const label = text(raw.label, 120);
      const description = text(raw.description, 2_000);
      const out = {
        ...(label ? { label } : {}),
        ...(description ? { description } : {}),
        ...(typeof raw.groupBy === 'boolean' ? { groupBy: raw.groupBy } : {}),
        ...readKept(raw),
      };
      return Object.keys(out).length ? [[name, out]] : [];
    }),
  );
}

/** What is stored; anything unreadable is nothing, never an error. */
export function parseSemantics(value: unknown): ProductSemantics {
  try {
    return read(value, true);
  } catch {
    return { tables: {}, links: [], metrics: [] };
  }
}

/**
 * What a person or an agent sent for the draft. It may be unfinished
 * ({@link problemsOf} says what is missing); what only the check may say
 * (`uses`, `sql`, `keyChecked`, `hashSafe`) is dropped.
 */
export function readDraftSemantics(value: unknown): ProductSemantics {
  return read(value, false);
}

// ── what is wrong ────────────────────────────────────────────────────────

export const PROBLEM_CODES = [
  'name_invalid',
  'name_taken',
  'label_missing',
  'description_missing',
  'table_missing',
  'port_gone',
  'column_missing',
  'column_gone',
  'not_a_number',
  'value_missing',
  'formula_missing',
  'key_missing',
  'link_incomplete',
  'link_not_key',
  'ambiguous',
  'too_many_tables',
  // What a table is said to hold (03 §5):
  'object_unknown',
  'object_column_missing',
  'object_column_gone',
  // Only the check can say these:
  'key_not_unique',
  'key_empty',
  'link_no_match',
  'needs_clear',
  'needs_all_rows',
  'not_readable',
  'calculation',
] as const;
export type ProblemCode = (typeof PROBLEM_CODES)[number];

export interface SemanticProblem {
  code: ProblemCode;
  /** In English, for agents and the API; the app has its own words. */
  message: string;
  metricId?: string;
  linkId?: string;
  portId?: string;
  column?: string;
  /** Numbers and the compiler's words, for the person who ran the check. */
  detail?: string;
}

const NUMBERS =
  /^(TINYINT|SMALLINT|INTEGER|INT|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UBIGINT|UHUGEINT|FLOAT|REAL|DOUBLE|DECIMAL|NUMERIC)(\(\d+(,\s*\d+)?\))?$/i;
/** Only what is surely no number: a table built elsewhere has its own names. */
const NOT_NUMBERS =
  /^(VARCHAR|CHAR|TEXT|STRING|BOOL|DATE|TIME|UUID|BLOB|JSON|STRUCT|MAP|INTERVAL)|\]$/i;
const TIMES = /^(DATE|TIMESTAMP|DATETIME)/i;

export const isNumberType = (type: string): boolean =>
  NUMBERS.test(type.trim());
export const isTimeType = (type: string): boolean =>
  TIMES.test(type.trim()) && !type.trim().endsWith(']');

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const columnOf = (port: SemanticPort | undefined, name: string) =>
  port?.columns.find((column) => sameName(column.name, name));

export const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.some((y) => sameName(x, y)));

/** Everything that keeps these metrics from being published, without a query. */
export function problemsOf(
  semantics: ProductSemantics,
  ports: readonly SemanticPort[],
): SemanticProblem[] {
  const out: SemanticProblem[] = [];
  const portOf = new Map(ports.map((port) => [port.id, port]));
  const shown = (id: string) => portOf.get(id)?.displayName ?? 'a table';

  for (const [portId, table] of Object.entries(semantics.tables)) {
    const port = portOf.get(portId);
    if (!port) {
      // Left over from a port that is gone: only in the way when still used.
      continue;
    }
    for (const column of table.key) {
      if (!columnOf(port, column)) {
        out.push({
          code: 'column_gone',
          portId,
          column,
          message: `The key of ${port.displayName} names ${column}, which is not there.`,
        });
      }
    }
  }

  const needKey = new Set<string>();
  for (const link of semantics.links) {
    const [from, to] = [portOf.get(link.from), portOf.get(link.to)];
    if (!from || !to) {
      out.push({
        code: 'port_gone',
        linkId: link.id,
        message: 'A link leads from or to a table that is not there.',
      });
      continue;
    }
    if (
      !link.fromColumns.length ||
      link.fromColumns.length !== link.toColumns.length ||
      [...link.fromColumns, ...link.toColumns].some((name) => !name) ||
      from.id === to.id
    ) {
      out.push({
        code: 'link_incomplete',
        linkId: link.id,
        message: `The link from ${from.displayName} to ${to.displayName} needs a column on both sides.`,
      });
      continue;
    }
    const gone = [
      ...link.fromColumns.filter((name) => !columnOf(from, name)),
      ...link.toColumns.filter((name) => !columnOf(to, name)),
    ];
    if (gone.length) {
      out.push({
        code: 'column_gone',
        linkId: link.id,
        column: gone[0],
        message: `The link from ${from.displayName} to ${to.displayName} uses ${gone[0]}, which is not there.`,
      });
      continue;
    }
    needKey.add(to.id);
    const ends: [SemanticPort, string[]][] = [[to, link.toColumns]];
    if (link.cardinality === 'one_to_one') {
      needKey.add(from.id);
      ends.push([from, link.fromColumns]);
    }
    for (const [port, columns] of ends) {
      const key = semantics.tables[port.id]?.key ?? [];
      if (key.length && !sameSet(key, columns)) {
        out.push({
          code: 'link_not_key',
          linkId: link.id,
          portId: port.id,
          message: `The link from ${from.displayName} to ${to.displayName} has to lead to the key of ${port.displayName}.`,
        });
      }
    }
  }

  const taken = new Map<string, number>();
  for (const { name } of semantics.metrics) {
    taken.set(name, (taken.get(name) ?? 0) + 1);
  }
  for (const metric of semantics.metrics) {
    const label = metric.label || metric.name || 'A metric';
    const say = (code: ProblemCode, message: string, column?: string) =>
      out.push({
        code,
        metricId: metric.id,
        ...(column ? { column } : {}),
        message,
      });
    if (!METRIC_NAME.test(metric.name)) {
      say(
        'name_invalid',
        `${label}: the name has small letters, digits and _ and starts with a letter.`,
      );
    } else if ((taken.get(metric.name) ?? 0) > 1) {
      say('name_taken', `Two metrics are called ${metric.name}.`);
    }
    if (!metric.label) say('label_missing', `${label} needs a label.`);
    if (!metric.description) {
      say('description_missing', `${label} needs a description.`);
    }
    const port = metric.table ? portOf.get(metric.table) : undefined;
    if (metric.table && !port) {
      say('port_gone', `The table of ${label} is not there any more.`);
      continue;
    }
    if (port) needKey.add(port.id);
    const { calculation } = metric;
    if (calculation.kind === 'formula') {
      if (!calculation.sql) {
        say('formula_missing', `${label} needs a formula.`);
      }
      continue;
    }
    if (!port) {
      say('table_missing', `${label} needs a table.`);
      continue;
    }
    if (calculation.aggregation !== 'count_rows') {
      const column = columnOf(port, calculation.column ?? '');
      if (!calculation.column) {
        say('column_missing', `${label} needs a column.`);
      } else if (!column) {
        say(
          'column_gone',
          `${label} uses ${calculation.column}, which is not in ${port.displayName}.`,
          calculation.column,
        );
      } else if (
        ['sum', 'avg'].includes(calculation.aggregation) &&
        NOT_NUMBERS.test(column.type.trim())
      ) {
        say(
          'not_a_number',
          `${label} adds up ${column.name}, which holds no numbers.`,
          column.name,
        );
      }
    }
    for (const condition of calculation.where) {
      if (!columnOf(port, condition.column)) {
        say(
          condition.column ? 'column_gone' : 'column_missing',
          `A condition of ${label} needs a column of ${port.displayName}.`,
          condition.column,
        );
      } else if (
        !condition.op.startsWith('is_') &&
        (!condition.values.length ||
          (!condition.op.endsWith('in') && condition.values.length !== 1))
      ) {
        say(
          'value_missing',
          `A condition of ${label} needs a value.`,
          condition.column,
        );
      }
    }
  }

  for (const portId of needKey) {
    if (!semantics.tables[portId]?.key.length) {
      out.push({
        code: 'key_missing',
        portId,
        message: `${shown(portId)} needs a key: the columns that identify one row.`,
      });
    }
  }
  const linked = new Set(semantics.links.flatMap((l) => [l.from, l.to]));
  if (linked.size > MAX_LINKED_TABLES) {
    out.push({
      code: 'too_many_tables',
      message: `At most ${MAX_LINKED_TABLES} tables can be linked.`,
    });
  } else {
    for (const [from, to] of ambiguousPairs(semantics.links)) {
      out.push({
        code: 'ambiguous',
        portId: from,
        message: `Two ways lead from ${shown(from)} to ${shown(to)}. Remove one link.`,
      });
    }
  }
  return out;
}

// ── links ────────────────────────────────────────────────────────────────

function stepsOf(links: readonly SemanticLink[]) {
  const steps = new Map<string, { to: string; link: SemanticLink }[]>();
  const add = (from: string, to: string, link: SemanticLink) => {
    if (from === to) return;
    steps.set(from, [...(steps.get(from) ?? []), { to, link }]);
  };
  for (const link of links) {
    add(link.from, link.to, link);
    if (link.cardinality === 'one_to_one') add(link.to, link.from, link);
  }
  return steps;
}

/** Every table reachable from `start`, with the number of ways (at most 2). */
function waysFrom(
  start: string,
  steps: ReturnType<typeof stepsOf>,
): Map<string, { ways: number; links: SemanticLink[] }> {
  const found = new Map<string, { ways: number; links: SemanticLink[] }>();
  // Bounded: a dense graph has more ways than anyone needs to count.
  let budget = 20_000;
  const walk = (
    at: string,
    seen: ReadonlySet<string>,
    path: SemanticLink[],
  ) => {
    for (const { to, link } of steps.get(at) ?? []) {
      if (seen.has(to) || (budget -= 1) < 0) continue;
      const known = found.get(to);
      found.set(to, {
        ways: Math.min(2, (known?.ways ?? 0) + 1),
        links: known?.links ?? [...path, link],
      });
      walk(to, new Set([...seen, to]), [...path, link]);
    }
  };
  walk(start, new Set([start]), []);
  return found;
}

function ambiguousPairs(links: readonly SemanticLink[]): [string, string][] {
  const steps = stepsOf(links);
  return [...steps.keys()].flatMap((from) =>
    [...waysFrom(from, steps)]
      .filter(([, { ways }]) => ways > 1)
      .map(([to]): [string, string] => [from, to]),
  );
}

/** The tables a metric starts from: where the check found its keys. */
export function homesOf(metric: SemanticMetric): string[] {
  const homes = metric.uses
    .filter((use) => use.as === 'key')
    .map((use) => use.port);
  return [
    ...new Set(homes.length ? homes : metric.table ? [metric.table] : []),
  ];
}

/** The tables a metric can be split and filtered by. */
export function reachableFrom(
  metric: SemanticMetric,
  links: readonly SemanticLink[],
): string[] {
  const steps = stepsOf(links);
  const [first, ...rest] = homesOf(metric).map(
    (home) => new Set([home, ...waysFrom(home, steps).keys()]),
  );
  return first
    ? [...first].filter((id) => rest.every((set) => set.has(id)))
    : [];
}

/**
 * The ports a metric may read, before a check said so: its own table and
 * every `table.` its formula names.
 */
export function namedPorts(
  metric: SemanticMetric,
  ports: readonly SemanticPort[],
): string[] {
  const { calculation } = metric;
  const sql = calculation.kind === 'formula' ? calculation.sql : '';
  const named = new Set(
    [...sql.matchAll(/"?([A-Za-z_][A-Za-z0-9_]*)"?\s*\./g)].map((match) =>
      match[1].toLowerCase(),
    ),
  );
  return ports
    .filter(
      (port) =>
        port.id === metric.table || named.has(port.portName.toLowerCase()),
    )
    .map((port) => port.id);
}

/** The tables a question reads, those on the way between them included. */
export function portsFor(
  semantics: ProductSemantics,
  asked: readonly SemanticMetric[],
  others: readonly string[],
): string[] {
  const steps = stepsOf(semantics.links);
  const out = new Set<string>(others);
  for (const home of asked.flatMap(homesOf)) {
    out.add(home);
    const ways = waysFrom(home, steps);
    for (const target of others) {
      for (const link of ways.get(target)?.links ?? []) {
        out.add(link.from);
        out.add(link.to);
      }
    }
  }
  return [...out];
}

// ── versions ─────────────────────────────────────────────────────────────

export interface SemanticChange {
  /** `model`: what other tools keep about all of it; it has no name. */
  what: 'metric' | 'link' | 'key' | 'table' | 'model';
  change: 'added' | 'removed' | 'renamed' | 'calculation' | 'unit' | 'text';
  /** The name people see. */
  name: string;
  from?: string;
}

/**
 * What changed between two states and what that makes the next version: a
 * number that means something else is major, a new one minor, words patch.
 * Null: nothing changed.
 */
export function compareSemantics(
  before: ProductSemantics,
  after: ProductSemantics,
  nameOf: (portId: string) => string = (id) => id,
): { bump: VersionBump | null; changes: SemanticChange[] } {
  const major: SemanticChange[] = [];
  const minor: SemanticChange[] = [];
  const patch: SemanticChange[] = [];

  const old = new Map(before.metrics.map((metric) => [metric.id, metric]));
  // A metric deleted and written again under its name is the same to readers.
  const oldByName = new Map(
    before.metrics.map((metric) => [metric.name, metric]),
  );
  const met = new Set<string>();
  for (const metric of after.metrics) {
    const known = old.get(metric.id) ?? oldByName.get(metric.name);
    const name = metric.label || metric.name;
    if (!known || met.has(known.id)) {
      minor.push({ what: 'metric', change: 'added', name });
      continue;
    }
    met.add(known.id);
    if (known.name !== metric.name) {
      major.push({ what: 'metric', change: 'renamed', name, from: known.name });
    }
    if (
      known.table !== metric.table ||
      !same(known.calculation, metric.calculation)
    ) {
      major.push({ what: 'metric', change: 'calculation', name });
    }
    if (known.unit !== metric.unit) {
      major.push({
        what: 'metric',
        change: 'unit',
        name,
        ...(known.unit ? { from: known.unit } : {}),
      });
    }
    const words = (m: SemanticMetric) => [
      m.label,
      m.description,
      m.format,
      m.decimals,
      m.betterWhen,
      m.termId,
      m.extensions ?? null,
    ];
    if (!same(words(known), words(metric))) {
      patch.push({ what: 'metric', change: 'text', name });
    }
  }
  for (const metric of before.metrics) {
    if (!met.has(metric.id)) {
      major.push({
        what: 'metric',
        change: 'removed',
        name: metric.label || metric.name,
      });
    }
  }

  const shape = (link: SemanticLink) =>
    JSON.stringify([
      link.from,
      link.to,
      link.fromColumns.map((c, i) => [c, link.toColumns[i]]).sort(),
      link.cardinality,
    ]);
  const shapes = (list: readonly SemanticLink[]) =>
    new Map(list.map((link) => [shape(link), link]));
  const [linksBefore, linksAfter] = [shapes(before.links), shapes(after.links)];
  const linkName = (link: SemanticLink) =>
    link.name || `${nameOf(link.from)} → ${nameOf(link.to)}`;
  for (const [key, link] of linksAfter) {
    const known = linksBefore.get(key);
    if (!known) {
      minor.push({ what: 'link', change: 'added', name: linkName(link) });
    } else if (
      known.name !== link.name ||
      !same(known.extensions ?? null, link.extensions ?? null)
    ) {
      patch.push({ what: 'link', change: 'text', name: linkName(link) });
    }
  }
  for (const [key, link] of linksBefore) {
    if (!linksAfter.has(key)) {
      major.push({ what: 'link', change: 'removed', name: linkName(link) });
    }
  }

  for (const port of new Set([
    ...Object.keys(before.tables),
    ...Object.keys(after.tables),
  ])) {
    const [a, b] = [before.tables[port], after.tables[port]];
    const [keyBefore, keyAfter] = [a?.key ?? [], b?.key ?? []];
    if (!sameSet(keyBefore, keyAfter)) {
      const change = { what: 'key' as const, name: nameOf(port) };
      if (keyBefore.length) major.push({ ...change, change: 'calculation' });
      else minor.push({ ...change, change: 'added' });
    }
    const words = (table: SemanticTable | undefined) => [
      table?.timeColumn ?? null,
      table?.columns ?? {},
      table?.holds ?? null,
      table?.extensions ?? null,
    ];
    if (!same(words(a), words(b))) {
      patch.push({ what: 'table', change: 'text', name: nameOf(port) });
    }
  }

  if (!same(before.extensions ?? null, after.extensions ?? null)) {
    patch.push({ what: 'model', change: 'text', name: '' });
  }

  return {
    bump: major.length
      ? 'major'
      : minor.length
        ? 'minor'
        : patch.length
          ? 'patch'
          : null,
    changes: [...major, ...minor, ...patch],
  };
}

/**
 * What publishing a draft would change for readers. Null when nothing: also
 * when a version that is still served has exactly this already.
 */
export function unpublishedSemantics(
  published: ProductSemantics,
  draft: ProductSemantics,
  versions: readonly { status: string; semanticsSnapshot: unknown }[],
  nameOf: (portId: string) => string,
): { bump: VersionBump; changes: SemanticChange[] } | null {
  const { bump, changes } = compareSemantics(published, draft, nameOf);
  if (!bump) return null;
  const known = versions.some(
    (version) =>
      version.status === 'served' &&
      !compareSemantics(parseSemantics(version.semanticsSnapshot), draft).bump,
  );
  return known ? null : { bump, changes };
}

/** Equal as JSON, whatever the order of the keys. */
export function same(a: unknown, b: unknown): boolean {
  const sorted = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(sorted)
      : isObject(value)
        ? Object.fromEntries(
            Object.keys(value)
              .sort()
              .map((key) => [key, sorted(value[key])]),
          )
        : value;
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
}

// ── ports that change ────────────────────────────────────────────────────

/**
 * What a release of ports would break: metrics and links over a column that
 * goes away or gets another type, or over a port that goes away.
 */
export function brokenBy(
  semantics: ProductSemantics,
  before: readonly SemanticPort[],
  after: readonly SemanticPort[],
): { metrics: SemanticMetric[]; links: SemanticLink[] } {
  const [was, will] = [before, after].map(
    (ports) => new Map(ports.map((port) => [port.id, port])),
  );
  const breaks = (portId: string, name: string): boolean => {
    const next = columnOf(will.get(portId), name);
    if (!next) return true;
    const old = columnOf(was.get(portId), name);
    return Boolean(old?.type && next.type && old.type !== next.type);
  };
  return {
    metrics: semantics.metrics.filter(
      (metric) =>
        (metric.table !== null && !will.has(metric.table)) ||
        metric.uses.some((use) => breaks(use.port, use.column)),
    ),
    links: semantics.links.filter(
      (link) =>
        link.fromColumns.some((name) => breaks(link.from, name)) ||
        link.toColumns.some((name) => breaks(link.to, name)),
    ),
  };
}

/** The metrics that still work once `broken` and what is gone is left out. */
export function withoutBroken(
  semantics: ProductSemantics,
  broken: ReturnType<typeof brokenBy>,
  ports: readonly SemanticPort[],
): ProductSemantics {
  const gone = new Set(broken.metrics.map((metric) => metric.id));
  const cut = new Set(broken.links.map((link) => link.id));
  const there = new Map(ports.map((port) => [port.id, port]));
  return {
    ...semantics,
    metrics: semantics.metrics.filter((metric) => !gone.has(metric.id)),
    links: semantics.links.filter((link) => !cut.has(link.id)),
    tables: Object.fromEntries(
      Object.entries(semantics.tables).flatMap(([id, table]) => {
        const port = there.get(id);
        if (!port) return [];
        const whole = table.key.every((name) => columnOf(port, name));
        return [
          [
            id,
            {
              ...table,
              key: whole ? table.key : [],
              keyChecked: whole ? table.keyChecked : null,
              timeColumn:
                table.timeColumn && columnOf(port, table.timeColumn)
                  ? table.timeColumn
                  : null,
              holds: table.holds && {
                ...table.holds,
                properties: Object.fromEntries(
                  Object.entries(table.holds.properties).filter(([, name]) =>
                    columnOf(port, name),
                  ),
                ),
              },
            },
          ],
        ];
      }),
    ),
  };
}

// ── who can use a metric ─────────────────────────────────────────────────

export type ColumnState = 'clear' | 'hidden' | MaskKind;

/** How one person reads one port, from the catalog. */
export interface PortAccess {
  /** Not a reader, or the port cannot be read by anyone now. */
  state: 'readable' | 'no_access' | 'unavailable';
  stateOf: (column: string) => ColumnState;
  rowFiltered: boolean;
}

export const READINESS = [
  'ready',
  'ready_filtered',
  'refused',
  'no_access',
  'unavailable',
] as const;
export type ReadinessState = (typeof READINESS)[number];

export interface Readiness {
  state: ReadinessState;
  /** Why not: a code of the worker (02 §5). Never names a hidden column. */
  code?:
    | 'metric_masked'
    | 'metric_key_masked'
    | 'metric_hidden_column'
    | 'metric_no_access';
  /** The table it is about. */
  portId?: string;
  /** A masked column: the person sees that it is there. */
  column?: string;
}

/**
 * One cell of the mask table (02 §3), as `guard.py` decides it in the worker;
 * apps/cli/tests/fixtures/metric_masks.json holds both to the same answers.
 */
export function survives(
  role: UseRole,
  state: ColumnState,
  column: { textLike: boolean; onlyKey: boolean; keyHashSafe: boolean },
): boolean {
  if (state === 'clear') return true;
  if (state !== 'hash') return false;
  switch (role) {
    case 'key':
      return column.keyHashSafe || !column.textLike;
    case 'counted':
      return true;
    case 'distinct':
      return !column.textLike || (column.onlyKey && column.keyHashSafe);
    default:
      return false;
  }
}

const PLAIN_WORDS = new Set(
  (
    'TINYINT SMALLINT INTEGER INT BIGINT HUGEINT UTINYINT USMALLINT UINTEGER ' +
    'UBIGINT UHUGEINT DATE BOOLEAN BOOL'
  ).split(' '),
);

/**
 * Text, floats and types nobody knows: hashing may bring values together.
 * The same types as `Column.family` in apps/cli/src/query/semantic/model.py,
 * held together by the `types` of metric_masks.json.
 */
export const isTextLike = (type: string): boolean => {
  const name = type.trim().toUpperCase();
  if (name.endsWith(']')) return true;
  return !(
    PLAIN_WORDS.has(name) ||
    /^(DECIMAL|NUMERIC)(\([^(]*)?$/.test(name) ||
    /^(TIMESTAMP|DATETIME)/.test(name)
  );
};

/** Whether this person gets a number, without asking the worker (01 §8). */
export function readinessOf(
  metric: SemanticMetric,
  semantics: ProductSemantics,
  ports: ReadonlyMap<string, SemanticPort>,
  access: ReadonlyMap<string, PortAccess>,
): Readiness {
  const homes = homesOf(metric);
  const needed = [...new Set([...homes, ...metric.uses.map((u) => u.port)])];
  if (!needed.length) return { state: 'unavailable' };
  for (const state of ['unavailable', 'no_access'] as const) {
    const portId = needed.find(
      (id) => (access.get(id)?.state ?? 'unavailable') === state,
    );
    if (portId) {
      return {
        state,
        portId,
        ...(state === 'no_access' ? { code: 'metric_no_access' as const } : {}),
      };
    }
  }
  // Hidden columns first: nothing may be said about them.
  for (const use of metric.uses) {
    if (access.get(use.port)!.stateOf(use.column) === 'hidden') {
      return { state: 'refused', code: 'metric_hidden_column' };
    }
  }
  for (const use of metric.uses) {
    const table = semantics.tables[use.port];
    const ok = survives(use.as, access.get(use.port)!.stateOf(use.column), {
      textLike: isTextLike(
        columnOf(ports.get(use.port), use.column)?.type ?? '',
      ),
      onlyKey: sameSet(table?.key ?? [], [use.column]),
      keyHashSafe: table?.keyChecked?.hashSafe === true,
    });
    if (!ok) {
      return {
        state: 'refused',
        code: use.as === 'key' ? 'metric_key_masked' : 'metric_masked',
        portId: use.port,
        column: use.column,
      };
    }
  }
  return {
    state: needed.some((id) => access.get(id)!.rowFiltered)
      ? 'ready_filtered'
      : 'ready',
  };
}

// ── what the worker gets ─────────────────────────────────────────────────

/** `metricQuery.model` of a job request (apps/cli/src/query/semantic/model.py). */
export function workerModel(
  semantics: ProductSemantics,
  ports: readonly (SemanticPort & { sqlName: [string, string, string] })[],
  options: { explain?: boolean } = {},
): Record<string, unknown> {
  const nameOf = new Map(ports.map((port) => [port.id, port.portName]));
  return {
    ...(options.explain ? { explain: true } : {}),
    tables: ports.map((port) => {
      const table = semantics.tables[port.id];
      return {
        name: port.portName,
        sqlName: port.sqlName,
        key: table?.key ?? [],
        keyHashSafe: table?.keyChecked?.hashSafe === true,
        columns: port.columns.map(({ name, type }) => ({ name, type })),
      };
    }),
    links: semantics.links
      .filter((link) => nameOf.has(link.from) && nameOf.has(link.to))
      .map((link) => ({
        name: link.name || link.id,
        from: nameOf.get(link.from),
        to: nameOf.get(link.to),
        fromColumns: link.fromColumns,
        toColumns: link.toColumns,
        cardinality: link.cardinality,
        hashSafe: link.hashSafe,
      })),
    metrics: semantics.metrics
      .filter((metric) =>
        metric.table
          ? nameOf.has(metric.table)
          : homesOf(metric).every((id) => nameOf.has(id)),
      )
      .map((metric) => ({
        name: metric.name,
        label: metric.label || metric.name,
        table: metric.table ? nameOf.get(metric.table) : null,
        calculation: metric.calculation,
      })),
  };
}

/** What a question calls a metric: `order_lines.net_revenue`, `return_rate`. */
export function referenceOf(
  metric: SemanticMetric,
  portNameOf: (portId: string) => string | undefined,
): string {
  const table = metric.table ? portNameOf(metric.table) : undefined;
  return table ? `${table}.${metric.name}` : metric.name;
}
