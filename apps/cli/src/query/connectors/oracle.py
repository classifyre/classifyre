"""Oracle through the ``oracle_scanner`` extension (Oracle's own protocol, no
client to install), in a database of its own (:mod:`.extension`).

The extension can also write and run PL/SQL (``oracle_execute``,
``oracle_plsql``), with the secret alone, whatever the attachment allows: one
more reason it lives where the person's SQL cannot name it. Checked on Oracle
23ai with ``oracle_scanner`` 0.9.1 (2026-12-22):

* **NUMBER without a precision** is read as DOUBLE, as DuckDB reads
  PostgreSQL's: its other choices are text, which cannot be summed, and a
  fixed scale, which drops digits or fails. Conditions on it stay local.
* **DATE** has a time in Oracle, so it is a TIMESTAMP.
* **TIMESTAMP(7) to (9)** would be read as nanoseconds, which end in 1677 and
  2262: Oracle cuts them to microseconds first (:meth:`select_converted`).
* **TIMESTAMP WITH TIME ZONE** arrives as text with its offset, and FLOAT as
  text: the side database casts them.
* **One column of a type it cannot read** (BFILE, an object type) fails any
  ``SELECT *``, and only once rows are read: such columns are left out by the
  type the scan recorded, and the others can be queried.
* **CHAR** keeps its padding, as in Oracle's own output.
"""

from __future__ import annotations

import datetime as dt
import re
from typing import Any

from ...utils.duckdb_engine import quote_identifier, sql_literal
from ...utils.tls import CaFile, system_ca_bundle
from .arrow import MAX_QUERY_SECONDS, ConnectorError, ScanRequest, whole_seconds_left
from .base import BindingError, SourceContext, TableLocation, endpoint_label
from .extension import ExtensionConnector, duckdb_literal
from .sql_pushdown import Dialect

_ORA = re.compile(r"\bORA-\d{5}\b")
_TEXT_TYPES = frozenset({"varchar2", "nvarchar2", "char", "nchar"})
#: What to do about the errors people meet; any other says only its code.
_MEANING = {
    "ORA-01017": "refused the source's user name or password",
    "ORA-28000": "says the source's login is locked",
    "ORA-28001": "says the password of the source's login has expired",
    "ORA-12514": "does not know the source's service name",
    "ORA-00942": "has no such table, or the source's login may not read it",
    "ORA-01031": "does not let the source's login read this table",
}
_UNREACHABLE = re.compile(r"TCP (connection|connect)|TLS|certificate|resolve", re.IGNORECASE)


#: The built-in types the extension reads, by their first word. Anything else is
#: BFILE or a type someone created (``SDO_GEOMETRY``).
_READABLE = frozenset(
    "number float binary_float binary_double varchar2 nvarchar2 char nchar clob nclob blob "
    "raw long date timestamp interval rowid urowid xmltype json vector boolean".split()
)


def _readable(kind: str) -> bool:
    """Whether to ask for a column; one without a recorded type is tried."""
    words = kind.partition("(")[0].lower().split()
    return not words or words[0] in _READABLE


def _bind(index: int, value: Any) -> str:
    """A bound value. Times go as text Oracle turns back into a time, whatever
    the session's date format."""
    if isinstance(value, dt.datetime):
        return f"TO_TIMESTAMP(:{index + 1}, 'YYYY-MM-DD HH24:MI:SS.FF6')"
    return f":{index + 1}"


#: Conditions in Oracle's own SQL: every value is a bound parameter.
_PLSQL = Dialect(placeholder=_bind, text_types=_TEXT_TYPES, empty_text_is_null=True)


