"""Cloud warehouses, read through their scan's own client and credentials.

The warehouse runs one kind of statement, written here: the columns a scan
needs, with the conditions :mod:`.sql_pushdown` finds safe (never one on a
masked column), every value bound. The login's own rights, masks and row rules
in the warehouse apply first; every row is then filtered again locally
(:mod:`.arrow`), so Classifyre's rules only ever show less.

Column types come from the warehouse when the query starts, through a call
that runs no query: a scan may have recorded only names, and a type name says
which text may be compared there. A column the scan did not record is not read.

A query costs money there. Each connector sets the limits its warehouse has,
after the source's own settings, so those cannot lift them.
"""

from __future__ import annotations

import datetime as dt
import logging
import queue
import threading
import time
from abc import abstractmethod
from collections.abc import Generator, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any, ClassVar

from .arrow import MAX_QUERY_SECONDS, ArrowConnector, ConnectorError, ScanRequest
from .base import BindingError, SourceContext, TableLocation
from .sql_pushdown import Dialect, build_where

logger = logging.getLogger(__name__)

#: How long an early end waits for the client to close.
CLOSE_SECONDS = 2.0


@dataclass(frozen=True)
class WarehouseColumn:
    """One column, as the warehouse describes it now."""

    name: str
    #: The Arrow type it reads as.
    type: Any
    #: The warehouse's own type name, lower case (``Dialect.text_types``).
    kind: str
    #: What to select, when not the column itself.
    select: str | None = None


class WarehouseConnector(ArrowConnector):
    dialect: ClassVar[Dialect]

    def __init__(self, source: SourceContext) -> None:
        super().__init__(source)
        self._described: dict[tuple[str, ...], dict[str, WarehouseColumn]] = {}

    # ── what a connector implements ────────────────────────────────────

    @abstractmethod
    def describe(self, location: TableLocation, deadline: float) -> list[WarehouseColumn]:
        """The table's columns, from a call that runs no query."""

    @abstractmethod
    def read(
        self, location: TableLocation, sql: str, params: tuple[Any, ...], request: ScanRequest
    ) -> Generator[Any]:
        """Run the statement and yield Arrow tables or batches, under the
        warehouse's own limits (``whole_seconds_left``, before anything is
        started); stop it and close everything however it ends. Count each
        call in ``request.stats.requests``."""

    def error_code(self, exc: Exception) -> str | None:
        """What the warehouse calls the error: a number or a name, never its
        message, which may hold values."""
        del exc
        return None

    # ── ArrowConnector ─────────────────────────────────────────────────

    def columns(self, location: TableLocation) -> dict[str, WarehouseColumn]:
        """The recorded columns the table still has."""
        key = (location.database or "", location.schema or "", location.table or "")
        if key not in self._described:
            deadline = self.source.deadline

            def described() -> Generator[list[WarehouseColumn]]:
                yield self.describe(location, deadline)

            with self.errors(deadline):
                (found,) = within(deadline, described())
            self._described[key] = {column.name: column for column in found}
        recorded = {name.lower() for name, _ in location.columns}
        known = {n: c for n, c in self._described[key].items() if n.lower() in recorded}
        if not known:
            raise BindingError(
                f"{self.where()} has none of the columns the last scan recorded for "
                "this table: scan the source again."
            )
        return known

    def schema(self, location: TableLocation) -> Any:
        import pyarrow as pa

        return pa.schema([pa.field(c.name, c.type) for c in self.columns(location).values()])

    def table_name(self, location: TableLocation) -> str:
        """The table's full name, quoted."""
        parts = self.require(location, "database", "schema", "table")
        return ".".join(self.dialect.quote(part) for part in parts)

    def statement(
        self, location: TableLocation, request: ScanRequest
    ) -> tuple[str, tuple[Any, ...]]:
        """The only statement the warehouse runs, and its bound values."""
        columns = self.columns(location)
        wanted = list(columns) if request.columns is None else list(request.columns)
        parts = []
        for name in wanted:
            quoted, select = self.dialect.quote(name), columns[name].select
            parts.append(f"{select} AS {quoted}" if select else quoted)
        kinds = {name: column.kind for name, column in columns.items()}
        where = build_where(request.predicates, self.schema(location), kinds, self.dialect)
        request.sent(where.sent)
        sql = f"SELECT {', '.join(parts)} FROM {self.table_name(location)}"
        if where.sql:
            sql += f" WHERE {where.sql}"
        return sql, tuple(self.bind(value) for value in where.params)

    def bind(self, value: Any) -> Any:
        """A value as the client takes it: times as ISO text, which the
        statement casts. Bound as a datetime, Snowflake's client (5.2) rounds
        9999-12-31 23:59:59.999999 up to the year 10000, and BigQuery's (3.47)
        writes year 1 as ``1``."""
        if isinstance(value, dt.datetime):
            return (value if value.tzinfo is None else value.astimezone(dt.UTC)).isoformat()
        return value

    def scan(self, location: TableLocation, request: ScanRequest) -> Iterator[Any]:
        import pyarrow as pa

        sql, params = self.statement(location, request)
        columns = self.columns(location)
        with self.errors(request.deadline):
            for chunk in within(request.deadline, self.read(location, sql, params, request)):
                batches = chunk.to_batches() if isinstance(chunk, pa.Table) else [chunk]
                for batch in batches:
                    yield _whole_numbers(batch, columns)

    @contextmanager
    def errors(self, deadline: float) -> Iterator[None]:
        """A client's error without its message: that may hold the statement,
        a value or a credential."""
        try:
            yield
        except (BindingError, GeneratorExit):
            raise
        except Exception as exc:
            if time.monotonic() >= deadline:
                raise ConnectorError(
                    "The query ran out of time reading its source.", "timeout"
                ) from None
            code = self.error_code(exc)
            shown = f"{type(exc).__name__}{f', {code}' if code else ''}"
            logger.warning("%s could not be read (%s)", self.where(), shown)
            raise ConnectorError(
                f"{self.product} could not be read ({shown}). Its own query history "
                "says more; check that the source still scans."
            ) from None

    def close(self) -> None:
        super().close()
        self._described.clear()


