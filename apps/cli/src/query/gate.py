"""The SQL gate: one read-only SELECT over the tables a person may read.

Ported from the payload-access proof of concept and made stricter in one way:
the allowlist is of *tables* (``source.schema.table``), not of sources, because
access in Classifyre can be given to one table of a source.

Everything not explicitly allowed is refused: statements other than SELECT,
write CTEs, table functions (``read_parquet``, ``query``, ``postgres_query``…),
functions outside :data:`SAFE_FUNCTIONS` (``getenv``, ``current_setting``…),
system catalogs, and any table name that is not in the allowlist — the hidden
``__src_*`` attachments included.

The API runs a cheap regex pre-check first
(``apps/api/src/data-query/sql-precheck.ts``); this gate stays authoritative.
Keep the refusal ``code`` values and their messages in sync.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field

import sqlglot
from sqlglot import exp

# Fail closed: an unknown function is refused. Widening this list is a policy
# decision (docs/prd/DQ-data-query.md §6), not a convenience fix. Names are
# SQLGlot's canonical names (``sql_name()``) or, for functions SQLGlot does not
# model, the name as typed.
SAFE_FUNCTIONS = frozenset(
    """
ABS ACOS ASIN ATAN ATAN2 CBRT CEIL CEILING COS COT DEGREES EXP FLOOR LN LOG LOG10 LOG2
MOD PI POW POWER RADIANS ROUND SIGN SIN SQRT TAN TRUNC
SUM AVG MIN MAX COUNT COUNT_IF BOOL_AND BOOL_OR STDDEV STDDEV_POP STDDEV_SAMP
VARIANCE VAR_POP VAR_SAMP MEDIAN MODE QUANTILE QUANTILE_CONT QUANTILE_DISC
PERCENTILE_CONT PERCENTILE_DISC APPROX_DISTINCT APPROX_QUANTILE ARG_MAX ARG_MIN
ANY_VALUE FIRST LAST CORR COVAR_POP COVAR_SAMP HISTOGRAM
COALESCE NULLIF IFNULL NVL IF CASE CAST TRY_CAST EXTRACT DATE_TRUNC TIMESTAMP_TRUNC
DATE_ADD DATE_SUB DATE_DIFF DATEDIFF DATE_PART DATEPART DATE_FORMAT
CURRENT_DATE CURRENT_TIMESTAMP CURRENT_TIME NOW AGE MAKE_DATE MAKE_TIMESTAMP
YEAR QUARTER MONTH WEEK DAY DAY_OF_WEEK DAY_OF_YEAR DAY_OF_MONTH HOUR MINUTE SECOND
DAYOFWEEK DAYOFYEAR DAYOFMONTH WEEKOFYEAR EPOCH EPOCH_MS LAST_DAY
DATE TIME TIMESTAMP TS_OR_DS_TO_DATE TS_OR_DS_ADD TIME_TO_STR TIME_STR_TO_TIME
TIME_STR_TO_DATE STR_TO_TIME STR_TO_DATE TIMESTAMP_OR_DS_TO_DATE UNIX_TO_TIME TIME_TO_UNIX
STRFTIME STRPTIME TRY_STRPTIME TO_TIMESTAMP GENERATE_DATE_ARRAY
LOWER UPPER LENGTH CHAR_LENGTH CHARACTER_LENGTH OCTET_LENGTH SUBSTRING SUBSTR LEFT RIGHT
TRIM LTRIM RTRIM LPAD RPAD REPEAT REVERSE INITCAP POSITION STRPOS INSTR
CONCAT CONCAT_WS REPLACE TRANSLATE REGEXP_REPLACE REGEXP_LIKE REGEXP_MATCHES
REGEXP_EXTRACT REGEXP_EXTRACT_ALL REGEXP_SPLIT RLIKE LIKE ILIKE GLOB_MATCH
STARTS_WITH ENDS_WITH CONTAINS SPLIT SPLIT_PART STRING_SPLIT FORMAT PRINTF
MD5 SHA1 SHA2 SHA256 HASH LEVENSHTEIN JARO_WINKLER_SIMILARITY
ROW_NUMBER RANK DENSE_RANK PERCENT_RANK CUME_DIST LAG LEAD FIRST_VALUE LAST_VALUE
NTH_VALUE NTILE
GREATEST LEAST ARRAY ARRAY_AGG LIST LISTAGG STRING_AGG GROUP_CONCAT ARRAY_SIZE
ARRAY_LENGTH ARRAY_CONTAINS ARRAY_TO_STRING ARRAY_JOIN UNNEST EXPLODE FLATTEN
LIST_VALUE LIST_EXTRACT ARRAY_EXTRACT STRUCT STRUCT_EXTRACT BRACKET
JSON_EXTRACT JSON_EXTRACT_SCALAR JSON_EXTRACT_PATH_TEXT JSON_EXTRACT_STRING
JSON_VALUE JSON_OBJECT JSON_ARRAY JSON_KEYS PARSE_JSON TO_JSON JSONB_EXTRACT
JSON_TYPE JSON_ARRAY_LENGTH JSON_FORMAT
TYPEOF ISNAN ISINF IS_NAN IS_INF
AND OR NOT XOR IN BETWEEN EXISTS ANY ALL
""".split()
) | frozenset(
    # What SQLGlot calls functions of the list above: BOOL_AND, BOOL_OR, VAR_POP,
    # STRPOS/INSTR/POSITION, LPAD/RPAD, MAKE_DATE, MAKE_TIMESTAMP, WEEKOFYEAR, SHA1,
    # JARO_WINKLER_SIMILARITY, JSON_OBJECT and JSON_ARRAY.
    """
