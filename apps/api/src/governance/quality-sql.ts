import { patternProblem } from './quality-pattern';
import { percentOf, type DetectorArguments } from './quality-rules';

/**
 * Library and sql quality rules as one query over a table
 * (docs/prd/GOV-governed-data-assets.md §5.4, G-4): a single SELECT whose
 * columns are the measurements, so a table is read once however many rules
 * it has. The query runs through the SQL job's gate like any other: plain
 * SELECT, allowlisted functions, only this table.
 */
export interface TableRule {
  id: string;
  type: string;
  metric: string;
  columnName: string | null;
  /** The column's type as the scan recorded it, when it did. */
  columnType?: string | null;
  arguments: DetectorArguments;
}

export interface CompiledQuality {
  sql: string;
  /** Rule id → the result column that holds its measurement. */
  aliases: Map<string, string>;
  /** Rule id → why it could not be compiled (an unknown column). */
  errors: Map<string, string>;
}

export const ROWS_ALIAS = 'q__rows';

/** `"my col"`: a quoted identifier, quotes doubled. */
export function ident(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

/** `'it''s'` or a bare number: a literal for IN lists. */
export function literal(value: string | number): string {
  return typeof value === 'number'
    ? String(value)
    : `'${value.replace(/'/g, "''")}'`;
}

/**
 * Why a sql rule's query could leave the parentheses it is measured in, or
 * null when it cannot. The query becomes one column of a larger SELECT
 * (`(<query>) AS q_0`), so an unbalanced `)` or a comment that swallows the
 * closing one would let it add columns of its own, and their rows would be
 * stored. Quotes are tracked so a `)` inside a string does not count;
 * backslash-escaped (`E'…'`) and dollar-quoted strings are refused because
 * their ends are not where a plain scan finds them.
 */
export function scalarQueryProblem(query: string): string | null {
  let depth = 0;
  for (let i = 0; i < query.length; i += 1) {
    const ch = query[i];
    const next = query[i + 1];
    if (ch === "'" || ch === '"') {
      const before = query[i - 1] ?? '';
      if (
        ch === "'" &&
        /[eE]/.test(before) &&
        !/[A-Za-z0-9_]/.test(query[i - 2] ?? '')
      ) {
        return "Escaped strings (E'…') are not allowed in a sql rule.";
      }
      let j = i + 1;
      for (; j < query.length; j += 1) {
        if (query[j] === ch) {
          if (query[j + 1] === ch) {
            j += 1;
            continue;
          }
          break;
        }
      }
      if (j >= query.length) return 'The query has an unclosed quote.';
      i = j;
      continue;
    }
    if ((ch === '-' && next === '-') || (ch === '/' && next === '*')) {
      return 'Comments are not allowed in a sql rule.';
    }
    if (ch === '$' && next === '$') {
      return 'Dollar-quoted strings are not allowed in a sql rule.';
    }
    if (ch === ';') return 'A sql rule is one statement, without ";".';
    if (ch === '(') depth += 1;
    if (ch === ')') {
      depth -= 1;
      if (depth < 0) return 'The query closes a parenthesis it never opened.';
    }
  }
  return depth === 0 ? null : 'The query leaves a parenthesis open.';
}

/**
 * A query job's error as it may be shown or kept with a quality result:
 * quoted literals are cut, since an engine error can quote the value it
 * failed on (`Could not convert string 'jane@…' to INT32`), and a result is
 * read by everyone who sees the asset.
 */
export function redactQueryError(message: string): string {
  return message
    .replace(/'(?:[^']|'')*'/g, "'…'")
    .replace(/"(?:[^"]|"")*"/g, (quoted) =>
      quoted.length > 66 ? '"…"' : quoted,
    );
}

function asText(column: string): string {
  return `CAST(${ident(column)} AS VARCHAR)`;
}

/** COALESCE: a SUM over no rows is NULL, a count of them is 0. */
function countWhere(condition: string): string {
  return `COALESCE(SUM(CASE WHEN ${condition} THEN 1 ELSE 0 END), 0)`;
}

