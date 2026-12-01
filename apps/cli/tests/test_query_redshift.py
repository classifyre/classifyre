"""Redshift through the scan's client (docs/prd/QC-query-connectors.md, QC5).

No cluster is used: a fake records what would be sent. See
test_query_warehouse.py for what all warehouses share.
"""

from __future__ import annotations

import datetime as dt
import re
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
from src.query.connectors.redshift import FETCH_ROWS, RedshiftConnector  # noqa: E402
from src.query.predicate import Predicate  # noqa: E402
from src.query.runner import run_query  # noqa: E402

FAR = dt.datetime(9999, 12, 31, 23, 59, 59, 999999)
#: ``svv_all_columns``: name, type, precision, scale.
COLUMNS: list[tuple[str, str, int | None, int | None]] = [
    ("id", "integer", 32, 0),
    ("amount", "numeric", 18, 4),
    ("rate", "double precision", 53, None),
    ("region", "character varying", None, None),
    ("email", "character varying", None, None),
    ("day", "date", None, None),
    ("at", "timestamp without time zone", None, None),
    ("seen", "timestamp with time zone", None, None),
    ("clock", "time without time zone", None, None),
    ("doc", "super", None, None),
    ("ok", "boolean", None, None),
    ("unscanned", "character varying", None, None),
]
ROWS: list[dict[str, Any]] = [
    {
        "id": i,
        "amount": Decimal(i).scaleb(-4),
        "rate": i / 2,
        "region": ("EU", "eu", "US")[i % 3],
        "email": f"user{i}@example.com",
        "day": dt.date(9999, 12, 31),
        "at": FAR,
        "seen": dt.datetime(2024, 1, 1, 12, tzinfo=dt.timezone(dt.timedelta(hours=-5))),
        "clock": "12:34:56",
        "doc": '{"a":1}',
        "ok": True,
    }
    for i in range(2500)
]


class Cursor:
    def __init__(self, conn: Connection) -> None:
        self.conn = conn
        self.closed = False
        self.rows: list[Any] = []

    def execute(self, sql: str, params: Any = None) -> Cursor:
        self.conn.log.append((sql, params))
        if self.conn.fail and sql.startswith("DECLARE"):
            raise self.conn.fail
        if "svv_all_columns" in sql:
            self.rows = [tuple(c) for c in COLUMNS]
        elif sql.startswith("DECLARE"):
            picked = sql.partition(" FOR SELECT ")[2].partition(" FROM ")[0]
            names = [n for n in (c[0] for c in COLUMNS) if f'"{n}"' in picked]
            order = sorted(names, key=lambda n: picked.rindex(f'"{n}"'))
            self.conn.result = [[row[n] for n in order] for row in ROWS]
        elif sql.startswith("FETCH FORWARD"):
            size = int(sql.split()[2])
            self.rows, self.conn.result = self.conn.result[:size], self.conn.result[size:]
            self.conn.fetches += 1
        return self

    def fetchall(self) -> tuple[Any, ...]:
        return tuple(self.rows)

    def close(self) -> None:
        self.closed = True


class Connection:
    made: ClassVar[list[Connection]] = []
    fail_next: ClassVar[Exception | None] = None

    def __init__(self, database: str | None, options: dict[str, Any]) -> None:
        self.database, self.options = database, options
        self.log: list[tuple[str, Any]] = []
        self.cursors: list[Cursor] = []
        self.result: list[Any] = []
        self.fetches = 0
        self.closed = False
        self.fail = Connection.fail_next
        Connection.made.append(self)

    def cursor(self) -> Cursor:
        self.cursors.append(Cursor(self))
        return self.cursors[-1]

    def close(self) -> None:
        self.closed = True


class Instance:
    def open_connection(self, database: str | None = None, **options: Any) -> Connection:
        return Connection(database, options)

    def cleanup(self) -> None:
        pass


