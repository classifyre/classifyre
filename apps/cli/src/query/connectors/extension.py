"""Sources read by a community DuckDB extension, in a database of its own.

Attached next to the person's query, such an extension would be unsafe twice
over (both checked against real servers, 2026-12-01):

* It adds functions that run any SQL at the source. ``READ_ONLY`` stops
  ``mssql_exec``, but not ``oracle_execute``, which connects with the secret.
* It evaluates conditions at the source, by the source's rules: on a
  case-insensitive SQL Server the row rule ``region = 'EU'`` also showed
  ``eu``, and ``region <> 'eu'`` lost ``EU``.

So the extension, its secret and its attachments live in a second in-memory
DuckDB (the *side* database). The person's SQL cannot name anything there. It
runs one kind of statement, written here: the columns a scan needs, with the
conditions :mod:`.sql_pushdown` finds safe (never one on a masked column).
Rows come back as Arrow, and :mod:`.arrow` filters every one of them again.

This is not a sandbox for native code: the extension runs in the query's own
process, which holds only that query's credentials. An operator who wants a
pod per query adds the type to ``queryWorker.jobOnlySourceTypes``.
"""

from __future__ import annotations

import datetime as dt
import re
import threading
import time
from abc import abstractmethod
from collections.abc import Iterator
from contextlib import contextmanager
from decimal import Decimal
from typing import Any, ClassVar

from ...utils.duckdb_engine import (
    DuckDBExtensionUnavailableError,
    connect,
    load_pinned_extension,
    quote_identifier,
    sql_literal,
)
from ..predicate import shown
from .arrow import (
    MAX_QUERY_SECONDS,
    ArrowConnector,
    ConnectorError,
    ScanRequest,
    _first_line,
    _is_nanoseconds,
    whole_seconds_left,
)
from .base import SourceContext, TableLocation
from .sql_pushdown import Dialect, Where, build_where

SIDE_THREADS = 2
BATCH_ROWS = 65_536
DEFAULT_SIDE_MEMORY = "256MB"
#: Of the query's memory: each side database's share, and all of them together.
_SIDE_SHARE, _SIDES_SHARE = 0.25, 0.5
_MEMORY = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*([KMGT]i?B)\s*$", re.IGNORECASE)
_UNITS = {
    "KB": 10**3,
    "MB": 10**6,
    "GB": 10**9,
    "TB": 10**12,
    "KIB": 2**10,
    "MIB": 2**20,
    "GIB": 2**30,
    "TIB": 2**40,
}


def side_memory(limit: str | None, count: int) -> tuple[str | None, str | None]:
    """``(the query's own limit, each side database's)``: split, never added."""
    if count <= 0:
        return limit, None
    match = _MEMORY.match(limit or "")
    if match is None:
        return limit, DEFAULT_SIDE_MEMORY
    total = float(match.group(1)) * _UNITS[match.group(2).upper()] / 10**6
    each = int(total * min(_SIDE_SHARE, _SIDES_SHARE / count))
    return f"{int(total) - each * count}MB", f"{each}MB"


def duckdb_literal(index: int, value: Any) -> str:
    """A pushed value as DuckDB SQL: the side database pushes literals on to
    the source, and reads each back as exactly this value."""
    del index
    if isinstance(value, Decimal):
        return f"{value:f}"  # str() may say 1E+2, which DuckDB reads as a float
    if isinstance(value, (bool, int, str, dt.date)):
        return shown(value)
    raise TypeError(f"no literal for {type(value).__name__}")


