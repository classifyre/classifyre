"""SQL Server through the ``mssql`` extension (native TDS, no driver), in a
database of its own (:mod:`.extension`).

By default the extension sends whole statements to the server. That is off:
only the columns and safe conditions :mod:`.sql_pushdown` writes are sent.

The server's certificate is checked unless the source says not to. A private
CA has to be in the process's trusted roots (``SSL_CERT_FILE``): the extension
has no CA setting per connection, and one source must not change what another
one trusts.
"""

from __future__ import annotations

from typing import Any

from ...utils.duckdb_engine import quote_identifier, sql_literal
from .arrow import ScanRequest
from .base import BindingError, TableLocation, endpoint_label
from .extension import ExtensionConnector, duckdb_literal
from .sql_pushdown import Dialect


def _bracketed(name: str) -> str:
    return "[" + name.replace("]", "]]") + "]"


#: Not ``text`` and ``ntext``, which SQL Server cannot compare, nor ``xml``.
_TEXT_TYPES = frozenset({"char", "varchar", "nchar", "nvarchar"})
#: Conditions in SQL Server's own SQL: every value is a bound parameter.
_TSQL = Dialect(
    quote=_bracketed,
    placeholder=lambda index, _value: f"@p{index}",
    text_types=_TEXT_TYPES,
)


class MSSQLConnector(ExtensionConnector):
    product = "SQL Server"
    extension = "mssql"
    timeout_settings = (
        "mssql_query_timeout",
        "mssql_connection_timeout",
        "mssql_acquire_timeout",
        "mssql_metadata_timeout",
    )
    dialect = Dialect(placeholder=duckdb_literal, binds=False, text_types=_TEXT_TYPES)

    def label(self) -> str | None:
        return endpoint_label(self.source, "mssql")

    def attach(self, conn: Any, alias: str, database: str) -> None:
        if str(self.source.connection_option("auth_mode") or "").upper() == "LDAP":
            raise BindingError(
                "SQL queries cannot sign in to SQL Server with a domain account yet: "
                "use a SQL Server login for this source."
            )
        required, masked = self.source.section("required"), self.source.section("masked")
        try:
            port = int(str(required.get("port") or "").strip())
        except ValueError:
            raise BindingError(
                "The SQL Server source has no usable port: check its configuration."
            ) from None
        # Only a real ``true``: anything else keeps the check on.
        trust = self.source.connection_option("trust_server_certificate") is True
        secret = quote_identifier(f"{alias}_secret")
        fields = (
            "TYPE mssql",
            f"host {sql_literal(str(required.get('host') or ''))}",
            f"port {port}",
            f"database {sql_literal(database)}",
            f"user {sql_literal(str(masked.get('username') or ''))}",
            f"password {sql_literal(str(masked.get('password') or ''))}",
            "use_encrypt true",
            f"trust_server_certificate {'true' if trust else 'false'}",
        )
        conn.execute(f"CREATE SECRET {secret} ({', '.join(fields)})")
        conn.execute(
            f"ATTACH '' AS {quote_identifier(alias)} (TYPE mssql, SECRET {secret}, "
            "READ_ONLY, remote_pushdown false, order_pushdown false)"
        )

    def select_converted(
        self,
        location: TableLocation,
        request: ScanRequest,
        columns: tuple[str, ...],
        converted: tuple[str, ...],
    ) -> str:
        """``datetime2(7)`` as ``datetime2(6)``, converted by SQL Server
        (which rounds the last digit).

        This SQL does not go through the read-only attachment, and the
        function runs a second statement if given one (checked: an ``UPDATE``
        after a ``SELECT`` changed a row). So it holds only names, in
        brackets; every value is bound (``sp_executesql``).
        """
        database, schema, table = self.require(location, "database", "schema", "table")
        names = [
            f"CAST({_bracketed(c)} AS datetime2(6)) AS {_bracketed(c)}"
            if c in converted
            else _bracketed(c)
            for c in columns
        ]
        where = self.where_sent(location, request, _TSQL)
        statement = f"SELECT {', '.join(names)} FROM {_bracketed(schema)}.{_bracketed(table)}"
        if where.sql:
            statement += f" WHERE {where.sql}"
        call = f"{sql_literal(self._attached[database])}, {sql_literal(statement)}"
        if not where.params:
            return f"SELECT * FROM mssql_scan({call})"
        values = ", ".join(f"'p{i}': {duckdb_literal(i, v)}" for i, v in enumerate(where.params))
        return f"SELECT * FROM mssql_scan_params({call}, {{{values}}})"
