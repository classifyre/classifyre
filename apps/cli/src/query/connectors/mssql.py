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
from .base import BindingError, endpoint_label
from .extension import ExtensionConnector, duckdb_literal
from .sql_pushdown import Dialect


class MSSQLConnector(ExtensionConnector):
    product = "SQL Server"
    extension = "mssql"
    timeout_settings = (
        "mssql_query_timeout",
        "mssql_connection_timeout",
        "mssql_acquire_timeout",
        "mssql_metadata_timeout",
    )
    # Not ``text`` and ``ntext``, which SQL Server cannot compare, nor ``xml``.
    dialect = Dialect(
        placeholder=duckdb_literal,
        text_types=frozenset({"char", "varchar", "nchar", "nvarchar"}),
    )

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
