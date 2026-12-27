import {
  isNumberType,
  isTextLike,
  type SemanticLink,
  type SemanticPort,
} from './product-semantics';

/** The queries of a check, and what a table's first metrics could be. */
type Table = Pick<SemanticPort, 'columns'> & {
  sqlName: readonly [string, string, string];
};

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;

const typeOf = (table: Pick<SemanticPort, 'columns'>, column: string) =>
  table.columns.find((c) => c.name.toLowerCase() === column.toLowerCase())
    ?.type ?? '';

/** The value as the `hash` mask takes it (`masks.py`): text folded first. */
function folded(table: Table, column: string, alias: string): string {
  const value = `CAST(${alias}.${quoted(column)} AS VARCHAR)`;
  return isTextLike(typeOf(table, column)) ? `lower(trim(${value}))` : value;
}

const tuple = (parts: string[]) =>
  parts.length === 1 ? parts[0] : `(${parts.join(', ')})`;

/** Rows, empty keys, different keys, and different keys once hashed. */
export function keyCounts(table: Table, key: readonly string[]): string {
  const whole = key
    .map((name) => `t.${quoted(name)} IS NOT NULL`)
    .join(' AND ');
  const plain = tuple(key.map((name) => `t.${quoted(name)}`));
  const hashed = tuple(key.map((name) => folded(table, name, 't')));
  return [
    'SELECT count(*) AS "rows",',
    `  count(*) FILTER (WHERE NOT (${whole})) AS "empty",`,
    `  count(DISTINCT ${plain}) FILTER (WHERE ${whole}) AS "different",`,
    `  count(DISTINCT ${hashed}) FILTER (WHERE ${whole}) AS "hashed"`,
    `FROM ${table.sqlName.join('.')} AS t`,
  ].join('\n');
}

/** Rows that name another one, those that find it, and find it once hashed. */
export function linkCounts(
  from: Table,
  to: Table,
  link: Pick<SemanticLink, 'fromColumns' | 'toColumns'>,
): string {
  const [a, b] = [from.sqlName.join('.'), to.sqlName.join('.')];
  const named = link.fromColumns
    .map((name) => `a.${quoted(name)} IS NOT NULL`)
    .join(' AND ');
  const on = (value: (table: Table, name: string, alias: string) => string) =>
    link.fromColumns
      .map(
        (name, i) =>
          `${value(from, name, 'a')} = ${value(to, link.toColumns[i], 'b')}`,
      )
      .join(' AND ');
  const plain = (_: Table, name: string, alias: string) =>
    `${alias}.${quoted(name)}`;
  return [
    'SELECT',
    `  (SELECT count(*) FROM ${a} AS a WHERE ${named}) AS "rows",`,
    `  (SELECT count(*) FROM ${a} AS a JOIN ${b} AS b ON ${on(plain)}) AS "matched",`,
    `  (SELECT count(*) FROM ${a} AS a JOIN ${b} AS b ON ${on(folded)}) AS "hashed"`,
  ].join('\n');
}

export interface SuggestedMetric {
  table: string;
  name: string;
  label: string;
  aggregation: 'count_rows' | 'sum';
  column: string | null;
}

/** Numbers that name or place something: adding them up means nothing. */
const NO_AMOUNT =
  /(^|_)(id|key|no|nr|number|code|zip|postal|plz|year|month|week|day|hour|lat|latitude|lon|lng|longitude|phone|age|rank|position|index|version|pct|percent|percentage|rate|ratio|price)$/i;

const MAX_SUMS = 8;

/** How many rows, and a sum per amount column. */
export function firstMetrics(
  port: SemanticPort,
  keys: readonly string[],
): SuggestedMetric[] {
  const taken = new Set(keys.map((name) => name.toLowerCase()));
  const amounts = port.columns
    .filter(
      (column) =>
        isNumberType(column.type) &&
        !taken.has(column.name.toLowerCase()) &&
        !NO_AMOUNT.test(column.name),
    )
    .slice(0, MAX_SUMS);
  return [
    {
      table: port.id,
      name: metricName(`${port.portName}_count`),
      label: port.displayName,
      aggregation: 'count_rows',
      column: null,
    },
    ...amounts.map((column): SuggestedMetric => ({
      table: port.id,
      name: metricName(column.name),
      label: spelledOut(column.name),
      aggregation: 'sum',
      column: column.name,
    })),
  ];
}

function metricName(text: string): string {
  const name = text
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 63);
  return name || 'metric';
}

function spelledOut(name: string): string {
  const words = metricName(name).replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
