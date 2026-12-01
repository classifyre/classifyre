"""Redshift through the scan's own client (:mod:`.warehouse`).

Written against ``redshift-connector`` 2.2, whose protocol parts were run on a
real PostgreSQL; not yet tested on a real cluster (``x-query``: ``preview``).

* **Rows come from a server-side cursor** in a read-only transaction. The
  client itself always asks for every row at once, and ``fetchmany`` only
  hands out what is already in memory.
* **Values are part of the statement**: it is not known whether Redshift takes
  bound ones in ``DECLARE``, nor whether a backslash escapes in its literals.
  So nothing is escaped. Numbers, dates and times are written from their
  types, and text only when every character is harmless (:func:`_harmless`);
  any other text is compared here.
* **Time.** The client cannot cancel a statement, so ``statement_timeout``
  stops it. Its connection timeout is a socket timeout too: left at the scan's
  30 s, every statement that takes longer to answer would fail.
* Redshift has no limit on bytes per query: use usage limits (Serverless) or
  workload management rules.
"""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Callable, Generator, Iterator
from contextlib import contextmanager
from decimal import Decimal
from typing import Any

from ...utils.duckdb_engine import quote_identifier
from .arrow import ScanRequest, ScanStats, to_batch, whole_seconds_left
from .base import TableLocation, endpoint_label
from .sql_pushdown import Dialect
from .warehouse import WarehouseColumn, WarehouseConnector

#: A single-node cluster returns at most this many rows for one ``FETCH``.
FETCH_ROWS = 1000
CURSOR = "classifyre_query"

#: Besides letters and digits. No quote, backslash, ``%``, ``$``, ``;``, ``*``
#: or control character.
_PUNCTUATION = frozenset(" _.,:@+-#&()")
#: Letters that look like a quote, which a server may fold into one.
_QUOTE_LETTERS = frozenset("ʹʻʼʽˈˊˋˮʹꞋꞌ")
_SQLSTATE = re.compile(r"[0-9A-Z]{5}")
_DECIMAL = re.compile(r"(?:decimal|numeric)\((\d+),\s*(\d+)\)")
#: The most digits Redshift's numbers and DuckDB's decimals both hold.
_MAX_DIGITS = 38


def _harmless(text: str) -> bool:
    return text != "" and all(
        c in _PUNCTUATION or (c.isalnum() and c not in _QUOTE_LETTERS) for c in text
    )


def _literal(index: int, value: Any) -> str:
    """A value as Redshift SQL. ``Dialect.text_allowed`` has already kept
    other text out; it is checked again here, where it would do harm."""
    del index
    # bool is an int, and datetime a date: the order matters.
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, int):
        return str(int(value))
    if isinstance(value, Decimal) and value.is_finite():
        return f"{value:f}"
    if isinstance(value, dt.datetime):
        if value.tzinfo is None:
            return f"TIMESTAMP '{value.isoformat(sep=' ')}'"
        return f"TIMESTAMPTZ '{value.astimezone(dt.UTC).isoformat(sep=' ')}'"
    if isinstance(value, dt.date):
        return f"DATE '{value.isoformat()}'"
    if isinstance(value, str) and _harmless(value):
        return f"'{value}'"
    raise TypeError(f"no literal for this {type(value).__name__}")