/** Types whose text is the value itself: `1` is never written `1.0`. */
const EXACT_TEXT = /char|text|string|int|long|short|byte|date|time|bool|uuid/;

/**
 * Whether a column's value is one of `values`. They are compared as text, and
 * numbers also as numbers: a DOUBLE 1 reads `1.0` and a DECIMAL `1.00`.
 */
function isOneOf(
  column: string,
  type: string | null,
  values: readonly (string | number)[],
): string {
  const asListed = `${asText(column)} IN (${values
    .map((v) => literal(String(v)))
    .join(', ')})`;
  const numbers = EXACT_TEXT.test((type ?? '').toLowerCase())
    ? []
    : values.filter(
        (v) =>
          /^[+-]?\d+(\.\d+)?$/.test(String(v).trim()) &&
          // Beyond this a DOUBLE takes neighbouring numbers for the same.
          Math.abs(Number(v)) <= Number.MAX_SAFE_INTEGER,
      );
  return numbers.length
    ? `(${asListed} OR COALESCE(TRY_CAST(${asText(column)} AS DOUBLE) IN (${numbers
        .map((v) => String(Number(v)))
        .join(', ')}), FALSE))`
    : asListed;
}

/** A time of day followed by `Z` or an offset: `…T12:00:00+02:00`. */
const WITH_OFFSET = ':.*(Z|[+-][0-9]{2}(:?[0-9]{2})?)$';

/**
 * The newest value of a date column in seconds since 1970, or null when its
 * type cannot hold one (that would fail the query for every rule in it).
 * EPOCH reads a timestamp without a zone as UTC whatever the session's zone
 * is; a cast between the two would not. Dates kept as text are read with the
 * offset they name, which a plain cast to TIMESTAMP drops. A type we do not
 * know is read as text too: what is no date is then null and not an error.
 */
function newestEpoch(column: string, type: string | null): string | null {
  const name = ident(column);
  const t = (type ?? '').toLowerCase();
  if (
    /^(u?(tiny|small|big|huge)?int|integer|long|short|byte|double|float|real|decimal|numeric|number|bool|uuid|blob|binary|bytea|json|struct|map|list|array|object|record)/.test(
      t,
    ) ||
    /^time(?!stamp)/.test(t)
  ) {
    return null;
  }
  if (/^(date|smalldatetime|timestamp)/.test(t)) return `EPOCH(MAX(${name}))`;
  const text = asText(column);
  return (
    `MAX(CASE WHEN REGEXP_MATCHES(${text}, ${literal(WITH_OFFSET)}) ` +
    `THEN EPOCH(TRY_CAST(${text} AS TIMESTAMPTZ)) ` +
    `ELSE EPOCH(TRY_CAST(${text} AS TIMESTAMP)) END)`
  );
}