LOGICAL_AND LOGICAL_OR VARIANCE_POP STR_POSITION PAD DATE_FROM_PARTS TIMESTAMP_FROM_PARTS
WEEK_OF_YEAR SHA JAROWINKLER_SIMILARITY J_S_O_N_OBJECT J_S_O_N_ARRAY
""".split()
)


class QueryRefusedError(ValueError):
    """The SQL was refused before anything ran; ``code`` says why."""

    def __init__(self, message: str, code: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class TableName:
    """``source.schema.table`` as the person types it, lower-cased."""

    source: str
    schema: str
    table: str

    @classmethod
    def of(cls, source: str, schema: str, table: str) -> TableName:
        return cls(source.lower(), schema.lower(), table.lower())

    def __str__(self) -> str:
        return f"{self.source}.{self.schema}.{self.table}"


@dataclass
class Validated:
    """What may run: the rewritten SQL and the tables it reads."""

    sql: str
    tables: set[TableName] = field(default_factory=set)


_FORBIDDEN_NODES: tuple[type, ...] = (
    exp.Into,
    exp.Command,
    exp.Lock,
    exp.DDL,
    exp.DML,
)


def _function_name(node: exp.Func) -> str:
    if isinstance(node, exp.Anonymous):
        return str(node.name).upper()
    return str(node.sql_name()).upper()


def _cte_names(tree: exp.Expression) -> set[str]:
    return {cte.alias_or_name.lower() for cte in tree.find_all(exp.CTE) if cte.alias_or_name}


def _postgres_name(
    table: exp.Table, database: str | None, search_path: list[str], allowed: set[TableName]
) -> TableName | None:
    """A table as a PostgreSQL client names it, mapped to ``source.schema.table``.

    SQL connections (docs/prd/DQ-data-query.md §5.7) show each source schema
    as one PostgreSQL schema ``"<source>.<schema>"`` in a database named after
    the workspace, so clients write ``"src.sch".tbl`` or
    ``workspace."src.sch".tbl``, or a bare ``tbl`` found on the session's
    search path. Three plain parts (``src.sch.tbl``) still work as on the SQL
    page. Returns None when the name cannot be one of ours.
    """
    catalog = str(table.catalog or "")
    db = str(table.db or "")
    name = str(table.name)
    if db and "." in db:
        if catalog and (database is None or catalog.lower() != database.lower()):
            return None
        source, _, schema = db.partition(".")
        return TableName.of(source, schema, name)
    if catalog and db:
        if database is not None and catalog.lower() == database.lower():
            return None
        return TableName.of(catalog, db, name)
    if not catalog and not db:
        for entry in search_path:
            source, dot, schema = entry.partition(".")
            if not dot:
                continue
            candidate = TableName.of(source, schema, name)
            if candidate in allowed:
                return candidate
    return None


def validate(
    sql: str,
    allowed: Iterable[TableName],
    dialect: str = "duckdb",
    *,
    database: str | None = None,
    search_path: Iterable[str] = (),
    rename: Mapping[TableName, tuple[str, str, str]] | None = None,
) -> Validated:
    """Check ``sql`` against the allowlist and return it rewritten for DuckDB.

    ``dialect="postgres"`` is SQL from a PostgreSQL client (a SQL connection):
    it is parsed as PostgreSQL, names resolve as :func:`_postgres_name` says,
    and the result is DuckDB SQL like any other.

    Raises :class:`QueryRefusedError` with a stable ``code`` the UI can show:
    ``invalid_sql``, ``select_only``, ``function_not_allowed``,
    ``table_name_required`` or ``table_not_available``.

    ``rename`` writes allowed names as other, hidden ones: a shared dataset's
    SQL (§5.12) reads its inputs under its own catalog, where the reader's
    SQL cannot name them.
    """
    postgres = dialect == "postgres"
    path = [p.lower() for p in search_path]
    allowed_set = set(allowed)
    text = (sql or "").strip().rstrip(";").strip() if postgres else (sql or "").strip()
    if not text:
        raise QueryRefusedError("Write a SELECT statement.", "invalid_sql")
    try:
        statements = [s for s in sqlglot.parse(text, read=dialect) if s is not None]
    except (sqlglot.errors.SqlglotError, ValueError) as exc:
        raise QueryRefusedError(
            f"The SQL cannot be parsed: {_first_line(exc)}", "invalid_sql"
        ) from None
    if len(statements) != 1:
        raise QueryRefusedError("Run one statement at a time.", "select_only")
    tree = statements[0]
    if not isinstance(tree, (exp.Select, exp.SetOperation)):
        raise QueryRefusedError("Only SELECT statements can run here.", "select_only")

    for node in tree.walk():
        if isinstance(node, _FORBIDDEN_NODES):
            raise QueryRefusedError("Only read-only SELECT statements can run here.", "select_only")
        if isinstance(node, exp.Func):
            name = _function_name(node)
            if name not in SAFE_FUNCTIONS:
                raise QueryRefusedError(
                    f"The function {name} is not available here.", "function_not_allowed"
                )
            if isinstance(node.parent, exp.Dot):
                raise QueryRefusedError(
                    "Qualified function names are not available here.", "function_not_allowed"
                )
        if isinstance(node, exp.Star) and (node.args.get("rename") or node.args.get("replace")):
            raise QueryRefusedError("SELECT * REPLACE and RENAME are not supported.", "select_only")

    ctes = _cte_names(tree)
    referenced: set[TableName] = set()
    for table in list(tree.find_all(exp.Table)):
        if not isinstance(table.this, exp.Identifier):
            # read_parquet(...), query(...), 's3://…', generate_series(...):
            # anything in FROM that is not a plain name.
            raise QueryRefusedError(
                "Only tables can be read here, not files or table functions.",
                "function_not_allowed",
            )
        name = str(table.name)
        if not table.catalog and not table.db and name.lower() in ctes:
            continue
        if postgres:
            mapped = _postgres_name(table, database, path, allowed_set)
            if mapped is None or mapped not in allowed_set:
                shown = mapped or table.sql(dialect="postgres")
                raise QueryRefusedError(
                    f"The table {shown} does not exist or you cannot query it.",
                    "table_not_available",
                )
            referenced.add(mapped)
            _write_name(table, mapped, rename)
            continue
        if not (table.catalog and table.db):
            raise QueryRefusedError(
                f"Name tables in full, as source.schema.table (got '{table.sql(dialect='duckdb')}').",
                "table_name_required",
            )
        candidate = TableName.of(str(table.catalog), str(table.db), name)
        if candidate not in allowed_set:
            raise QueryRefusedError(
                f"The table {candidate} does not exist or you cannot query it.",
                "table_not_available",
            )
        referenced.add(candidate)
        _write_name(table, candidate, rename)

    if postgres:
        _qualify_columns(
            tree,
            database=database,
            search_path=path,
            allowed=allowed_set,
            referenced=referenced,
            rename=rename,
        )
    return Validated(sql=tree.sql(dialect="duckdb"), tables=referenced)


def _qualify_columns(
    tree: exp.Expression,
    *,
    database: str | None,
    search_path: list[str],
    allowed: set[TableName],
    referenced: set[TableName],
    rename: Mapping[TableName, tuple[str, str, str]] | None,
) -> None:
    """Rewrite columns a PostgreSQL client names by their table's full name.

    BI tools qualify columns with the schema and table, ``"src.sch"."tbl"."col"``
    (Metabase's query builder does it for every column, POC F10): the qualifier
    is the table's client name, so it is mapped like the table and written as
    the same full DuckDB name. A column qualified by just a table or an alias
    stays as it is. A qualifier naming a table the statement does not read is
    refused like that table.
    """
    for column in list(tree.find_all(exp.Column)):
        if not column.args.get("db"):
            continue
        qualifier = exp.Table(
            this=column.args.get("table"),
            db=column.args.get("db"),
            catalog=column.args.get("catalog"),
        )
        mapped = _postgres_name(qualifier, database, search_path, allowed)
        if mapped is None or mapped not in referenced:
            shown = mapped or qualifier.sql(dialect="postgres")
            raise QueryRefusedError(
                f"The table {shown} does not exist or you cannot query it.",
                "table_not_available",
            )
        parts = (rename or {}).get(mapped) or (mapped.source, mapped.schema, mapped.table)
        column.set("catalog", exp.to_identifier(parts[0], quoted=True))
        column.set("db", exp.to_identifier(parts[1], quoted=True))
        column.set("table", exp.to_identifier(parts[2], quoted=True))


def _write_name(
    table: exp.Table,
    name: TableName,
    rename: Mapping[TableName, tuple[str, str, str]] | None,
) -> None:
    """Write a checked name back quoted, or as the hidden name it maps to."""
    parts = (rename or {}).get(name) or (name.source, name.schema, name.table)
    table.set("catalog", exp.to_identifier(parts[0], quoted=True))
    table.set("db", exp.to_identifier(parts[1], quoted=True))
    table.set("this", exp.to_identifier(parts[2], quoted=True))


def _first_line(exc: BaseException) -> str:
    text = str(exc).strip().splitlines()
    return text[0][:300] if text else type(exc).__name__
