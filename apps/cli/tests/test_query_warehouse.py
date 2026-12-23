"""Warehouses read through their scan's own client (docs/prd/QC-query-connectors.md, QC5).

No account is used here: fakes record what would be sent, and answer with the
types the shipped clients return. What a real warehouse does can be checked
with development/warehouse-smoke.
"""

from __future__ import annotations

import datetime as dt
import threading
import time
from decimal import Decimal
from typing import Any, ClassVar

import pytest

pa = pytest.importorskip("pyarrow")
pytest.importorskip("duckdb")
pytest.importorskip("sqlglot")

from src.query import bindings  # noqa: E402
from src.query.connectors.arrow import ConnectorError, ScanRequest, ScanStats  # noqa: E402
from src.query.connectors.base import TableLocation  # noqa: E402
from src.query.connectors.snowflake import SnowflakeConnector  # noqa: E402
from src.query.predicate import Predicate  # noqa: E402
from src.query.runner import run_query  # noqa: E402

FIXED, REAL, TEXT, DATE, VARIANT, LTZ, TZ, NTZ, TIME, BOOLEAN = 0, 1, 2, 3, 5, 6, 7, 8, 12, 13


class Meta:
    def __init__(
        self, name: str, type_code: int, precision: int | None = None, scale: int | None = None
    ) -> None:
        self.name, self.type_code = name, type_code
        self.precision, self.scale = precision, scale


COLUMNS = [
    Meta("ID", FIXED, 10, 0),
    Meta("BIG", FIXED, 38, 0),
    Meta("AMOUNT", FIXED, 12, 2),
    Meta("RATE", REAL),
    Meta("Region", TEXT),
    Meta("EMAIL", TEXT),
    Meta("DOC", VARIANT),
    Meta("DAY", DATE),
    Meta("AT", NTZ, 0, 9),
    Meta("SEEN", TZ, 0, 9),
    Meta("CLOCK", TIME, 0, 9),
    Meta("OK", BOOLEAN),
    Meta("UNSCANNED", TEXT),
]
FAR = dt.datetime(9999, 12, 31, 23, 59, 59)
ROWS: list[dict[str, Any]] = [
    {
        "ID": i,
        "BIG": 10**30 + i,
        "AMOUNT": Decimal(i) / 4,
        "RATE": float("nan") if i == 3 else i / 2,
        "Region": ("EU", "eu", "US")[i % 3],
        "EMAIL": f"user{i}@example.com",
        "DOC": '{"a": 1}',
        "DAY": dt.date(2024, 1, 1) + dt.timedelta(days=i),
        "AT": FAR if i == 0 else dt.datetime(2024, 1, 1, i % 24),
        "SEEN": dt.datetime(2024, 1, 1, i % 24, tzinfo=dt.UTC),
        "CLOCK": "12:34:56",
        "OK": i % 2 == 0,
    }
    for i in range(60)
]
#: As the shipped client returns them: whole numbers in the narrowest type
#: that fits, or as decimals.
SENT = {
    "ID": pa.decimal128(10, 0),
    "BIG": pa.decimal128(38, 0),
    "AMOUNT": pa.decimal128(12, 2),
    "RATE": pa.float64(),
    "DAY": pa.date32(),
    "AT": pa.timestamp("us"),
    "SEEN": pa.timestamp("us", tz="America/New_York"),
    "OK": pa.bool_(),
}


