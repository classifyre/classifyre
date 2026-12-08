"""Delta Sharing: read the tables someone shares with you, as a recipient.

A Delta Sharing server (Databricks, OpenSharing, the delta-io reference server)
hands a recipient a profile file: an ``endpoint`` and a ``bearerToken``. With
them the recipient lists shares, schemas and tables, and asks for a table's
current version; the server answers with pre-signed URLs to the table's Parquet
files. The protocol itself has no row filters and no column masks: whoever
holds the token reads every row and column of the share.

Here each shared table becomes a DuckDB view over those URLs
(``read_parquet`` per partition, the partition values added back as columns,
since a Delta table does not store them in its files). The whole
:class:`~..duckdb_attached_base.DuckDBAttachedSource` machinery then runs on it:
sampling, detectors, column classification, and in a SQL query the same masks
and row filters as any other table (``src/query/connectors/delta_sharing.py``).
The URLs expire, so a view is rebuilt before its first URL does.

When the server says where a table is stored (``metaData.location``, as
OpenSharing does), the table gets a lineage edge from that Delta table, named
the way the object-storage sources name it: scan the provider's bucket too, and
the share links back to the table it comes from.
"""

from __future__ import annotations

import logging
import re
import threading
import time
from typing import Any
from urllib.parse import urlsplit

from ...graph.edges import FlowType, Method, Ref, flow
from ...models.generated_input import DeltaSharingInput, SamplingConfig
from ...utils.duckdb_engine import load_extension, quote_identifier, sql_literal
from ...utils.urn import Urn, UrnError
from ..dependencies import require_module
from ..duckdb_attached_base import CATALOG_ALIAS, DuckDBAttachedSource
from ..tabular_utils import ForeignKeyDetail, TableRef
from .client import (
    DeltaSharingClient,
    DeltaSharingError,
    SharedTable,
    TableSnapshot,
    UrlPolicy,
)

logger = logging.getLogger(__name__)

#: Rebuild a view this long before its first file URL expires.
URL_MARGIN_SECONDS = 300
#: When the server gives no expiry, assume this much (servers default to an hour).
DEFAULT_URL_SECONDS = 900

_SIMPLE_TYPES = {
    "string": "VARCHAR",
    "long": "BIGINT",
    "integer": "INTEGER",
    "short": "SMALLINT",
    "byte": "TINYINT",
    "double": "DOUBLE",
    "float": "FLOAT",
    "boolean": "BOOLEAN",
    "date": "DATE",
    "timestamp": "TIMESTAMPTZ",
    "timestamp_ntz": "TIMESTAMP",
    "binary": "BLOB",
}


_DECIMAL = re.compile(r"decimal\(\s*(\d{1,2})\s*,\s*(\d{1,2})\s*\)", re.IGNORECASE)


def duckdb_type(spark_type: Any) -> str:
    """The DuckDB type of a Delta (Spark JSON) column type.

    The type comes from the sharing server and ends up in SQL, so only names
    from a fixed list come back; anything else reads as text.
    """
    if isinstance(spark_type, str):
        decimal = _DECIMAL.fullmatch(spark_type.strip())
        if decimal:
            precision, scale = int(decimal.group(1)), int(decimal.group(2))
            if 1 <= precision <= 38 and 0 <= scale <= precision:
                return f"DECIMAL({precision}, {scale})"
            return "VARCHAR"
        return _SIMPLE_TYPES.get(spark_type, "VARCHAR")
    if isinstance(spark_type, dict):
        kind = spark_type.get("type")
        if kind == "array":
            return f"{duckdb_type(spark_type.get('elementType'))}[]"
        if kind == "map":
            return (
                f"MAP({duckdb_type(spark_type.get('keyType'))}, "
                f"{duckdb_type(spark_type.get('valueType'))})"
            )
        if kind == "struct":
            members = ", ".join(
                f"{quote_identifier(str(f['name']))} {duckdb_type(f.get('type'))}"
                for f in spark_type.get("fields") or []
            )
            return f"STRUCT({members})"
    return "VARCHAR"


