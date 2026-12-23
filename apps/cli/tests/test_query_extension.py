"""Community extensions in a DuckDB of their own (docs/prd/QC-query-connectors.md, QC5).

The extension and its credentials live in a second database that only runs the
SQL the connector writes. Here a DuckDB file stands in for the remote database,
so the real session, views, masks and second database are all exercised.
"""

from __future__ import annotations

import contextlib
import threading
import time
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from pathlib import Path
from typing import Any, ClassVar

import pytest

duckdb = pytest.importorskip("duckdb")
pa = pytest.importorskip("pyarrow")
pytest.importorskip("sqlglot")

from src.query import bindings  # noqa: E402
from src.query.connectors.arrow import ConnectorError, ScanRequest, ScanStats  # noqa: E402
from src.query.connectors.base import BindingError, TableLocation  # noqa: E402
from src.query.connectors.extension import (  # noqa: E402
    ExtensionConnector,
    duckdb_literal,
    side_memory,
)
from src.query.connectors.mssql import MSSQLConnector  # noqa: E402
from src.query.connectors.oracle import OracleConnector  # noqa: E402
from src.query.connectors.sql_pushdown import Dialect  # noqa: E402
from src.query.predicate import Predicate  # noqa: E402
from src.query.runner import run_query  # noqa: E402
from src.utils.duckdb_engine import quote_identifier, sql_literal  # noqa: E402

COLUMNS = [
    {"name": "id", "type": "int"},
    {"name": "region", "type": "varchar(10)"},
    {"name": "amount", "type": "decimal"},
    {"name": "email", "type": "nvarchar(100)"},
]


class FileExtension(ExtensionConnector):
    """Attaches a DuckDB file where a real connector attaches a server."""

    product = "Test database"
    extension = "mssql"
    dialect = Dialect(placeholder=duckdb_literal, text_types=frozenset({"varchar", "nvarchar"}))
    sql: ClassVar[list[str]] = []
    made: ClassVar[list[FileExtension]] = []

    def __init__(self, source: Any) -> None:
        super().__init__(source)
        FileExtension.made.append(self)

    def load_extension(self, conn: Any) -> None:
        """No extension: the file needs none."""

    def attach(self, conn: Any, alias: str, database: str) -> None:
        path = self.source.section("required")["path"]
        conn.execute(
            f"ATTACH {sql_literal(str(Path(path) / database))} AS "
            f"{quote_identifier(alias)} (READ_ONLY)"
        )

    def select(self, location: TableLocation, request: ScanRequest) -> str:
        sql = super().select(location, request)
        FileExtension.sql.append(sql)
        return sql


@pytest.fixture(autouse=True)
def extension_source(monkeypatch: pytest.MonkeyPatch) -> None:
    original = bindings.binding_class
    monkeypatch.setattr(
        bindings, "binding_class", lambda t: FileExtension if t == "FAKE_EXT" else original(t)
    )
    FileExtension.sql = []
    FileExtension.made = []


@pytest.fixture()
def folder(tmp_path: Path) -> Path:
    conn = duckdb.connect(str(tmp_path / "shop.db"))
    conn.execute(
        "CREATE TABLE main.orders AS SELECT range::INTEGER AS id, "
        "['EU', 'eu', 'US'][range % 3 + 1] AS region, "
        "(range / 4)::DECIMAL(18,4) AS amount, "
        "'user' || range || '@example.com' AS email, 'x' AS unscanned FROM range(3000)"
    )
    conn.close()
    return tmp_path


def _request(folder: Path, sql: str, *, table: dict[str, Any] | None = None, **extra: Any) -> Any:
    return {
        "runId": "run-1",
        "sql": sql,
        "maxRows": 10_000,
        "timeoutSeconds": 30,
        "sources": [
            {
                "alias": "shop",
                "sourceId": "src-1",
                "recipe": {"type": "FAKE_EXT", "required": {"path": str(folder)}},
            }
        ],
        "tables": [
            {
                "source": "shop",
                "schema": "main",
                "table": "orders",
                "location": {
                    "kind": "connector",
                    "database": "shop.db",
                    "schema": "main",
                    "table": "orders",
                    "columns": COLUMNS,
                },
                **(table or {}),
            }
        ],
        **extra,
    }