class Cursor:
    def __init__(self, conn: Connection) -> None:
        self.conn = conn
        self.closed = False
        self.sql = ""

    def describe(self, sql: str) -> list[Meta]:
        self.conn.log.append(("describe", sql, None))
        return COLUMNS

    def execute(self, sql: str, params: Any = None) -> Cursor:
        self.conn.log.append(("execute", sql, params))
        if self.conn.fail and sql.startswith("SELECT"):
            raise self.conn.fail
        self.sql = sql
        return self

    def fetchone(self) -> tuple[str]:
        return (self.conn.explained,)

    def fetch_arrow_batches(self, force_microsecond_precision: bool | None = None) -> Any:
        assert force_microsecond_precision is True, "nanoseconds end in 2262"
        assert self.conn.arrow_number_to_decimal is True, "decimals would be floats"
        picked = self.sql.partition("SELECT ")[2].partition(" FROM ")[0]
        names = [part.rpartition('"')[0].rpartition('"')[2] for part in picked.split(", ")]
        schema = pa.schema([(n, SENT.get(n, pa.string())) for n in names])
        for start in range(0, len(ROWS), 20):
            self.conn.batches += 1
            rows = [{n: r[n] for n in names} for r in ROWS[start : start + 20]]
            yield pa.Table.from_pylist(rows, schema=schema)

    def close(self) -> None:
        self.closed = True


class Connection:
    made: ClassVar[list[Connection]] = []

    def __init__(self, database: str | None, options: dict[str, Any]) -> None:
        self.database, self.options = database, options
        self.log: list[tuple[str, str, Any]] = []
        self.cursors: list[Cursor] = []
        self.arrow_number_to_decimal = False
        self.closed = False
        self.batches = 0
        self.fail: Exception | None = Connection.fail_next
        self.explained = Connection.explained_next
        Connection.made.append(self)

    fail_next: Exception | None = None
    explained_next = '{"GlobalStats": {"bytesAssigned": 1000}}'

    def cursor(self) -> Cursor:
        self.cursors.append(Cursor(self))
        return self.cursors[-1]

    def close(self) -> None:
        self.closed = True


class Instance:
    """The scan's source: only what the connector uses of it."""

    def open_connection(self, database: str | None = None, **options: Any) -> Connection:
        return Connection(database, options)

    def cleanup(self) -> None:
        pass


