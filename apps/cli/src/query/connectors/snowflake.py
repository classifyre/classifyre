"""Snowflake through the scan's own client (:mod:`.warehouse`).

Written against ``snowflake-connector-python`` 5.2, read from its code; not
yet tested on a real account (``x-query``: ``preview``).

* Times are always asked for as microseconds: the client's default,
  nanoseconds, ends in 2262, and ``9999-12-31`` is a common end date.
* The statement timeouts are Snowflake's own, so it stops a query even when
  this process is gone.
* Snowflake has no limit on bytes per query. With
  ``CLASSIFYRE_QUERY_SNOWFLAKE_MAX_ESTIMATED_BYTES``, its own estimate
  (``EXPLAIN``) is checked first. That is an estimate, not a cap on the bill:
  a resource monitor on the warehouse is.
"""

from __future__ import annotations

import datetime as dt
import json
import os
from collections.abc import Generator, Iterator
from contextlib import contextmanager
from typing import Any

from ...utils.duckdb_engine import quote_identifier
from .arrow import ConnectorError, ScanRequest, whole_seconds_left
from .base import BindingError, TableLocation
from .sql_pushdown import Dialect
from .warehouse import WarehouseColumn, WarehouseConnector

MAX_ESTIMATED_BYTES_ENV = "CLASSIFYRE_QUERY_SNOWFLAKE_MAX_ESTIMATED_BYTES"

#: ``cursor.describe()`` type codes (the client's ``_internal/type_codes.py``).
_FIXED = 0
_DOCUMENTS = {5: "variant", 9: "object", 10: "array", 14: "geography", 15: "geometry", 17: "map"}
#: Digits every int64 column holds.
_INT64_DIGITS = 18


def _placeholder(index: int, value: Any) -> str:
    del index
    if isinstance(value, dt.datetime):
        return "?::TIMESTAMP_NTZ" if value.tzinfo is None else "?::TIMESTAMP_TZ"
    return "?"


def _max_estimated_bytes() -> int | None:
    raw = os.environ.get(MAX_ESTIMATED_BYTES_ENV, "").strip()
    if not raw:
        return None
    try:
        value = int(raw)
    except ValueError:
        value = -1
    if value < 0:
        # A limit that cannot be read must not be no limit.
        raise ConnectorError(f"{MAX_ESTIMATED_BYTES_ENV} must be a whole number of bytes.")
    return value or None