_BUCKET_SCHEMES = {"s3", "s3a", "s3n", "r2", "gs", "gcs"}
_AZURE_SCHEMES = {"abfss", "abfs", "wasbs", "wasb"}


def location_urn(location: str | None) -> str | None:
    """The URN of the Delta table at ``location``, as the object-storage source
    for that bucket names it (``delta://bucket/path``; Azure account-first, the
    container in the path), or ``None`` for a location it cannot name."""
    if not location:
        return None
    parts = urlsplit(location.strip())
    scheme = parts.scheme.lower()
    path = [p for p in parts.path.split("/") if p]
    try:
        if scheme in _BUCKET_SCHEMES and parts.hostname:
            return str(Urn.of("delta", parts.hostname, *path))
        if scheme in _AZURE_SCHEMES and parts.hostname and parts.username:
            account = parts.hostname.split(".")[0]
            return str(Urn.of("delta", account, parts.username, *path))
    except UrnError:
        return None
    return None


def view_sql(snapshot: TableSnapshot, max_files: int) -> str:
    """A SELECT over the snapshot's files with the table's columns, in order."""
    if len(snapshot.files) > max_files:
        raise DeltaSharingError(
            f"The table has {len(snapshot.files)} files, more than the {max_files} this source "
            "reads (optional.connection.max_files_per_table)."
        )
    fields = [(str(f["name"]), duckdb_type(f.get("type"))) for f in snapshot.schema_fields]
    if not fields:
        raise DeltaSharingError("The sharing server sent no schema for the table.")
    columns = ", ".join(quote_identifier(name) for name, _ in fields)
    if not snapshot.files:
        nulls = ", ".join(
            f"CAST(NULL AS {kind}) AS {quote_identifier(name)}" for name, kind in fields
        )
        return f"SELECT {nulls} WHERE false"
    types = dict(fields)
    groups: dict[tuple[tuple[str, str | None], ...], list[str]] = {}
    for file in snapshot.files:
        key = tuple(
            (column, file.partition_values.get(column)) for column in snapshot.partition_columns
        )
        groups.setdefault(key, []).append(file.url)
    parts = []
    for key, urls in groups.items():
        constants = "".join(
            f", CAST({'NULL' if value is None else sql_literal(value)} AS "
            f"{types.get(column, 'VARCHAR')}) AS {quote_identifier(column)}"
            for column, value in key
        )
        url_list = "[" + ", ".join(sql_literal(u) for u in urls) + "]"
        parts.append(f"SELECT *{constants} FROM read_parquet({url_list}, union_by_name = true)")
    body = " UNION ALL BY NAME ".join(parts)
    return f"SELECT {columns} FROM ({body})"