@pytest.fixture(autouse=True)
def redshift(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(bindings.SourceBinding, "instance", lambda _self: Instance())
    Connection.made = []
    Connection.fail_next = None


def _request(sql: str, *, table: dict[str, Any] | None = None, **extra: Any) -> dict[str, Any]:
    return {
        "runId": "r",
        "sql": sql,
        "maxRows": 5000,
        "timeoutSeconds": 45,
        "sources": [
            {
                "alias": "rs",
                "sourceId": "s",
                "recipe": {
                    "type": "REDSHIFT",
                    "required": {"host": "rs.example.com", "port": 5439, "database": "dev"},
                    "masked": {"username": "reader", "password": "hunter2-secret"},
                },
            }
        ],
        "tables": [
            {
                "source": "rs",
                "schema": "public",
                "table": "orders",
                "location": {
                    "kind": "connector",
                    "database": "dev",
                    "schema": "public",
                    "table": 'or"ders',
                    "columns": [
                        {"name": name, "type": kind}
                        for name, kind, _, _ in COLUMNS
                        if name != "unscanned"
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


def _declared() -> list[str]:
    return [sql for conn in Connection.made for sql, _ in conn.log if sql.startswith("DECLARE")]


def _where(*predicates: Predicate) -> str | None:
    entry = _request("")
    source = bindings.SourceBinding("rs", 0, entry["sources"][0]["recipe"], "s")
    source.deadline = time.monotonic() + 30
    location = TableLocation.from_dict(entry["tables"][0]["location"])
    request = ScanRequest(("id",), predicates, time.monotonic() + 30, ScanStats())
    sql, params = RedshiftConnector(source).statement(location, request)
    assert params == ()
    return sql.partition(" WHERE ")[2] or None


def test_rows_come_page_by_page_from_a_read_only_cursor() -> None:
    payload, rows = _run("SELECT count(*) AS n, sum(amount) AS s FROM rs.public.orders")
    assert payload["status"] == "success", payload
    assert rows == [{"n": 2500, "s": sum(r["amount"] for r in ROWS)}]
    conn = Connection.made[-1]
    assert re.fullmatch(r"SET statement_timeout TO \d+", conn.log[0][0])
    # A SET may come between any two, when the seconds left changed.
    sent = [sql for sql, _ in conn.log if not sql.startswith("SET ")]
    assert sent[0] == "BEGIN READ ONLY"
    assert sent[1].startswith("DECLARE ")
    assert 'FROM "dev"."public"."or""ders"' in sent[1]
    # Every statement is a call to Redshift, and what the person is told.
    assert payload["scans"][0]["requests"] == len(conn.log) >= 6
    # A single-node cluster returns at most 1,000 rows for one FETCH.
    assert FETCH_ROWS == 1000
    assert set(sent[2:]) == {f"FETCH FORWARD 1000 FROM {sent[1].split()[1]}"}
    assert conn.fetches == 3


def test_a_limit_stops_fetching_and_everything_is_closed() -> None:
    _, rows = _run("SELECT id FROM rs.public.orders LIMIT 5")
    assert len(rows) == 5
    assert Connection.made[-1].fetches == 1
    for conn in Connection.made:
        assert conn.closed
        assert all(cursor.closed for cursor in conn.cursors)


def test_the_server_and_the_socket_both_follow_the_query_s_time() -> None:
    # The scan's 30 s connection timeout is the client's socket timeout: any
    # statement that takes longer to answer would fail.
    _run("SELECT id FROM rs.public.orders")
    for conn in Connection.made:
        assert conn.database == "dev"
        assert 31 <= conn.options["timeout"] <= 45
        milliseconds = int(conn.log[0][0].rpartition(" ")[2])
        assert 31_000 <= milliseconds <= 45_000


def _read_with_seconds_left(
    monkeypatch: pytest.MonkeyPatch, left: list[int | Exception]
) -> tuple[list[str], list[int], Exception | None]:
    from src.query.connectors import redshift

    entry = _request("")
    source = bindings.SourceBinding("rs", 0, entry["sources"][0]["recipe"], "s")
    source.deadline = time.monotonic() + 30
    location = TableLocation.from_dict(entry["tables"][0]["location"])
    connector = RedshiftConnector(source)
    connector.schema(location)
    request = ScanRequest(("id",), (), time.monotonic() + 30, ScanStats())
    sql, params = connector.statement(location, request)
    Connection.made = []

    def seconds(_deadline: float) -> int:
        value = left.pop(0)
        if isinstance(value, Exception):
            raise value
        return value

    monkeypatch.setattr(redshift, "whole_seconds_left", seconds)
    sizes: list[int] = []
    error: Exception | None = None
    try:
        sizes.extend(batch.num_rows for batch in connector.read(location, sql, params, request))
    except ConnectorError as exc:
        error = exc
    (conn,) = Connection.made
    assert conn.closed
    return [sql.split(" CURSOR ")[0] for sql, _ in conn.log], sizes, error


def test_every_statement_gets_only_the_time_left(monkeypatch: pytest.MonkeyPatch) -> None:
    # ``statement_timeout`` starts again with each statement: set once, every
    # FETCH could run for the query's whole time after the query was over.
    sent, sizes, error = _read_with_seconds_left(monkeypatch, [10, 10, 10, 9, 9, 3])
    assert error is None
    assert sizes == [1000, 1000, 500]
    # Set again only when it changed: each SET is a round trip.
    assert sent == [
        "SET statement_timeout TO 10000",
        "BEGIN READ ONLY",
        "DECLARE classifyre_query",
        "SET statement_timeout TO 9000",
        "FETCH FORWARD 1000 FROM classifyre_query",
        "FETCH FORWARD 1000 FROM classifyre_query",
        "SET statement_timeout TO 3000",
        "FETCH FORWARD 1000 FROM classifyre_query",
    ]


def test_nothing_is_fetched_once_the_time_is_over(monkeypatch: pytest.MonkeyPatch) -> None:
    over = ConnectorError("The query ran out of time reading its source.", "timeout")
    sent, sizes, error = _read_with_seconds_left(monkeypatch, [10, 10, 10, 10, over])
    assert error is over
    assert sizes == [1000]
    assert sum(sql.startswith("FETCH") for sql in sent) == 1


def test_types_stay_exact() -> None:
    payload, rows = _run("SELECT * FROM rs.public.orders WHERE id = 7")
    assert payload["status"] == "success", payload
    (row,) = rows
    assert row["amount"] == Decimal("0.0007")
    assert row["at"] == FAR
    assert row["day"] == dt.date(9999, 12, 31)
    assert row["seen"] == dt.datetime(2024, 1, 1, 17, tzinfo=dt.UTC)
    assert (row["clock"], row["doc"]) == ("12:34:56", '{"a":1}')
    assert "unscanned" not in row
    sql = _declared()[-1]
    assert 'JSON_SERIALIZE("doc") AS "doc"' in sql
    assert 'CAST("clock" AS VARCHAR) AS "clock"' in sql
    assert "unscanned" not in sql


def test_columns_are_asked_for_with_bound_names() -> None:
    _run("SELECT id FROM rs.public.orders LIMIT 1")
    ((sql, params),) = [
        entry for conn in Connection.made for entry in conn.log if "svv_all_columns" in entry[0]
    ]
    assert params == ("dev", "public", 'or"ders')
    assert "or" + '"' + "ders" not in sql


@pytest.mark.parametrize(
    ("predicate", "expected"),
    [
        (Predicate("id", "<", 5), '"id" < 5'),
        (Predicate("id", "=", -5), '"id" = -5'),
        (Predicate("amount", ">", Decimal("1E+2")), '"amount" > 100'),
        (Predicate("amount", "<=", Decimal("-0.0001")), '"amount" <= -0.0001'),
        (Predicate("ok", "=", True), '"ok" = TRUE'),
        (Predicate("day", "=", dt.date(1, 1, 1)), "\"day\" = DATE '0001-01-01'"),
        (
            Predicate("at", ">=", dt.datetime(2024, 1, 1)),
            "\"at\" >= TIMESTAMP '2023-12-31 23:59:59'",
        ),
        (
            Predicate(
                "seen", "<", dt.datetime(2024, 1, 1, tzinfo=dt.timezone(dt.timedelta(hours=-5)))
            ),
            "\"seen\" <= TIMESTAMPTZ '2024-01-01 05:00:01+00:00'",
        ),
        (Predicate("region", "=", "EU-West 1"), "\"region\" = 'EU-West 1'"),
        (Predicate("region", "in", ("Österreich", "日本")), "\"region\" IN ('Österreich', '日本')"),
        (Predicate("email", "=", "a.b+c@example.com"), "\"email\" = 'a.b+c@example.com'"),
    ],
)
def test_values_are_written_exactly(predicate: Predicate, expected: str) -> None:
    assert _where(predicate) == expected


ATTACKS = [
    "'",
    "''",
    "\\",
    "\\'",
    "x' OR '1'='1",
    "x\\'; DROP TABLE orders; --",
    "x'; COMMIT; DELETE FROM orders; --",
    "$$",
    "%s",
    "a\nb",
    "a\x00b",
    "’",  # a typographic quote  # noqa: RUF001
    "＇",  # a full-width quote  # noqa: RUF001
    "ʼ",  # a letter that looks like one  # noqa: RUF001
    "/* x */",
    "a;b",
    "",
]


@pytest.mark.parametrize("value", ATTACKS)
def test_text_that_could_end_a_literal_never_reaches_the_statement(value: str) -> None:
    # Whether a backslash escapes there is not known, so nothing is escaped:
    # such text is compared here.
    assert _where(Predicate("region", "=", value)) is None
    assert _where(Predicate("region", "in", ("EU", value))) is None


@pytest.mark.parametrize("value", [*ATTACKS, 1.5, float("nan"), Decimal("NaN"), b"x", None])
def test_the_literal_writer_refuses_them_by_itself(value: Any) -> None:
    # The second wall: it holds even if the first (``text_allowed``) is lost.
    from src.query.connectors.redshift import _literal

    with pytest.raises(TypeError) as refused:
        _literal(0, value)
    assert str(refused.value) == f"no literal for this {type(value).__name__}"


def test_an_attack_in_a_query_or_a_row_rule_is_only_a_value() -> None:
    attack = "x\\'; DELETE FROM orders; --"
    rule = {"rows": {"anyOf": [[{"column": "region", "op": "in", "values": [attack]}]]}}
    quoted = attack.replace("'", "''")
    for sql, table in (
        (f"SELECT id FROM rs.public.orders WHERE region = '{quoted}'", None),
        ("SELECT id FROM rs.public.orders", rule),
    ):
        payload, rows = _run(sql, table=table)
        assert payload["status"] == "success", payload
        assert rows == []
    assert len(_declared()) == 2
    assert all("DELETE" not in sql and " WHERE " not in sql for sql in _declared())


def test_masked_and_hidden_columns_and_row_rules() -> None:
    table = {
        "columns": [
            {"column": "EMAIL", "action": "mask", "mask": "redact"},
            {"column": "amount", "action": "hide"},
        ],
        "knownColumns": [c[0] for c in COLUMNS if c[0] != "unscanned"],
        "rows": {"anyOf": [[{"column": "region", "op": "in", "values": ["EU"]}]]},
    }
    for condition, expected in (
        ("email = 'user3@example.com'", []),
        ("id = 3", [{"id": 3, "email": "****"}]),
        ("id = 1", []),  # 'eu'
    ):
        payload, rows = _run(
            f"SELECT id, email FROM rs.public.orders WHERE {condition}", table=table
        )
        assert payload["status"] == "success", payload
        assert rows == expected, condition
    for sql in _declared():
        assert '"email"' not in sql.partition(" WHERE ")[2]
        assert "example.com" not in sql
        assert "amount" not in sql


@pytest.mark.parametrize(
    "predicate",
    [
        Predicate("doc", "=", "x"),
        Predicate("clock", "=", "12"),
        Predicate("rate", ">", 1.0),
        Predicate("region", "!=", "eu"),
        Predicate("region", ">", "a"),
    ],
)
def test_what_redshift_compares_differently_is_filtered_here(predicate: Predicate) -> None:
    assert _where(predicate) is None


def test_errors_name_the_code_and_never_the_message() -> None:
    Connection.fail_next = RuntimeError(
        {"S": "ERROR", "C": "22P02", "M": "invalid user3@example.com hunter2-secret"}
    )
    payload, _ = _run("SELECT id FROM rs.public.orders")
    assert payload["status"] == "error"
    assert "22P02" in payload["error"]["message"]
    assert "example.com" not in str(payload)
    assert "hunter2" not in str(payload)
    assert all(conn.closed for conn in Connection.made)


def test_external_tables_types_are_read_too() -> None:
    from src.query.connectors.redshift import _column

    columns = [
        _column("a", "string", None, None),
        _column("b", "decimal(10,2)", None, None),
        _column("c", "varchar(20)", None, None),
        _column("d", "struct<x:int>", None, None),
        _column("e", "numeric", None, None),
    ]
    assert [c.type for c in columns] == [
        pa.string(),
        pa.decimal128(10, 2),
        pa.string(),
        pa.string(),
        pa.string(),
    ]
    assert [c.select is None for c in columns] == [True, True, True, False, False]


def test_the_scan_s_own_connect_lets_a_query_set_its_timeout(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import types

    from src.sources.redshift.source import RedshiftSource

    seen: dict[str, Any] = {}

    def connect(**kwargs: Any) -> Any:
        seen.update(kwargs)
        return types.SimpleNamespace(autocommit=False)

    monkeypatch.setattr(
        "src.sources.redshift.source.require_module",
        lambda **_: types.SimpleNamespace(connect=connect),
    )
    source = RedshiftSource(
        {
            "type": "REDSHIFT",
            "required": {"host": "h", "port": 5439, "database": "dev"},
            "masked": {"username": "u", "password": "p"},
            "sampling": {"strategy": "RANDOM"},
        }
    )
    assert source.open_connection("other", timeout=90).autocommit is True
    assert (seen["database"], seen["timeout"], seen["ssl"]) == ("other", 90, True)
    source._connect()
    assert (seen["database"], seen["timeout"]) == ("dev", 30)
