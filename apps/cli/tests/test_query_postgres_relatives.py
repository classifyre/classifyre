"""TimescaleDB and CockroachDB through the PostgreSQL source's queries."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import pytest

from src.query.connectors.base import BindingError, TableLocation
from src.query.connectors.postgres import PostgresBinding
from src.utils import postgres_relatives


class _Conn:
    def __init__(self, version: str | Exception, mode: str = "COPY") -> None:
        self.version, self.mode = version, mode
        self.sql: list[str] = []
        self.locked = False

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
                if str(self.version).startswith("CockroachDB"):
                    raise RuntimeError("COPY is not supported")
            if isinstance(self.version, Exception):
                raise self.version
            self.rows = [(self.version,)]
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
    PostgresBinding._choose_query_mode(conn, "__src_0_0")
    assert conn.mode == expected


def test_a_second_source_does_not_undo_the_mode_of_the_first() -> None:
    conn = _Conn("PostgreSQL 17.2", mode="PLAIN_QUERY_BINARY")
    PostgresBinding._choose_query_mode(conn, "__src_1_0")
    assert conn.mode == "PLAIN_QUERY_BINARY"


def test_a_running_session_keeps_its_connection_for_postgresql() -> None:
    conn = _Conn("PostgreSQL 17.2")
    conn.locked = True
    assert PostgresBinding._choose_query_mode(conn, "__src_1_0") is False
    # CockroachDB needs the setting: the error makes the session start anew.
    conn = _Conn("CockroachDB CCL v25.4.2")
    conn.locked = True
    with pytest.raises(RuntimeError, match="COPY"):
        PostgresBinding._choose_query_mode(conn, "__src_1_0")


@pytest.mark.parametrize("database", ["system", "SYSTEM"])
def test_cockroachdb_s_own_database_is_refused(database: str) -> None:
    location = TableLocation(kind="catalog", database=database, schema="public", table="users")

    def binding() -> PostgresBinding:
        made = PostgresBinding(_Source())  # type: ignore[arg-type]
        made.load = lambda *_: None  # type: ignore[method-assign]
        return made

    for mode in ("COPY", "PLAIN_QUERY_BINARY"):
        conn = _Conn("CockroachDB CCL v25.4.2", mode=mode)
        with pytest.raises(BindingError, match="own database"):
            binding().relation(conn, location)
        assert conn.sql[-1].startswith("DETACH")
    # Elsewhere it is a name like any other.
    assert binding().relation(_Conn("PostgreSQL 17.2"), location).endswith('."public"."users"')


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


def test_the_api_hides_the_same_schemas() -> None:
    source = (Path(__file__).parents[2] / "api" / "src" / "data-query" / "sql-names.ts").read_text(
        encoding="utf-8"
    )

    def listed(constant: str) -> set[str]:
        block = re.search(rf"const {constant}: .*?\[\n(.*?)\]", source, re.S)
        assert block, constant
        return set(re.findall(r"'([^']+)'", block.group(1)))

    assert listed("INTERNAL_SCHEMAS") == postgres_relatives._INTERNAL
    assert listed("INTERNAL_SCHEMA_PREFIXES") == set(postgres_relatives._INTERNAL_PREFIXES)