class OracleConnector(ExtensionConnector):
    product = "Oracle"
    extension = "oracle_scanner"
    dialect = Dialect(
        placeholder=duckdb_literal, binds=False, text_types=_TEXT_TYPES, empty_text_is_null=True
    )

    def __init__(self, source: SourceContext) -> None:
        super().__init__(source)
        self._ca = CaFile("oracle", source.section("masked").get("ssl_ca"))

    def label(self) -> str | None:
        return endpoint_label(self.source, "oracle")

    def load_extension(self, conn: Any) -> None:
        super().load_extension(conn)
        # GLOBAL: every read has a cursor of its own, with its own settings.
        conn.execute("SET GLOBAL oracle_unconstrained_number = 'double'")
        conn.execute("SET GLOBAL TimeZone = 'UTC'")

    def attach(self, conn: Any, alias: str, database: str) -> None:
        required, masked = self.source.section("required"), self.source.section("masked")
        try:
            port = int(str(required.get("port") or "").strip())
        except ValueError:
            raise BindingError(
                "The Oracle source has no usable port: check its configuration."
            ) from None
        user = str(masked.get("username") or "")
        left = whole_seconds_left(self.source.deadline)
        fields = [
            "TYPE oracle",
            f"HOST {sql_literal(str(required.get('host') or ''))}",
            f"PORT {port}",
            f"SERVICE_NAME {sql_literal(database)}",
            f"USER {sql_literal(user)}",
            f"PASSWORD {sql_literal(str(masked.get('password') or ''))}",
            f"CONNECT_TIMEOUT {min(left, self._connect_timeout())}",
            # Only a last resort: later queries of a session, each with a time
            # of its own, use this connection too. The cursor's timer ends a
            # read when its query's time is up.
            f"READ_TIMEOUT {MAX_QUERY_SECONDS}",
            "MODULE 'Classifyre'",
            *self._tls_fields(),
        ]
        conn.execute(f"CREATE SECRET {quote_identifier(self._secret(alias))} ({', '.join(fields)})")
        # A default schema stops the extension from listing every other one
        # first; tables are always named with theirs.
        conn.execute(
            f"ATTACH {sql_literal(self._secret(alias))} AS {quote_identifier(alias)} "
            f"(TYPE oracle_scanner, READ_ONLY, SCHEMA {sql_literal(_login(user))})"
        )

    def described(self, cursor: Any, location: TableLocation, relation: str) -> Any:
        columns = [name for name, kind in location.columns if _readable(kind)]
        if not columns:
            raise ConnectorError(
                f"{self.where()}: every column of this table is of a type SQL cannot read yet."
            )
        selected = ", ".join(self.column_sql(location, name) for name in columns)
        return cursor.sql(f"SELECT {selected} FROM {relation} LIMIT 0").to_arrow_table().schema

    def column_sql(self, location: TableLocation, column: str) -> str:
        quoted = quote_identifier(column)
        kind = next((k for n, k in location.columns if n.lower() == column.lower()), "").upper()
        if kind.startswith("TIMESTAMP") and kind.endswith("WITH TIME ZONE"):
            return f"CAST({quoted} AS TIMESTAMPTZ) AS {quoted}"
        if kind.startswith("FLOAT"):
            return f"CAST({quoted} AS DOUBLE) AS {quoted}"
        if kind in ("JSON", "XMLTYPE"):
            return f"CAST({quoted} AS VARCHAR) AS {quoted}"
        return quoted

    def select_converted(
        self,
        location: TableLocation,
        request: ScanRequest,
        columns: tuple[str, ...],
        converted: tuple[str, ...],
    ) -> str:
        """``TIMESTAMP(9)`` as ``TIMESTAMP(6)``, cut by Oracle. A plain
        ``CAST`` rounds: ``9999-12-31 23:59:59.999999999`` then has no year.

        This SQL does not go through the read-only attachment, so it holds
        only quoted names; every value is bound.
        """
        database, schema, table = self.require(location, "database", "schema", "table")
        names = []
        for column in columns:
            quoted = quote_identifier(column)
            names.append(
                f"CAST(TO_TIMESTAMP(TO_CHAR({quoted}, 'SYYYY-MM-DD HH24:MI:SS.FF6'), "
                f"'SYYYY-MM-DD HH24:MI:SS.FF6') AS TIMESTAMP(6)) AS {quoted}"
                if column in converted
                else quoted
            )
        where = self.where_sent(location, request, _PLSQL)
        statement = (
            f"SELECT {', '.join(names)} FROM {quote_identifier(schema)}.{quote_identifier(table)}"
        )
        if where.sql:
            statement += f" WHERE {where.sql}"
        call = f"{sql_literal(self._secret(self._attached[database]))}, {sql_literal(statement)}"
        if where.params:
            values = ", ".join(f"'{i + 1}': {_param(v)}" for i, v in enumerate(where.params))
            call += f", {{{values}}}"
        selected = ", ".join(self.column_sql(location, c) for c in columns)
        return f"SELECT {selected} FROM oracle_query({call})"

    def close(self) -> None:
        super().close()
        self._ca.close()

    # ── helpers ────────────────────────────────────────────────────────

    @staticmethod
    def _secret(alias: str) -> str:
        return f"{alias}_secret"

    def _connect_timeout(self) -> int:
        try:
            return max(1, int(self.source.connection_option("connect_timeout_seconds") or 10))
        except (TypeError, ValueError):
            return 10

    def _tls_fields(self) -> list[str]:
        """The same check as the scan's (``OracleSource._tls_kwargs``)."""
        if str(self.source.connection_option("protocol") or "").upper() != "TCPS":
            return []
        fields = ["PROTOCOL 'tcps'"]
        if ca := self._ca.path() or system_ca_bundle():
            fields.append(f"TLS_CA_FILE {sql_literal(ca)}")
        return fields

    def _safe(self, exc: Exception) -> str:
        """Never the extension's own text: it repeats names, addresses and
        values (``Oracle timestamp … is outside …``)."""
        text = str(exc)
        if code := _ORA.search(text):
            meaning = _MEANING.get(code.group(), "refused the query")
            return f"{self.where()} {meaning} ({code.group()})."
        if "timed out" in text:
            return f"{self.where()} did not answer in time."
        if _UNREACHABLE.search(text):
            return f"{self.where()} is unreachable, or its certificate is not trusted."
        if type(exc).__name__ == "CatalogException":
            return (
                f"{self.where()} has no such table, or the source's login may not read it: "
                "scan the source again."
            )
        return f"{self.where()} could not be read ({type(exc).__name__})."


def _login(user: str) -> str:
    """The login's own schema: upper case, as Oracle stores an unquoted name."""
    if len(user) > 2 and user[0] == user[-1] == '"':
        return user[1:-1]
    return user.upper()


def _param(value: Any) -> str:
    if isinstance(value, dt.datetime):
        # Not strftime: it does not pad years before 1000 on Linux.
        return sql_literal(value.isoformat(sep=" ", timespec="microseconds"))
    return duckdb_literal(0, value)