class RedshiftConnector(WarehouseConnector):
    product = "Redshift"
    dialect = Dialect(
        placeholder=_literal,
        binds=False,
        text_types=frozenset({"text"}),
        text_allowed=_harmless,
        zoned_times=True,
    )

    def label(self) -> str | None:
        return endpoint_label(self.source, "redshift")

    def error_code(self, exc: Exception) -> str | None:
        details = exc.args[0] if exc.args else None
        code = details.get("C") if isinstance(details, dict) else None
        return code if isinstance(code, str) and _SQLSTATE.fullmatch(code) else None

    def describe(self, location: TableLocation, deadline: float) -> list[WarehouseColumn]:
        names = self.require(location, "database", "schema", "table")
        with self._statements(location, deadline) as run:
            # The view the scan lists tables from: external ones included.
            found = run(
                "SELECT column_name, data_type, numeric_precision, numeric_scale "
                "FROM svv_all_columns "
                "WHERE database_name = %s AND schema_name = %s AND table_name = %s "
                "ORDER BY ordinal_position",
                tuple(names),
            )
            return [_column(*row) for row in found.fetchall()]

    def read(
        self, location: TableLocation, sql: str, params: tuple[Any, ...], request: ScanRequest
    ) -> Generator[Any]:
        import pyarrow as pa

        del params  # none: the values are in the statement
        columns = self.columns(location)
        names = list(columns) if request.columns is None else list(request.columns)
        schema = pa.schema([pa.field(name, columns[name].type) for name in names])
        with self._statements(location, request.deadline, request.stats) as run:
            run("BEGIN READ ONLY")
            run(f"DECLARE {CURSOR} CURSOR FOR {sql}")
            while True:
                rows = run(f"FETCH FORWARD {FETCH_ROWS} FROM {CURSOR}").fetchall()
                if rows:
                    yield to_batch([dict(zip(names, r, strict=True)) for r in rows], schema)
                if len(rows) < FETCH_ROWS:
                    return

    @contextmanager
    def _statements(
        self, location: TableLocation, deadline: float, stats: ScanStats | None = None
    ) -> Iterator[Callable[..., Any]]:
        """Runs statements on a connection of its own, each with only the
        time left. Closing it ends its transaction, and the cursor with it.

        ``statement_timeout`` starts again with each statement: set once, a
        ``FETCH`` could run for the query's whole time after the query was
        over. It is set again only when the seconds left changed, since each
        ``SET`` is a round trip and a large read has many pages.
        """
        timeout = whole_seconds_left(deadline)
        conn = self.source.instance().open_connection(location.database, timeout=timeout)
        try:
            cursor = conn.cursor()
            current: int | None = None

            def execute(sql: str, params: tuple[Any, ...] | None = None) -> None:
                if stats is not None:
                    stats.requests += 1
                cursor.execute(sql, params)

            def run(sql: str, params: tuple[Any, ...] | None = None) -> Any:
                nonlocal current
                seconds = whole_seconds_left(deadline)
                if seconds != current:
                    execute(f"SET statement_timeout TO {seconds * 1000}")
                    current = seconds
                execute(sql, params)
                return cursor

            try:
                yield run
            finally:
                cursor.close()
        finally:
            conn.close()


def _column(name: str, data_type: str, precision: int | None, scale: int | None) -> WarehouseColumn:
    """A column of ``svv_all_columns``; an external table's type is written
    as its catalog has it (``string``, ``decimal(10,2)``)."""
    import pyarrow as pa

    kind = str(data_type).strip().lower()
    quoted = quote_identifier(name)
    written = _DECIMAL.fullmatch(kind)
    if written:
        precision, scale = int(written.group(1)), int(written.group(2))
    base = kind.partition("(")[0].strip()
    if base in ("numeric", "decimal") and precision and scale is not None:
        if int(precision) <= _MAX_DIGITS:
            return WarehouseColumn(name, pa.decimal128(int(precision), int(scale)), "numeric")
    known = {
        **dict.fromkeys(
            ("smallint", "integer", "bigint", "int", "int2", "int4", "int8", "tinyint"),
            (pa.int64(), "integer"),
        ),
        **dict.fromkeys(
            ("real", "double precision", "float", "float4", "float8", "double"),
            (pa.float64(), "float"),
        ),
        **dict.fromkeys(
            ("character varying", "character", "varchar", "char", "bpchar", "text", "string"),
            (pa.string(), "text"),
        ),
        **dict.fromkeys(("boolean", "bool"), (pa.bool_(), "boolean")),
        "date": (pa.date32(), "date"),
        **dict.fromkeys(
            ("timestamp without time zone", "timestamp"), (pa.timestamp("us"), "timestamp")
        ),
        **dict.fromkeys(
            ("timestamp with time zone", "timestamptz"),
            (pa.timestamp("us", tz="UTC"), "timestamptz"),
        ),
    }
    if base in known:
        return WarehouseColumn(name, *known[base])
    if base == "super":
        return WarehouseColumn(name, pa.string(), "super", f"JSON_SERIALIZE({quoted})")
    # TIME, VARBYTE, GEOMETRY, lists, structs: as Redshift writes them, or its
    # own error where it cannot.
    return WarehouseColumn(name, pa.string(), base or "unknown", f"CAST({quoted} AS VARCHAR)")
