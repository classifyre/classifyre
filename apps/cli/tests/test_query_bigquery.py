"""BigQuery through the scan's client (docs/prd/QC-query-connectors.md, QC5).

No account is used: a fake records what would be sent. See
test_query_warehouse.py for what all warehouses share.
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import time
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, ClassVar

import pytest

pa = pytest.importorskip("pyarrow")
pytest.importorskip("duckdb")
pytest.importorskip("sqlglot")

from src.query import bindings  # noqa: E402
from src.query.connectors.arrow import ScanRequest, ScanStats  # noqa: E402
from src.query.connectors.base import TableLocation  # noqa: E402
from src.query.connectors.bigquery import (  # noqa: E402
    DEFAULT_MAX_BYTES_BILLED,
    BigQueryConnector,
)
from src.query.predicate import Predicate  # noqa: E402
from src.query.runner import run_query  # noqa: E402

LIMIT = "CLASSIFYRE_QUERY_BIGQUERY_MAX_BYTES_BILLED"


def _field(name: str, kind: str, mode: str = "NULLABLE") -> Any:
    return SimpleNamespace(name=name, field_type=kind, mode=mode)


FIELDS = [
    _field("id", "INTEGER", "REQUIRED"),
    _field("amount", "NUMERIC"),
    _field("big", "BIGNUMERIC"),
    _field("rate", "FLOAT"),
    _field("region", "STRING"),
    _field("email", "STRING"),
    _field("day", "DATE"),
    _field("at", "DATETIME"),
    _field("seen", "TIMESTAMP"),
    _field("clock", "TIME"),
    _field("doc", "JSON"),
    _field("place", "GEOGRAPHY"),
    _field("tags", "STRING", "REPEATED"),
    _field("address", "RECORD"),
    _field("ok", "BOOLEAN"),
    _field("unscanned", "STRING"),
]
TYPES = {
    "id": pa.int64(),
    "amount": pa.decimal128(38, 9),
    "rate": pa.float64(),
    "day": pa.date32(),
    "at": pa.timestamp("us"),
    "seen": pa.timestamp("us", tz="UTC"),
    "ok": pa.bool_(),
}
ROWS: list[dict[str, Any]] = [
    {
        "id": i,
        "amount": Decimal(i) / 4,
        "big": "1" * 60,
        "rate": i / 2,
        "region": ("EU", "eu", "US")[i % 3],
        "email": f"user{i}@example.com",
        "day": dt.date(2024, 1, 1),
        "at": dt.datetime(9999, 12, 31, 23, 59, 59, 999999),
        "seen": dt.datetime(2024, 1, 1, tzinfo=dt.UTC),
        "clock": "12:34:56",
        "doc": '{"a":1}',
        "place": "POINT(1 2)",
        "tags": '["a"]',
        "address": None,
        "ok": True,
    }
    for i in range(30)
]


class Config:
    def __init__(self, **options: Any) -> None:
        self.__dict__.update(options)


class Retry:
    def __init__(self, seconds: float | None = None) -> None:
        self.seconds = seconds

    def with_timeout(self, seconds: float) -> Retry:
        return Retry(seconds)


BIGQUERY = SimpleNamespace(
    QueryJobConfig=Config,
    ScalarQueryParameter=lambda name, kind, value: (name, kind, value),
    DatasetReference=lambda project, dataset: (project, dataset),
    TableReference=lambda dataset, table: (*dataset, table),
    DEFAULT_RETRY=Retry(),
)


class Job:
    total_bytes_processed: int | None = 1234
    total_bytes_billed: int | None = 10485760

    def __init__(self, sql: str) -> None:
        self.sql = sql
        self.cancelled: list[dict[str, Any]] = []
        self.result_options: dict[str, Any] = {}
        self.pages = 0

    def result(self, **options: Any) -> Any:
        self.result_options = options
        if Client.fail:
            raise Client.fail
        return self

    def to_arrow_iterable(self, **options: Any) -> Any:
        assert options.get("bqstorage_client", "missing") is None
        picked = self.sql.partition("SELECT ")[2].rpartition(" FROM ")[0]
        names = [part.rpartition("`")[0].rpartition("`")[2] for part in picked.split(", `")]
        names = [n for n in (f.name for f in FIELDS) if f"`{n}`" in picked] if names else []
        schema = pa.schema([(n, TYPES.get(n, pa.string())) for n in names])
        for start in range(0, len(ROWS), 10):
            self.pages += 1
            rows = [{n: r[n] for n in names} for r in ROWS[start : start + 10]]
            yield pa.RecordBatch.from_pylist(rows, schema=schema)

    def cancel(self, **options: Any) -> bool:
        self.cancelled.append(options)
        return True


class Client:
    made: ClassVar[list[Client]] = []
    fail: ClassVar[Exception | None] = None

    def __init__(self) -> None:
        self.calls: list[tuple[str, Any, dict[str, Any]]] = []
        self.jobs: list[Job] = []
        self.closed = False
        Client.made.append(self)

    def get_table(self, table: Any, **options: Any) -> Any:
        self.calls.append(("get_table", table, options))
        return SimpleNamespace(schema=FIELDS)

    def query(self, sql: str, **options: Any) -> Job:
        self.calls.append(("query", sql, options))
        self.jobs.append(Job(sql))
        return self.jobs[-1]

    def close(self) -> None:
        self.closed = True


class Instance:
    def open_connection(self, database: str | None = None) -> Any:
        client = Client()
        return SimpleNamespace(client=client, bigquery=BIGQUERY, close=client.close)

    def cleanup(self) -> None:
        pass


@pytest.fixture(autouse=True)
def bigquery(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(bindings.SourceBinding, "instance", lambda _self: Instance())
    monkeypatch.delenv(LIMIT, raising=False)
    Client.made = []
    Client.fail = None


def _request(
    sql: str, *, table: dict[str, Any] | None = None, limit: Any = None, **extra: Any
) -> dict[str, Any]:
    connection = {"billing_project_id": "pays"} | (
        {} if limit is None else {"maximum_bytes_billed": limit}
    )
    return {
        "runId": "r",
        "sql": sql,
        "maxRows": 1000,
        "timeoutSeconds": 20,
        "sources": [
            {
                "alias": "bq",
                "sourceId": "s",
                "recipe": {
                    "type": "BIGQUERY",
                    "required": {"project_id": "acme"},
                    "masked": {"gcp_credentials_json": '{"private_key": "hunter2-secret"}'},
                    "optional": {"connection": connection},
                },
            }
        ],
        "tables": [
            {
                "source": "bq",
                "schema": "shop",
                "table": "orders",
                "location": {
                    "kind": "connector",
                    "database": "acme",
                    "schema": "shop",
                    "table": "or`ders",
                    "columns": [
                        {"name": f.name, "type": f.field_type}
                        for f in FIELDS
                        if f.name != "unscanned"
                    ],
                },
                **(table or {}),
            }
        ],
        **extra,
    }


def _run(sql: str, **kwargs: Any) -> tuple[dict[str, Any], Any]:
    payload, result = run_query(_request(sql, **kwargs))
    if payload["status"] != "success":
        return payload, None
    return payload, pa.ipc.open_stream(result.arrow).read_all().to_pylist()


def _queries() -> list[tuple[str, dict[str, Any]]]:
    return [
        (sql, options)
        for client in Client.made
        for kind, sql, options in client.calls
        if kind == "query"
    ]


def _statement(*predicates: Predicate) -> tuple[str, tuple[Any, ...]]:
    entry = _request("")
    source = bindings.SourceBinding("bq", 0, entry["sources"][0]["recipe"], "s")
    source.deadline = time.monotonic() + 30
    location = TableLocation.from_dict(entry["tables"][0]["location"])
    request = ScanRequest(("id",), predicates, time.monotonic() + 30, ScanStats())
    return BigQueryConnector(source).statement(location, request)


def test_values_are_named_parameters_and_only_needed_columns_are_read() -> None:
    payload, rows = _run(
        "SELECT sum(amount) AS s FROM bq.shop.orders WHERE region = 'EU' AND id < 10"
    )
    expected = sum(r["amount"] for r in ROWS if r["region"] == "EU" and r["id"] < 10)
    assert payload["status"] == "success", payload
    assert rows == [{"s": expected}]
    ((sql, options),) = _queries()
    select, _, where = sql.partition(" WHERE ")
    assert select.endswith("FROM `acme`.`shop`.`or\\`ders`")
    assert "email" not in sql
    parameters = {
        name: (kind, value) for name, kind, value in options["job_config"].query_parameters
    }
    assert sorted(parameters.values()) == [("INT64", 10), ("STRING", "EU")]
    assert all(f"@{name}" in where for name in parameters)
    assert "'EU'" not in sql


def test_types_stay_exact_and_null_stays_null() -> None:
    payload, rows = _run("SELECT * FROM bq.shop.orders WHERE id = 0")
    assert payload["status"] == "success", payload
    (row,) = rows
    assert row["at"] == dt.datetime(9999, 12, 31, 23, 59, 59, 999999)
    assert row["big"] == "1" * 60
    assert row["address"] is None
    assert "unscanned" not in row
    sql = _queries()[-1][0]
    # TO_JSON_STRING(NULL) is the text "null".
    for name in ("doc", "tags", "address"):
        assert f"IF(`{name}` IS NULL, NULL, TO_JSON_STRING(`{name}`)) AS `{name}`" in sql
    for name in ("big", "clock"):
        assert f"CAST(`{name}` AS STRING) AS `{name}`" in sql
    assert "ST_ASTEXT(`place`) AS `place`" in sql
    assert "unscanned" not in sql


def test_times_are_sent_as_text_with_a_cast() -> None:
    # Bound as a datetime, the client writes year 1 as "1-01-01".
    early = dt.datetime(1, 1, 2, 0, 0, 1)
    sql, params = _statement(Predicate("at", ">=", early))
    assert sql.endswith("WHERE `at` >= CAST(@p0 AS DATETIME)")
    assert params == ("0001-01-02T00:00:00",)
    zoned = dt.datetime(2024, 1, 1, 12, tzinfo=dt.timezone(dt.timedelta(hours=-5)))
    sql, params = _statement(Predicate("seen", "<", zoned))
    assert sql.endswith("WHERE `seen` <= CAST(@p0 AS TIMESTAMP)")
    assert params == ("2024-01-01T17:00:01+00:00",)
    assert _statement(Predicate("day", "=", dt.date(1, 1, 1)))[1] == (dt.date(1, 1, 1),)


@pytest.mark.parametrize(
    "predicate",
    [
        Predicate("doc", "=", "{}"),
        Predicate("big", "=", "1"),
        Predicate("clock", "=", "12:34:56"),
        Predicate("tags", "=", "[]"),
        Predicate("place", "=", "POINT(1 2)"),
        Predicate("rate", ">", 1.0),
        Predicate("region", "!=", "eu"),
    ],
)
def test_what_bigquery_compares_differently_is_filtered_here(predicate: Predicate) -> None:
    assert " WHERE " not in _statement(predicate)[0]


def test_masked_and_hidden_columns_and_row_rules() -> None:
    table = {
        "columns": [
            {"column": "EMAIL", "action": "mask", "mask": "redact"},
            {"column": "amount", "action": "hide"},
        ],
        "knownColumns": [f.name for f in FIELDS if f.name != "unscanned"],
        "rows": {"anyOf": [[{"column": "region", "op": "in", "values": ["EU"]}]]},
    }
    for condition, expected in (
        ("email = 'user3@example.com'", []),
        ("id = 3", [{"id": 3, "email": "****"}]),
        ("id = 1", []),  # 'eu'
    ):
        payload, rows = _run(f"SELECT id, email FROM bq.shop.orders WHERE {condition}", table=table)
        assert payload["status"] == "success", payload
        assert rows == expected, condition
    for sql, options in _queries():
        assert "`email`" not in sql.partition(" WHERE ")[2]
        assert "example.com" not in str(options["job_config"].query_parameters)
        assert "amount" not in sql


def test_each_value_has_bigquery_s_own_type() -> None:
    # In Python a bool is an int, and a datetime is a date.
    from src.query.connectors.bigquery import _parameter_type

    values = (True, 1, Decimal("1.5"), "x", dt.date(2024, 1, 1))
    assert [_parameter_type(v) for v in values] == ["BOOL", "INT64", "NUMERIC", "STRING", "DATE"]
    with pytest.raises(TypeError):
        _parameter_type(1.5)
    sql, params = _statement(Predicate("ok", "=", True))
    assert sql.endswith("WHERE `ok` = @p0")
    assert params == (True,)


# ── cost ───────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("operator", "source", "expected"),
    [
        (None, None, DEFAULT_MAX_BYTES_BILLED),
        (None, 5_000, 5_000),
        (None, 10**15, DEFAULT_MAX_BYTES_BILLED),
        ("7000", None, 7_000),
        ("7000", 5_000, 5_000),
        ("7000", 9_000, 7_000),
    ],
)
def test_every_query_has_a_limit_a_source_can_only_lower(
    monkeypatch: pytest.MonkeyPatch, operator: str | None, source: int | None, expected: int
) -> None:
    if operator is not None:
        monkeypatch.setenv(LIMIT, operator)
    payload, _ = _run("SELECT id FROM bq.shop.orders", limit=source)
    assert payload["status"] == "success", payload
    assert [o["job_config"].maximum_bytes_billed for _, o in _queries()] == [expected]
    assert DEFAULT_MAX_BYTES_BILLED == 10 * 1024**3


@pytest.mark.parametrize("value", ["0", "-1", "10GB", "1e10", "none"])
def test_a_limit_that_cannot_be_read_stops_queries(
    monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    monkeypatch.setenv(LIMIT, value)
    payload, _ = _run("SELECT id FROM bq.shop.orders")
    assert payload["status"] == "error"
    assert LIMIT in payload["error"]["message"]
    assert _queries() == []


@pytest.mark.parametrize("value", [0, -5, "lots", True])
def test_a_source_s_unreadable_limit_stops_queries_too(value: Any) -> None:
    payload, _ = _run("SELECT id FROM bq.shop.orders", limit=value)
    assert payload["status"] == "error"
    assert _queries() == []


def test_nothing_is_run_twice_and_bigquery_stops_it_itself() -> None:
    _run("SELECT id FROM bq.shop.orders")
    ((_, options),) = _queries()
    config = options["job_config"]
    assert 1_000 <= config.job_timeout_ms <= 20_000
    assert config.use_legacy_sql is False
    # The client's default runs a failed job again, for up to 40 minutes.
    assert options["job_retry"] is None
    (job,) = [job for client in Client.made for job in client.jobs]
    assert job.result_options["job_retry"] is None
    assert 1 <= job.result_options["timeout"] <= 20
    for retry in (options["retry"], job.result_options["retry"]):
        assert 1 <= retry.seconds <= 20
    assert job.cancelled == []
    assert all(client.closed for client in Client.made)


def test_what_it_read_and_billed_is_reported() -> None:
    payload, _ = _run("SELECT id FROM bq.shop.orders LIMIT 1")
    (scan,) = payload["scans"]
    assert (scan["bytesProcessed"], scan["bytesBilled"]) == (1234, 10485760)
    (job,) = [job for client in Client.made for job in client.jobs]
    assert job.pages < 3  # a LIMIT stops reading; the job was billed anyway
    assert scan["requests"] == 1 + job.pages


def test_the_job_and_each_page_count_as_requests() -> None:
    payload, _ = _run("SELECT count(*) AS n FROM bq.shop.orders")
    (job,) = [job for client in Client.made for job in client.jobs]
    assert job.pages == 3
    assert payload["scans"][0]["requests"] == 4


def _google_error(reason: str) -> Exception:
    error = RuntimeError("user3@example.com is not a number; key hunter2-secret")
    error.errors = [{"reason": reason, "message": "user3@example.com"}]  # type: ignore[attr-defined]
    return error


@pytest.mark.parametrize(
    ("reason", "code"),
    [("bytesBilledLimitExceeded", "connector_limit"), ("invalidQuery", "source_unavailable")],
)
def test_errors_name_the_reason_and_never_the_message(reason: str, code: str) -> None:
    Client.fail = _google_error(reason)
    payload, _ = _run("SELECT id FROM bq.shop.orders", limit=5_000)
    assert payload["status"] == "error"
    assert payload["error"]["code"] == code
    assert ("5,000 bytes" if code == "connector_limit" else reason) in payload["error"]["message"]
    assert "example.com" not in str(payload)
    assert "hunter2" not in str(payload)


def test_a_job_still_running_is_cancelled_once_and_without_retries() -> None:
    Client.fail = concurrent.futures.TimeoutError()
    payload, _ = _run("SELECT id FROM bq.shop.orders")
    assert payload["status"] == "error"
    (job,) = [job for client in Client.made for job in client.jobs]
    (options,) = job.cancelled
    assert options["retry"] is None
    assert 0 < options["timeout"] <= 10
    assert all(client.closed for client in Client.made)


def test_columns_come_from_the_table_s_metadata_not_a_query() -> None:
    _run("SELECT id FROM bq.shop.orders")
    described = [c for client in Client.made for c in client.calls if c[0] == "get_table"]
    assert [table for _, table, _ in described] == [("acme", "shop", "or`ders")]
    assert all(options["timeout"] <= 20 for _, _, options in described)
    assert len(_queries()) == 1
