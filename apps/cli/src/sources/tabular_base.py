"""Base class for all tabular (SQL) database sources.

Provides connection management, metadata queries, sampling, keyset pagination,
streaming via ``fetch_content_pages``, row serialization, and asset creation.
Subclasses only need to provide dialect-specific overrides (connection URL,
excluded schemas, random function, etc.).
"""

from __future__ import annotations

import asyncio
import functools
import logging
import threading
from abc import abstractmethod
from collections.abc import AsyncGenerator
from copy import deepcopy
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from ..graph.edges import FlowType, Method, Ref, ReferenceType, flow, references
from ..models.generated_input import SamplingConfig, SamplingStrategy
from ..models.generated_single_asset_scan_results import (
    AssetType as OutputAssetType,
)
from ..models.generated_single_asset_scan_results import (
    DetectionResult,
    SingleAssetScanResults,
)
from ..utils.file_metadata import build_columns
from ..utils.file_parser import render_bytes_cell
from ..utils.hashing import hash_id, unhash_id
from ..utils.sampling_frontier import RangeFrontier
from ..utils.sql_lineage import (
    NO_UPSTREAM,
    column_mappings_by_table,
    fields_for_table,
    sqlglot_dialect,
)
from ..utils.urn import Urn, UrnError
from .base import BaseSource
from .tabular_utils import (
    ForeignKeyDetail,
    TableRef,
    ViewLineage,
    build_tabular_location,
    format_tabular_sample_content,
)

logger = logging.getLogger(__name__)

# Every key _table_to_asset emits (before per-dialect _extra_asset_metadata).
# Mirrors the "tabularTable" group in the x-asset-metadata catalog; the catalog
# conformance test asserts equality.
TABULAR_METADATA_KEYS: frozenset[str] = frozenset(
    {
        "database",
        "table_name",
        "table_type",
        "schema",
        "columns",
        "primary_keys",
        "row_count",
        "table_format",
    }
)

# ── Timestamp columns tried (in priority order) for the LATEST strategy ──
_LATEST_COLUMN_CANDIDATES = (
    "updated_at",
    "modified_at",
    "created_at",
    "inserted_at",
    "timestamp",
    "ts",
    "date",
)


