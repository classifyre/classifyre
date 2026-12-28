from __future__ import annotations

from collections.abc import AsyncGenerator
from typing import Any

import pytest

from src.models.generated_single_asset_scan_results import AssetType as OutputAssetType
from src.models.generated_single_asset_scan_results import (
    DetectionResult,
    DetectorType,
    Location,
    Severity,
)
from src.sources.postgresql.source import PostgreSQLSource, TableRef


def _recipe(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "type": "POSTGRESQL",
        "required": {"host": "localhost", "port": 5432},
        "masked": {"username": "postgres", "password": "test"},
        "optional": {
            "scope": {"database": "postgres"},
        },
        "sampling": {
            "strategy": "RANDOM",
        },
    }
    base.update(overrides)
    return base


@pytest.fixture(autouse=True)
def _patch_optional_dep(monkeypatch: pytest.MonkeyPatch) -> None:
    class _FakePsycopg2:
        def connect(self, **_kwargs: Any) -> Any:  # pragma: no cover - patched in tests
            raise AssertionError("connect should be monkeypatched by test")

    monkeypatch.setattr(
        "src.sources.postgresql.source.require_module",
        lambda **_kwargs: _FakePsycopg2(),
    )


class _DummyCursor:
    def __init__(self) -> None:
        self.description: list[tuple[str, Any, Any, Any, Any, Any, Any]] = []
        self._rows: list[tuple[Any, ...]] = []

    def execute(self, _query: str, _params: Any = None) -> None:
        self._rows = [(1,)]
        self.description = [("one", None, None, None, None, None, None)]

    def fetchone(self) -> tuple[int]:
        return (1,)

    def fetchall(self) -> list[tuple[Any, ...]]:
        return list(self._rows)

    def __enter__(self) -> _DummyCursor:
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        return None


class _DummyConnection:
    def __init__(self) -> None:
        self.autocommit = True

    def cursor(self) -> _DummyCursor:
        return _DummyCursor()

    def close(self) -> None:
        return None

    def __enter__(self) -> _DummyConnection:
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        return None


def test_postgresql_test_connection_success(monkeypatch: pytest.MonkeyPatch) -> None:
    source = PostgreSQLSource(_recipe())
    monkeypatch.setattr(source, "_resolve_databases", lambda: ["postgres"])
    monkeypatch.setattr(source, "_connect", lambda _database: _DummyConnection())

    result = source.test_connection()

    assert result["status"] == "SUCCESS"
    assert "Reachable databases: 1" in result["message"]


def test_postgresql_defaults_to_postgres_db_when_not_include_all() -> None:
    # When no explicit database is configured, _resolve_databases should default
    # to "postgres" so that connection tests can surface real auth errors
    # rather than failing with a config error before reaching the server.
    source = PostgreSQLSource(
        _recipe(
            optional={
                "scope": {
                    "database": "",
                    "include_all_databases": False,
                }
            }
        )
    )

    assert source._resolve_databases() == ["postgres"]


