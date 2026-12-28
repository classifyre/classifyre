from __future__ import annotations

import logging
from typing import Any

from ...models.generated_input import (
    PostgreSQLInput,
    PostgreSQLOptionalConnection,
    PostgreSQLOptionalScope,
    SamplingConfig,
)
from ...utils.postgres_relatives import INTERNAL_DATABASES, is_cockroachdb, is_internal_schema
from ...utils.postgres_tls import PostgresTls
from ..dependencies import require_module
from ..tabular_base import BaseTabularSource
from ..tabular_utils import ForeignKeyDetail, TableRef, ViewLineage

logger = logging.getLogger(__name__)

_DEFAULT_EXCLUDED_SCHEMAS = {"information_schema", "pg_catalog", "pg_toast"}


def _quote_identifier(identifier: str) -> str:
    return '"' + identifier.replace('"', '""') + '"'


class PostgreSQLSource(BaseTabularSource):
    source_type = "postgresql"

    # ``data_type`` calls every array "ARRAY" and a four-bit string "bit": a SQL
    # connection would show the first as text and the second as a boolean. A
    # query answers money as formatted text ("$12.34"), so it is recorded as such.
    _COLUMN_TYPE_SQL = """
        CASE
            WHEN data_type = 'ARRAY' THEN substr(udt_name, 2) || '[]'
            WHEN data_type = 'bit' AND character_maximum_length > 1
                THEN 'bit(' || character_maximum_length || ')'
            WHEN data_type = 'money' THEN 'text (money)'
            ELSE data_type
        END
    """

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        self.config = PostgreSQLInput.model_validate(recipe)
        self._materialized_views: set[Any] = set()
        self._chunks: dict[str, frozenset[tuple[str | None, str]]] = {}
        self.runner_id = runner_id or "local-run"
        self._psycopg2 = require_module(
            module_name="psycopg2",
            source_name="PostgreSQL",
            uv_groups=["postgresql"],
            detail="The PostgreSQL connector is optional.",
        )
        self._tls = PostgresTls(
            self._connection_options().ssl_mode,
            self.config.masked.ssl_ca,
        )

    # ── Identity ─────────────────────────────────────────────────────────

    @property
    def _source_label(self) -> str:
        return "PostgreSQL"

    def _asset_type_value(self) -> str:
        type_value = self.config.type
        return type_value.value if hasattr(type_value, "value") else str(type_value)

    def _sampling(self) -> SamplingConfig:
        return self.config.sampling

    # ── Connection ───────────────────────────────────────────────────────

    def _connection_options(self) -> PostgreSQLOptionalConnection:
        if self.config.optional and self.config.optional.connection:
            return self.config.optional.connection
        return PostgreSQLOptionalConnection()

    def _scope_options(self) -> PostgreSQLOptionalScope:
        if self.config.optional and self.config.optional.scope:
            return self.config.optional.scope
        return PostgreSQLOptionalScope()

    def _connect(self, database: str | None = None) -> Any:
        connection_options = self._connection_options()
        connect_kwargs: dict[str, Any] = {
            "host": self.config.required.host,
            "port": int(self.config.required.port),
            "user": self.config.masked.username,
            "password": self.config.masked.password,
            "dbname": database or "postgres",
            "connect_timeout": int(connection_options.connect_timeout_seconds or 30),
            **self._tls.params(),
        }
        connection = self._psycopg2.connect(**connect_kwargs)
        connection.autocommit = True
        return connection

    def cleanup(self) -> None:
        super().cleanup()
        self._tls.close()

    def _is_connection_alive(self, conn: Any) -> bool:
        try:
            return conn.closed == 0  # type: ignore[no-any-return]
        except Exception:
            return False

    # ── Dialect hooks ────────────────────────────────────────────────────

    def _quote_identifier(self, identifier: str) -> str:
        return _quote_identifier(identifier)

    def _random_order_expr(self) -> str:
        return "RANDOM()"

    def _supports_nulls_last(self) -> bool:
        return True

    # ── Database / table discovery ───────────────────────────────────────

    def _default_excluded_schemas(self) -> set[str]:
        return set(_DEFAULT_EXCLUDED_SCHEMAS)

    def _include_views_enabled(self) -> bool:
        return self._scope_options().include_views is not False

    def _schema_allowlist(self) -> set[str] | None:
        include_schemas = self._scope_options().include_schemas
        if not include_schemas:
            return None
        return {s.strip() for s in include_schemas if s.strip()}

    def _schema_denylist(self) -> set[str]:
        configured = self._scope_options().exclude_schemas or []
        denylist = {s.strip() for s in configured if s.strip()}
        return denylist if denylist else set(_DEFAULT_EXCLUDED_SCHEMAS)

    def _is_internal_schema(self, schema: str) -> bool:
        return is_internal_schema(schema)

    def _table_allowlist(self) -> set[str]:
        include_tables = self._scope_options().include_tables or []
        return {item.strip().lower() for item in include_tables if item.strip()}

    def _accept_table(
        self, allowlist: set[str], database: str, schema: str | None, table: str
    ) -> bool:
        # The rows of another table, without the masks and row rules of it.
        if (schema, table) in self._timescale_chunks(database):
            return False
        return super()._accept_table(allowlist, database, schema, table)

    def _timescale_chunks(self, database: str) -> frozenset[tuple[str | None, str]]:
        """The tables TimescaleDB keeps a hypertable's rows in. They are in a
        schema of its own unless ``create_hypertable`` was given another."""
        known = self._chunks.get(database)
        if known is None:
            # An error ends the listing: chunks nobody recognised would be
            # scanned and offered as tables without masks.
            rows: list[tuple[str, str]] = []
            with self._get_cached_connection(database).cursor() as cursor:
                cursor.execute("SELECT 1 FROM pg_extension WHERE extname = 'timescaledb'")
                if cursor.fetchone():
                    cursor.execute(
                        "SELECT chunk_schema, chunk_name FROM timescaledb_information.chunks"
                    )
                    rows = cursor.fetchall()
            known = self._chunks[database] = frozenset((str(s), str(t)) for s, t in rows)
        return known

    def _table_limit(self) -> int | None:
        limit = self._scope_options().table_limit
        return int(limit) if limit else None

    def _excluded_databases(self) -> set[str]:
        configured = getattr(self._scope_options(), "exclude_databases", None) or []
        return {db.strip() for db in configured if isinstance(db, str) and db.strip()}

    def _is_database_missing_error(self, exc: Exception) -> bool:
        pgcode = getattr(exc, "pgcode", None)
        if pgcode == "3D000":
            return True
        msg = str(exc).lower()
        return "does not exist" in msg and "database" in msg

    def _connect_maintenance_database(
        self,
        configured_database: str | None,
    ) -> tuple[Any, str]:
        scope = self._scope_options()
        explicit_maintenance = (scope.maintenance_database or "").strip() or None
        if explicit_maintenance:
            logger.info(
                "Connecting to configured maintenance database '%s' to list databases...",
                explicit_maintenance,
            )
            return self._get_cached_connection(explicit_maintenance), explicit_maintenance

        candidates: list[str] = []
        for candidate in (
            configured_database,
            "postgres",
            self.config.masked.username,
            "template1",
        ):
            cleaned = candidate.strip() if isinstance(candidate, str) else ""
            if cleaned and cleaned not in candidates:
                candidates.append(cleaned)

        last_error: Exception | None = None
        for idx, candidate in enumerate(candidates):
            try:
                logger.info(
                    "Connecting to maintenance database '%s' to enumerate databases...",
                    candidate,
                )
                return self._get_cached_connection(candidate), candidate
            except Exception as exc:
                last_error = exc
                if idx < len(candidates) - 1 and self._is_database_missing_error(exc):
                    logger.info(
                        "Maintenance database '%s' does not exist; trying next candidate...",
                        candidate,
                    )
                    continue
                raise

        assert last_error is not None
        raise last_error

    def _resolve_databases(self) -> list[str]:
        scope = self._scope_options()
        configured_database = (scope.database or "").strip() or None
        include_all = scope.include_all_databases is not False

        if configured_database:
            if configured_database.lower() in INTERNAL_DATABASES:
                with self._get_cached_connection(configured_database).cursor() as cursor:
                    cursor.execute("SELECT version()")
                    row = cursor.fetchone()
                if row and is_cockroachdb(str(row[0])):
                    raise ValueError(
                        f"CockroachDB's own database {configured_database} is never scanned."
                    )
            return [configured_database]

        if not include_all:
            return ["postgres"]

        excluded = self._excluded_databases()
        databases: list[str] = []
        conn, maintenance_database = self._connect_maintenance_database(configured_database)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT datname
                FROM pg_database
                WHERE datistemplate = false
                  AND datallowconn = true
                  AND datname <> 'rdsadmin'
                ORDER BY datname
                """
            )
            for (database_name,) in cursor.fetchall():
                if (
                    isinstance(database_name, str)
                    and database_name
                    and database_name not in excluded
                ):
                    databases.append(database_name)
            if INTERNAL_DATABASES & set(databases):
                # Only CockroachDB's: elsewhere it is a name like any other.
                cursor.execute("SELECT version()")
                row = cursor.fetchone()
                if row and is_cockroachdb(str(row[0])):
                    databases = [name for name in databases if name not in INTERNAL_DATABASES]

        return databases if databases else [maintenance_database]

    # ── Primary keys (PostgreSQL uses pg_constraint) ─────────────────────

    def _query_primary_key_columns(self, table_ref: TableRef) -> list[str]:
        """information_schema shows keys only to those who may write to a table, and a login
        for scans should only read."""
        conn = self._get_cached_connection(table_ref.database)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT att.attname
                FROM pg_constraint AS pk
                JOIN pg_class     AS tbl ON tbl.oid = pk.conrelid
                JOIN pg_namespace AS ns  ON ns.oid  = tbl.relnamespace
                JOIN LATERAL unnest(pk.conkey) WITH ORDINALITY AS k(attnum, ord) ON TRUE
                JOIN pg_attribute AS att
                  ON att.attrelid = pk.conrelid AND att.attnum = k.attnum
                WHERE pk.contype = 'p' AND ns.nspname = %s AND tbl.relname = %s
                ORDER BY k.ord
                """,
                (table_ref.schema, table_ref.table),
            )
            return [row[0] for row in cursor.fetchall() if isinstance(row[0], str)]

    # ── Foreign key links (PostgreSQL uses pg_constraint) ────────────────

    # ── Cross-system identity ────────────────────────────────────────────

    def _urn_authority(self) -> str:
        return f"{self.config.required.host}:{self.config.required.port}"

    def _collect_foreign_key_details(
        self,
        tables: list[TableRef],
    ) -> list[ForeignKeyDetail]:
        by_database: dict[str, set[tuple[str, ...]]] = {}
        for t in tables:
            by_database.setdefault(t.database, set()).add(t.table_key)

        details: list[ForeignKeyDetail] = []
        for database, scoped_keys in by_database.items():
            try:
                conn = self._get_cached_connection(database)
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT
                            fk.conname         AS constraint_name,
                            source_ns.nspname  AS source_schema,
                            source_tbl.relname AS source_table,
                            src_att.attname    AS source_column,
                            target_ns.nspname  AS target_schema,
                            target_tbl.relname AS target_table,
                            tgt_att.attname    AS target_column
                        FROM pg_constraint AS fk
                        JOIN pg_class     AS source_tbl ON source_tbl.oid = fk.conrelid
                        JOIN pg_namespace AS source_ns  ON source_ns.oid  = source_tbl.relnamespace
                        JOIN pg_class     AS target_tbl ON target_tbl.oid = fk.confrelid
                        JOIN pg_namespace AS target_ns  ON target_ns.oid  = target_tbl.relnamespace
                        JOIN LATERAL unnest(fk.conkey) WITH ORDINALITY AS src_k(attnum, ord) ON TRUE
                        JOIN LATERAL unnest(fk.confkey) WITH ORDINALITY AS tgt_k(attnum, ord)
                          ON tgt_k.ord = src_k.ord
                        JOIN pg_attribute AS src_att
                          ON src_att.attrelid = fk.conrelid AND src_att.attnum = src_k.attnum
                        JOIN pg_attribute AS tgt_att
                          ON tgt_att.attrelid = fk.confrelid AND tgt_att.attnum = tgt_k.attnum
                        WHERE fk.contype = 'f'
                        ORDER BY fk.conname, src_k.ord
                        """
                    )
                    for row in cursor.fetchall():
                        if not isinstance(row, tuple) or len(row) < 7:
                            continue
                        (
                            constraint_name,
                            src_schema,
                            src_table,
                            src_col,
                            tgt_schema,
                            tgt_table,
                            tgt_col,
                        ) = row[:7]
                        if not all(
                            isinstance(v, str)
                            for v in (
                                src_schema,
                                src_table,
                                src_col,
                                tgt_schema,
                                tgt_table,
                                tgt_col,
                            )
                        ):
                            continue
                        source_key = (database, src_schema, src_table)
                        target_key = (database, tgt_schema, tgt_table)
                        if source_key in scoped_keys and target_key in scoped_keys:
                            details.append(
                                ForeignKeyDetail(
                                    source_key=source_key,
                                    target_key=target_key,
                                    source_column=src_col,
                                    target_column=tgt_col,
                                    constraint_name=constraint_name
                                    if isinstance(constraint_name, str) and constraint_name
                                    else None,
                                )
                            )
            except Exception as exc:
                logger.warning(
                    "Could not resolve foreign key column details for database %s: %s",
                    database,
                    exc,
                )
        return details

    # ── View lineage (pg_depend / pg_rewrite) ────────────────────────────

    def _collect_view_lineage(self, tables: list[TableRef]) -> list[ViewLineage]:
        """What each view in this database selects from.

        `pg_depend` records the dependency the planner already tracks, so this
        is the catalog's own answer rather than a guess parsed out of SQL. The
        view definition comes along for the ride because column-level mappings
        are not in the catalog and have to be recovered from it.
        """
        by_database: dict[str, set[tuple[str, ...]]] = {}
        for t in tables:
            by_database.setdefault(t.database, set()).add(t.table_key)

        results: list[ViewLineage] = []
        for database, scoped_keys in by_database.items():
            try:
                conn = self._get_cached_connection(database)
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT DISTINCT
                            view_ns.nspname     AS view_schema,
                            view_cls.relname    AS view_name,
                            source_ns.nspname   AS source_schema,
                            source_cls.relname  AS source_table,
                            pg_get_viewdef(view_cls.oid, true) AS view_sql
                        FROM pg_depend      AS dep
                        JOIN pg_rewrite     AS rw         ON rw.oid = dep.objid
                        JOIN pg_class       AS view_cls   ON view_cls.oid = rw.ev_class
                        JOIN pg_class       AS source_cls ON source_cls.oid = dep.refobjid
                        JOIN pg_namespace   AS view_ns    ON view_ns.oid = view_cls.relnamespace
                        JOIN pg_namespace   AS source_ns  ON source_ns.oid = source_cls.relnamespace
                        WHERE dep.classid = 'pg_rewrite'::regclass
                          AND dep.refclassid = 'pg_class'::regclass
                          AND dep.deptype = 'n'
                          -- A view depends on itself through its own rewrite
                          -- rule; that is not lineage.
                          AND view_cls.oid <> source_cls.oid
                          AND view_cls.relkind IN ('v', 'm')
                          AND source_ns.nspname NOT IN ('pg_catalog', 'information_schema')
                        """
                    )
                    rows = cursor.fetchall()
            except Exception as exc:
                logger.warning("Could not resolve view lineage for database %s: %s", database, exc)
                continue

            upstreams: dict[tuple[str, ...], set[tuple[str, ...]]] = {}
            definitions: dict[tuple[str, ...], str | None] = {}
            for view_schema, view_name, src_schema, src_table, view_sql in rows:
                view_key = (database, view_schema, view_name)
                if view_key not in scoped_keys:
                    continue
                upstreams.setdefault(view_key, set()).add((database, src_schema, src_table))
                definitions.setdefault(view_key, view_sql)

            results.extend(
                ViewLineage(
                    view=view_key,
                    upstreams=tuple(sorted(sources)),
                    sql=definitions.get(view_key),
                )
                for view_key, sources in upstreams.items()
            )
        return results

    # ── Materialized views ───────────────────────────────────────────────
    # information_schema lists neither materialized views nor their columns, yet
    # they are what dbt's ``materialized_view`` models and many marts are: read
    # them from pg_matviews and pg_attribute, as views (their SQL is lineage).

    def _list_tables_for_database(self, database: str) -> list[TableRef]:
        tables = super()._list_tables_for_database(database)
        limit = self._table_limit()
        if not self._include_views_enabled() or (limit is not None and len(tables) >= limit):
            return tables
        schema_allowlist = self._schema_allowlist()
        schema_denylist = self._schema_denylist()
        table_allowlist = self._table_allowlist()
        conn = self._get_cached_connection(database)
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT schemaname, matviewname FROM pg_matviews ORDER BY schemaname, matviewname"
            )
            rows = cursor.fetchall()
        for schema_name, view_name in rows:
            if not isinstance(schema_name, str) or not isinstance(view_name, str):
                continue
            if schema_name in schema_denylist or is_internal_schema(schema_name):
                continue
            if schema_allowlist and schema_name not in schema_allowlist:
                continue
            if not self._accept_table(table_allowlist, database, schema_name, view_name):
                continue
            ref = TableRef(
                database=database, schema=schema_name, table=view_name, object_type="VIEW"
            )
            self._materialized_views.add(ref.table_key)
            tables.append(ref)
            if limit is not None and len(tables) >= limit:
                break
        return tables

    def _matview_columns(self, table_ref: TableRef) -> list[tuple[str, str, bool]]:
        conn = self._get_cached_connection(table_ref.database)
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT a.attname, format_type(a.atttypid, NULL), NOT a.attnotnull
                FROM pg_attribute a
                JOIN pg_class c ON c.oid = a.attrelid
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = %s AND c.relname = %s AND a.attnum > 0 AND NOT a.attisdropped
                ORDER BY a.attnum
                """,
                (table_ref.schema, table_ref.table),
            )
            return [
                (str(name), str(kind or ""), bool(nullable))
                for name, kind, nullable in cursor.fetchall()
                if isinstance(name, str)
            ]

    def _available_column_types(self, table_ref: TableRef) -> dict[str, str]:
        if table_ref.table_key not in self._materialized_views:
            return super()._available_column_types(table_ref)
        columns = self._matview_columns(table_ref)
        self._column_nullability_cache[table_ref.table_key] = {n: null for n, _, null in columns}
        return {name: kind for name, kind, _ in columns}

    def _available_columns(self, table_ref: TableRef) -> list[str]:
        if table_ref.table_key not in self._materialized_views:
            return super()._available_columns(table_ref)
        return [name for name, _, _ in self._matview_columns(table_ref)]

    # ── External URL ─────────────────────────────────────────────────────

    def _build_external_url(self, table_ref: TableRef) -> str:
        return (
            f"postgresql://{self.config.required.host}:{self.config.required.port}/"
            f"{table_ref.database}/{table_ref.schema}.{table_ref.table}"
        )

    def _estimate_row_count(self, table_ref: TableRef) -> int | None:
        """Planner row estimate from ``pg_class.reltuples`` (no full COUNT(*)).

        ``reltuples`` is -1 for tables that have never been analyzed/vacuumed;
        those are reported as unknown (``None``).
        """
        try:
            conn = self._get_cached_connection(table_ref.database)
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT c.reltuples::bigint
                    FROM pg_class c
                    JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = %s AND c.relname = %s
                    """,
                    (table_ref.schema, table_ref.table),
                )
                row = cursor.fetchone()
        except Exception as exc:
            logger.debug("Row estimate failed for %s: %s", table_ref.display_name, exc)
            return None
        if not row or row[0] is None:
            return None
        estimate = int(row[0])
        return estimate if estimate >= 0 else None

    # ── Parse table ref from asset ID ────────────────────────────────────

    def _table_ref_from_parts(self, parts: list[str]) -> TableRef | None:
        # Handles: ["POSTGRESQL", db, schema, table] or [db, schema, table]
        if len(parts) >= 4 and parts[0].upper() == "POSTGRESQL":
            return TableRef(database=parts[-3], schema=parts[-2], table=parts[-1])
        if len(parts) >= 3:
            return TableRef(database=parts[-3], schema=parts[-2], table=parts[-1])
        return None