class BaseTabularSource(BaseSource):
    """Shared logic for SQL-based tabular sources.

    Subclasses **must** implement the abstract methods marked below.
    Hook methods provide sensible defaults that can be overridden per dialect.
    """

    STREAM_DETECTIONS = True

    # ── Subclass identity ────────────────────────────────────────────────

    @property
    @abstractmethod
    def _source_label(self) -> str:
        """Human-readable source name for log messages (e.g. ``"PostgreSQL"``)."""

    @abstractmethod
    def _asset_type_value(self) -> str:
        """Return the source-type string used in hash_id (e.g. ``"postgresql"``)."""

    @abstractmethod
    def _sampling(self) -> SamplingConfig:
        """Return the sampling configuration from the recipe."""

    # ── Connection layer ─────────────────────────────────────────────────

    @abstractmethod
    def _connect(self, database: str | None = None) -> Any:
        """Create a **new** raw DBAPI connection for the given database/service."""

    def _is_connection_alive(self, conn: Any) -> bool:
        """Return ``True`` if *conn* is still usable.  Override per driver."""
        try:
            with conn.cursor() as cur:
                cur.close()
            return True
        except Exception:
            return False

    # ── Built-in connection cache (thread-safe) ──────────────────────────

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        self._conn_cache: dict[str, Any] = {}
        self._conn_lock = threading.Lock()
        self._table_lookup: dict[str, TableRef] = {}
        self._content_cache: dict[str, tuple[str, str]] = {}
        self._pk_columns_cache: dict[tuple[str, ...], list[str]] = {}
        self._columns_meta_cache: dict[tuple[str, ...], list[str]] = {}
        self._column_types_cache: dict[tuple[str, ...], dict[str, str]] = {}
        self._column_nullability_cache: dict[tuple[str, ...], dict[str, bool]] = {}
        # AUTOMATIC sampling: serialise cursor mutation across the concurrent
        # per-table content tasks, and advance each table's cursor at most once
        # per run (fetch_content and fetch_content_pages may both touch a table).
        self._automatic_lock = threading.Lock()
        self._automatic_advanced: set[str] = set()

    def open_connection(self, database: str | None = None, **overrides: Any) -> Any:
        """A connection of the caller's own, which it closes: not the one a
        scan keeps. ``overrides`` (a SQL query's limits) win over the source's
        settings, for the sources whose ``_connect`` takes them."""
        return self._connect(database, **overrides)

    def _get_cached_connection(self, database: str | None = None) -> Any:
        """Return a cached DBAPI connection, creating one if needed."""
        cache_key = database or "__default__"
        with self._conn_lock:
            conn = self._conn_cache.get(cache_key)
            if conn is not None:
                try:
                    if self._is_connection_alive(conn):
                        return conn
                except Exception:
                    pass
                self._conn_cache.pop(cache_key, None)
            conn = self._connect(database)
            self._conn_cache[cache_key] = conn
            return conn

    def cleanup(self) -> None:
        with self._conn_lock:
            for conn in self._conn_cache.values():
                try:
                    conn.close()
                except Exception:
                    pass
            self._conn_cache.clear()

    # ── Identifier quoting ───────────────────────────────────────────────

    @abstractmethod
    def _quote_identifier(self, identifier: str) -> str:
        """Quote a SQL identifier using the dialect's quoting style."""

    def _table_fqn(self, table_ref: TableRef) -> str:
        """Fully-qualified, quoted table name."""
        parts = table_ref.fqn_parts
        return ".".join(self._quote_identifier(p) for p in parts)

    def _table_select_fqn(self, table_ref: TableRef) -> str:
        """Quoted name suitable for a ``FROM`` clause.

        By default this returns the schema-qualified (or db-qualified for 2-level)
        name *without* the database prefix, since many drivers implicitly route
        queries to the connected database.  Subclasses can override when the full
        path is needed (e.g. Snowflake ``db.schema.table``).
        """
        if table_ref.schema is not None:
            return (
                f"{self._quote_identifier(table_ref.schema)}"
                f".{self._quote_identifier(table_ref.table)}"
            )
        return self._quote_identifier(table_ref.table)

    # ── Dialect hooks (override as needed) ───────────────────────────────

    @abstractmethod
    def _random_order_expr(self) -> str:
        """SQL expression for random ordering (e.g. ``RANDOM()``, ``RAND()``)."""

    def _supports_nulls_last(self) -> bool:
        """Whether the dialect supports ``NULLS LAST``."""
        return False

    def _param_placeholder(self) -> str:
        """Parameter placeholder for the driver (default ``%s``)."""
        return "%s"

    def _limit_clause(self, placeholder: str) -> str:
        """Return a ``LIMIT`` clause template.  *placeholder* is the param marker."""
        return f"LIMIT {placeholder}"

    def _offset_clause(self, limit_ph: str, offset_ph: str) -> str:
        """Return ``LIMIT … OFFSET …`` clause.  Override for MSSQL ``OFFSET/FETCH``."""
        return f"LIMIT {limit_ph} OFFSET {offset_ph}"

    # ── Abstract: external URL / metadata ────────────────────────────────

    @abstractmethod
    def _build_external_url(self, table_ref: TableRef) -> str:
        """Build the ``external_url`` for an asset."""

    def _extra_asset_metadata(self, table_ref: TableRef) -> dict[str, Any]:
        """Extra fields merged into the asset metadata dict."""
        return {}

    def _output_asset_type(self, table_ref: TableRef) -> OutputAssetType:
        """Map object_type to the output enum.  Override for VIEW support."""
        return OutputAssetType.TABLE

    # ── Database / table discovery ───────────────────────────────────────

    @abstractmethod
    def _resolve_databases(self) -> list[str]:
        """Return the list of databases (or catalogs/services) to scan."""

    def _default_excluded_schemas(self) -> set[str]:
        """System schemas excluded by default (e.g. ``information_schema``)."""
        return set()

    def _schema_allowlist(self) -> set[str] | None:
        """Return explicit schema include-list, or ``None`` for no filtering."""
        return None

    def _schema_denylist(self) -> set[str]:
        """Return schema deny-list (defaults to ``_default_excluded_schemas``)."""
        return set(self._default_excluded_schemas())

    def _table_allowlist(self) -> set[str]:
        """Return explicit table include-list (lowercased)."""
        return set()

    def _table_limit(self) -> int | None:
        """Max tables per database, or ``None`` for unlimited."""
        return None

    def _include_views_enabled(self) -> bool:
        """Whether the default listing returns views as well as base tables."""
        return False

    def _list_tables_for_database(self, database: str) -> list[TableRef]:
        """Discover tables in *database*.  Default uses ``information_schema.tables``."""
        table_types = ("BASE TABLE", "VIEW") if self._include_views_enabled() else ("BASE TABLE",)
        schema_allowlist = self._schema_allowlist()
        schema_denylist = self._schema_denylist()
        table_allowlist = self._table_allowlist()
        limit = self._table_limit()

        tables: list[TableRef] = []
        conn = self._get_cached_connection(database)
        with conn.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT table_schema, table_name, table_type
                FROM information_schema.tables
                WHERE table_type IN ({", ".join(f"'{t}'" for t in table_types)})
                ORDER BY table_schema, table_name
                """
            )
            for schema_name, table_name, table_type in cursor.fetchall():
                if not isinstance(schema_name, str) or not isinstance(table_name, str):
                    continue
                if schema_name in schema_denylist:
                    continue
                if schema_allowlist and schema_name not in schema_allowlist:
                    continue
                if not self._accept_table(table_allowlist, database, schema_name, table_name):
                    continue

                tables.append(
                    TableRef(
                        database=database,
                        schema=schema_name,
                        table=table_name,
                        object_type="VIEW" if table_type == "VIEW" else "TABLE",
                    )
                )
                if limit is not None and len(tables) >= limit:
                    break
        return tables

    def _accept_table(
        self,
        allowlist: set[str],
        database: str,
        schema: str | None,
        table: str,
    ) -> bool:
        """Check whether a discovered table passes the user's allowlist filter."""
        if not allowlist:
            return True
        if schema is not None:
            schema_table = f"{schema}.{table}".lower()
            db_schema_table = f"{database}.{schema}.{table}".lower()
            return schema_table in allowlist or db_schema_table in allowlist
        db_table = f"{database}.{table}".lower()
        return table.lower() in allowlist or db_table in allowlist

    def _iter_tables(self) -> list[TableRef]:
        tables: list[TableRef] = []
        for database in self._resolve_databases():
            if self._aborted:
                break
            try:
                tables.extend(self._list_tables_for_database(database))
            except Exception as exc:
                self.note_listing_error()
                logger.warning("Skipping database %s due to listing error: %s", database, exc)
        return tables

    def _listing_is_limited(self) -> bool:
        """Whether a configured cap can have cut the table list short."""
        scope_options = getattr(self, "_scope_options", None)
        scope = scope_options() if callable(scope_options) else None
        return bool(
            getattr(scope, "table_limit", None) or getattr(scope, "table_limit_per_schema", None)
        )

    def _declare_listing_if_whole(self) -> None:
        """Offer this run's table list as the whole scope, when it plausibly is."""
        if not self._aborted and not self._listing_is_limited():
            self.declare_listing_complete()

    # ── Primary keys ─────────────────────────────────────────────────────

    def _get_primary_key_columns(self, table_ref: TableRef) -> list[str]:
        cache_key = table_ref.table_key
        if cache_key in self._pk_columns_cache:
            return self._pk_columns_cache[cache_key]
        try:
            cols = self._query_primary_key_columns(table_ref)
        except Exception:
            cols = []
        self._pk_columns_cache[cache_key] = cols
        return cols

    def _query_primary_key_columns(self, table_ref: TableRef) -> list[str]:
        """Query the catalog for PK columns.  Override for non-standard catalogs."""
        ph = self._param_placeholder()
        conn = self._get_cached_connection(table_ref.database)
        with conn.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT kcu.column_name
                FROM information_schema.table_constraints tc
                JOIN information_schema.key_column_usage kcu
                  ON tc.constraint_name = kcu.constraint_name
                 AND tc.table_schema = kcu.table_schema
                 AND tc.table_name = kcu.table_name
                WHERE tc.constraint_type = 'PRIMARY KEY'
                  AND tc.table_schema = {ph}
                  AND tc.table_name = {ph}
                ORDER BY kcu.ordinal_position
                """,
                (table_ref.schema, table_ref.table),
            )
            return [row[0] for row in cursor.fetchall() if isinstance(row[0], str)]

    # ── Foreign key links ────────────────────────────────────────────────

    def _collect_foreign_key_links(
        self,
        tables: list[TableRef],
    ) -> dict[tuple[str, ...], set[tuple[str, ...]]]:
        """Return a mapping from table-key to set of linked table-keys.

        Derived from ``_collect_foreign_key_details`` so connectors only query
        database FK catalogs once. Subclasses without column-level FK metadata
        may still override this method directly as a fallback.
        """
        links: dict[tuple[str, ...], set[tuple[str, ...]]] = {}
        for detail in self._collect_foreign_key_details(tables):
            links.setdefault(detail.source_key, set()).add(detail.target_key)
        return links

    def _collect_foreign_key_details(
        self,
        tables: list[TableRef],
    ) -> list[ForeignKeyDetail]:
        """Return column-level FK details between tables in this scan.

        Default returns an empty list; dialects that expose FK columns and
        constraint names override this so ER diagrams render exact links.
        """
        return []

    # ── Column metadata ──────────────────────────────────────────────────

    def _cached_columns(self, table_ref: TableRef) -> list[str]:
        """Best-effort column names for asset metadata (cached, never raises)."""
        key = table_ref.table_key
        cached = self._columns_meta_cache.get(key)
        if cached is not None:
            return cached
        try:
            columns = self._available_columns(table_ref)
        except Exception as exc:
            logger.debug("Could not read columns for %s: %s", table_ref.display_name, exc)
            columns = []
        self._columns_meta_cache[key] = columns
        return columns

    def _cached_column_types(self, table_ref: TableRef) -> dict[str, str]:
        """Best-effort ordered ``{column_name: data_type}`` map (cached)."""
        key = table_ref.table_key
        cached = self._column_types_cache.get(key)
        if cached is not None:
            return cached
        try:
            types = self._available_column_types(table_ref)
        except Exception as exc:
            logger.debug("Could not read column types for %s: %s", table_ref.display_name, exc)
            types = {}
        self._column_types_cache[key] = types
        return types

    def _cached_column_nullability(self, table_ref: TableRef) -> dict[str, bool]:
        """Return cached ``{column_name: nullable}`` map when populated by metadata queries."""
        return self._column_nullability_cache.get(table_ref.table_key, {})

    #: The expression of ``information_schema.columns`` recorded as a column's
    #: type. A dialect overrides it where ``data_type`` says too little.
    _COLUMN_TYPE_SQL = "data_type"

    def _available_column_types(self, table_ref: TableRef) -> dict[str, str]:
        """Return ordered ``{column_name: data_type}`` via ``information_schema``.

        Default works for dialects exposing ``information_schema.columns`` keyed
        by ``table_schema``/``table_name`` (PostgreSQL, MSSQL). Also populates
        column nullability when ``is_nullable`` is returned. Dialects with a
        different catalog override this; failures degrade to names-only.
        """
        ph = self._param_placeholder()
        conn = self._get_cached_connection(table_ref.database)
        with conn.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT column_name, {self._COLUMN_TYPE_SQL}, is_nullable
                FROM information_schema.columns
                WHERE table_schema = {ph} AND table_name = {ph}
                ORDER BY ordinal_position
                """,
                (table_ref.schema, table_ref.table),
            )
            result: dict[str, str] = {}
            nullability: dict[str, bool] = {}
            for row in cursor.fetchall():
                if not row or not isinstance(row[0], str):
                    continue
                col_name = row[0]
                result[col_name] = str(row[1]) if len(row) > 1 and row[1] is not None else ""
                if len(row) > 2 and row[2] is not None:
                    raw_null = str(row[2]).strip().upper()
                    if raw_null in ("YES", "TRUE", "1", "Y"):
                        nullability[col_name] = True
                    elif raw_null in ("NO", "FALSE", "0", "N"):
                        nullability[col_name] = False
            if nullability:
                self._column_nullability_cache[table_ref.table_key] = nullability
            return result

    def _estimate_row_count(self, table_ref: TableRef) -> int | None:
        """Cheap row-count estimate for asset metadata.

        Default returns ``None`` (omitted). Dialects with a cheap catalog
        estimate (e.g. PostgreSQL ``pg_class.reltuples``) override this; a full
        ``COUNT(*)`` is intentionally avoided so discovery stays fast on large
        tables.
        """
        return None

    def _available_columns(self, table_ref: TableRef) -> list[str]:
        """Return column names in ordinal order.  Uses ``information_schema``."""
        ph = self._param_placeholder()
        conn = self._get_cached_connection(table_ref.database)
        with conn.cursor() as cursor:
            cursor.execute(
                f"""
                SELECT column_name
                FROM information_schema.columns
                WHERE table_schema = {ph} AND table_name = {ph}
                ORDER BY ordinal_position
                """,
                (table_ref.schema, table_ref.table),
            )
            return [col for (col,) in cursor.fetchall() if isinstance(col, str)]

    # ── Sampling query builder ───────────────────────────────────────────

    def _resolve_latest_order_column(self, columns: list[str]) -> str | None:
        sampling = self._sampling()
        configured = sampling.order_by_column
        if configured and configured in columns:
            return configured
        for candidate in _LATEST_COLUMN_CANDIDATES:
            if candidate in columns:
                return candidate
        return None

    def _build_sampling_query(
        self, table_ref: TableRef, columns: list[str]
    ) -> tuple[str, list[Any]]:
        sampling = self._sampling()
        if not columns:
            raise ValueError(f"Table {table_ref.display_name} has no readable columns")

        ph = self._param_placeholder()
        quoted_columns = ", ".join(self._quote_identifier(c) for c in columns)
        query = f"SELECT {quoted_columns} FROM {self._table_select_fqn(table_ref)}"

        strategy = sampling.strategy
        if strategy == SamplingStrategy.LATEST:
            order_column = self._resolve_latest_order_column(columns)
            if order_column:
                nulls = " NULLS LAST" if self._supports_nulls_last() else ""
                query += f" ORDER BY {self._quote_identifier(order_column)} DESC{nulls}"
            elif sampling.fallback_to_random is not False:
                query += f" ORDER BY {self._random_order_expr()}"
        elif strategy == SamplingStrategy.RANDOM:
            query += f" ORDER BY {self._random_order_expr()}"

        if strategy != SamplingStrategy.ALL:
            query += f" {self._limit_clause(ph)}"
            return query, [int(sampling.rows_per_page or 100)]

        return query, []

    # ── Row counting ─────────────────────────────────────────────────────

    def _count_table_rows(self, table_ref: TableRef) -> int | None:
        try:
            conn = self._get_cached_connection(table_ref.database)
            with conn.cursor() as cursor:
                cursor.execute(f"SELECT COUNT(*) FROM {self._table_select_fqn(table_ref)}")
                row = cursor.fetchone()
                return int(row[0]) if row else None
        except Exception:
            return None

    # ── Cell serialization ───────────────────────────────────────────────

    def _serialize_cell(self, value: Any) -> str:
        if value is None:
            return "null"
        if isinstance(value, memoryview):
            value = value.tobytes()
        if isinstance(value, (bytes, bytearray)):
            # BYTEA/BLOB/VARBINARY columns routinely hold text — a JSON payload, an
            # encoded document, a note written by an ORM that picked the wrong type.
            # Summarizing them unconditionally meant no detector ever read a byte of
            # it. Genuinely binary values still summarize.
            return render_bytes_cell(bytes(value))
        if isinstance(value, datetime):
            return value.isoformat()
        return str(value)

    # ── Content formatting ───────────────────────────────────────────────

    def _scope_label(self) -> str:
        """Label used in formatted content (``"table"`` for most sources)."""
        return "table"

    def _format_sample_content(
        self,
        table_ref: TableRef,
        column_names: list[str],
        rows: list[tuple[Any, ...]],
        row_offset: int = 0,
    ) -> tuple[str, str]:
        sampling = self._sampling()
        raw_metadata: dict[str, Any] = {"database": table_ref.database, "table": table_ref.table}
        if table_ref.schema is not None:
            raw_metadata["schema"] = table_ref.schema
        return format_tabular_sample_content(
            scope_label=self._scope_label(),
            scope_value=table_ref.display_name,
            strategy=sampling.strategy,
            rows=rows,
            column_names=column_names,
            serialize_cell=self._serialize_cell,
            include_column_names=sampling.include_column_names is not False,
            object_type=table_ref.object_type if table_ref.object_type != "TABLE" else None,
            raw_metadata=raw_metadata,
            row_offset=row_offset,
        )

    # ── Fetch helpers ────────────────────────────────────────────────────

    def _fetch_one_page(
        self, table_ref: TableRef, base_query: str, page_size: int, offset: int
    ) -> tuple[list[tuple[Any, ...]], list[str]]:
        ph = self._param_placeholder()
        conn = self._get_cached_connection(table_ref.database)
        paginated = f"{base_query} {self._offset_clause(ph, ph)}"
        with conn.cursor() as cursor:
            cursor.execute(paginated, [page_size, offset])
            rows = list(cursor.fetchall())
            column_names = [desc[0] for desc in cursor.description] if cursor.description else []
        return rows, column_names

    def _fetch_page_keyset(
        self,
        conn: Any,
        base_query: str,
        *,
        page_size: int,
        pk_columns: list[str],
        pk_order: str,
        last_pk_values: list[Any] | None,
    ) -> tuple[list[tuple[Any, ...]], list[str]]:
        """Fetch one page using keyset pagination — O(1) cost at any offset."""
        ph = self._param_placeholder()
        params: list[Any]
        if last_pk_values is None:
            paginated = f"{base_query} ORDER BY {pk_order} {self._limit_clause(ph)}"
            params = [page_size]
        elif len(pk_columns) == 1:
            where = f"WHERE {self._quote_identifier(pk_columns[0])} > {ph}"
            paginated = f"{base_query} {where} ORDER BY {pk_order} {self._limit_clause(ph)}"
            params = [last_pk_values[0], page_size]
        else:
            pk_cols_quoted = ", ".join(self._quote_identifier(c) for c in pk_columns)
            placeholders = ", ".join(ph for _ in pk_columns)
            where = f"WHERE ({pk_cols_quoted}) > ({placeholders})"
            paginated = f"{base_query} {where} ORDER BY {pk_order} {self._limit_clause(ph)}"
            params = [*last_pk_values, page_size]

        with conn.cursor() as cursor:
            cursor.execute(paginated, params)
            rows = list(cursor.fetchall())
            column_names = [desc[0] for desc in cursor.description] if cursor.description else []
        return rows, column_names

    @staticmethod
    def _cursor_execute(cursor: Any, query: str) -> list[str]:
        cursor.execute(query)
        return [desc[0] for desc in cursor.description] if cursor.description else []

    @staticmethod
    def _cursor_fetchmany(cursor: Any, size: int) -> list[tuple[Any, ...]]:
        return list(cursor.fetchmany(size))

    # ── AUTOMATIC incremental sampling ───────────────────────────────────
    #
    # The asset is the table; AUTOMATIC reads ``rows_per_page`` of its rows per
    # run and remembers, per table, where it has been.
    #
    # A table with a single integer primary key has an order that means
    # something: a higher key is a later row. Those keep a frontier (see
    # ``utils/sampling_frontier.py``) -- rows added since the last run come
    # first, then the backfill towards the start of the table, and once that
    # is done only new rows are read.
    #
    # Any other table cannot tell a new row from an old one. A UUID or a
    # composite key orders rows but not by age, and a table with no key has no
    # order at all. Those are walked start to finish (by key where there is
    # one, by OFFSET otherwise) and then walked again, which is the only way
    # such a table's new rows are ever seen.

    _WRAP_MODE = "wrap"

    @staticmethod
    def _json_safe_value(value: Any) -> Any:
        """Coerce a primary-key cell into a JSON-serialisable form for the cursor."""
        if value is None or isinstance(value, (bool, int, float, str)):
            return value
        if isinstance(value, datetime):
            return value.isoformat()
        if isinstance(value, Decimal):
            return str(value)
        if isinstance(value, (bytes, bytearray, memoryview)):
            return None
        return str(value)

    @staticmethod
    def _increasing_key_value(value: Any) -> int | None:
        """A key value as an integer, or None when it is not one.

        Integers are the keys a database hands out in order (serial, identity,
        auto-increment). Nothing else is taken to mean "later": a string key
        may be a UUID, and a timestamp key is rarely unique.
        """
        if isinstance(value, bool):
            return None
        if isinstance(value, int):
            return value
        if isinstance(value, Decimal) and value == value.to_integral_value():
            return int(value)
        return None

    def _automatic_supports_keyset(self) -> bool:
        """Whether AUTOMATIC may use keyset pagination (primary-key ``WHERE … > ?``).

        Dialects that build inline, parameter-less queries (Snowflake, Databricks)
        override this to ``False`` and fall back to OFFSET paging through their own
        ``_fetch_one_page``.
        """
        return True

    def _saved_table_cursor(self, key: str) -> dict[str, Any]:
        tables = self._sampling_cursor.get("tables")
        if isinstance(tables, dict):
            state = tables.get(key)
            if isinstance(state, dict):
                return state
        return {}

    def _record_table_cursor(self, key: str, state: dict[str, Any] | None) -> None:
        with self._automatic_lock:
            if key in self._automatic_advanced:
                return
            nxt = self._next_sampling_cursor
            if not isinstance(nxt, dict):
                # Seed from the incoming cursor so untouched tables are preserved.
                nxt = deepcopy(self._sampling_cursor)
            tables = nxt.get("tables")
            if not isinstance(tables, dict):
                tables = {}
            if state is None:
                tables.pop(key, None)
            else:
                tables[key] = state
            nxt["tables"] = tables
            self._next_sampling_cursor = nxt
            self._automatic_advanced.add(key)
            self._note_table_sweep(key, state)

    def _note_table_sweep(self, key: str, state: dict[str, Any] | None) -> None:
        """Tell the sweep tracker whether this table has been covered once."""
        if state is None:
            self.note_sweep_frontier(key, done=True)
        elif state.get("mode") == self._WRAP_MODE:
            # Walked and wrapped: covered once the walk has reached the end.
            self._sweep_wraps = True
            self._sweep_units[key] = bool(state.get("lapped"))
        else:
            self.note_sweep_frontier(key, done=bool(state.get("done")) or not state.get("head"))

    def _fetch_page_key_range(
        self,
        conn: Any,
        base_query: str,
        *,
        page_size: int,
        pk_column: str,
        after: Any,
        before: Any,
    ) -> tuple[list[tuple[Any, ...]], list[str]]:
        """One page of rows whose key lies strictly between two bounds, highest first.

        Either bound may be None. Override where the dialect binds parameters
        or limits rows differently.
        """
        ph = self._param_placeholder()
        column = self._quote_identifier(pk_column)
        conditions: list[str] = []
        params: list[Any] = []
        if after is not None:
            conditions.append(f"{column} > {ph}")
            params.append(after)
        if before is not None:
            conditions.append(f"{column} < {ph}")
            params.append(before)
        where = f" WHERE {' AND '.join(conditions)}" if conditions else ""
        query = (
            f"{base_query}{where} ORDER BY {column} DESC {self._limit_clause(str(int(page_size)))}"
        )
        with conn.cursor() as cursor:
            cursor.execute(query, params if params else None)
            rows = list(cursor.fetchall())
            column_names = [desc[0] for desc in cursor.description] if cursor.description else []
        return rows, column_names

    def _automatic_fetch_frontier(
        self,
        table_ref: TableRef,
        base_query: str,
        *,
        saved: dict[str, Any],
        pk_column: str,
        pk_index: int,
        rows_per_page: int,
    ) -> tuple[list[tuple[Any, ...]], list[str], dict[str, Any] | None] | None:
        """Read by frontier: new rows first, then the backfill.

        Returns None when the key turns out not to be an increasing integer,
        which is only knowable from a row; the caller then walks and wraps.
        """
        conn = self._get_cached_connection(table_ref.database)
        frontier = RangeFrontier(saved)
        collected: list[tuple[Any, ...]] = []
        column_names: list[str] = []
        budget = rows_per_page

        while budget > 0 and (step := frontier.next_step()) is not None:
            rows, names = self._fetch_page_key_range(
                conn,
                base_query,
                page_size=budget,
                pk_column=pk_column,
                after=step.after,
                before=step.before,
            )
            column_names = names or column_names
            keys = [self._increasing_key_value(row[pk_index]) for row in rows]
            if any(key is None for key in keys):
                if frontier.fresh:
                    return None
                # A key that was an integer and no longer is: the column
                # changed under the cursor. Leave the cursor where it was.
                logger.warning(
                    "Key column %s of %s no longer holds integers; skipping this run",
                    pk_column,
                    table_ref.display_name,
                )
                return [], column_names, saved
            frontier.record(
                step,
                newest=keys[0] if keys else None,
                oldest=keys[-1] if keys else None,
                exhausted=len(rows) < budget,
            )
            collected.extend(rows)
            budget -= len(rows)

        return collected, column_names, frontier.to_state()

    def _automatic_fetch(
        self, table_ref: TableRef
    ) -> tuple[list[tuple[Any, ...]], list[str]] | None:
        columns = self._available_columns(table_ref)
        if not columns:
            return None

        key = table_ref.raw_id
        saved = self._saved_table_cursor(key)
        rows_per_page = int(self._sampling().rows_per_page or 100)
        quoted_columns = ", ".join(self._quote_identifier(c) for c in columns)
        base_query = f"SELECT {quoted_columns} FROM {self._table_select_fqn(table_ref)}"

        pk_columns = self._get_primary_key_columns(table_ref)
        pk_indices = [columns.index(c) for c in pk_columns if c in columns]
        use_keyset = (
            bool(pk_columns)
            and len(pk_indices) == len(pk_columns)
            and self._automatic_supports_keyset()
        )

        if use_keyset and len(pk_columns) == 1 and saved.get("mode") != self._WRAP_MODE:
            result = self._automatic_fetch_frontier(
                table_ref,
                base_query,
                saved=saved,
                pk_column=pk_columns[0],
                pk_index=pk_indices[0],
                rows_per_page=rows_per_page,
            )
            if result is not None:
                rows, column_names, next_frontier = result
                self._record_table_cursor(key, next_frontier)
                if not column_names:
                    return None
                return rows, column_names
            # Not an increasing key: this table is walked and wrapped from now
            # on, and remembers that so it is not asked again every run.
            saved = {}

        conn = self._get_cached_connection(table_ref.database)
        next_state: dict[str, Any] = {"mode": self._WRAP_MODE}

        if use_keyset:
            saved_pk = saved.get("pk")
            last_pk_values = saved_pk if isinstance(saved_pk, list) and saved_pk else None
            pk_order = ", ".join(self._quote_identifier(c) for c in pk_columns)
            rows, column_names = self._fetch_page_keyset(
                conn,
                base_query,
                page_size=rows_per_page,
                pk_columns=pk_columns,
                pk_order=pk_order,
                last_pk_values=last_pk_values,
            )
            # Exhausted (or a key that cannot be stored, e.g. binary) leaves no
            # position, so the next run starts the walk again.
            exhausted = len(rows) < rows_per_page
            if rows and len(rows) >= rows_per_page:
                last_row = rows[-1]
                position = [
                    self._json_safe_value(last_row[pk_indices[j]]) for j in range(len(pk_columns))
                ]
                if all(value is not None for value in position):
                    next_state["pk"] = position
        else:
            offset = int(saved.get("offset") or 0)
            rows, column_names = self._fetch_one_page(table_ref, base_query, rows_per_page, offset)
            exhausted = len(rows) < rows_per_page
            if rows and len(rows) >= rows_per_page:
                next_state["offset"] = offset + len(rows)
        # Sticky: once the walk has reached the end, the table counts as
        # covered however many times it is walked again.
        if exhausted or saved.get("lapped"):
            next_state["lapped"] = True

        self._record_table_cursor(key, next_state)

        if not column_names:
            return None
        return rows, column_names

    def _fetch_sample_rows(
        self, table_ref: TableRef
    ) -> tuple[list[tuple[Any, ...]], list[str]] | None:
        sampling = self._sampling()
        if sampling.strategy == SamplingStrategy.AUTOMATIC:
            return self._automatic_fetch(table_ref)

        columns = self._available_columns(table_ref)
        query, params = self._build_sampling_query(table_ref, columns)

        if sampling.strategy == SamplingStrategy.ALL:
            rows_per_page = int(sampling.rows_per_page or 100)
            rows, column_names = self._fetch_one_page(table_ref, query, rows_per_page, 0)
        else:
            conn = self._get_cached_connection(table_ref.database)
            with conn.cursor() as cursor:
                cursor.execute(query, params if params else None)
                rows = cursor.fetchall()
                column_names = [desc[0] for desc in cursor.description or []]

        if not column_names:
            return None
        return rows, column_names

    def _sample_table_rows(self, table_ref: TableRef) -> tuple[str, str] | None:
        result = self._fetch_sample_rows(table_ref)
        if result is None:
            return None
        rows, column_names = result
        return self._format_sample_content(table_ref, column_names, rows)

    # ── Asset creation ───────────────────────────────────────────────────

    # ── Cross-system identity ────────────────────────────────────────────
    #
    # A table's hash is scoped to the connector that produced it, so a Tableau
    # scan and a Snowflake scan looking at the same table produce different
    # hashes and can never be joined. A URN is the second name that *is*
    # shared: derived only from what the platform calls the object.
    #
    # `source_type` doubles as the URN platform — the registry aliases
    # `postgresql` to `postgres`, `sqlserver` to `mssql` and so on — so a
    # dialect only has to say where it connected.

    def _urn_authority(self) -> str | None:
        """``host:port`` / account / workspace for this connection.

        None means this dialect cannot name its objects in a way another
        connector would recognise, so it emits no URN rather than a guess that
        would stitch two unrelated systems together.
        """
        return None

    def _table_urn(self, table_ref: TableRef) -> str | None:
        authority = self._urn_authority()
        if not authority:
            return None
        try:
            return str(Urn.of(self.source_type, authority, *table_ref.fqn_parts))
        except UrnError as exc:
            logger.debug("No URN for %s: %s", table_ref.display_name, exc)
            return None

    def _table_to_asset(
        self, table_ref: TableRef, *, links: list[str] | None = None
    ) -> SingleAssetScanResults:
        raw_id = table_ref.raw_id
        asset_hash = self.generate_hash_id(raw_id)
        external_url = self._build_external_url(table_ref)

        metadata: dict[str, Any] = {
            "database": table_ref.database,
            "table": table_ref.table,
            "sampling": {"strategy": str(self._sampling().strategy)},
        }
        if table_ref.schema is not None:
            metadata["schema"] = table_ref.schema
        metadata.update(self._extra_asset_metadata(table_ref))

        # Normalized asset metadata persisted on the asset (consistent keys
        # across all DB/warehouse sources). _extra_asset_metadata contributes
        # source-specific fields (e.g. catalog/account).
        asset_metadata: dict[str, Any] = {
            "database": table_ref.database,
            "table_name": table_ref.table,
            "table_type": table_ref.object_type,
        }
        if table_ref.schema is not None:
            asset_metadata["schema"] = table_ref.schema
        # Prefer the name→type map (one catalog query gives both); fall back to
        # names-only (empty types) for dialects without a column-types query.
        column_types = self._cached_column_types(table_ref)
        pk_columns = self._get_primary_key_columns(table_ref)
        nullability = self._cached_column_nullability(table_ref)
        if column_types:
            columns = build_columns(
                list(column_types.keys()),
                column_types,
                primary_keys=pk_columns or None,
                nullable=nullability or None,
            )
        else:
            columns = build_columns(
                self._cached_columns(table_ref),
                primary_keys=pk_columns or None,
                nullable=nullability or None,
            )
        if columns:
            asset_metadata["columns"] = columns
        if pk_columns:
            asset_metadata["primary_keys"] = pk_columns
        row_count = self._estimate_row_count(table_ref)
        if row_count is not None and row_count >= 0:
            asset_metadata["row_count"] = row_count
        asset_metadata.update(self._extra_asset_metadata(table_ref))

        now = datetime.now(UTC)
        return SingleAssetScanResults(
            hash=asset_hash,
            checksum=self.calculate_checksum(metadata),
            name=table_ref.display_name,
            external_url=external_url,
            links=links or [],
            urn=self._table_urn(table_ref),
            asset_type=self._output_asset_type(table_ref),
            source_id=self.source_id,
            created_at=now,
            updated_at=now,
            runner_id=self.runner_id,
            **self.metadata_fields("table", asset_metadata),
        )

    # ── Relationships ────────────────────────────────────────────────────

    def _collect_view_lineage(self, tables: list[TableRef]) -> list[ViewLineage]:
        """Return what each derived object in ``tables`` reads from.

        Default: nothing. Override in a dialect that can ask its catalog — every
        engine here can, through some spelling of a dependency view.
        """
        return []

    def _emit_relationship_edges(
        self,
        tables: list[TableRef],
        table_hash_by_key: dict[tuple[str, ...], str],
        fk_links: dict[tuple[str, ...], set[tuple[str, ...]]],
        fk_details: list[ForeignKeyDetail] | None = None,
    ) -> None:
        """Turn what the catalog knows into typed, classified edges.

        Two kinds, and the distinction is the point:

        A **view** derives its rows from its base tables, so changing a base
        table can break it — that is FLOW, and it is what a lineage question
        traverses.

        A **foreign key** moves no data at all. It is worth having (it suggests
        joins, and it is a hint about where lineage might exist) but it must
        never be a hop in a lineage path, so it is emitted as REFERENCE. These
        used to be indistinguishable from every other kind of link.
        """
        grouped_fks: dict[tuple[str, str], list[dict[str, str]]] = {}
        seen_fk_items: dict[tuple[str, str], set[tuple[str, str, str]]] = {}
        for detail in fk_details or []:
            source_hash = table_hash_by_key.get(detail.source_key)
            target_hash = table_hash_by_key.get(detail.target_key)
            if not source_hash or not target_hash or source_hash == target_hash:
                continue
            pair = (source_hash, target_hash)
            dedupe_key = (
                detail.source_column.lower(),
                detail.target_column.lower(),
                detail.constraint_name or "",
            )
            seen = seen_fk_items.setdefault(pair, set())
            if dedupe_key in seen:
                continue
            seen.add(dedupe_key)
            item: dict[str, str] = {
                "fromColumn": detail.source_column,
                "toColumn": detail.target_column,
            }
            if detail.constraint_name:
                item["constraintName"] = detail.constraint_name
            grouped_fks.setdefault(pair, []).append(item)

        emitted_pairs: set[tuple[str, str]] = set()
        for (source_hash, target_hash), items in sorted(grouped_fks.items()):
            emitted_pairs.add((source_hash, target_hash))
            self.add_edge(
                references(
                    Ref.asset(source_hash),
                    Ref.asset(target_hash),
                    type=ReferenceType.FOREIGN_KEY,
                    evidence={"foreign_keys": items},
                )
            )

        for source_key, target_keys in fk_links.items():
            source_hash = table_hash_by_key.get(source_key)
            if not source_hash:
                continue
            for target_key in sorted(target_keys):
                target_hash = table_hash_by_key.get(target_key)
                if not target_hash or (source_hash, target_hash) in emitted_pairs:
                    continue
                emitted_pairs.add((source_hash, target_hash))
                self.add_edge(
                    references(
                        Ref.asset(source_hash),
                        Ref.asset(target_hash),
                        type=ReferenceType.FOREIGN_KEY,
                    )
                )

        try:
            view_lineage = self._collect_view_lineage(tables)
        except Exception as exc:
            logger.warning("Could not resolve view lineage for %s: %s", self._source_label, exc)
            return

        dialect = sqlglot_dialect(self.source_type)
        for entry in view_lineage:
            view_hash = table_hash_by_key.get(entry.view)
            if not view_hash:
                continue
            # Columns are read from the view's own SQL once, not once per
            # upstream, and each edge carries only the columns its own table
            # feeds — a join view must not claim every column came from every
            # base table.
            by_table = column_mappings_by_table(entry.sql, dialect=dialect) if entry.sql else {}
            # Columns no table feeds still belong to the view; the first edge
            # written holds them, so they are listed once.
            constants = by_table.pop(NO_UPSTREAM, [])
            for upstream_key in entry.upstreams:
                if len(entry.upstreams) == 1:
                    # One base table: every column is its, however the SQL
                    # spelled the name (a synonym, a quoted alias).
                    fields = [mapping for group in by_table.values() for mapping in group]
                else:
                    fields = fields_for_table(by_table, upstream_key)
                upstream_hash = table_hash_by_key.get(upstream_key)
                upstream_ref = (
                    Ref.asset(upstream_hash)
                    if upstream_hash
                    else self._urn_ref_for_key(upstream_key)
                )
                if upstream_ref is None:
                    # Outside this scan and unnameable — a schema the scope
                    # excludes. Dropping it is better than inventing a node.
                    continue
                fields, constants = [*fields, *constants], []
                self.add_edge(
                    flow(
                        upstream=upstream_ref,
                        downstream=Ref.asset(view_hash),
                        type=FlowType.VIEW,
                        fields=fields,
                        sql=entry.sql,
                        # The catalog said these objects depend on each other;
                        # only the column detail was parsed out of SQL — unless
                        # the dialect says the upstreams themselves were parsed.
                        method=entry.method
                        or (Method.SQL_PARSED if fields else Method.SYSTEM_CATALOG),
                    )
                )

    def _urn_ref_for_key(self, table_key: tuple[str, ...]) -> Ref | None:
        """Name a table this scan did not ingest, so the edge survives anyway.

        A view frequently reads from a schema the scan's scope excludes. Before
        URNs the only options were to drop the edge or to invent an asset; now
        it is parked against a platform name and binds itself if that schema is
        ever scanned.
        """
        authority = self._urn_authority()
        if not authority:
            return None
        try:
            return Ref.urn(Urn.of(self.source_type, authority, *table_key))
        except UrnError:
            return None

    # ── extract_raw (discovery) ──────────────────────────────────────────

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        if self._aborted:
            return

        tables = self._iter_tables()
        table_hash_by_key: dict[tuple[str, ...], str] = {
            t.table_key: self.generate_hash_id(t.raw_id) for t in tables
        }
        self._declare_listing_if_whole()
        fk_details = self._collect_foreign_key_details(tables)
        fk_links: dict[tuple[str, ...], set[tuple[str, ...]]] = {}
        if fk_details:
            for detail in fk_details:
                fk_links.setdefault(detail.source_key, set()).add(detail.target_key)
        elif (
            type(self)._collect_foreign_key_links
            is not BaseTabularSource._collect_foreign_key_links
            or "_collect_foreign_key_links" in self.__dict__
        ):
            # Fallback only when a subclass or test monkeypatch supplies
            # table-level FK links without column-level details.
            fk_links = self._collect_foreign_key_links(tables)
        self._emit_relationship_edges(tables, table_hash_by_key, fk_links, fk_details=fk_details)

        batch: list[SingleAssetScanResults] = []
        for table_ref in tables:
            if self._aborted:
                return

            key = table_ref.table_key
            linked_hashes = [
                table_hash_by_key[target]
                for target in sorted(fk_links.get(key, set()))
                if target in table_hash_by_key
            ]

            asset = self._table_to_asset(table_ref, links=linked_hashes)
            self._table_lookup[asset.hash] = table_ref
            batch.append(asset)

            if len(batch) >= self.BATCH_SIZE:
                yield batch
                batch = []

        if batch:
            yield batch

    # ── generate_hash_id / parse ─────────────────────────────────────────

    def generate_hash_id(self, asset_id: str) -> str:
        return hash_id(self._asset_type_value(), asset_id)

    def _parse_table_ref_from_asset_id(self, asset_id: str) -> TableRef | None:
        if asset_id in self._table_lookup:
            return self._table_lookup[asset_id]

        decoded = asset_id
        if "_#_" not in decoded:
            try:
                decoded = unhash_id(asset_id)
            except Exception:
                decoded = asset_id

        parts = decoded.split("_#_")
        return self._table_ref_from_parts(parts)

    @abstractmethod
    def _table_ref_from_parts(self, parts: list[str]) -> TableRef | None:
        """Reconstruct a ``TableRef`` from ``_#_``-split ID parts."""

    # ── fetch_content / fetch_content_pages ──────────────────────────────

    async def fetch_content(self, asset_id: str) -> tuple[str, str] | None:
        cached = self._content_cache.get(asset_id)
        if cached:
            return cached

        table_ref = self._parse_table_ref_from_asset_id(asset_id)
        if not table_ref:
            return None

        sampled = self._sample_table_rows(table_ref)
        if sampled is None:
            return None

        self._content_cache[asset_id] = sampled
        return sampled

    async def fetch_content_pages(self, asset_id: str) -> AsyncGenerator[tuple[str, str], None]:
        sampling = self._sampling()
        table_ref = self._parse_table_ref_from_asset_id(asset_id)
        if not table_ref:
            return

        # ── Non-ALL strategies: single fetch, yield per row ──────────
        if sampling.strategy != SamplingStrategy.ALL:
            result = self._fetch_sample_rows(table_ref)
            if result is None:
                return
            rows, column_names = result
            for i, row in enumerate(rows):
                formatted = self._format_sample_content(
                    table_ref, column_names, [row], row_offset=i
                )
                if formatted:
                    yield formatted
            return

        # ── ALL strategy: keyset pagination or cursor streaming ──────
        columns = self._available_columns(table_ref)
        query, _ = self._build_sampling_query(table_ref, columns)
        rows_per_page = int(sampling.rows_per_page or 100)
        table_label = table_ref.display_name

        total_rows = self._count_table_rows(table_ref)
        total_batches = ((total_rows + rows_per_page - 1) // rows_per_page) if total_rows else None
        if total_rows is not None and total_batches is not None:
            logger.info(
                "Full scan %s: %d rows, %d batches of %d",
                table_label,
                total_rows,
                total_batches,
                rows_per_page,
            )

        pk_columns = self._get_primary_key_columns(table_ref)
        pk_indices: list[int] = []
        use_keyset = False
        if pk_columns:
            column_list = self._available_columns(table_ref)
            indices = [column_list.index(c) for c in pk_columns if c in column_list]
            if len(indices) == len(pk_columns):
                pk_indices = indices
                pk_order = ", ".join(self._quote_identifier(c) for c in pk_columns)
                use_keyset = True

        row_offset = 0
        page_num = 1
        last_pk_values: list[Any] | None = None

        conn = self._connect(table_ref.database)
        cursor = conn.cursor() if not use_keyset else None
        try:
            if cursor is not None:
                column_names = await asyncio.to_thread(self._cursor_execute, cursor, query)
                if not column_names:
                    return

            while not self._aborted:
                if total_batches is not None:
                    logger.info("%s batch %d/%d", table_label, page_num, total_batches)

                if use_keyset:
                    rows, column_names = await asyncio.to_thread(
                        functools.partial(
                            self._fetch_page_keyset,
                            conn,
                            query,
                            page_size=rows_per_page,
                            pk_columns=pk_columns,
                            pk_order=pk_order,
                            last_pk_values=last_pk_values,
                        )
                    )
                else:
                    rows = await asyncio.to_thread(self._cursor_fetchmany, cursor, rows_per_page)
                    if not rows:
                        break

                if not rows or not column_names:
                    break

                for i, row in enumerate(rows):
                    formatted = self._format_sample_content(
                        table_ref, column_names, [row], row_offset=row_offset + i
                    )
                    if formatted:
                        self._content_cache[asset_id] = formatted
                        yield formatted

                if use_keyset:
                    last_row = rows[-1]
                    last_pk_values = [last_row[pk_indices[j]] for j in range(len(pk_columns))]

                row_offset += len(rows)
                page_num += 1
                if len(rows) < rows_per_page:
                    break
        finally:
            if cursor is not None:
                try:
                    cursor.close()
                except Exception:
                    pass
            conn.close()

    # ── Finding enrichment ───────────────────────────────────────────────

    def _finding_base_path(self, table_ref: TableRef) -> str:
        """Path prefix used in ``enrich_finding_location``."""
        if table_ref.schema is not None:
            return f"{table_ref.schema}.{table_ref.table}"
        return table_ref.table

    def enrich_finding_location(
        self,
        finding: DetectionResult,
        asset: SingleAssetScanResults,
        text_content: str,
    ) -> None:
        del text_content
        table_ref = self._table_lookup.get(asset.hash)
        if not table_ref:
            return

        path = self._finding_base_path(table_ref)
        cached = self._content_cache.get(asset.hash)
        raw_content = cached[0] if cached else None
        metadata = finding.metadata or {}
        finding.location = build_tabular_location(
            raw_content=raw_content,
            matched_content=finding.matched_content,
            base_path=path,
            primary_key_columns=self._get_primary_key_columns(table_ref),
            row_index=metadata.get("tabular_row_index"),
            column_name=metadata.get("tabular_column_name"),
        )

    # ── Test connection ──────────────────────────────────────────────────

    def test_connection(self) -> dict[str, Any]:
        logger.info("Testing connection to %s...", self._source_label)
        result: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "source_type": self.recipe.get("type"),
        }
        try:
            databases = self._resolve_databases()
            conn = self._connect(databases[0])
            try:
                with conn.cursor() as cursor:
                    cursor.execute("SELECT 1")
                    cursor.fetchone()
            finally:
                conn.close()
            result["status"] = "SUCCESS"
            result["message"] = (
                f"Successfully connected to {self._source_label}. "
                f"Reachable databases: {len(databases)}."
            )
        except Exception as exc:
            result["status"] = "FAILURE"
            result["message"] = f"Failed to connect to {self._source_label}: {exc}"
        return result

    # ── Abort ────────────────────────────────────────────────────────────

    def abort(self) -> None:
        logger.info("Aborting %s extraction...", self._source_label)
        super().abort()