/** What one rule measures, as an expression over `table`, or an error. */
function expression(
  rule: TableRule,
  table: string,
  columns: ReadonlySet<string>,
): { sql: string } | { error: string } {
  const column = rule.columnName;
  const known = (name: string) => columns.has(name);
  if (column && !known(column)) {
    return { error: `The table has no column ${column}.` };
  }
  const args = rule.arguments ?? {};
  const type = rule.columnType ?? null;
  if (rule.type === 'sql') {
    const problem = scalarQueryProblem(args.query ?? '');
    if (problem) return { error: problem };
    const query = (args.query ?? '')
      .replace(/\{object\}/g, table)
      .replace(/\{property\}/g, column ? ident(column) : '{property}');
    return { sql: `(${query})` };
  }
  switch (rule.metric) {
    case 'rowCount':
      return { sql: 'COUNT(*)' };
    case 'nullValues':
      return { sql: countWhere(`${ident(column!)} IS NULL`) };
    case 'missingValues': {
      const missing = args.missingValues?.length ? args.missingValues : [''];
      return {
        sql: countWhere(
          `${ident(column!)} IS NULL OR ${isOneOf(column!, type, missing)}`,
        ),
      };
    }
    case 'invalidValues': {
      const tests: string[] = [];
      if (args.validValues?.length) {
        tests.push(`NOT ${isOneOf(column!, type, args.validValues)}`);
      }
      if (args.pattern) {
        const problem = patternProblem(args.pattern);
        if (problem) return { error: problem };
        tests.push(
          `NOT REGEXP_MATCHES(${asText(column!)}, ${literal(args.pattern)})`,
        );
      }
      return {
        sql: countWhere(
          `${ident(column!)} IS NOT NULL AND (${tests.join(' OR ')})`,
        ),
      };
    }
    case 'duplicateValues': {
      if (column) {
        return {
          sql: `COUNT(${ident(column)}) - COUNT(DISTINCT ${ident(column)})`,
        };
      }
      const properties = args.properties ?? [];
      const unknown = properties.filter((p) => !known(p));
      if (unknown.length) {
        return { error: `The table has no column ${unknown.join(', ')}.` };
      }
      const list = properties.map(ident).join(', ');
      return {
        sql: `COUNT(*) - (SELECT COUNT(*) FROM (SELECT DISTINCT ${list} FROM ${table}) AS q__distinct)`,
      };
    }
    case 'dataFreshness': {
      const newest = newestEpoch(column!, type);
      return newest
        ? { sql: `(EPOCH(CURRENT_TIMESTAMP) - ${newest}) / 3600.0` }
        : { error: `The column ${column} is not a date or time.` };
    }
    default:
      return { error: `${rule.type}/${rule.metric} cannot be measured here.` };
  }
}

/**
 * One SELECT measuring every rule over `table` (its SQL name,
 * `source.schema.table`), plus the row count percentages are taken of.
 */
export function compileQuality(
  table: string,
  columns: readonly string[],
  rules: readonly TableRule[],
): CompiledQuality {
  const known = new Set(columns);
  const aliases = new Map<string, string>();
  const errors = new Map<string, string>();
  const parts = [`COUNT(*) AS ${ROWS_ALIAS}`];
  rules.forEach((rule, index) => {
    const result = expression(rule, table, known);
    if ('error' in result) {
      errors.set(rule.id, result.error);
      return;
    }
    const alias = `q_${index}`;
    aliases.set(rule.id, alias);
    parts.push(`${result.sql} AS ${alias}`);
  });
  return {
    sql: `SELECT ${parts.join(', ')} FROM ${table}`,
    aliases,
    errors,
  };
}

/** Hours a newest date may lie ahead (clocks, local times) and still count. */
const AHEAD_HOURS = 24;

/** What a rule's number in the query result says, or why it says nothing. */
export function measuredOf(
  rule: { metric: string; unit: string },
  raw: number | null | undefined,
  rows: number | null,
): { value: number; error: null } | { value: null; error: string } {
  const fresh = rule.metric === 'dataFreshness';
  if (raw === undefined || raw === null) {
    return {
      value: null,
      error: fresh
        ? 'No row has a date in this column.'
        : 'The query returned no number for this rule.',
    };
  }
  if (fresh) {
    return raw < -AHEAD_HOURS
      ? {
          value: null,
          error: 'The newest date in this column is in the future.',
        }
      : { value: Math.max(0, raw), error: null };
  }
  return {
    value: rule.unit === 'percent' ? percentOf(raw, rows) : raw,
    error: null,
  };
}

/**
 * The first data row of the job's CSV result, by column name. Values are
 * numbers (or empty); the header is the aliases above.
 */
export function readCsvRow(csv: string): Map<string, number | null> {
  const lines = csv.replace(/\r/g, '').split('\n').filter(Boolean);
  const out = new Map<string, number | null>();
  if (lines.length < 2) return out;
  const split = (line: string) =>
    line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''));
  const header = split(lines[0]);
  const row = split(lines[1]);
  header.forEach((name, i) => {
    const cell = row[i];
    const value = cell === undefined || cell === '' ? null : Number(cell);
    out.set(name, value === null || Number.isFinite(value) ? value : null);
  });
  return out;
}
