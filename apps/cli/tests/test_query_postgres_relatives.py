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

    def execute(self, sql: str) -> _Conn:
        self.sql.append(sql)
        if sql.startswith("SET pg_query_mode"):
            self.mode = sql.partition("'")[2].rstrip("'")
        self.rows: list[Any] = []
        if "current_setting" in sql:
            self.rows = [(self.mode,)]
        elif "version()" in sql:
            assert self.mode == "PLAIN_QUERY_BINARY"  # the only one all servers answer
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


class _Source:
    alias = "metrics"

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
