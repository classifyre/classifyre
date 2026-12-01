"""BigQuery through the scan's own client (:mod:`.warehouse`).

Written against ``google-cloud-bigquery`` 3.47, checked against the real
client without an account; not yet tested on a real project (``x-query``:
``preview``).

* **Every query has a limit** (``maximum_bytes_billed``): BigQuery refuses a
  query that would bill more, before it runs. The client sends none unless
  told to. ``CLASSIFYRE_QUERY_BIGQUERY_MAX_BYTES_BILLED`` sets it (10 GiB
  otherwise); a source's own limit can only lower it.
* **Nothing is run twice.** By default the client runs a failed job again for
  up to 40 minutes, and each run can be billed (``job_retry=None``).
* A query reads tables and views alike, and its rows come page by page over
  the REST API.
"""

from __future__ import annotations

import datetime as dt
import logging
import os
from collections.abc import Generator, Iterator
from contextlib import contextmanager
from decimal import Decimal
from typing import Any

from .arrow import ByteCounts, ConnectorError, ScanRequest, whole_seconds_left
from .base import TableLocation
from .sql_pushdown import Dialect
from .warehouse import WarehouseColumn, WarehouseConnector

logger = logging.getLogger(__name__)

MAX_BYTES_BILLED_ENV = "CLASSIFYRE_QUERY_BIGQUERY_MAX_BYTES_BILLED"
DEFAULT_MAX_BYTES_BILLED = 10 * 1024**3
PAGE_ROWS = 10_000
CANCEL_SECONDS = 5


def _quote(name: str) -> str:
    return "`" + name.replace("\\", "\\\\").replace("`", "\\`") + "`"


def _placeholder(index: int, value: Any) -> str:
    if isinstance(value, dt.datetime):
        return f"CAST(@p{index} AS {'DATETIME' if value.tzinfo is None else 'TIMESTAMP'})"
    return f"@p{index}"


def _parameter_type(value: Any) -> str:
    # bool is an int, and datetime a date: the order matters.
    for kind, name in (
        (bool, "BOOL"),
        (int, "INT64"),
        (Decimal, "NUMERIC"),
        (str, "STRING"),
        (dt.date, "DATE"),
    ):
        if isinstance(value, kind):
            return name
    raise TypeError(f"no parameter type for {type(value).__name__}")


class BigQueryConnector(WarehouseConnector):
    product = "BigQuery"
    dialect = Dialect(
        quote=_quote,
        placeholder=_placeholder,
        text_types=frozenset({"string"}),
        zoned_times=True,
    )

    def label(self) -> str | None:
        project = str(self.source.section("required").get("project_id") or "").strip()
        return f"bigquery://{project}/" if project else None

    def error_code(self, exc: Exception) -> str | None:
        return _reason(exc)

    def describe(self, location: TableLocation, deadline: float) -> list[WarehouseColumn]:
        project, dataset, table = self.require(location, "database", "schema", "table")
        with self._connection() as conn:
            seconds = whole_seconds_left(deadline)
            bigquery = conn.bigquery
            reference = bigquery.TableReference(bigquery.DatasetReference(project, dataset), table)
            found = conn.client.get_table(
                reference, retry=bigquery.DEFAULT_RETRY.with_timeout(seconds), timeout=seconds
            )
            return [_column(field) for field in found.schema]

    def read(
        self, location: TableLocation, sql: str, params: tuple[Any, ...], request: ScanRequest
    ) -> Generator[Any]:
        del location
        limit = self._max_bytes_billed()
        with self._connection() as conn:
            seconds = whole_seconds_left(request.deadline)
            bigquery = conn.bigquery
            retry = bigquery.DEFAULT_RETRY.with_timeout(seconds)
            config = bigquery.QueryJobConfig(
                query_parameters=[
                    bigquery.ScalarQueryParameter(f"p{i}", _parameter_type(v), v)
                    for i, v in enumerate(params)
                ],
                maximum_bytes_billed=limit,
                use_legacy_sql=False,
                labels={"app": "classifyre-query"},
            )
            config.job_timeout_ms = seconds * 1000
            request.stats.requests += 1
            try:
                job = conn.client.query(
                    sql, job_config=config, retry=retry, timeout=seconds, job_retry=None
                )
                with _cancelled_unless_done(job):
                    left = whole_seconds_left(request.deadline)
                    rows = job.result(
                        page_size=PAGE_ROWS,
                        retry=bigquery.DEFAULT_RETRY.with_timeout(left),
                        timeout=left,
                        job_retry=None,
                    )
            except Exception as exc:
                if _reason(exc) == "bytesBilledLimitExceeded":
                    raise ConnectorError(
                        f"would make BigQuery bill more than the {limit:,} bytes allowed "
                        "for one query, so BigQuery did not run it: add a condition "
                        "(on the partition, if it has one), or select fewer columns.",
                        "connector_limit",
                    ) from None
                raise
            counts = ByteCounts(job.total_bytes_processed, job.total_bytes_billed)
            request.stats.bytes_read.append(counts)
            # One batch is one page. The client's own checks on whether the
            # job is done are not counted: they cost nothing.
            for page in rows.to_arrow_iterable(bqstorage_client=None):
                request.stats.requests += 1
                yield page

    def _max_bytes_billed(self) -> int:
        raw = os.environ.get(MAX_BYTES_BILLED_ENV, "").strip()
        # A limit that cannot be read must not be no limit.
        limit = int(raw) if raw.isascii() and raw.isdigit() else 0
        if not raw:
            limit = DEFAULT_MAX_BYTES_BILLED
        if limit < 1:
            raise ConnectorError(
                f"{MAX_BYTES_BILLED_ENV} must be a whole number of bytes, at least 1."
            )
        own = self.source.connection_option("maximum_bytes_billed")
        if own is None:
            return limit
        if type(own) is not int or own < 1:
            raise ConnectorError(
                "The source's maximum bytes billed must be a whole number, at least 1."
            )
        return min(limit, own)

    @contextmanager
    def _connection(self) -> Iterator[Any]:
        conn = self.source.instance().open_connection()
        try:
            yield conn
        finally:
            conn.close()