class SnowflakeConnector(WarehouseConnector):
    product = "Snowflake"
    dialect = Dialect(placeholder=_placeholder, text_types=frozenset({"text"}), zoned_times=True)

    def label(self) -> str | None:
        account = str(self.source.section("required").get("account_id") or "").strip()
        account = account.removeprefix("https://").partition("/")[0]
        return f"snowflake://{account}/" if account else None

    def error_code(self, exc: Exception) -> str | None:
        number, query = getattr(exc, "errno", None), getattr(exc, "sfqid", None)
        parts = [f"error {number}"] if isinstance(number, int) else []
        if isinstance(query, str) and query.replace("-", "").isalnum():
            parts.append(f"query {query}")
        return ", ".join(parts) or None

    def describe(self, location: TableLocation, deadline: float) -> list[WarehouseColumn]:
        with self._cursor(location, deadline) as (cursor, _):
            found = cursor.describe(f"SELECT * FROM {self.table_name(location)}")
        return [_column(column) for column in found or ()]

    def read(
        self, location: TableLocation, sql: str, params: tuple[Any, ...], request: ScanRequest
    ) -> Generator[Any]:
        limit = _max_estimated_bytes()
        with self._cursor(location, request.deadline) as (cursor, seconds):
            if limit is not None:
                request.stats.requests += 1
                _check_estimate(cursor, sql, params, limit)
            # The timeout starts again with each statement, and signing in
            # took time too.
            left = whole_seconds_left(request.deadline)
            if left < seconds:
                request.stats.requests += 1
                cursor.execute(
                    f"ALTER SESSION SET STATEMENT_TIMEOUT_IN_SECONDS = {left} "
                    f"STATEMENT_QUEUED_TIMEOUT_IN_SECONDS = {left}"
                )
            request.stats.requests += 1
            cursor.execute(sql, params)
            yield from cursor.fetch_arrow_batches(force_microsecond_precision=True)

    @contextmanager
    def _cursor(self, location: TableLocation, deadline: float) -> Iterator[tuple[Any, int]]:
        """A cursor on a connection of its own for each call, closed however
        it ends, and the seconds its statements may take."""
        kind = str(self.source.section("required").get("authentication_type") or "")
        if kind == "EXTERNAL_BROWSER_AUTHENTICATOR":
            raise BindingError(
                "SQL queries cannot sign in to Snowflake through a browser: use a key "
                "pair, OAuth or a password for this source."
            )
        seconds = whole_seconds_left(deadline)
        conn = self.source.instance().open_connection(
            location.database,
            paramstyle="qmark",
            # Both: in the client a source's own ``timezone`` would replace
            # the session parameter.
            timezone="UTC",
            session_parameters={
                "STATEMENT_TIMEOUT_IN_SECONDS": seconds,
                "STATEMENT_QUEUED_TIMEOUT_IN_SECONDS": seconds,
                "TIMEZONE": "UTC",
                "QUERY_TAG": "classifyre-query",
            },
        )
        try:
            # Otherwise numbers with decimals arrive as floats.
            conn.arrow_number_to_decimal = True
            cursor = conn.cursor()
            try:
                yield cursor, seconds
            finally:
                cursor.close()
        finally:
            conn.close()


def _column(column: Any) -> WarehouseColumn:
    import pyarrow as pa

    name, code = str(column.name), column.type_code
    if code == _FIXED and column.precision is not None and column.scale is not None:
        precision, scale = int(column.precision), int(column.scale)
        if scale == 0 and precision <= _INT64_DIGITS:
            return WarehouseColumn(name, pa.int64(), "number")
        return WarehouseColumn(name, pa.decimal128(precision, scale), "number")
    if code in _DOCUMENTS:
        return WarehouseColumn(name, pa.string(), _DOCUMENTS[code])
    utc = pa.timestamp("us", tz="UTC")
    known = {
        1: (pa.float64(), "float"),
        2: (pa.string(), "text"),
        3: (pa.date32(), "date"),
        6: (utc, "timestamp_ltz"),
        7: (utc, "timestamp_tz"),
        8: (pa.timestamp("us"), "timestamp_ntz"),
        11: (pa.binary(), "binary"),
        13: (pa.bool_(), "boolean"),
    }
    if code in known:
        return WarehouseColumn(name, *known[code])
    # TIME, intervals, DECFLOAT and what Snowflake adds later: its own text.
    select = f"TO_VARCHAR({quote_identifier(name)})"
    return WarehouseColumn(name, pa.string(), f"type {code}", select)


def _check_estimate(cursor: Any, sql: str, params: tuple[Any, ...], limit: int) -> None:
    """Refuse a read Snowflake expects to be larger than ``limit``, or whose
    size it does not say."""
    cursor.execute(f"EXPLAIN USING JSON {sql}", params)
    try:
        size = json.loads(cursor.fetchone()[0])["GlobalStats"]["bytesAssigned"]
        estimated = int(size)
    except (KeyError, IndexError, TypeError, ValueError):
        raise ConnectorError(
            "is not read: Snowflake did not say how much the query would read, and "
            "an operator set a limit.",
            "connector_limit",
        ) from None
    if estimated > limit:
        raise ConnectorError(
            f"would make Snowflake read about {estimated:,} bytes, more than the "
            f"{limit:,} an operator allows: add a condition, or select fewer columns.",
            "connector_limit",
        )