class ExtensionConnector(ArrowConnector):
    """A source read by a pinned extension in its side database."""

    tier: ClassVar[str] = "extension"
    side_database = True
    #: The pinned extension (``duckdb_engine.PINNED_EXTENSIONS``).
    extension: ClassVar[str]
    dialect: ClassVar[Dialect]
    #: The extension's own timeouts, in whole seconds: each read sets them to
    #: the time it has left. Interrupting DuckDB does not end an extension's
    #: wait on the network: a read blocked by a lock on SQL Server outlived a
    #: 3 s query by 27 s, until the extension's default timeout.
    timeout_settings: ClassVar[tuple[str, ...]] = ()

    def __init__(self, source: SourceContext) -> None:
        super().__init__(source)
        self._side: Any = None
        self._attached: dict[str, str] = {}
        self._schemas: dict[tuple[str, ...], Any] = {}
        #: Attached or checked (:meth:`reusable`) by the running query.
        self._current: set[str] = set()
        self._aliases = 0
        #: DuckDB reads the tables of a join in threads of its own; the first
        #: one opens the side database, or attaches it anew.
        self._setup = threading.RLock()

    # ── what a connector implements ────────────────────────────────────

    @abstractmethod
    def attach(self, conn: Any, alias: str, database: str) -> None:
        """Attach ``database`` to the side database, ``READ_ONLY``, with the
        credentials in a secret: never in an attach string, which DuckDB
        shows in ``duckdb_databases()`` and repeats in errors."""

    def reusable(self, database: str) -> bool:
        """Whether a session's next query can use the attachment as it is: one
        with a timeout of its own may be too short for it, or too long."""
        del database
        return True

    def detach(self, conn: Any, alias: str) -> None:
        """Undo :meth:`attach`."""
        conn.execute(f"DETACH {quote_identifier(alias)}")

    def secrets(self) -> tuple[str, ...]:
        """Values that must never be in a message."""
        masked = self.source.section("masked")
        return tuple(v for v in masked.values() if isinstance(v, str) and v)

    def load_extension(self, conn: Any) -> None:
        load_pinned_extension(conn, self.extension)

    def read_schema(self, cursor: Any, location: TableLocation, relation: str) -> Any:
        """The Arrow schema the table reads as (:meth:`column_sql`)."""
        del location
        return cursor.sql(f"SELECT * FROM {relation} LIMIT 0").to_arrow_table().schema

    def column_sql(self, location: TableLocation, column: str) -> str:
        """What the side database selects for a column, named as the column."""
        del location
        return quote_identifier(column)

    def loses_digits(self, location: TableLocation, column: str, kind: Any) -> bool:
        """Whether the source must convert the column's times before the
        extension reads them as ``kind`` (:meth:`select`)."""
        del location, column
        return _is_nanoseconds(kind)

    # ── ArrowConnector ─────────────────────────────────────────────────

    def schema(self, location: TableLocation) -> Any:
        """The recorded columns, with the types the extension reads them as
        (an exact DECIMAL, where the recorded name alone would mean text)."""
        import pyarrow as pa

        key = (location.database or "", location.schema or "", location.table or "")
        # Also when the schema is known: the views are made one by one, before
        # any table is read, and a failure there still gets a new connection.
        relation = self._relation(location)
        if key not in self._schemas:
            with self._cursor(self.source.deadline) as cursor:
                self._schemas[key] = self.read_schema(cursor, location, relation)
        recorded = {name.lower() for name, _ in location.columns}
        # Nanoseconds as microseconds (see ``select``), as PostgreSQL has them.
        fields = [
            f.with_type(pa.timestamp("us", tz=f.type.tz)) if _is_nanoseconds(f.type) else f
            for f in self._schemas[key]
            if f.name.lower() in recorded
        ]
        if not fields:
            raise ConnectorError(
                f"{self.where()} has none of the columns the last scan recorded for "
                "this table: scan the source again."
            )
        return pa.schema(fields)

    def scan(self, location: TableLocation, request: ScanRequest) -> Iterator[Any]:
        sql = self.select(location, request)
        with self._cursor(request.deadline) as cursor:
            request.stats.requests += 1
            yield from cursor.sql(sql).to_arrow_reader(BATCH_ROWS)

    def select(self, location: TableLocation, request: ScanRequest) -> str:
        """The only statement the side database runs.

        A column the extension reads as nanoseconds is never read that way:
        they end in 1677 and 2262, and ``mssql`` reads a time outside them as
        NULL, without an error (``9999-12-31``, the end date of every current
        row of a temporal table). The source converts it instead
        (:meth:`select_converted`).
        """
        schema = self.schema(location)
        columns = tuple(schema.names if request.columns is None else request.columns)
        relation = self._relation(location)
        key = (location.database or "", location.schema or "", location.table or "")
        read = self._schemas[key]
        converted = tuple(c for c in columns if self.loses_digits(location, c, read.field(c).type))
        if converted:
            return self.select_converted(location, request, columns, converted)
        where = self.where_sent(location, request, self.dialect)
        sql = f"SELECT {', '.join(self.column_sql(location, c) for c in columns)} FROM {relation}"
        return f"{sql} WHERE {where.sql}" if where.sql else sql

    def select_converted(
        self,
        location: TableLocation,
        request: ScanRequest,
        columns: tuple[str, ...],
        converted: tuple[str, ...],
    ) -> str:
        """:meth:`select`, with the source itself turning ``converted`` into
        microseconds. By default there is no safe way to.

        A function that takes the source's own SQL can write, ``READ_ONLY``
        or not: values must be bound, never part of the statement.
        """
        del location, request, columns
        raise ConnectorError(
            f"Column {converted[0]} holds times this source cannot be asked for "
            "without losing some: leave it out of the query."
        )

    def where_sent(self, location: TableLocation, request: ScanRequest, dialect: Dialect) -> Where:
        """The conditions to send, recorded as sent."""
        schema = self.schema(location)
        recorded = {name.lower(): kind for name, kind in location.columns}
        kinds = {name: recorded.get(name.lower(), "") for name in schema.names}
        where = build_where(request.predicates, schema, kinds, dialect)
        request.sent(where.sent)
        return where

    def reset_query(self, conn: Any) -> None:
        super().reset_query(conn)
        self._current.clear()

    def close(self) -> None:
        super().close()
        self._current.clear()
        side, self._side = self._side, None
        self._attached.clear()
        self._schemas.clear()
        if side is not None:
            try:
                side.close()
            except Exception:  # pragma: no cover - best effort
                pass

    # ── the side database ──────────────────────────────────────────────

    def _relation(self, location: TableLocation) -> str:
        database, schema, table = self.require(location, "database", "schema", "table")
        with self._setup:
            alias = self._alias(database)
        return ".".join(quote_identifier(part) for part in (alias, schema, table))

    def _alias(self, database: str) -> str:
        if database not in self._current:
            # Before the query's first read, so no scan is using it.
            old = self._attached.get(database)
            if old is not None and not self.reusable(database):
                with self._cursor(self.source.deadline) as cursor:
                    self.detach(cursor, old)
                del self._attached[database]
            self._current.add(database)
        if database not in self._attached:
            alias = f"__side_{self._aliases}"
            self._aliases += 1
            with self._cursor(self.source.deadline) as cursor:
                self.attach(cursor, alias, database)
            self._attached[database] = alias
        return self._attached[database]

    def _open(self) -> Any:
        with self._setup:
            return self._opened()

    def _opened(self) -> Any:
        if self._side is None:
            side = connect(config={"threads": SIDE_THREADS})
            try:
                side.execute("SET enable_progress_bar = false")
                limit = self.source.side_memory or DEFAULT_SIDE_MEMORY
                side.execute(f"SET memory_limit = {sql_literal(limit)}")
                # Nothing it runs needs to spill: it sorts and joins nothing.
                side.execute("SET temp_directory = ''")
                self.load_extension(side)
                if self.timeout_settings:
                    names = ", ".join(sql_literal(name) for name in self.timeout_settings)
                    side.execute(f"SET allowed_configs = [{names}]")
                side.execute("SET lock_configuration = true")
            except BaseException:
                side.close()
                raise
            self._side = side
        return self._side

    @contextmanager
    def _cursor(self, deadline: float) -> Iterator[Any]:
        """A cursor of its own (two scans may run at once), stopped at the
        deadline: interrupting the person's query does not reach this
        database. Closed however the scan ends, so a ``LIMIT`` ends the read."""
        seconds = whole_seconds_left(deadline)
        expired = threading.Event()
        cursor: Any = None
        try:
            cursor = self._open().cursor()
            for name in self.timeout_settings:
                cursor.execute(f"SET {name} = {seconds}")

            def stop() -> None:
                expired.set()
                cursor.interrupt()

            left = max(0.001, min(deadline - time.monotonic(), MAX_QUERY_SECONDS))
            timer = threading.Timer(left, stop)
            timer.name = "qc5-deadline"
            timer.daemon = True
            timer.start()
            try:
                yield cursor
            finally:
                timer.cancel()
                timer.join(1)
        except (ConnectorError, DuckDBExtensionUnavailableError, GeneratorExit):
            raise
        except Exception as exc:
            if expired.is_set():
                raise ConnectorError(
                    "The query ran out of time reading its source.", "timeout"
                ) from None
            # The session adds which table or endpoint this was.
            raise ConnectorError(self._safe(exc)) from None
        finally:
            if cursor is not None:
                cursor.close()

    def _safe(self, exc: Exception) -> str:
        text = _first_line(exc)
        for secret in self.secrets():
            text = text.replace(secret, "***")
        return text