def _rows(payload: dict[str, Any], result: Any) -> list[dict[str, Any]]:
    assert payload["status"] == "success", payload
    return pa.ipc.open_stream(result.arrow).read_all().to_pylist()


def test_decimals_stay_exact_and_only_needed_columns_and_rows_are_read(folder: Path) -> None:
    payload, result = run_query(
        _request(folder, "SELECT sum(amount) AS s FROM shop.main.orders WHERE id < 4")
    )
    assert [str(r["s"]) for r in _rows(payload, result)] == ["1.5000"]
    (sql,) = FileExtension.sql
    assert '"email"' not in sql
    assert sql.endswith('WHERE "id" < 4')
    assert payload["scans"][0]["pushed"] == ["id < 4"]
    assert payload["scans"][0]["rows"] == 4
    assert payload["scans"][0]["requests"] == 1


def test_a_column_the_scan_did_not_record_does_not_exist(folder: Path) -> None:
    payload, _ = run_query(_request(folder, "SELECT unscanned FROM shop.main.orders"))
    assert payload["status"] == "error"
    payload, result = run_query(_request(folder, "SELECT * FROM shop.main.orders LIMIT 1"))
    assert list(_rows(payload, result)[0]) == ["id", "region", "amount", "email"]


def test_a_masked_column_is_never_in_the_condition_sent(folder: Path) -> None:
    masked = {
        "columns": [{"column": "EMAIL", "action": "mask", "mask": "redact"}],
        "knownColumns": [c["name"] for c in COLUMNS],
        # The row rule is on the masked column too: applied, but not sent.
        "rows": {"anyOf": [[{"column": "email", "op": "in", "values": ["user7@example.com"]}]]},
    }
    for condition in ("email = 'user7@example.com'", "id = 7"):
        payload, result = run_query(
            _request(
                folder,
                f"SELECT id, email FROM shop.main.orders WHERE {condition}",
                table=masked,
            )
        )
        expected = [{"id": 7, "email": "****"}] if condition == "id = 7" else []
        assert _rows(payload, result) == expected
    assert FileExtension.sql
    for sql in FileExtension.sql:
        assert "user7@example.com" not in sql
        assert '"email"' not in sql.partition(" WHERE ")[2]