@contextmanager
def _cancelled_unless_done(job: Any) -> Iterator[None]:
    """Cancel the job unless the block finishes. Best effort: BigQuery also
    stops it at ``job_timeout_ms``."""
    done = False
    try:
        yield
        done = True
    finally:
        if not done:
            try:
                job.cancel(retry=None, timeout=CANCEL_SECONDS)
            except Exception as exc:
                logger.warning("A BigQuery job was not cancelled (%s)", type(exc).__name__)


def _reason(exc: Exception) -> str | None:
    """BigQuery's name for an error (``invalidQuery``), never its message."""
    errors = getattr(exc, "errors", None)
    first = errors[0] if isinstance(errors, (list, tuple)) and errors else None
    reason = first.get("reason") if isinstance(first, dict) else None
    return reason if isinstance(reason, str) and reason.isalnum() else None


def _column(field: Any) -> WarehouseColumn:
    import pyarrow as pa

    name, kind = str(field.name), str(field.field_type).upper()
    quoted = _quote(name)
    if str(field.mode).upper() != "REPEATED":
        known = {
            "INTEGER": (pa.int64(), "integer"),
            "INT64": (pa.int64(), "integer"),
            "NUMERIC": (pa.decimal128(38, 9), "numeric"),
            "FLOAT": (pa.float64(), "float"),
            "FLOAT64": (pa.float64(), "float"),
            "BOOLEAN": (pa.bool_(), "boolean"),
            "BOOL": (pa.bool_(), "boolean"),
            "STRING": (pa.string(), "string"),
            "BYTES": (pa.binary(), "bytes"),
            "DATE": (pa.date32(), "date"),
            "DATETIME": (pa.timestamp("us"), "datetime"),
            "TIMESTAMP": (pa.timestamp("us", tz="UTC"), "timestamp"),
        }
        if kind in known:
            return WarehouseColumn(name, *known[kind])
        if kind in ("BIGNUMERIC", "TIME", "INTERVAL"):
            # BIGNUMERIC has more digits than DuckDB's decimals.
            select = f"CAST({quoted} AS STRING)"
            return WarehouseColumn(name, pa.string(), kind.lower(), select)
        if kind == "GEOGRAPHY":
            return WarehouseColumn(name, pa.string(), "geography", f"ST_ASTEXT({quoted})")
    # Lists, records, JSON and what BigQuery adds later. TO_JSON_STRING(NULL)
    # is the text "null", which would read as a value.
    select = f"IF({quoted} IS NULL, NULL, TO_JSON_STRING({quoted}))"
    return WarehouseColumn(name, pa.string(), "json", select)