@pytest.fixture(autouse=True)
def snowflake(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(bindings.SourceBinding, "instance", lambda _self: Instance())
    Connection.made = []
    Connection.fail_next = None
    Connection.explained_next = '{"GlobalStats": {"bytesAssigned": 1000}}'


def _request(sql: str, *, table: dict[str, Any] | None = None, **extra: Any) -> dict[str, Any]:
    recorded = [c.name for c in COLUMNS if c.name != "UNSCANNED"]
    return {
        "runId": "r",
        "sql": sql,
        "maxRows": 1000,
        "timeoutSeconds": 30,
        "sources": [
            {
                "alias": "snow",
                "sourceId": "s",
                "recipe": {
                    "type": "SNOWFLAKE",
                    "required": {
                        "authentication_type": "DEFAULT_AUTHENTICATOR",
                        "account_id": "acme-dev",
                    },
                    "masked": {"username": "reader", "password": "hunter2-secret"},
                },
            }
        ],
        "tables": [
            {
                "source": "snow",
                "schema": "public",
                "table": "orders",
                "location": {
                    "kind": "connector",
                    "database": "SALES",
                    "schema": 'Pub"lic',
                    "table": "ORDERS",
                    # A scan may record no types: they come from Snowflake.
                    "columns": [{"name": name, "type": ""} for name in recorded],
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


def _selects() -> list[tuple[str, Any]]:
    return [
        (sql, params)
        for conn in Connection.made
        for kind, sql, params in conn.log
        if kind == "execute" and sql.startswith("SELECT")
    ]


def test_values_are_bound_and_only_needed_columns_are_read() -> None:
    payload, rows = _run(
        "SELECT sum(\"AMOUNT\") AS s FROM snow.public.orders WHERE \"Region\" = 'it''s' OR TRUE"
    )
    assert payload["status"] == "success", payload
    payload, rows = _run(
        'SELECT sum("AMOUNT") AS s FROM snow.public.orders WHERE "Region" = \'EU\' AND "ID" < 10'
    )
    sql, params = _selects()[-1]
    select, _, where = sql.partition(" WHERE ")
    assert select.endswith('FROM "SALES"."Pub""lic"."ORDERS"')
    assert sorted(where.split(" AND ")) == ['"ID" < ?', '"Region" = ?']
    assert sorted(map(str, params)) == ["10", "EU"]
    assert "EMAIL" not in sql
    expected = sum(r["AMOUNT"] for r in ROWS if r["Region"] == "EU" and r["ID"] < 10)
    assert rows == [{"s": expected}]
    # Every statement counts (with one more if a second passed meanwhile).
    conn = Connection.made[-1]
    assert payload["scans"][0]["requests"] == sum(kind == "execute" for kind, _, _ in conn.log)


def test_types_stay_exact_whatever_width_the_client_sends() -> None:
    payload, rows = _run('SELECT * FROM snow.public.orders WHERE "ID" = 0')
    assert payload["status"] == "success", payload
    (row,) = rows
    assert row["BIG"] == 10**30
    assert row["AMOUNT"] == Decimal("0.00")
    assert row["AT"] == FAR
    assert row["SEEN"] == dt.datetime(2024, 1, 1, tzinfo=dt.UTC)
    assert row["CLOCK"] == "12:34:56"
    assert row["DOC"] == '{"a": 1}'
    assert "UNSCANNED" not in row
    sql, _ = _selects()[-1]
    assert 'TO_VARCHAR("CLOCK") AS "CLOCK"' in sql
    assert "UNSCANNED" not in sql


@pytest.mark.parametrize(
    ("sent", "target", "values"),
    [
        (pa.int8(), pa.decimal128(12, 2), [5, None, -1]),
        (pa.int64(), pa.decimal128(38, 0), [2**62, None, -5]),
        (pa.decimal128(18, 0), pa.int64(), [10**17, None, -5]),
        (pa.int8(), pa.int64(), [5, None, -1]),
    ],
)
def test_whole_numbers_read_the_same_however_they_are_sent(
    sent: Any, target: Any, values: list[int | None]
) -> None:
    from src.query.connectors.arrow import to_batch
    from src.query.connectors.warehouse import WarehouseColumn, _whole_numbers

    raw = [Decimal(v) if v is not None and pa.types.is_decimal(sent) else v for v in values]
    batch = pa.RecordBatch.from_arrays([pa.array(raw, sent)], names=["N"])
    columns = {"N": WarehouseColumn("N", target, "number")}
    out = to_batch(_whole_numbers(batch, columns), pa.schema([("N", target)]))
    assert [None if v is None else int(v) for v in out.column(0).to_pylist()] == values


@pytest.mark.parametrize(
    ("sent", "target", "value"),
    [
        (pa.decimal128(10, 2), pa.int64(), Decimal("1.50")),
        (pa.decimal128(38, 0), pa.int64(), Decimal(10**30)),
        (pa.int64(), pa.decimal128(5, 2), 10**6),
        (pa.float64(), pa.decimal128(12, 2), 1.5),
        (pa.float64(), pa.int64(), 1.0),
    ],
)
def test_a_number_that_would_change_is_refused(sent: Any, target: Any, value: Any) -> None:
    from src.query.connectors.arrow import to_batch
    from src.query.connectors.warehouse import WarehouseColumn, _whole_numbers

    batch = pa.RecordBatch.from_arrays([pa.array([value], sent)], names=["N"])
    columns = {"N": WarehouseColumn("N", target, "number")}
    with pytest.raises(ConnectorError, match="Column N"):
        to_batch(_whole_numbers(batch, columns), pa.schema([("N", target)]))


def test_column_types_come_from_a_describe_that_runs_nothing() -> None:
    _run('SELECT "ID" FROM snow.public.orders LIMIT 1')
    described = [e for c in Connection.made for e in c.log if e[0] == "describe"]
    assert [sql for _, sql, _ in described] == ['SELECT * FROM "SALES"."Pub""lic"."ORDERS"']
    assert len(_selects()) == 1


def test_documents_and_floats_are_filtered_here() -> None:
    for condition in ("\"DOC\" = '{}'", '"RATE" > 1', "\"Region\" <> 'eu'", "\"Region\" > 'a'"):
        payload, _ = _run(f'SELECT count("ID") AS n FROM snow.public.orders WHERE {condition}')
        assert payload["status"] == "success", (condition, payload)
        assert " WHERE " not in _selects()[-1][0], condition
    _, rows = _run("SELECT count(*) AS n FROM snow.public.orders WHERE \"Region\" <> 'eu'")
    assert rows == [{"n": 40}]


def test_a_time_with_a_zone_is_sent_as_the_moment_it_names() -> None:
    connector, location = _connector()
    at = dt.datetime(2024, 1, 1, 12, tzinfo=dt.timezone(dt.timedelta(hours=-5)))
    sql, params = connector.statement(location, _scan(("ID",), Predicate("SEEN", ">=", at)))
    assert sql.endswith('WHERE "SEEN" >= ?::TIMESTAMP_TZ')
    assert params == ("2024-01-01T16:59:59+00:00",)


def test_a_time_is_sent_as_text_to_the_microsecond() -> None:
    # Bound as a datetime, the client (5.2) turns this one into 10000-01-01.
    connector, location = _connector()
    at = dt.datetime(9999, 12, 31, 23, 59, 58, 999999)
    sql, params = connector.statement(location, _scan(("ID",), Predicate("AT", "<=", at)))
    assert sql.endswith('WHERE "AT" <= ?::TIMESTAMP_NTZ')
    assert params == ("9999-12-31T23:59:59.999999",)
    day = dt.date(9999, 12, 31)
    sql, params = connector.statement(location, _scan(("ID",), Predicate("DAY", "=", day)))
    assert sql.endswith('WHERE "DAY" = ?')
    assert params == (day,)  # a date is bound exactly


def test_a_row_rule_is_exact_and_a_masked_column_is_never_sent() -> None:
    table = {
        "columns": [
            {"column": "email", "action": "mask", "mask": "redact"},
            {"column": "BIG", "action": "hide"},
        ],
        "knownColumns": [c.name for c in COLUMNS if c.name != "UNSCANNED"],
        "rows": {
            "anyOf": [
                [
                    {"column": "Region", "op": "in", "values": ["EU"]},
                    {"column": "EMAIL", "op": "not_in", "values": ["user3@example.com"]},
                ]
            ]
        },
    }
    for condition, ids in (
        ("\"EMAIL\" = 'user6@example.com'", []),
        ('"ID" = 6', [6]),
        ('"ID" = 3', []),
        ('"ID" = 1', []),
    ):
        payload, rows = _run(
            f'SELECT "ID", "EMAIL" FROM snow.public.orders WHERE {condition}', table=table
        )
        assert payload["status"] == "success", payload
        assert rows == [{"ID": i, "EMAIL": "****"} for i in ids], condition
    payload, rows = _run("SELECT count(*) AS n FROM snow.public.orders", table=table)
    assert rows == [{"n": 19}]
    for sql, params in _selects():
        assert '"EMAIL"' not in sql.partition(" WHERE ")[2]
        assert "example.com" not in str(params)
        assert '"BIG"' not in sql


def test_our_limits_are_set_last_and_everything_is_closed() -> None:
    _, rows = _run('SELECT "ID" FROM snow.public.orders LIMIT 1', timeoutSeconds=20)
    assert len(rows) == 1
    for conn in Connection.made:
        assert conn.database == "SALES"
        assert conn.options["paramstyle"] == "qmark"
        session = conn.options["session_parameters"]
        assert 1 <= session["STATEMENT_TIMEOUT_IN_SECONDS"] <= 20
        assert 1 <= session["STATEMENT_QUEUED_TIMEOUT_IN_SECONDS"] <= 20
        assert session["TIMEZONE"] == "UTC"
        assert conn.closed
        assert all(cursor.closed for cursor in conn.cursors)
    # A LIMIT stops reading, whatever it does to the bill.
    assert sum(conn.batches for conn in Connection.made) < 3


def test_an_error_shows_neither_the_password_nor_a_value() -> None:
    Connection.fail_next = RuntimeError(
        "login hunter2-secret failed\nSQL: SELECT 'user6@example.com'"
    )
    payload, _ = _run('SELECT "ID" FROM snow.public.orders')
    assert payload["status"] == "error"
    assert "hunter2-secret" not in str(payload)
    assert "user6@example.com" not in str(payload)
    assert all(conn.closed for conn in Connection.made)


def test_browser_sign_in_is_refused_before_anything_connects() -> None:
    request = _request('SELECT "ID" FROM snow.public.orders')
    request["sources"][0]["recipe"]["required"]["authentication_type"] = (
        "EXTERNAL_BROWSER_AUTHENTICATOR"
    )
    payload, _ = run_query(request)
    assert payload["status"] == "error"
    assert "browser" in payload["error"]["message"]
    assert Connection.made == []


# ── the optional limit on Snowflake's own estimate ─────────────────────

LIMIT = "CLASSIFYRE_QUERY_SNOWFLAKE_MAX_ESTIMATED_BYTES"


def test_no_estimate_is_asked_for_without_a_limit() -> None:
    _run('SELECT "ID" FROM snow.public.orders')
    assert not any("EXPLAIN" in sql for c in Connection.made for _, sql, _ in c.log)


@pytest.mark.parametrize(
    ("explained", "allowed"),
    [
        ('{"GlobalStats": {"bytesAssigned": 1000}}', True),
        ('{"GlobalStats": {"bytesAssigned": 1001}}', False),
        ('{"GlobalStats": {}}', False),
        ("not json", False),
    ],
)
def test_a_limit_refuses_more_than_it_or_an_unknown_amount(
    monkeypatch: pytest.MonkeyPatch, explained: str, allowed: bool
) -> None:
    monkeypatch.setenv(LIMIT, "1000")
    Connection.explained_next = explained
    payload, _ = _run('SELECT "ID" FROM snow.public.orders WHERE "ID" = 5')
    asked = [e for c in Connection.made for e in c.log if e[1].startswith("EXPLAIN USING JSON ")]
    assert [(params) for _, _, params in asked] == [(5,)]
    assert (payload["status"] == "success") is allowed, payload
    assert len(_selects()) == (1 if allowed else 0)
    if not allowed:
        assert payload["error"]["code"] == "connector_limit"


def test_a_limit_that_is_not_a_number_stops_queries(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(LIMIT, "10GB")
    payload, _ = _run('SELECT "ID" FROM snow.public.orders')
    assert payload["status"] == "error"
    assert LIMIT in payload["error"]["message"]
    assert _selects() == []


# ── a client that does not come back ───────────────────────────────────
#
# BigQuery's client waits at least 120 s for a page of results, whatever it is
# told, and no DuckDB interrupt ends a Python call that waits on the network.


def test_a_read_that_hangs_ends_at_the_deadline() -> None:
    from src.query.connectors.warehouse import within

    release, closed = threading.Event(), threading.Event()

    def chunks() -> Any:
        try:
            yield 1
            release.wait(30)
            yield 2
        finally:
            closed.set()

    # The first chunk must arrive before the deadline: on a busy CI machine half
    # a second was not enough for the reading thread to start.
    started = time.monotonic()
    reading = within(started + 3, chunks())
    assert next(reading) == 1
    with pytest.raises(ConnectorError) as failed:
        next(reading)
    assert failed.value.code == "timeout"
    assert time.monotonic() - started < 15  # well before the read's own 30 s
    release.set()  # once it comes back, it still closes what it opened
    assert closed.wait(5)


def test_nothing_is_read_ahead_and_closing_early_closes_the_client() -> None:
    from src.query.connectors.warehouse import within

    read: list[int] = []
    closed_on: list[int] = []

    def chunks() -> Any:
        try:
            for number in range(5):
                read.append(number)
                yield number
        finally:
            closed_on.append(threading.get_ident())

    reading = within(time.monotonic() + 30, chunks())
    assert read == []
    assert next(reading) == 0
    time.sleep(0.2)
    assert read == [0]
    reading.close()
    assert read == [0]
    assert len(closed_on) == 1
    # Clients are used and closed on the one thread that opened them.
    assert closed_on[0] != threading.get_ident()


def test_everything_is_closed_before_the_end_or_an_error_is_seen() -> None:
    from src.query.connectors.warehouse import within

    closed: list[str] = []

    def chunks(error: Exception | None) -> Any:
        try:
            yield 1
            if error:
                raise error
        finally:
            closed.append("closed")

    assert list(within(time.monotonic() + 30, chunks(None))) == [1]
    assert closed == ["closed"]
    with pytest.raises(LookupError, match="mine"):
        list(within(time.monotonic() + 30, chunks(LookupError("mine"))))
    assert closed == ["closed", "closed"]


def test_a_describe_that_hangs_ends_at_the_deadline(monkeypatch: pytest.MonkeyPatch) -> None:
    release = threading.Event()
    monkeypatch.setattr(Cursor, "describe", lambda *_: release.wait(30))
    started = time.monotonic()
    payload, _ = _run('SELECT "ID" FROM snow.public.orders', timeoutSeconds=1)
    release.set()
    assert payload["status"] != "success"
    assert payload["error"]["code"] == "timeout"
    assert time.monotonic() - started < 8


def _connector() -> tuple[SnowflakeConnector, TableLocation]:
    entry = _request("")["sources"][0]
    source = bindings.SourceBinding("snow", 0, entry["recipe"], "s")
    source.deadline = time.monotonic() + 30
    location = TableLocation.from_dict(_request("")["tables"][0]["location"])
    return SnowflakeConnector(source), location


def _scan(columns: tuple[str, ...] | None, *predicates: Predicate) -> ScanRequest:
    return ScanRequest(columns, predicates, time.monotonic() + 30, ScanStats())


def test_no_time_left_connects_to_nothing() -> None:
    connector, location = _connector()
    connector.schema(location)
    Connection.made = []
    with pytest.raises(ConnectorError) as failed:
        list(connector.scan(location, ScanRequest(("ID",), (), time.monotonic() - 1, ScanStats())))
    assert failed.value.code == "timeout"
    assert Connection.made == []


def test_the_scan_s_own_connect_lets_overrides_win(monkeypatch: pytest.MonkeyPatch) -> None:
    import types

    from src.sources.snowflake.source import SnowflakeSource

    seen: dict[str, Any] = {}
    monkeypatch.setattr(
        "src.sources.snowflake.source.require_module",
        lambda **_: types.SimpleNamespace(connect=lambda **kwargs: seen.update(kwargs)),
    )
    source = SnowflakeSource(
        {
            "type": "SNOWFLAKE",
            "required": {
                "authentication_type": "DEFAULT_AUTHENTICATOR",
                "account_id": "acme-dev",
            },
            "masked": {"username": "reader", "password": "p"},
            "optional": {
                "connection": {
                    "warehouse": "WH",
                    "connect_args": {
                        "paramstyle": "pyformat",
                        "client_session_keep_alive": True,
                        "session_parameters": {
                            "STATEMENT_TIMEOUT_IN_SECONDS": 0,
                            "QUERY_TAG": "mine",
                        },
                    },
                }
            },
            "sampling": {"strategy": "RANDOM"},
        }
    )
    source.open_connection(
        "SALES",
        paramstyle="qmark",
        session_parameters={"STATEMENT_TIMEOUT_IN_SECONDS": 20},
    )
    assert seen["paramstyle"] == "qmark"
    assert seen["warehouse"] == "WH"
    assert seen["client_session_keep_alive"] is True
    assert seen["session_parameters"] == {
        "STATEMENT_TIMEOUT_IN_SECONDS": 20,
        "QUERY_TAG": "mine",
    }
    # A scan connects as it always has.
    seen.clear()
    source._connect()
    assert seen["paramstyle"] == "pyformat"
    assert seen["session_parameters"]["STATEMENT_TIMEOUT_IN_SECONDS"] == 0


@pytest.mark.parametrize(
    "key",
    [
        "statement_timeout_in_seconds",
        "Statement_Timeout_In_Seconds",
        " STATEMENT_TIMEOUT_IN_SECONDS ",
    ],
)
def test_a_limit_cannot_be_lifted_by_writing_its_name_another_way(
    monkeypatch: pytest.MonkeyPatch, key: str
) -> None:
    # The client (5.2) reads the names without case and sends either one, at
    # random: in 10 of 16 sign-ins the limit was sent as 0.
    import types

    from src.sources.snowflake.source import SnowflakeSource

    seen: dict[str, Any] = {}
    monkeypatch.setattr(
        "src.sources.snowflake.source.require_module",
        lambda **_: types.SimpleNamespace(connect=lambda **kwargs: seen.update(kwargs)),
    )
    mine = {key: 0, "query_tag": "mine", "lock_timeout": 5}
    source = SnowflakeSource(
        {
            "type": "SNOWFLAKE",
            "required": {
                "authentication_type": "DEFAULT_AUTHENTICATOR",
                "account_id": "acme-dev",
            },
            "masked": {"username": "reader", "password": "p"},
            "optional": {"connection": {"connect_args": {"session_parameters": mine}}},
            "sampling": {"strategy": "RANDOM"},
        }
    )
    ours = {"STATEMENT_TIMEOUT_IN_SECONDS": 20, "QUERY_TAG": "classifyre-query"}
    source.open_connection("SALES", session_parameters=ours)
    assert seen["session_parameters"] == {**ours, "lock_timeout": 5}
    # The source's own settings are not changed: a scan still has them all.
    seen.clear()
    source._connect()
    assert seen["session_parameters"] == mine


def test_the_time_zone_is_set_where_the_client_lets_nothing_win_over_it() -> None:
    # A top-level ``timezone`` replaces the session parameter in the client.
    _run('SELECT "ID" FROM snow.public.orders')
    for conn in Connection.made:
        assert conn.options["timezone"] == "UTC"
        assert conn.options["session_parameters"]["TIMEZONE"] == "UTC"


def test_the_query_gets_only_the_time_the_estimate_left(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv(LIMIT, "1000")
    original = Cursor.execute

    def execute(self: Any, sql: str, params: Any = None) -> Any:
        if sql.startswith("EXPLAIN"):
            time.sleep(1.1)
        return original(self, sql, params)

    monkeypatch.setattr(Cursor, "execute", execute)
    payload, _ = _run('SELECT "ID" FROM snow.public.orders', timeoutSeconds=20)
    assert payload["status"] == "success", payload
    conn = Connection.made[-1]
    first = conn.options["session_parameters"]["STATEMENT_TIMEOUT_IN_SECONDS"]
    explain, alter, select = [sql for _, sql, _ in conn.log]
    assert explain.startswith("EXPLAIN")
    assert select.startswith("SELECT")
    left = int(alter.split("STATEMENT_TIMEOUT_IN_SECONDS = ")[1].split()[0])
    assert alter == (
        f"ALTER SESSION SET STATEMENT_TIMEOUT_IN_SECONDS = {left} "
        f"STATEMENT_QUEUED_TIMEOUT_IN_SECONDS = {left}"
    )
    assert 1 <= left < first
    assert payload["scans"][0]["requests"] == 3