def test_a_row_rule_is_exact_whatever_the_source_thinks_is_equal(
    folder: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # SQL Server's default collation: 'EU' = 'eu'.
    original = FileExtension.select

    def case_insensitive(self: Any, location: Any, request: Any) -> str:
        return original(self, location, request).replace('"region" =', 'upper("region") =')

    monkeypatch.setattr(FileExtension, "select", case_insensitive)
    payload, result = run_query(
        _request(
            folder,
            "SELECT DISTINCT region FROM shop.main.orders",
            table={"rows": {"anyOf": [[{"column": "region", "op": "in", "values": ["EU"]}]]}},
        )
    )
    assert _rows(payload, result) == [{"region": "EU"}]
    assert payload["scans"][0]["rows"] >= 1000


def test_the_query_cannot_reach_the_second_database(folder: Path) -> None:
    for sql in (
        "SELECT * FROM __side_0.main.orders",
        "SELECT * FROM shop.main.orders o, mssql_scan('x', 'SELECT 1')",
        "SELECT mssql_exec('x', 'DELETE') FROM shop.main.orders",
    ):
        payload, _ = run_query(_request(folder, sql))
        assert payload["status"] == "error", sql
    assert FileExtension.sql == []


def test_a_self_join_reads_twice_and_everything_is_closed(folder: Path) -> None:
    payload, result = run_query(
        _request(
            folder,
            "SELECT count(*) AS n FROM shop.main.orders a "
            "JOIN shop.main.orders b USING (id) WHERE a.id < 10",
        )
    )
    assert _rows(payload, result) == [{"n": 10}]
    assert payload["scans"][0]["scans"] == 2
    (connector,) = FileExtension.made
    assert connector._side is None
    connector.close()  # closing twice is fine


def test_count_star_and_limit(folder: Path) -> None:
    payload, result = run_query(_request(folder, "SELECT count(*) AS n FROM shop.main.orders"))
    assert _rows(payload, result) == [{"n": 3000}]
    payload, result = run_query(_request(folder, "SELECT id FROM shop.main.orders LIMIT 3"))
    assert len(_rows(payload, result)) == 3


def test_the_second_database_takes_its_memory_out_of_the_query_s(folder: Path) -> None:
    seen: dict[str, Any] = {}
    original = FileExtension.attach

    def attach(self: Any, conn: Any, alias: str, database: str) -> None:
        seen["side"] = self.source.side_memory
        seen["threads"] = conn.execute("SELECT current_setting('threads')").fetchone()[0]
        original(self, conn, alias, database)

    FileExtension.attach = attach  # type: ignore[method-assign]
    try:
        payload, _ = run_query(
            _request(folder, "SELECT count(*) FROM shop.main.orders", memoryLimit="1000MB")
        )
    finally:
        FileExtension.attach = original  # type: ignore[method-assign]
    assert payload["status"] == "success", payload
    assert seen == {"side": "250MB", "threads": 2}


@pytest.mark.parametrize(
    ("limit", "count", "expected"),
    [
        ("1000MB", 1, ("750MB", "250MB")),
        ("1000MB", 5, ("500MB", "100MB")),
        ("4GiB", 1, ("3221MB", "1073MB")),
        ("1.5GB", 0, ("1.5GB", None)),
        ("80%", 1, ("80%", "256MB")),
        (None, 1, (None, "256MB")),
    ],
)
def test_memory_is_split_never_added(limit: str | None, count: int, expected: Any) -> None:
    assert side_memory(limit, count) == expected


# ── SQL Server ─────────────────────────────────────────────────────────


class _Source:
    alias = "erp"
    index = 0
    source_id = "s"
    source_type = "MSSQL"
    hidden = "__src_0"
    side_memory = "64MB"
    deadline = time.monotonic() + 600

    def __init__(self, **connection: Any) -> None:
        self.recipe = {
            "type": "MSSQL",
            "required": {"host": "sql.example.com", "port": 1433},
            "masked": {"username": "reader", "password": "p';{}\"w"},
            "optional": {"connection": connection},
        }

    def label(self) -> str:
        return "erp"

    def section(self, name: str) -> dict[str, Any]:
        return self.recipe.get(name) or {}

    def connection_option(self, name: str) -> Any:
        return self.recipe["optional"]["connection"].get(name)


class _Recorder:
    def __init__(self) -> None:
        self.sql: list[str] = []

    def execute(self, sql: str) -> _Recorder:
        self.sql.append(sql)
        return self


def test_sql_server_attaches_read_only_without_remote_statements() -> None:
    conn = _Recorder()
    MSSQLConnector(_Source()).attach(conn, "db", "Sales")
    secret, attach = conn.sql
    assert "password 'p'';{}\"w'" in secret
    assert "database 'Sales'" in secret
    assert "use_encrypt true" in secret
    assert "trust_server_certificate false" in secret
    assert attach.startswith("ATTACH '' AS")  # never a connection string
    for option in ("READ_ONLY", "remote_pushdown false", "order_pushdown false"):
        assert option in attach
    assert "p''" not in attach


def test_sql_server_trusts_any_certificate_only_when_told_to() -> None:
    for value, expected in ((True, "true"), (False, "false"), ("true", "false"), (None, "false")):
        conn = _Recorder()
        MSSQLConnector(_Source(trust_server_certificate=value)).attach(conn, "db", "Sales")
        assert f"trust_server_certificate {expected}" in conn.sql[0], value


def test_sql_server_domain_sign_in_is_refused_not_tried_another_way() -> None:
    conn = _Recorder()
    with pytest.raises(BindingError, match="domain"):
        MSSQLConnector(_Source(auth_mode="LDAP")).attach(conn, "db", "Sales")
    assert conn.sql == []


def test_sql_server_names_its_endpoint_never_its_login() -> None:
    assert MSSQLConnector(_Source()).label() == "mssql://sql.example.com:1433/"


# ── times an extension reads as nanoseconds ────────────────────────────
#
# Nanoseconds end in 1677 and 2262. The mssql extension reads a datetime2(7)
# outside them as NULL, without an error: 9999-12-31, the end date of every
# current row of a temporal table, was lost (SQL Server 2022, 2026-12-01).


def _with_nanoseconds(side: Any) -> TableLocation:
    side._schemas[("Sales", "d]bo", "Ord'ers")] = pa.schema(
        [("id", pa.int32()), ("to", pa.timestamp("ns")), ("na]me", pa.string())]
    )
    side._attached["Sales"] = "__side_0"
    return TableLocation(
        "connector",
        database="Sales",
        schema="d]bo",
        table="Ord'ers",
        columns=(("id", "int"), ("to", "datetime2"), ("na]me", "nvarchar")),
    )


def _scan_of(columns: tuple[str, ...] | None, *predicates: Predicate) -> ScanRequest:
    return ScanRequest(columns, predicates, time.monotonic() + 60, ScanStats())


def test_nanosecond_times_are_read_as_microseconds() -> None:
    connector = MSSQLConnector(_Source())
    location = _with_nanoseconds(connector)
    # Also what lets DuckDB push a condition on them: it pushes none on
    # nanoseconds, so every date filter read the whole table.
    assert connector.schema(location).field("to").type == pa.timestamp("us")


def test_only_a_read_of_such_a_column_leaves_the_read_only_attachment() -> None:
    connector = MSSQLConnector(_Source())
    location = _with_nanoseconds(connector)
    sql = connector.select(location, _scan_of(("id", "na]me"), Predicate("id", "=", 5)))
    assert sql == ('SELECT "id", "na]me" FROM "__side_0"."d]bo"."Ord\'ers" WHERE "id" = 5')


def test_sql_server_converts_such_a_column_itself() -> None:
    connector = MSSQLConnector(_Source())
    sql = connector.select(_with_nanoseconds(connector), _scan_of(("id", "to")))
    assert sql == (
        "SELECT * FROM mssql_scan('__side_0', "
        "'SELECT [id], CAST([to] AS datetime2(6)) AS [to] FROM [d]]bo].[Ord''ers]')"
    )


def test_values_are_bound_never_written_into_that_statement() -> None:
    # mssql_scan runs a second statement, READ_ONLY or not.
    import datetime as dt

    evil = "x'; UPDATE dbo.t SET a = 1 --"
    connector = MSSQLConnector(_Source())
    request = _scan_of(
        None, Predicate("na]me", "=", evil), Predicate("to", ">=", dt.datetime(9000, 1, 1))
    )
    sql = connector.select(_with_nanoseconds(connector), request)
    statement = (
        duckdb.connect()
        .execute("SELECT " + sql.partition("mssql_scan_params('__side_0', ")[2].partition(", {")[0])
        .fetchone()[0]
    )
    assert statement == (
        "SELECT [id], CAST([to] AS datetime2(6)) AS [to], [na]]me] FROM [d]]bo].[Ord'ers] "
        "WHERE [na]]me] = @p0 AND [to] >= @p1"
    )
    params = duckdb.connect().execute("SELECT {" + sql.rpartition("{")[2].rstrip(")")).fetchone()[0]
    assert params == {"p0": evil, "p1": dt.datetime(8999, 12, 31, 23, 59, 59)}
    assert len(request.stats.pushed) == 2


def test_a_connector_that_cannot_convert_them_stops_instead_of_showing_null() -> None:
    connector = FileExtension(_Source())
    location = _with_nanoseconds(connector)
    with pytest.raises(ConnectorError, match="to"):
        connector.select(location, _scan_of(("to",)))
    assert connector.select(location, _scan_of(("id",))).startswith('SELECT "id"')


# ── limits and errors ──────────────────────────────────────────────────


def test_a_read_past_the_deadline_is_stopped(folder: Path) -> None:
    class Source(_Source):
        def section(self, name: str) -> dict[str, Any]:
            return {"path": str(folder)} if name == "required" else {}

    class Slow(FileExtension):
        def select(self, location: TableLocation, request: ScanRequest) -> str:
            return "SELECT count(*) AS id FROM range(100000000000) WHERE hash(range) % 7 = 3"

    source = Source()
    connector = Slow(source)
    location = TableLocation(
        "connector", database="shop.db", schema="main", table="orders", columns=(("id", "int"),)
    )
    connector.schema(location)
    request = ScanRequest(("id",), (), time.monotonic() + 0.3, ScanStats())
    started = time.monotonic()
    with pytest.raises(ConnectorError) as failed:
        list(connector.scan(location, request))
    assert failed.value.code == "timeout"
    assert time.monotonic() - started < 10
    connector.close()
    assert not any(t.name.startswith("qc5-deadline") for t in threading.enumerate())


def test_each_read_gets_the_time_left_and_every_other_setting_stays_locked(
    folder: Path,
) -> None:
    # Interrupting DuckDB does not end an extension's wait on the network (a
    # read blocked by a lock on SQL Server): its own timeouts have to.
    class Source(_Source):
        def section(self, name: str) -> dict[str, Any]:
            return {"path": str(folder)} if name == "required" else {}

    class Timed(FileExtension):
        # Any whole-number setting stands in for the extension's own.
        timeout_settings = ("max_vacuum_tasks",)

    connector = Timed(Source())

    def timeout(seconds: float) -> int:
        with connector._cursor(time.monotonic() + seconds) as cursor:
            read = cursor.execute("SELECT current_setting('max_vacuum_tasks')")
            return int(read.fetchone()[0])

    assert timeout(90) == 90
    assert timeout(2.5) == 3  # up, so the query's own deadline comes first
    assert timeout(0.2) == 1  # never 0, which is no timeout at all
    for statement in (
        "SET memory_limit = '9GB'",
        "SET allowed_configs = ['memory_limit']",
        "SET lock_configuration = false",
    ):
        with (
            pytest.raises(ConnectorError, match="locked"),
            connector._cursor(time.monotonic() + 5) as cursor,
        ):
            cursor.execute(statement)
    connector.close()


def test_describing_a_query_has_a_deadline_too(
    folder: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # What sharing a dataset does first. Its deadline was left at infinity,
    # which is no whole number of seconds.
    seen: list[float] = []
    original = FileExtension.attach

    def attach(self: Any, conn: Any, alias: str, database: str) -> None:
        seen.append(self.source.deadline - time.monotonic())
        original(self, conn, alias, database)

    monkeypatch.setattr(FileExtension, "attach", attach)
    monkeypatch.setattr(FileExtension, "timeout_settings", ("max_vacuum_tasks",))
    payload, _ = run_query(
        _request(folder, "SELECT id, amount FROM shop.main.orders", describe=True)
    )
    assert payload["status"] == "success", payload
    assert 0 < seen[0] <= 30


def test_sql_server_s_own_timeouts_follow_the_query() -> None:
    assert set(MSSQLConnector.timeout_settings) == {
        "mssql_query_timeout",
        "mssql_connection_timeout",
        "mssql_acquire_timeout",
        "mssql_metadata_timeout",
    }


def test_an_error_never_shows_the_password() -> None:
    class Failing(FileExtension):
        def attach(self, conn: Any, alias: str, database: str) -> None:
            raise RuntimeError("login failed for reader with hunter2-secret\nsecond line")

        def secrets(self) -> tuple[str, ...]:
            return ("hunter2-secret",)

    connector = Failing(_Source())
    location = TableLocation(
        "connector", database="shop.db", schema="main", table="orders", columns=(("id", "int"),)
    )
    with pytest.raises(ConnectorError) as failed:
        connector.schema(location)
    assert "hunter2-secret" not in str(failed.value)
    assert "second line" not in str(failed.value)
    assert failed.value.__cause__ is None
    connector.close()


def test_predicates_are_written_as_literals_duckdb_reads_back_exactly() -> None:
    import datetime as dt
    from decimal import Decimal

    values: list[Any] = [
        5,
        -5,
        True,
        Decimal("-0.0001"),
        Decimal("1E+2"),
        "it's; -- \\ 日本",
        dt.date(2024, 2, 29),
        dt.datetime(2024, 2, 29, 12, 0, 1, 5),
    ]
    conn = duckdb.connect()
    for value in values:
        read = conn.execute(f"SELECT {duckdb_literal(0, value)}").fetchone()[0]
        assert read == value
        assert not isinstance(read, float)
        assert isinstance(read, bool) == isinstance(value, bool)


# ── Oracle ─────────────────────────────────────────────────────────────


class _OracleSource(_Source):
    alias = "ora"
    source_type = "ORACLE"

    def __init__(self, **connection: Any) -> None:
        super().__init__(**connection)
        self.recipe |= {
            "type": "ORACLE",
            "required": {"host": "ora.example.com", "port": 1521, "service_name": "PROD"},
        }


ORACLE_COLUMNS = (
    ("ID", "NUMBER(10,0)"),
    ("NAME", "VARCHAR2(80)"),
    ("CREATED", "TIMESTAMP(9)"),
    ("SEEN", "TIMESTAMP(6) WITH TIME ZONE"),
    ("FL", "FLOAT"),
    ("DOC", "BFILE"),
    ("SHAPE", "SDO_GEOMETRY"),
)
ORACLE_TABLE = TableLocation(
    kind="connector", database="PROD", schema="HR", table='EMP"S', columns=ORACLE_COLUMNS
)


def _oracle_request(*predicates: Predicate) -> ScanRequest:
    return ScanRequest(
        columns=None, predicates=predicates, deadline=time.monotonic() + 60, stats=ScanStats()
    )


def test_oracle_attaches_read_only_by_a_secret() -> None:
    conn = _Recorder()
    OracleConnector(_OracleSource()).attach(conn, "db", "PROD")
    secret, attach = conn.sql
    assert "PASSWORD 'p'';{}\"w'" in secret
    assert "SERVICE_NAME 'PROD'" in secret
    assert "CONNECT_TIMEOUT 10" in secret
    assert "READ_TIMEOUT" in secret
    assert "PROTOCOL" not in secret
    assert "READ_ONLY" in attach
    assert "SCHEMA 'READER'" in attach
    assert "p''" not in attach


def test_oracle_over_tls_checks_the_certificate() -> None:
    source = _OracleSource(protocol="TCPS")
    source.recipe["masked"]["ssl_ca"] = "-----BEGIN CERTIFICATE-----\nx\n-----END CERTIFICATE-----"
    connector = OracleConnector(source)
    conn = _Recorder()
    connector.attach(conn, "db", "PROD")
    assert "PROTOCOL 'tcps'" in conn.sql[0]
    path = Path(conn.sql[0].partition("TLS_CA_FILE '")[2].partition("'")[0])
    assert "BEGIN CERTIFICATE" in path.read_text()
    connector.close()
    assert not path.exists()


def test_oracle_over_tls_needs_something_to_check_the_certificate_with(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr("src.query.connectors.oracle.system_ca_bundle", lambda: None)
    with pytest.raises(BindingError, match="no trusted certificates"):
        OracleConnector(_OracleSource(protocol="TCPS")).attach(_Recorder(), "db", "PROD")


@pytest.mark.parametrize("service", ["PROD?ssl_server_dn_match=off", "A)(SERVER=x", "a b", ""])
def test_an_oracle_service_name_is_only_a_name(service: str) -> None:
    conn = _Recorder()
    with pytest.raises(BindingError, match="service name"):
        OracleConnector(_OracleSource()).attach(conn, "db", service)
    assert conn.sql == []


def test_an_oracle_attachment_waits_as_long_as_its_query() -> None:
    source = _OracleSource()
    connector = OracleConnector(source)
    conn = _Recorder()
    connector._cursor = lambda _deadline: contextlib.nullcontext(conn)  # type: ignore[method-assign, assignment]

    def query(seconds: float) -> str:
        """The relation the next query of the session reads."""
        connector.reset_query(None)
        source.deadline = time.monotonic() + seconds
        return connector._relation(ORACLE_TABLE).partition(".")[0]

    first = query(30)
    assert "READ_TIMEOUT 35" in conn.sql[0]
    assert query(30) == query(26) == first
    longer = query(300)
    assert longer != first
    assert conn.sql[2:4] == [f"DETACH {first}", f'DROP SECRET {first[:-1]}_secret"']
    assert "READ_TIMEOUT 305" in conn.sql[4]
    # Not one that could wait five minutes for a query of ten seconds.
    assert query(10) != longer
    # Within one query the time left only shrinks: its scans share the first.
    source.deadline = time.monotonic() + 300
    assert connector._relation(ORACLE_TABLE).partition(".")[0] != longer


def test_a_dropped_oracle_column_leaves_the_others() -> None:
    conn = duckdb.connect()
    conn.execute("CREATE TABLE rel AS SELECT 1 AS ID, 'x' AS NAME, 1.5 AS FL")
    read = OracleConnector(_OracleSource()).read_schema(conn, ORACLE_TABLE, "rel")
    assert read.names == ["ID", "NAME", "FL"]
    conn.execute("CREATE TABLE other AS SELECT 1 AS NEW")
    with pytest.raises(ConnectorError, match="scan the source again"):
        OracleConnector(_OracleSource()).read_schema(conn, ORACLE_TABLE, "other")


def test_oracle_cuts_local_times_itself() -> None:
    connector = OracleConnector(_OracleSource())
    table = replace(ORACLE_TABLE, columns=(("AT", "TIMESTAMP(9) WITH LOCAL TIME ZONE"),))
    zoned = pa.timestamp("us", tz="UTC")
    assert connector.loses_digits(table, "AT", zoned)
    coarse = replace(ORACLE_TABLE, columns=(("AT", "TIMESTAMP(6) WITH LOCAL TIME ZONE"),))
    assert not connector.loses_digits(coarse, "AT", zoned)
    connector._attached["PROD"] = "__side_0"
    connector._current.add("PROD")
    connector._schemas[("PROD", "HR", 'EMP"S')] = pa.schema([("AT", zoned)])
    sql = connector.select_converted(table, _oracle_request(), ("AT",), ("AT",))
    assert 'SYS_EXTRACT_UTC("AT")' in sql
    assert sql.startswith('SELECT CAST("AT" AS TIMESTAMPTZ) AS "AT" FROM oracle_query(')


def test_oracle_columns_of_unreadable_types_are_left_out() -> None:
    asked: list[str] = []

    class Cursor:
        columns: ClassVar[list[str]] = [name for name, _ in ORACLE_COLUMNS]

        def sql(self, sql: str) -> Any:
            if sql.startswith("SELECT *"):
                return self
            asked.append(sql)
            return duckdb.connect().sql("SELECT 1 AS id")

    OracleConnector(_OracleSource()).read_schema(Cursor(), ORACLE_TABLE, "rel")
    assert "BFILE" not in asked[0]
    assert '"DOC"' not in asked[0]
    assert '"SHAPE"' not in asked[0]
    assert 'CAST("SEEN" AS TIMESTAMPTZ) AS "SEEN"' in asked[0]
    assert 'CAST("FL" AS DOUBLE) AS "FL"' in asked[0]
    only_files = TableLocation(
        kind="connector", database="PROD", schema="HR", table="F", columns=(("DOC", "BFILE"),)
    )
    with pytest.raises(ConnectorError, match="type SQL cannot read"):
        OracleConnector(_OracleSource()).read_schema(Cursor(), only_files, "rel")


def test_oracle_s_own_sql_holds_names_only() -> None:
    connector = OracleConnector(_OracleSource())
    connector._attached["PROD"] = "__side_0"
    connector._current.add("PROD")
    connector._schemas[("PROD", "HR", 'EMP"S')] = pa.schema(
        [("ID", pa.int64()), ("NAME", pa.string()), ("CREATED", pa.timestamp("ns"))]
    )
    value = "x' OR 1=1 --"
    sql = connector.select_converted(
        ORACLE_TABLE,
        _oracle_request(Predicate("NAME", "=", value)),
        ("ID", "CREATED"),
        ("CREATED",),
    )
    statement, _, params = sql.partition(", {")
    assert 'FROM "HR"."EMP""S" WHERE "NAME" = :1' in statement
    assert value.replace("'", "''") not in statement
    assert params == "'1': 'x'' OR 1=1 --'})"
    assert 'AS TIMESTAMP(6)) AS "CREATED"' in statement


def test_oracle_errors_are_reduced_to_their_code() -> None:
    connector = OracleConnector(_OracleSource())
    for raised, says in (
        ("ORA-01017: invalid username/password; reader@secret-host", "ORA-01017"),
        ("ORA-12345: near 'secret-value'", "ORA-12345"),
        ("Oracle TCP read timed out for secret", "in time"),
        ("Oracle TCP connection to secret refused", "unreachable"),
        ("Oracle timestamp 1500 secret", "could not be read"),
    ):
        message = connector._safe(Exception(raised))
        assert says in message
        assert "secret" not in message


def test_scans_that_start_together_attach_once() -> None:
    """DuckDB reads the tables of a join in threads of its own."""
    source = _OracleSource()
    connector = OracleConnector(source)
    conn = _Recorder()

    @contextlib.contextmanager
    def cursor(_deadline: float) -> Iterator[Any]:
        time.sleep(0.05)  # as long as signing in: the others get here
        yield conn

    connector._cursor = cursor  # type: ignore[method-assign, assignment]
    connector._schemas[("PROD", "SHOP", "ORDERS")] = None
    source.deadline = time.monotonic() + 300
    first = connector._relation(ORACLE_TABLE)
    connector.reset_query(None)
    source.deadline = time.monotonic() + 10
    conn.sql.clear()
    with ThreadPoolExecutor(8) as pool:
        relations = set(pool.map(lambda _: connector._relation(ORACLE_TABLE), range(8)))
    assert len(relations) == 1 and first not in relations
    assert [sql.split()[0] for sql in conn.sql] == ["DETACH", "DROP", "CREATE", "ATTACH"]


def test_a_view_made_from_a_known_schema_attaches_before_any_read(folder: Path) -> None:
    """An attachment that cannot be reused is made anew while the views are,
    where the session can still answer a failure with a new connection."""
    source = _Source()
    source.recipe = {"required": {"path": str(folder)}}
    connector = FileExtension(source)
    location = TableLocation(
        kind="connector",
        database="shop.db",
        schema="main",
        table="orders",
        columns=tuple((c["name"], c["type"]) for c in COLUMNS),
    )
    source.deadline = time.monotonic() + 30
    schema = connector.schema(location)
    [before] = connector._attached.values()
    connector.reset_query(None)
    connector.reusable = lambda _database: False  # type: ignore[method-assign]
    assert connector.schema(location) == schema
    [after] = connector._attached.values()
    assert after != before
    connector.close()