class DeltaSharingSource(DuckDBAttachedSource):
    source_type = "delta_sharing"

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        self.config = DeltaSharingInput.model_validate(recipe)
        self._client: DeltaSharingClient | None = None
        self._snapshots: dict[SharedTable, TableSnapshot] = {}
        #: (alias, table) → monotonic time the view must be rebuilt by.
        self._views: dict[tuple[str, SharedTable], float] = {}
        self._views_lock = threading.Lock()
        #: Tables listed so far this run, across shares (scope.table_limit).
        self._listed = 0

    # ── Settings ─────────────────────────────────────────────────────────

    @property
    def _source_label(self) -> str:
        return "Delta Sharing"

    def _asset_type_value(self) -> str:
        return str(getattr(self.config.type, "value", self.config.type))

    def _sampling(self) -> SamplingConfig:
        return self.config.sampling

    def _endpoint(self) -> str:
        return str(self.config.required.endpoint).strip().rstrip("/")

    def _connection_setting(self, name: str, default: Any) -> Any:
        optional = self.config.optional
        connection = getattr(optional, "connection", None) if optional else None
        value = getattr(connection, name, None) if connection is not None else None
        return default if value is None else value

    def _include_shares(self) -> set[str]:
        scope = getattr(self.config.optional, "scope", None) if self.config.optional else None
        raw = getattr(scope, "include_shares", None) if scope is not None else None
        return {str(v).strip().lower() for v in raw or [] if str(v).strip()}

    def _max_files(self) -> int:
        return int(self._connection_setting("max_files_per_table", 10000))

    def client(self) -> DeltaSharingClient:
        if self._client is None:
            self._client = DeltaSharingClient(
                self._endpoint(),
                str(self.config.masked.bearer_token),
                timeout=float(self._connection_setting("timeout_seconds", 60)),
                verify_tls=bool(self._connection_setting("verify_tls", True)),
                policy=UrlPolicy(
                    allow_http=bool(self._connection_setting("allow_http", False)),
                    allow_private_network=bool(
                        self._connection_setting("allow_private_network", False)
                    ),
                ),
            )
        return self._client

    # ── Attaching ────────────────────────────────────────────────────────

    def _require_duckdb(self) -> Any:
        return require_module(
            module_name="duckdb",
            source_name="Delta Sharing",
            uv_groups=["file-processing"],
            detail="DuckDB reads the shared Parquet files.",
        )

    def _attach(self, conn: Any) -> None:
        """An empty in-memory database under the alias: views are added per table."""
        load_extension(conn, "httpfs")
        conn.execute(f"ATTACH ':memory:' AS {quote_identifier(self._attach_alias)}")

    def _catalog_name(self) -> str:
        return urlsplit(self._endpoint()).netloc or self._endpoint()

    # ── Discovery ────────────────────────────────────────────────────────

    def _resolve_databases(self) -> list[str]:
        include = self._include_shares()
        shares = self.client().list_shares()
        return [s for s in shares if not include or s.lower() in include]

    def _list_tables_for_database(self, database: str) -> list[TableRef]:
        include, exclude, objects = self._scope_lists()
        limit = self._table_limit()
        tables: list[TableRef] = []
        for shared in self.client().list_all_tables(database):
            if limit is not None and self._listed >= limit:
                break
            schema_key = shared.schema.lower()
            if include and schema_key not in include:
                continue
            if schema_key in exclude:
                continue
            if objects and f"{schema_key}.{shared.name.lower()}" not in objects:
                continue
            tables.append(
                TableRef(
                    database=database, schema=shared.schema, table=shared.name, object_type="TABLE"
                )
            )
            self._listed += 1
        return tables

    # ── Views over the shared files ──────────────────────────────────────

    def snapshot(
        self, table: SharedTable, *, refresh: bool = False, deadline: float | None = None
    ) -> TableSnapshot:
        if refresh or table not in self._snapshots:
            self._snapshots[table] = self.client().query(
                table, max_files=self._max_files(), deadline=deadline
            )
        return self._snapshots[table]

    @staticmethod
    def _valid_until(snapshot: TableSnapshot) -> float:
        expiries = [f.expires_at_ms for f in snapshot.files if f.expires_at_ms]
        now = time.monotonic()
        if not expiries:
            return now + DEFAULT_URL_SECONDS - URL_MARGIN_SECONDS
        seconds_left = min(expiries) / 1000.0 - time.time()
        return now + max(0.0, seconds_left - URL_MARGIN_SECONDS)

    def view_for(
        self, conn: Any, alias: str, table: SharedTable, *, deadline: float | None = None
    ) -> str:
        """``alias."share.schema".table``: a view over the table's files, (re)built
        on first use and before its URLs expire."""
        view_schema = f"{table.share}.{table.schema}"
        fqn = ".".join(quote_identifier(p) for p in (alias, view_schema, table.name))
        key = (alias, table)
        with self._views_lock:
            if self._views.get(key, 0.0) > time.monotonic():
                return fqn
            snapshot = self.snapshot(table, refresh=key in self._views, deadline=deadline)
            sql = view_sql(snapshot, self._max_files())
            conn.execute(
                f"CREATE SCHEMA IF NOT EXISTS {quote_identifier(alias)}.{quote_identifier(view_schema)}"
            )
            conn.execute(f"CREATE OR REPLACE VIEW {fqn} AS {sql}")
            self._views[key] = self._valid_until(snapshot)
        return fqn

    @staticmethod
    def _shared(table_ref: TableRef) -> SharedTable:
        return SharedTable(str(table_ref.database), str(table_ref.schema), table_ref.table)

    def _table_select_fqn(self, table_ref: TableRef) -> str:
        return self.view_for(self._duck_connection(), CATALOG_ALIAS, self._shared(table_ref))

    # ── Identity and metadata ────────────────────────────────────────────

    def _urn_authority(self) -> str | None:
        return self._catalog_name()

    def _build_external_url(self, table_ref: TableRef) -> str:
        return (
            f"{self._endpoint()}/shares/{table_ref.database}/schemas/{table_ref.schema}"
            f"/tables/{table_ref.table}"
        )

    def _estimate_row_count(self, table_ref: TableRef) -> int | None:
        try:
            return self.snapshot(self._shared(table_ref)).num_records
        except DeltaSharingError:
            return None

    def _extra_asset_metadata(self, table_ref: TableRef) -> dict[str, Any]:
        extra: dict[str, Any] = {
            "table_format": "delta",
            "share": table_ref.database,
            "sharing_endpoint": self._endpoint(),
        }
        snapshot = self._snapshots.get(self._shared(table_ref))
        if snapshot is not None:
            if snapshot.location:
                extra["location"] = snapshot.location
            extra["num_files"] = len(snapshot.files)
            if snapshot.version is not None:
                extra["table_version"] = str(snapshot.version)
            if snapshot.partition_columns:
                extra["partition_columns"] = snapshot.partition_columns
            if snapshot.min_reader_version is not None:
                extra["format_version"] = int(snapshot.min_reader_version)
        return extra

    # ── Lineage ──────────────────────────────────────────────────────────

    def _emit_relationship_edges(
        self,
        tables: list[TableRef],
        table_hash_by_key: dict[tuple[str, ...], str],
        fk_links: dict[tuple[str, ...], set[tuple[str, ...]]],
        fk_details: list[ForeignKeyDetail] | None = None,
    ) -> None:
        """Each shared table reads the Delta table at its ``location``: an edge
        from that table's URN, which binds once its bucket is scanned too."""
        super()._emit_relationship_edges(tables, table_hash_by_key, fk_links, fk_details=fk_details)
        for table_ref in tables:
            asset_hash = table_hash_by_key.get(table_ref.table_key)
            try:
                snapshot: TableSnapshot | None = self.snapshot(self._shared(table_ref))
            except DeltaSharingError:
                snapshot = None
            upstream = location_urn(snapshot.location if snapshot else None)
            if not (asset_hash and upstream):
                continue
            self.add_edge(
                flow(
                    upstream=Ref.urn(upstream),
                    downstream=Ref.asset(asset_hash),
                    # Served in place, not copied: what a view is to its table.
                    type=FlowType.VIEW,
                    method=Method.SYSTEM_CATALOG,
                )
            )

    # ── Test connection ──────────────────────────────────────────────────

    def test_connection(self) -> dict[str, Any]:
        result: dict[str, Any] = {"source_type": self.recipe.get("type")}
        try:
            shares = self._resolve_databases()
            tables = sum(len(self.client().list_all_tables(s)) for s in shares)
            result["status"] = "SUCCESS"
            result["message"] = (
                f"Connected to the sharing server: {len(shares)} share(s), {tables} table(s)."
            )
        except Exception as exc:
            result["status"] = "FAILURE"
            result["message"] = f"Failed to connect to Delta Sharing: {exc}"
        return result
