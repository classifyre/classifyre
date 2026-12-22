"""TimescaleDB and CockroachDB through the PostgreSQL source's queries."""

from __future__ import annotations

from typing import Any

import pytest

from src.query.connectors.base import BindingError, TableLocation
from src.query.connectors.postgres import PostgresBinding


class _Conn:
    def __init__(self, version: str | Exception, mode: str = "COPY") -> None:
        self.version, self.mode = version, mode
        self.sql: list[str] = []
        self.locked = self.silent = self.answers = False
        self.chunks: set[tuple[str, str]] | None = None

    def execute(self, sql: str) -> _Conn:
        self.sql.append(sql)
        if sql.startswith("SET pg_query_mode"):
            if self.locked:
                raise RuntimeError("the configuration has been locked")
            self.mode = sql.partition("'")[2].rstrip("'")
        self.rows: list[Any] = []
        if "current_setting" in sql:
            self.rows = [(self.mode,)]
        elif "version()" in sql:
            if self.mode != "PLAIN_QUERY_BINARY":  # the only one all servers answer
                assert self.locked
                if str(self.version).startswith("CockroachDB") and not self.answers:
                    raise RuntimeError("COPY is not supported")
            if isinstance(self.version, Exception):
                raise self.version
            self.rows = [] if self.silent else [(self.version,)]
        elif "pg_extension" in sql:
            self.rows = [(int(self.chunks is not None),)]
        elif "timescaledb_information.chunks" in sql:
            hit = [1 for s, name in self.chunks or () if f"''{s}''" in sql and f"''{name}''" in sql]
            self.rows = [(len(hit),)]
        return self

    def fetchall(self) -> list[Any]:
        return self.rows


@pytest.mark.parametrize(
    ("version", "expected"),
    [
        ("CockroachDB CCL v25.4.2", "PLAIN_QUERY_BINARY"),
        ("PostgreSQL 17.2", "COPY"),
        (RuntimeError("permission denied"), "COPY"),
    ],
)
def test_only_cockroachdb_is_read_with_plain_queries(
    version: str | Exception, expected: str
) -> None:
    conn = _Conn(version)
    PostgresBinding._prepare(conn, "__src_0_0", "shop")
    assert conn.mode == expected


def test_a_second_source_does_not_undo_the_mode_of_the_first() -> None:
    conn = _Conn("PostgreSQL 17.2", mode="PLAIN_QUERY_BINARY")
    PostgresBinding._prepare(conn, "__src_1_0", "shop")
    assert conn.mode == "PLAIN_QUERY_BINARY"


@pytest.mark.parametrize("answers", [True, False])
def test_a_running_session_starts_anew_only_for_cockroachdb(answers: bool) -> None:
    conn = _Conn("PostgreSQL 17.2")
    conn.locked = True
    PostgresBinding._prepare(conn, "__src_1_0", "shop")
    # CockroachDB needs the setting, also when it answers this one question
    # without it: the error makes the session open a new connection.
    conn = _Conn("CockroachDB CCL v25.4.2")
    conn.locked, conn.answers = True, answers
    location = TableLocation(kind="catalog", database="shop", schema="public", table="orders")
    with pytest.raises(RuntimeError, match="locked" if answers else "COPY"):
        _binding().relation(conn, location)
    assert conn.sql[-1].startswith("DETACH")
    # Its own database is refused as it is.
    conn.answers = True
    location = TableLocation(kind="catalog", database="system", schema="public", table="users")
    with pytest.raises(BindingError, match="own"):
        _binding().relation(conn, location)


@pytest.mark.parametrize("database", ["system", "SYSTEM"])
def test_cockroachdb_s_own_database_is_refused(database: str) -> None:
    location = TableLocation(kind="catalog", database=database, schema="public", table="users")

    for mode in ("COPY", "PLAIN_QUERY_BINARY"):
        conn = _Conn("CockroachDB CCL v25.4.2", mode=mode)
        with pytest.raises(BindingError, match="CockroachDB's own"):
            _binding().relation(conn, location)
        assert conn.sql[-1].startswith("DETACH")
    # Elsewhere it is a name like any other.
    assert _binding().relation(_Conn("PostgreSQL 17.2"), location).endswith('."public"."users"')


def _binding() -> PostgresBinding:
    made = PostgresBinding(_Source())  # type: ignore[arg-type]
    made.load = lambda *_: None  # type: ignore[method-assign]
    return made


class _Source:
    alias = "metrics"
    hidden = "__src_0"

    def section(self, _name: str) -> dict[str, Any]:
        return {}

    def connection_option(self, _name: str) -> None:
        return None


@pytest.mark.parametrize(
    "schema", ["_timescaledb_internal", "_TimescaleDB_Internal", "crdb_internal", "pg_temp_3"]
)
def test_an_internal_schema_is_refused_even_if_a_scan_listed_it(schema: str) -> None:
    location = TableLocation(kind="catalog", database="m", schema=schema, table="_hyper_1_1_chunk")
    with pytest.raises(BindingError, match="own schema"):
        # No connection is needed to say no.
        PostgresBinding(_Source()).relation(None, location)  # type: ignore[arg-type]


@pytest.mark.parametrize("version", [RuntimeError("permission denied"), None])
def test_a_server_that_does_not_say_what_it_is_keeps_its_system_database(
    version: Exception | None,
) -> None:
    conn = _Conn(version or "")
    conn.silent = version is None
    location = TableLocation(kind="catalog", database="system", schema="public", table="users")
    with pytest.raises(BindingError, match="did not say"):
        _binding().relation(conn, location)
    assert conn.sql[-1].startswith("DETACH")


@pytest.mark.parametrize(
    ("chunks", "table", "refused"),
    [
        ({("shop", "_hyper_1_1_chunk")}, "_hyper_1_1_chunk", True),
        ({("other", "_hyper_1_1_chunk")}, "_hyper_1_1_chunk", False),
        (set(), "a_chunk", False),
        (None, "_hyper_1_1_chunk", False),  # no TimescaleDB
        ({("shop", "x")}, "readings", False),
    ],
)
def test_a_chunk_an_older_scan_listed_is_refused(
    chunks: set[tuple[str, str]] | None, table: str, refused: bool
) -> None:
    conn = _Conn("PostgreSQL 17.2")
    conn.chunks = chunks
    location = TableLocation(kind="catalog", database="m", schema="shop", table=table)
    if refused:
        with pytest.raises(BindingError, match="part of a TimescaleDB table"):
            _binding().relation(conn, location)
    else:
        assert _binding().relation(conn, location).endswith(f'"shop"."{table}"')
    # Ordinary tables cost no question.
    assert any("pg_extension" in sql for sql in conn.sql) is table.endswith("_chunk")


def test_names_are_text_to_postgresql_whatever_they_hold() -> None:
    conn = _Conn("PostgreSQL 17.2")
    conn.chunks = set()
    name = "a'b\\' OR true --_chunk"
    location = TableLocation(kind="catalog", database="m", schema="shop", table=name)
    _binding().relation(conn, location)
    # Quoted for PostgreSQL, and that text again for DuckDB.
    assert "E''a''''b\\\\'''' OR true --_chunk''" in conn.sql[-1]
