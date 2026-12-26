"""PostgreSQL through DuckDB's ``postgres`` scanner, read-only.

Attached from the same recipe fields the connector scans with; the Python
driver is not needed, so a query never installs it. One attachment per
database the query reads (a source can scan several).
"""

from __future__ import annotations

from typing import Any

from ...utils.duckdb_engine import quote_identifier, sql_literal
from ...utils.postgres_relatives import INTERNAL_DATABASES, is_cockroachdb, is_internal_schema
from ...utils.postgres_tls import PostgresTls, PostgresTlsError
from .base import BindingError, QueryBinding, SourceContext, TableLocation, endpoint_label

_PLAIN_QUERIES = "PLAIN_QUERY_BINARY"


def conninfo(values: dict[str, Any]) -> str:
    """A libpq-style ``key=value`` string for PostgreSQL's scanner.

    (MySQL's scanner does not read quoted values — see ``mysql.py``, which
    connects through a secret instead.) Numbers and plain hostnames stay
    bare; anything with whitespace, quotes or backslashes is quoted.
    """
    parts = []
    for key, value in values.items():
        if value is None or value == "":
            continue
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            parts.append(f"{key}={value}")
            continue
        text = str(value)
        if key in ("host", "database", "dbname", "user") and not any(
            ch in text for ch in " \t\n'\"\\"
        ):
            parts.append(f"{key}={text}")
            continue
        escaped = text.replace("\\", "\\\\").replace("'", "\\'")
        parts.append(f"{key}='{escaped}'")
    return " ".join(parts)


class PostgresBinding(QueryBinding):
    tier = "native"

    def __init__(self, source: SourceContext) -> None:
        super().__init__(source)
        self._attached: dict[str, str] = {}
        # The same check the scan makes, from the same fields.
        self._tls = PostgresTls(
            source.connection_option("ssl_mode"), source.section("masked").get("ssl_ca")
        )

    def label(self) -> str | None:
        return endpoint_label(self.source, "postgresql")

    def relation(self, conn: Any, location: TableLocation) -> str:
        database, schema, table = self.require(location, "database", "schema", "table")
        if not location.stored_in and is_internal_schema(schema):
            # Also for a table a scan listed before these were left out.
            raise BindingError(
                f"Tables of the database's own schema {schema} cannot be queried with SQL."
            )
        alias = self._attached.get(database)
        if alias is None:
            self.load(conn, "postgres")
            required, masked = self.source.section("required"), self.source.section("masked")
            try:
                tls = self._tls.params()
            except PostgresTlsError as exc:
                raise BindingError(str(exc)) from None
            dsn = conninfo(
                {
                    "host": required.get("host"),
                    "port": required.get("port"),
                    "dbname": database,
                    "user": masked.get("username"),
                    "password": masked.get("password"),
                    **tls,
                    "connect_timeout": 10,
                    "application_name": "classifyre-query",
                }
            )
            alias = f"{self.source.hidden}_{len(self._attached)}"
            try:
                conn.execute(
                    f"ATTACH {sql_literal(dsn)} AS {quote_identifier(alias)} "
                    "(TYPE postgres, READ_ONLY)"
                )
            except Exception as exc:
                # DuckDB puts the whole connection string before libpq's reason.
                _, found, reason = str(exc).partition(f'"{dsn}": ')
                if not found or not reason.strip():
                    raise
                # One line for each address of the host that was tried.
                lines = [line.strip() for line in reason.splitlines() if line.strip()]
                raise BindingError("; ".join(lines)) from None
            try:
                self._prepare(conn, alias, database)
            except Exception:
                conn.execute(f"DETACH {quote_identifier(alias)}")
                raise
            self._attached[database] = alias
        if table.lower().endswith("_chunk"):
            self._refuse_chunk(conn, alias, schema, table)
        return ".".join(quote_identifier(part) for part in (alias, schema, table))

    @staticmethod
    def _prepare(conn: Any, alias: str, database: str) -> None:
        """Set the session up to read the server, or refuse the database.

        CockroachDB has no binary ``COPY``, which is how the scanner reads:
        plain queries, then, for every PostgreSQL source of this session (the
        setting has no narrower scope; they read the same, less in parallel).
        Which server it is is asked by a plain query, which every one answers.
        """
        [(mode,)] = conn.execute("SELECT current_setting('pg_query_mode')").fetchall()
        locked: Exception | None = None
        if mode != _PLAIN_QUERIES:
            try:
                conn.execute(f"SET pg_query_mode = '{_PLAIN_QUERIES}'")
            except Exception as exc:
                locked = exc  # the connection of a running session
        cockroachdb: bool | None = None
        try:
            rows = conn.execute(
                f"SELECT * FROM postgres_query({sql_literal(alias)}, 'SELECT version()')"
            ).fetchall()
            cockroachdb = is_cockroachdb(str(rows[0][0])) if rows else None
        except Exception:
            # The query itself says what is wrong with the server, unless this
            # was asked the usual way because the connection is locked.
            if locked is not None:
                raise
        if database.lower() in INTERNAL_DATABASES and cockroachdb is not False:
            raise BindingError(
                f"The database {database} cannot be queried with SQL: it is CockroachDB's own"
                + ("." if cockroachdb else ", or the server did not say that it is not.")
            )
        if locked is not None:
            if cockroachdb:
                # It could not be read. The session opens a new connection for
                # an error here, and that one is not locked yet.
                raise locked
            return
        if not cockroachdb and mode != _PLAIN_QUERIES:
            conn.execute(f"SET pg_query_mode = {sql_literal(str(mode))}")

    @staticmethod
    def _refuse_chunk(conn: Any, alias: str, schema: str, table: str) -> None:
        """TimescaleDB's chunks may be in a schema of the user's own, where only
        TimescaleDB knows them from tables. Scans leave them out; one made
        before that may have listed them. Their names end in ``_chunk``."""

        def ask(sql: str) -> int:
            [(count,)] = conn.execute(
                f"SELECT * FROM postgres_query({sql_literal(alias)}, {sql_literal(sql)})"
            ).fetchall()
            return int(count)

        if ask("SELECT count(*) FROM pg_extension WHERE extname = 'timescaledb'") and ask(
            "SELECT count(*) FROM timescaledb_information.chunks "
            f"WHERE chunk_schema = {_pg_text(schema)} AND chunk_name = {_pg_text(table)}"
        ):
            raise BindingError(
                f"{schema}.{table} is a part of a TimescaleDB table: query that table instead."
            )

    def close(self) -> None:
        self._tls.close()


def _pg_text(value: str) -> str:
    """A text literal for PostgreSQL, whatever ``standard_conforming_strings``."""
    escaped = value.replace("\\", "\\\\").replace("'", "''")
    return f"E'{escaped}'"