def test_postgresql_include_all_uses_configured_maintenance_database(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = PostgreSQLSource(
        _recipe(
            optional={
                "scope": {
                    "include_all_databases": True,
                    "maintenance_database": "app",
                }
            }
        )
    )

    connected_databases: list[str] = []

    class _ListCursor:
        def execute(self, _query: str, _params: Any = None) -> None:
            return None

        def fetchall(self) -> list[tuple[Any, ...]]:
            return [("db_a",), ("db_b",)]

        def __enter__(self) -> _ListCursor:
            return self

        def __exit__(self, exc_type, exc, tb) -> None:
            return None

    class _ListConnection:
        autocommit = True

        def cursor(self) -> _ListCursor:
            return _ListCursor()

        def __enter__(self) -> _ListConnection:
            return self

        def __exit__(self, exc_type, exc, tb) -> None:
            return None

    def _connect(database: str) -> _ListConnection:
        connected_databases.append(database)
        return _ListConnection()

    monkeypatch.setattr(source, "_connect", _connect)

    assert source._resolve_databases() == ["db_a", "db_b"]
    assert connected_databases == ["app"]


def test_postgresql_include_all_defaults_maintenance_database_to_postgres(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = PostgreSQLSource(_recipe(optional={"scope": {"include_all_databases": True}}))

    connected_databases: list[str] = []

    class _EmptyCursor:
        def execute(self, _query: str, _params: Any = None) -> None:
            return None

        def fetchall(self) -> list[tuple[Any, ...]]:
            return []

        def __enter__(self) -> _EmptyCursor:
            return self

        def __exit__(self, exc_type, exc, tb) -> None:
            return None

    class _EmptyConnection:
        autocommit = True

        def cursor(self) -> _EmptyCursor:
            return _EmptyCursor()

        def __enter__(self) -> _EmptyConnection:
            return self

        def __exit__(self, exc_type, exc, tb) -> None:
            return None

    def _connect(database: str) -> _EmptyConnection:
        connected_databases.append(database)
        return _EmptyConnection()

    monkeypatch.setattr(source, "_connect", _connect)

    assert source._resolve_databases() == ["postgres"]
    assert connected_databases == ["postgres"]


def test_postgresql_include_all_falls_back_when_postgres_database_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = PostgreSQLSource(
        _recipe(
            masked={"username": "app_user", "password": "secret"},
            optional={"scope": {}},
        )
    )

    attempted: list[str] = []

    class _ListCursor:
        def execute(self, _query: str, _params: Any = None) -> None:
            return None

        def fetchall(self) -> list[tuple[Any, ...]]:
            return [("app_db",), ("analytics",)]

        def __enter__(self) -> _ListCursor:
            return self

        def __exit__(self, exc_type, exc, tb) -> None:
            return None

    class _ListConnection:
        autocommit = True

        def cursor(self) -> _ListCursor:
            return _ListCursor()

    def _connect(database: str) -> _ListConnection:
        attempted.append(database)
        if database == "postgres":
            raise RuntimeError('FATAL: database "postgres" does not exist')
        return _ListConnection()

    monkeypatch.setattr(source, "_connect", _connect)

    assert source._resolve_databases() == ["app_db", "analytics"]
    assert attempted == ["postgres", "app_user"]


def test_postgresql_include_all_respects_exclude_databases(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = PostgreSQLSource(
        _recipe(
            optional={
                "scope": {
                    "include_all_databases": True,
                    "exclude_databases": ["staging"],
                }
            }
        )
    )

    class _ListCursor:
        def execute(self, _query: str, _params: Any = None) -> None:
            return None

        def fetchall(self) -> list[tuple[Any, ...]]:
            return [("app_db",), ("staging",)]

        def __enter__(self) -> _ListCursor:
            return self

        def __exit__(self, exc_type, exc, tb) -> None:
            return None

    class _ListConnection:
        autocommit = True

        def cursor(self) -> _ListCursor:
            return _ListCursor()

    monkeypatch.setattr(source, "_connect", lambda _db: _ListConnection())

    assert source._resolve_databases() == ["app_db"]


@pytest.mark.asyncio
async def test_postgresql_extract_streams_assets_in_batches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = PostgreSQLSource(_recipe())
    tables = [
        TableRef(database="postgres", schema="public", table="users"),
        TableRef(database="postgres", schema="public", table="orders"),
        TableRef(database="postgres", schema="analytics", table="events"),
    ]
    monkeypatch.setattr(source, "_iter_tables", lambda: tables)
    monkeypatch.setattr(
        source,
        "_collect_foreign_key_links",
        lambda _tables: {
            ("postgres", "public", "orders"): {("postgres", "public", "users")},
        },
    )

    original_batch_size = PostgreSQLSource.BATCH_SIZE
    PostgreSQLSource.BATCH_SIZE = 2
    try:
        batches: list[list[Any]] = []
        async for batch in source.extract():
            batches.append(batch)
    finally:
        PostgreSQLSource.BATCH_SIZE = original_batch_size

    assert [len(batch) for batch in batches] == [2, 1]
    assert sum(len(batch) for batch in batches) == len(tables)
    assert batches[0][0].name == "postgres.public.users"
    assert all(asset.asset_type == OutputAssetType.TABLE for batch in batches for asset in batch)
    users_hash = source.generate_hash_id("postgres_#_public_#_users")
    assert users_hash in batches[0][1].links
    assert batches[1][0].name == "postgres.analytics.events"


@pytest.mark.asyncio
async def test_postgresql_fetch_content_uses_cache(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = PostgreSQLSource(_recipe())
    table_ref = TableRef(database="postgres", schema="public", table="users")
    asset = source._table_to_asset(table_ref)
    source._table_lookup[asset.hash] = table_ref

    call_count = 0

    def _sample(_table_ref: TableRef) -> tuple[str, str]:
        nonlocal call_count
        call_count += 1
        return ('{"rows":[]}', "sample rows payload")

    monkeypatch.setattr(source, "_sample_table_rows", _sample)

    first = await source.fetch_content(asset.hash)
    second = await source.fetch_content(asset.hash)

    assert first == second
    assert first is not None
    assert "sample rows payload" in first[1]
    assert call_count == 1


def test_postgresql_format_sample_content_renders_detector_friendly_cell_lines() -> None:
    source = PostgreSQLSource(_recipe())
    table_ref = TableRef(database="postgres", schema="public", table="training_set")

    raw_content, text_content = source._format_sample_content(
        table_ref,
        ["id", "name", "email"],
        [(5, "Patrick Clark", "patrick.clark@example.com")],
    )

    assert "row_1:" in text_content
    assert "  name: Patrick Clark" in text_content
    assert "  email: patrick.clark@example.com" in text_content
    assert "name=Patrick Clark" not in text_content
    assert "email=patrick.clark@example.com" not in text_content
    assert '"name": "Patrick Clark"' in raw_content


def test_postgresql_enrich_finding_location_uses_cached_row_and_column() -> None:
    source = PostgreSQLSource(_recipe())
    table_ref = TableRef(database="postgres", schema="public", table="training_set")
    asset = source._table_to_asset(table_ref)
    source._table_lookup[asset.hash] = table_ref
    source._content_cache[asset.hash] = source._format_sample_content(
        table_ref,
        ["id", "name", "email", "text"],
        [
            (
                5,
                "Patrick Clark",
                "patrick.clark@example.com",
                "Please contact Patrick Clark at patrick.clark@example.com",
            )
        ],
    )
    monkeypatch = pytest.MonkeyPatch()
    monkeypatch.setattr(source, "_get_primary_key_columns", lambda _table_ref: ["id"])

    finding = DetectionResult(
        detector_type=DetectorType.PII,
        finding_type="PERSON",
        category="PII",
        severity=Severity.medium,
        confidence=0.99,
        matched_content="Patrick Clark",
        location=Location(path="line 1"),
    )

    source.enrich_finding_location(finding, asset, "")

    assert finding.location is not None
    assert finding.location.path == "public.training_set, id=5"
    assert finding.location.description == "column name"
    monkeypatch.undo()


def test_postgresql_enrich_finding_location_uses_tabular_metadata_hints() -> None:
    source = PostgreSQLSource(_recipe())
    table_ref = TableRef(database="postgres", schema="public", table="training_set")
    asset = source._table_to_asset(table_ref)
    source._table_lookup[asset.hash] = table_ref
    source._content_cache[asset.hash] = source._format_sample_content(
        table_ref,
        ["id", "email", "text"],
        [
            (
                4,
                "carlacherry@example.org",
                "Patrick Clark can be reached at carlacherry@example.org",
            )
        ],
    )
    monkeypatch = pytest.MonkeyPatch()
    monkeypatch.setattr(source, "_get_primary_key_columns", lambda _table_ref: ["id"])

    finding = DetectionResult(
        detector_type=DetectorType.PII,
        finding_type="EMAIL_ADDRESS",
        category="PII",
        severity=Severity.high,
        confidence=0.99,
        matched_content="carlacherry@example.org",
        location=Location(path="line 1"),
        metadata={
            "tabular_row_index": 1,
            "tabular_column_name": "text",
        },
    )

    source.enrich_finding_location(finding, asset, "")

    assert finding.location is not None
    assert finding.location.path == "public.training_set, id=4"
    assert finding.location.description == "column text"
    monkeypatch.undo()


def test_postgresql_latest_sampling_falls_back_to_random() -> None:
    source = PostgreSQLSource(
        _recipe(
            sampling={
                "strategy": "LATEST",
                "rows_per_page": 50,
                "fallback_to_random": True,
            },
        )
    )
    table_ref = TableRef(database="postgres", schema="public", table="users")

    query, params = source._build_sampling_query(table_ref, ["id", "email"])

    assert "ORDER BY RANDOM()" in query
    assert params == [50]


def test_postgresql_all_strategy_omits_limit() -> None:
    source = PostgreSQLSource(
        _recipe(
            sampling={
                "strategy": "ALL",
            },
        )
    )
    table_ref = TableRef(database="postgres", schema="public", table="users")

    query, params = source._build_sampling_query(table_ref, ["id", "email"])

    assert "LIMIT" not in query
    assert params == []


def test_postgresql_hash_avoids_schema_and_database_collisions() -> None:
    source = PostgreSQLSource(_recipe())
    hash_public = source.generate_hash_id("db1_#_public_#_users")
    hash_analytics = source.generate_hash_id("db1_#_analytics_#_users")
    hash_other_db = source.generate_hash_id("db2_#_public_#_users")

    assert hash_public != hash_analytics
    assert hash_public != hash_other_db
    assert hash_analytics != hash_other_db


@pytest.mark.asyncio
async def test_postgresql_extract_runs_detector_pipeline_when_enabled(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = PostgreSQLSource(_recipe(detectors=[{"type": "SECRETS", "enabled": True}]))
    monkeypatch.setattr(
        source,
        "_iter_tables",
        lambda: [TableRef(database="postgres", schema="public", table="users")],
    )
    monkeypatch.setattr(source, "_collect_foreign_key_links", lambda _tables: {})

    processed_batches: list[int] = []

    class _Pipeline:
        async def process(self, batch: list[Any]) -> list[Any]:
            processed_batches.append(len(batch))
            return batch

        async def process_stream(self, batch: list[Any]) -> AsyncGenerator[Any, None]:
            processed_batches.append(len(batch))
            for item in batch:
                yield item

    monkeypatch.setattr(
        "src.pipeline.detector_pipeline.DetectorPipeline.from_recipe",
        lambda *_args, **_kwargs: _Pipeline(),
    )

    batches: list[list[Any]] = []
    async for batch in source.extract():
        batches.append(batch)

    assert [len(batch) for batch in batches] == [1]
    assert processed_batches == [1]


@pytest.mark.integration
@pytest.mark.asyncio
async def test_postgresql_fetch_content_pages_batches_for_all_strategy(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """With strategy=ALL, fetch_content_pages must paginate via LIMIT/OFFSET batches."""
    from src.sources.postgresql.source import TableRef as PGTableRef

    source = PostgreSQLSource(
        _recipe(
            sampling={
                "strategy": "ALL",
                "rows_per_page": 10,
            }
        )
    )
    table_ref = PGTableRef(database="postgres", schema="public", table="users")
    asset = source._table_to_asset(table_ref)

    all_rows: list[tuple[Any, ...]] = [(i, f"user{i}") for i in range(1, 13)]
    queries_issued: list[tuple[str, list[Any]]] = []

    class _BatchCursor:
        def __init__(self) -> None:
            self.description = [
                ("id", None, None, None, None, None, None),
                ("name", None, None, None, None, None, None),
            ]
            self._rows: list[tuple[Any, ...]] = []

        def execute(self, query: str, params: Any = None) -> None:
            p = list(params) if params else []
            queries_issued.append((query, p))
            batch_size = int(p[0]) if len(p) > 0 else len(all_rows)
            offset = int(p[1]) if len(p) > 1 else 0
            self._rows = all_rows[offset : offset + batch_size]

        def fetchall(self) -> list[tuple[Any, ...]]:
            return list(self._rows)

        def fetchmany(self, size: int) -> list[tuple[Any, ...]]:
            return list(self._rows[:size])

        def __enter__(self) -> _BatchCursor:
            return self

        def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
            return None

    class _BatchConnection:
        def cursor(self) -> _BatchCursor:
            return _BatchCursor()

        def close(self) -> None:
            return None

        def __enter__(self) -> _BatchConnection:
            return self

        def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
            return None

    monkeypatch.setattr(source, "_available_columns", lambda _ref: ["id", "name"])
    monkeypatch.setattr(source, "_connect", lambda _db: _BatchConnection())
    monkeypatch.setattr(source, "_count_table_rows", lambda _ref: None)

    pages = [text async for _raw, text in source.fetch_content_pages(asset.hash)]

    assert len(queries_issued) == 2
    assert all("LIMIT" in q and "OFFSET" in q for q, _ in queries_issued)
    assert len(pages) == 12
    assert "user1" in pages[0]
    assert "user12" in pages[11]


class _CatalogCursor:
    """Answers the catalog queries of table and column discovery like PostgreSQL
    does: information_schema knows nothing of materialized views."""

    def __init__(self) -> None:
        self._rows: list[tuple[Any, ...]] = []

    def execute(self, query: str, params: Any = None) -> None:
        if "information_schema.tables" in query:
            self._rows = [("shop", "orders", "BASE TABLE")]
            if "'VIEW'" in query:
                self._rows.append(("staging", "stg_orders", "VIEW"))
        elif "pg_matviews" in query:
            self._rows = [("marts", "daily_revenue"), ("pg_catalog", "hidden")]
        elif "information_schema.columns" in query:
            row = ("order_id", "text", "NO") if "is_nullable" in query else ("order_id",)
            self._rows = [row] if params and params[1] == "orders" else []
        elif "pg_attribute" in query:
            self._rows = [("order_date", "date", True), ("net_revenue", "numeric", True)]
        else:
            self._rows = []

    def fetchall(self) -> list[tuple[Any, ...]]:
        return list(self._rows)

    def fetchone(self) -> Any:
        return self._rows[0] if self._rows else None

    def __enter__(self) -> _CatalogCursor:
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        return None


class _CatalogConnection(_DummyConnection):
    def cursor(self) -> _CatalogCursor:  # type: ignore[override]
        return _CatalogCursor()


def test_postgresql_discovers_materialized_views_with_their_columns(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # dbt's ``materialized_view`` models are what a data team shares as a table:
    # information_schema lists neither them nor their columns.
    source = PostgreSQLSource(_recipe())
    monkeypatch.setattr(source, "_get_cached_connection", lambda _database: _CatalogConnection())

    tables = source._list_tables_for_database("app")

    assert [(t.schema, t.table, t.object_type) for t in tables] == [
        ("shop", "orders", "TABLE"),
        ("staging", "stg_orders", "VIEW"),
        ("marts", "daily_revenue", "VIEW"),
    ]
    matview = tables[2]
    assert source._available_columns(matview) == ["order_date", "net_revenue"]
    assert source._available_column_types(matview) == {
        "order_date": "date",
        "net_revenue": "numeric",
    }
    assert source._available_columns(tables[0]) == ["order_id"]


def test_postgresql_leaves_materialized_views_out_without_views(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    source = PostgreSQLSource(
        _recipe(optional={"scope": {"database": "app", "include_views": False}})
    )
    monkeypatch.setattr(source, "_get_cached_connection", lambda _database: _CatalogConnection())

    assert all(t.object_type == "TABLE" for t in source._list_tables_for_database("app"))


def test_internal_schemas_are_left_out_whatever_the_scope_says(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # TimescaleDB keeps a table's rows a second time in chunks that no mask or
    # row rule covers; CockroachDB's crdb_internal holds other people's queries.
    class _Cursor(_CatalogCursor):
        def execute(self, query: str, params: Any = None) -> None:
            super().execute(query, params)
            if "information_schema.tables" in query:
                self._rows = [
                    (schema, "t", "BASE TABLE")
                    for schema in ("_timescaledb_internal", "crdb_internal", "pg_temp_3", "shop")
                ]

    class _Connection(_CatalogConnection):
        def cursor(self) -> _CatalogCursor:  # type: ignore[override]
            return _Cursor()

    source = PostgreSQLSource(
        _recipe(
            optional={
                "scope": {
                    "database": "app",
                    "include_views": False,
                    "exclude_schemas": ["other"],
                    "include_schemas": ["shop", "_timescaledb_internal"],
                }
            }
        )
    )
    monkeypatch.setattr(source, "_get_cached_connection", lambda _database: _Connection())
    assert [t.schema for t in source._list_tables_for_database("app")] == ["shop"]


@pytest.mark.parametrize(
    ("version", "expected"),
    [
        ("CockroachDB CCL v25.4.2", ["app_db"]),
        ("PostgreSQL 17.2 on x86_64", ["app_db", "system"]),
    ],
)
def test_a_database_called_system_is_internal_only_to_cockroachdb(
    monkeypatch: pytest.MonkeyPatch, version: str, expected: list[str]
) -> None:
    class _Cursor(_CatalogCursor):
        def fetchall(self) -> list[tuple[Any, ...]]:
            return [("app_db",), ("system",)]

        def fetchone(self) -> tuple[str]:
            return (version,)

    class _Connection(_CatalogConnection):
        autocommit = True

        def cursor(self) -> _CatalogCursor:  # type: ignore[override]
            return _Cursor()

    source = PostgreSQLSource(_recipe(optional={"scope": {"include_all_databases": True}}))
    monkeypatch.setattr(source, "_connect", lambda _db: _Connection())
    assert source._resolve_databases() == expected


@pytest.mark.parametrize(
    ("version", "refused"), [("CockroachDB CCL v25.4.2", True), ("PostgreSQL 17.2", False)]
)
def test_cockroachdb_s_own_database_is_not_scanned_when_asked_for(
    monkeypatch: pytest.MonkeyPatch, version: str, refused: bool
) -> None:
    class _Cursor(_CatalogCursor):
        def fetchone(self) -> tuple[str]:
            return (version,)

    class _Connection(_CatalogConnection):
        def cursor(self) -> _CatalogCursor:  # type: ignore[override]
            return _Cursor()

    source = PostgreSQLSource(_recipe(optional={"scope": {"database": "system"}}))
    monkeypatch.setattr(source, "_get_cached_connection", lambda _db: _Connection())
    if refused:
        with pytest.raises(ValueError, match="never scanned"):
            source._resolve_databases()
    else:
        assert source._resolve_databases() == ["system"]


def test_chunks_in_a_schema_of_the_user_s_are_left_out(monkeypatch: pytest.MonkeyPatch) -> None:
    class _Cursor(_CatalogCursor):
        def execute(self, query: str, params: Any = None) -> None:
            super().execute(query, params)
            if "information_schema.tables" in query:
                self._rows = [
                    ("shop", "readings", "BASE TABLE"),
                    ("shop", "_hyper_1_1_chunk", "BASE TABLE"),
                ]
            elif "pg_extension" in query:
                self._rows = [(1,)]
            elif "timescaledb_information.chunks" in query:
                self._rows = [("shop", "_hyper_1_1_chunk")]

    class _Connection(_CatalogConnection):
        def cursor(self) -> _CatalogCursor:  # type: ignore[override]
            return _Cursor()

    source = PostgreSQLSource(
        _recipe(optional={"scope": {"database": "app", "include_views": False}})
    )
    monkeypatch.setattr(source, "_get_cached_connection", lambda _database: _Connection())
    assert [t.table for t in source._list_tables_for_database("app")] == ["readings"]


def test_no_table_is_listed_when_the_chunks_are_not_known(monkeypatch: pytest.MonkeyPatch) -> None:
    class _Cursor(_CatalogCursor):
        def execute(self, query: str, params: Any = None) -> None:
            super().execute(query, params)
            if "pg_extension" in query:
                self._rows = [(1,)]
            elif "timescaledb_information.chunks" in query:
                raise RuntimeError("permission denied")

    class _Connection(_CatalogConnection):
        def cursor(self) -> _CatalogCursor:  # type: ignore[override]
            return _Cursor()

    source = PostgreSQLSource(_recipe())
    monkeypatch.setattr(source, "_get_cached_connection", lambda _database: _Connection())
    with pytest.raises(RuntimeError, match="permission denied"):
        source._list_tables_for_database("app")


def test_primary_keys_are_known_to_a_login_that_may_only_read(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # information_schema.table_constraints is empty for such a login.
    class _Cursor(_CatalogCursor):
        def execute(self, query: str, params: Any = None) -> None:
            super().execute(query, params)
            if "information_schema.table_constraints" in query:
                self._rows = []
            elif "pg_constraint" in query and "'p'" in query:
                assert params == ("shop", "orders")
                self._rows = [("order_id",)]

    class _Connection(_DummyConnection):
        def cursor(self) -> _Cursor:  # type: ignore[override]
            return _Cursor()

    source = PostgreSQLSource(_recipe())
    monkeypatch.setattr(source, "_get_cached_connection", lambda _database: _Connection())

    orders = source._list_tables_for_database("app")[0]
    assert source._get_primary_key_columns(orders) == ["order_id"]