@dataclass(frozen=True)
class _End:
    error: Exception | None


def within(deadline: float, chunks: Generator[Any]) -> Generator[Any]:
    """``chunks``, with no wait for one past ``deadline``.

    A client's own timeouts are not enough: BigQuery's waits at least 120 s
    for a page whatever it is told, and interrupting DuckDB does not end a
    Python call that waits on the network. So the client runs on a thread of
    its own, which opens, uses and closes it, and only the wait ends here. A
    call that hangs closes what it opened when it returns; the warehouse stops
    the statement by its own timeout.

    A chunk is read only when it is asked for: one read ahead would be paid
    for, and a ``LIMIT`` may never need it.
    """
    wanted = threading.Semaphore(0)
    stopped = threading.Event()
    ready: queue.SimpleQueue[Any] = queue.SimpleQueue()

    def pull() -> None:
        error: Exception | None = None
        try:
            while True:
                wanted.acquire()
                if stopped.is_set():
                    break
                ready.put(next(chunks))
        except StopIteration:
            pass
        except Exception as exc:
            error = exc
        try:
            chunks.close()
        except Exception as exc:
            error = error or exc
        ready.put(_End(error))

    thread = threading.Thread(target=pull, name="qc5-warehouse", daemon=True)
    thread.start()
    try:
        while True:
            wanted.release()
            left = min(deadline - time.monotonic(), MAX_QUERY_SECONDS)
            try:
                item = ready.get(timeout=max(0.0, left))
            except queue.Empty:
                raise ConnectorError(
                    "The query ran out of time reading its source.", "timeout"
                ) from None
            if isinstance(item, _End):
                if item.error is not None:
                    raise item.error
                return
            yield item
    finally:
        stopped.set()
        wanted.release()
        if time.monotonic() < deadline:
            thread.join(CLOSE_SECONDS)


def _whole_numbers(batch: Any, columns: dict[str, WarehouseColumn]) -> Any:
    """Whole numbers as the column's own type: clients send them as any
    integer or decimal that holds the batch. Anything lossy fails later as
    drift (``arrow._aligned``)."""
    import pyarrow as pa

    t = pa.types

    def converted(name: str, array: Any) -> Any:
        target = columns[name].type if name in columns else array.type
        try:
            if t.is_integer(array.type) and t.is_decimal(target):
                # Arrow wants room for every int64 before the scale.
                return array.cast(pa.decimal128(38, 0)).cast(target, safe=True)
            if t.is_decimal(array.type) and t.is_integer(target):
                return array.cast(target, safe=True)
        except (pa.ArrowInvalid, pa.ArrowNotImplementedError):
            pass
        return array

    names = batch.schema.names
    arrays = [converted(*pair) for pair in zip(names, batch.columns, strict=True)]
    return pa.RecordBatch.from_arrays(arrays, names=names)
