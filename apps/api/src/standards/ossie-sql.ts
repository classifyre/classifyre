/**
 * Whether a calculation is in the SQL that Apache Ossie calls portable
 * (`OSSIE_SQL_2026`, core-spec/expression_language.md). A metric of ours is
 * DuckDB SQL, which knows more: written into the portable `sql` of a file, it
 * would promise every other tool something they cannot read. Whatever this
 * does not know word for word is not portable.
 */
const words = (text: string) => new Set(text.trim().split(/\s+/));

const FUNCTIONS = words(`
  SUM COUNT AVG MIN MAX STDDEV STDDEV_POP STDDEV_SAMP VARIANCE VAR_POP VAR_SAMP
  MEDIAN PERCENTILE_CONT PERCENTILE_DISC APPROX_COUNT_DISTINCT APPROX_PERCENTILE
  AGG
  YEAR QUARTER MONTH DAY DAYOFYEAR HOUR MINUTE SECOND EXTRACT DATE_PART
  DATE_TRUNC DATEADD DATEDIFF TO_DATE TO_TIMESTAMP TO_CHAR
  CONCAT LENGTH LOWER UPPER TRIM LTRIM RTRIM LEFT RIGHT SUBSTRING REPLACE
  SPLIT_PART POSITION CHARINDEX CONTAINS STARTSWITH ENDSWITH REGEXP_LIKE
  REGEXP_EXTRACT REGEXP_REPLACE REGEXP_COUNT
  ABS ROUND FLOOR CEIL CEILING TRUNC TRUNCATE MOD SIGN POWER SQRT EXP LN LOG
  LOG10 SIN COS TAN ASIN ACOS ATAN ATAN2 RADIANS DEGREES PI GREATEST LEAST
  IF IFF NULLIF COALESCE IFNULL NVL NVL2 ZEROIFNULL NULLIFZERO CAST TRY_CAST
  ROW_NUMBER RANK DENSE_RANK NTILE PERCENT_RANK CUME_DIST LAG LEAD FIRST_VALUE
  LAST_VALUE NTH_VALUE
`);

/** Words of SQL that a bracket may follow without a call being made. */
const BEFORE_BRACKET = words(`
  AND OR NOT IN BETWEEN LIKE ILIKE CASE WHEN THEN ELSE FILTER WHERE OVER BY
  GROUP DISTINCT FROM
`);

const CAST_TYPES = words(`
  VARCHAR STRING INTEGER INT BIGINT DECIMAL NUMERIC FLOAT DOUBLE BOOLEAN DATE
  TIMESTAMP TIMESTAMP_NTZ TIME
`);

const TYPED_LITERALS = words('DATE TIME TIMESTAMP_NTZ');

/** They would be read as a column otherwise, and are none. */
const NEVER = words(`
  SELECT EXISTS WITH UNION QUALIFY INTERVAL SIMILAR GLOB ESCAPE COLLATE ARRAY
  STRUCT MAP LAMBDA EXCLUDE ANY ALL SOME TIMESTAMPTZ
`);

/** `part` is a bare word there and a text in DuckDB. */
const BARE_PART = words('DATEDIFF DATEADD');

const PARTS = /'(?:[^']|'')*'|"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{N}_$]*|\s+|./gsu;
const SIGN = /[^\s\p{L}\p{N}_$'"()]+/gu;
const SIGNS = words('+ - * / % || = <> != < > <= >= , .');

/** `(*` and `*,` stand together in `COUNT(*)`: signs are read one by one. */
const signsAreKnown = (run: string): boolean => {
  for (let at = 0; at < run.length;) {
    const two = run.slice(at, at + 2);
    if (['//', '**', '--', '/*', '->', '==', '!~'].includes(two)) return false;
    if (SIGNS.has(two)) at += 2;
    else if (SIGNS.has(run[at])) at += 1;
    else return false;
  }
  return true;
};

export function isPortableSql(sql: string): boolean {
  const all: string[] = sql.match(PARTS) ?? [];
  const bare = all
    .map((part) => (/^['"]/.test(part) ? ' ' : part))
    .join('')
    .matchAll(SIGN);
  for (const [run] of bare) if (!signsAreKnown(run)) return false;

  const parts = all.filter((part) => part.trim());
  return parts.every((part, at) => {
    const next = parts[at + 1] ?? '';
    const before = (parts[at - 1] ?? '').toUpperCase();
    if (part.startsWith('"')) return next !== '(';
    // `DATE '2026-01-01'`; any other word before a text is an operator.
    if (part.startsWith("'") || !/^[\p{L}_]/u.test(part)) return true;
    if (before === '.' || next === '.') return next !== '(';
    const word = part.toUpperCase();
    if (word === 'AS') {
      return (
        CAST_TYPES.has(next.toUpperCase()) && /^[()]$/.test(parts[at + 2] ?? '')
      );
    }
    if (before === 'AS') return true;
    if (NEVER.has(word)) return false;
    if (next.startsWith("'") && /^(DATE|TIME|DATETIME|BLOB|X|E)/.test(word)) {
      return TYPED_LITERALS.has(word) || word === 'ELSE';
    }
    if (next !== '(') return true;
    if (BARE_PART.has(word) && (parts[at + 2] ?? '').startsWith("'")) {
      return false;
    }
    return FUNCTIONS.has(word) || BEFORE_BRACKET.has(word);
  });
}
