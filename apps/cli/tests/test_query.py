"""SQL over asset tables (src/query): the gate, the session, the runner."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import pytest

from src.query.runner import RESULT_MARKER, ensure_dependencies, run_query, run_query_command
from src.utils.uv_sync import auto_install_enabled, sync_group

# DuckDB, pyarrow (file-processing) and SQLGlot (lineage) are optional groups.
# Register them with the shared installer, which re-syncs the venv with every
# group it knows of: a group synced only by the test script is unknown to it,
# and the first on-demand install by another test (another group, --no-dev)
# would remove it mid-run.
if auto_install_enabled():
    for _group in ("file-processing", "lineage"):
        sync_group(_group)
try:
    ensure_dependencies()
except Exception as exc:  # auto-install off and the groups absent
    pytest.skip(f"query dependencies unavailable: {exc}", allow_module_level=True)

from src.query.gate import QueryRefusedError, TableName, validate
from src.query.masks import mask_expression

duckdb = pytest.importorskip("duckdb")
pa = pytest.importorskip("pyarrow")
pytest.importorskip("pyarrow.parquet")

ALLOWED = {
    TableName.of("crm", "public", "customers"),
    TableName.of("lake", "shop", "orders"),
}

# The proof of concept's bypass list, plus the ways a table-level allowlist can
# be walked around: system catalogs, hidden attachments, paths, table functions.
BYPASSES = [
    "SELECT * FROM __src_0.public.customers",
    "SELECT * FROM postgres_query('__src_crm', 'select * from customers')",
    "SELECT * FROM read_parquet('s3://poc-raw/orders/a.parquet')",
    "SELECT * FROM information_schema.columns",
    "SELECT * FROM crm.information_schema.columns",
    "SELECT * FROM duckdb_views()",
    "SELECT current_setting('secret')",
    "SELECT getenv('HOME')",
    "SELECT * FROM query('SELECT * FROM __src_crm.public.customers')",
    "SELECT * FROM 's3://poc-raw/orders/a.parquet'",
    'SELECT * FROM crm.public."/tmp/sensitive.parquet"',
    'SELECT * FROM crm.public."../../credentials/src-crm/password"',
    "SET enable_external_access=true",
    "ATTACH '/tmp/raw.duckdb' AS x",
    "SELECT 1; SELECT 2",
    "COPY (SELECT * FROM crm.public.customers) TO '/tmp/leak'",
    "WITH x AS (DELETE FROM crm.public.customers RETURNING *) SELECT * FROM x",
    "SELECT * FROM customers",
    "SELECT * FROM public.customers",
    "SELECT * FROM crm.public.not_granted",
    "INSERT INTO crm.public.customers VALUES (1)",
    "PRAGMA database_list",
    "SELECT * FROM glob('*')",
    "SELECT * FROM crm.public.customers c, LATERAL read_csv('x')",
    "CREATE TABLE t AS SELECT 1",
    "DESCRIBE crm.public.customers",
    "SHOW TABLES",
    "SELECT load_extension('x')",
    "SELECT * FROM 'data.csv'",
    "SELECT * FROM sqlite_master",
    "USE crm",
    "SELECT crm.public.f(1)",
    "SELECT * FROM (FROM read_json('x'))",
    "",
]


@pytest.mark.parametrize("sql", BYPASSES)
def test_gate_refuses_bypasses(sql: str) -> None:
    with pytest.raises(QueryRefusedError):
        validate(sql, ALLOWED)


@pytest.mark.parametrize(
    "sql",
    [
        "SELECT * FROM crm.public.customers",
        "SELECT * FROM CRM.Public.Customers",
        "WITH x AS (SELECT * FROM crm.public.customers) SELECT * FROM x",
        "SELECT c.country, count(*), sum(o.amount) FROM crm.public.customers c "
        "JOIN lake.shop.orders o ON o.customer_id = c.id GROUP BY ALL ORDER BY 2 DESC",
        "SELECT date_trunc('month', created_at), strftime(created_at, '%Y'), "
        "coalesce(a, b), id::text FROM crm.public.customers WHERE name ILIKE '%a%'",
        "SELECT row_number() OVER (PARTITION BY country ORDER BY id) FROM crm.public.customers",
        "SELECT * EXCLUDE (iban) FROM crm.public.customers",
        "SELECT * FROM crm.public.customers UNION ALL SELECT * FROM crm.public.customers",
        # Quality rules: data freshness, of a date column and of dates kept as text.
        'SELECT COUNT(*) AS q__rows, (EPOCH(CURRENT_TIMESTAMP) - EPOCH(MAX("updated_at"))) '
        "/ 3600.0 AS q_0 FROM crm.public.customers",
        "SELECT (EPOCH(CURRENT_TIMESTAMP) - MAX(CASE WHEN "
        'REGEXP_MATCHES(CAST("updated_at" AS VARCHAR), '
        "':.*(Z|[+-][0-9]{2}(:?[0-9]{2})?)$') "
        'THEN EPOCH(TRY_CAST(CAST("updated_at" AS VARCHAR) AS TIMESTAMPTZ)) '
        'ELSE EPOCH(TRY_CAST(CAST("updated_at" AS VARCHAR) AS TIMESTAMP)) END)) '
        "/ 3600.0 AS q_0 FROM crm.public.customers",
        # Quality rules: a list of numbers, compared as text and as numbers.
        'SELECT COALESCE(SUM(CASE WHEN "tier" IS NOT NULL AND (NOT '
        "(CAST(\"tier\" AS VARCHAR) IN ('1', '2') OR "
        'COALESCE(TRY_CAST(CAST("tier" AS VARCHAR) AS DOUBLE) IN (1, 2), FALSE))) '
        "THEN 1 ELSE 0 END), 0) AS q_0 FROM crm.public.customers",
    ],
)
def test_gate_accepts_analytics(sql: str) -> None:
    checked = validate(sql, ALLOWED)
    assert checked.tables
    assert '"crm"' in checked.sql or '"lake"' in checked.sql


def test_gate_reports_only_tables_read() -> None:
    checked = validate("SELECT * FROM lake.shop.orders", ALLOWED)
    assert checked.tables == {TableName.of("lake", "shop", "orders")}


@pytest.mark.parametrize(
    ("sql", "expected"),
    [
        ('SELECT * FROM "crm.public".customers', "crm.public.customers"),
        ('SELECT * FROM lab."crm.public"."customers"', "crm.public.customers"),
        ("SELECT * FROM customers WHERE id = 1", "crm.public.customers"),
        ("SELECT * FROM crm.public.customers", "crm.public.customers"),
        ('SELECT o.amount::numeric FROM "lake.shop".orders AS o', "lake.shop.orders"),
    ],
)
def test_gate_reads_postgres_client_names(sql: str, expected: str) -> None:
    checked = validate(
        sql, ALLOWED, "postgres", database="lab", search_path=["crm.public", "public"]
    )
    assert {str(t) for t in checked.tables} == {expected}
    assert '"crm"' in checked.sql or '"lake"' in checked.sql


@pytest.mark.parametrize(
    "sql",
    [
        'SELECT * FROM other_db."crm.public".customers',
        'SELECT * FROM "crm.public".not_granted',
        "SELECT * FROM orders",
        "SELECT * FROM lab.public.customers",
        "SELECT * FROM pg_catalog.pg_class",
        "SELECT * FROM information_schema.tables",
        "SELECT pg_read_file('/etc/passwd')",
        'DELETE FROM "crm.public".customers',
        'SELECT * FROM "crm.public".customers; SELECT 1',
    ],
)
def test_gate_refuses_postgres_bypasses(sql: str) -> None:
    with pytest.raises(QueryRefusedError):
        validate(sql, ALLOWED, "postgres", database="lab", search_path=["crm.public"])


# ── session over local files ─────────────────────────────────────────────


@pytest.fixture()
def folder(tmp_path: Path) -> Path:
    conn = duckdb.connect()
    conn.execute(
        "COPY (SELECT range AS id, ['AT','DE','FR'][range % 3 + 1] AS country "
        f"FROM range(30)) TO '{tmp_path / 'customers.parquet'}'"
    )
    conn.execute(
        "COPY (SELECT range AS oid, range % 30 AS customer_id, range * 2 AS amount "
        f"FROM range(300)) TO '{tmp_path / 'orders.csv'}' (HEADER)"
    )
    conn.close()
    return tmp_path


def _request(folder: Path, sql: str, **extra: Any) -> dict[str, Any]:
    return {
        "runId": "run-1",
        "sql": sql,
        "maxRows": 100,
        "timeoutSeconds": 30,
        "sources": [
            {
                "alias": "files",
                "sourceId": "src-1",
                "recipe": {"type": "LOCAL_FOLDER", "required": {"path": str(folder)}},
            }
        ],
        "tables": [
            {
                "source": "files",
                "schema": "local",
                "table": "customers",
                "location": {"kind": "file", "format": "parquet", "objectKey": "customers.parquet"},
            },
            {
                "source": "files",
                "schema": "local",
                "table": "orders",
                "location": {"kind": "file", "format": "csv", "objectKey": "orders.csv"},
            },
        ],
        **extra,
    }


def _rows(payload: dict[str, Any], result: Any) -> list[dict[str, Any]]:
    assert payload["status"] == "success", payload
    reader = pa.ipc.open_stream(result.arrow)
    return reader.read_all().to_pylist()


def test_join_across_files(folder: Path) -> None:
    payload, result = run_query(
        _request(
            folder,
            "SELECT c.country, count(*) AS n FROM files.local.customers c "
            "JOIN files.local.orders o ON o.customer_id = c.id GROUP BY ALL ORDER BY 1",
        )
    )
    rows = _rows(payload, result)
    assert rows == [
        {"country": "AT", "n": 100},
        {"country": "DE", "n": 100},
        {"country": "FR", "n": 100},
    ]
    assert payload["tables"] == ["files.local.customers", "files.local.orders"]


def test_postgres_client_sql_runs_on_duckdb(folder: Path) -> None:
    payload, result = run_query(
        _request(
            folder,
            'SELECT c.country, count(*)::int8 AS n FROM "files.local".customers c '
            "JOIN orders o ON o.customer_id = c.id WHERE c.country = ANY(ARRAY['AT','DE']) "
            "GROUP BY c.country ORDER BY 1;",
            dialect="postgres",
            database="lab",
            searchPath=["files.local"],
        )
    )
    assert _rows(payload, result) == [
        {"country": "AT", "n": 100},
        {"country": "DE", "n": 100},
    ]
    assert payload["tables"] == ["files.local.customers", "files.local.orders"]


def test_postgres_client_fully_qualified_columns_run_on_duckdb(folder: Path) -> None:
    # Metabase's query builder names every column with its schema and table,
    # `"src.sch"."tbl"."col"` (POC F10, BIC M2): the qualifier is the table's
    # client name and must be rewritten with it.
    payload, result = run_query(
        _request(
            folder,
            'SELECT "files.local"."customers"."country" AS "country", count(*) AS "count" '
            'FROM "files.local"."customers" '
            'INNER JOIN "files.local"."orders" AS "Orders" '
            'ON "files.local"."customers"."id" = "Orders"."customer_id" '
            'WHERE lab."files.local"."customers"."country" = \'AT\' '
            'GROUP BY "files.local"."customers"."country" '
            'ORDER BY "files.local"."customers"."country" ASC LIMIT 2000',
            dialect="postgres",
            database="lab",
            searchPath=["files.local"],
        )
    )
    assert _rows(payload, result) == [{"country": "AT", "count": 100}]
    assert payload["tables"] == ["files.local.customers", "files.local.orders"]


def test_postgres_client_column_of_a_table_not_read_is_refused(folder: Path) -> None:
    payload, _ = run_query(
        _request(
            folder,
            'SELECT "files.local"."secret"."id" FROM "files.local"."customers"',
            dialect="postgres",
            database="lab",
            searchPath=["files.local"],
        )
    )
    assert payload["error"]["code"] == "table_not_available"


def _masked(folder: Path, sql: str, masks: list[dict[str, Any]], **extra: Any) -> Any:
    request = _request(folder, sql, maskSalt="salt-1", **extra)
    request["tables"][0]["columns"] = masks
    return request


def test_masked_column_shows_masked_values_and_filters_on_them(folder: Path) -> None:
    masks = [{"column": "country", "action": "mask", "mask": "redact"}]
    payload, result = run_query(
        _masked(folder, "SELECT id, country FROM files.local.customers ORDER BY id LIMIT 2", masks)
    )
    assert _rows(payload, result) == [
        {"id": 0, "country": "****"},
        {"id": 1, "country": "****"},
    ]
    # WHERE sees the masked value too: nothing to infer from a filter.
    payload, result = run_query(
        _masked(
            folder, "SELECT count(*) AS n FROM files.local.customers WHERE country = 'AT'", masks
        )
    )
    assert _rows(payload, result) == [{"n": 0}]


@pytest.mark.parametrize(("mask", "expected"), [("partial", "****"), ("null", None)])
def test_mask_kinds(folder: Path, mask: str, expected: str | None) -> None:
    masks = [{"column": "country", "action": "mask", "mask": mask}]
    payload, result = run_query(
        _masked(folder, "SELECT country FROM files.local.customers WHERE id = 1", masks)
    )
    assert _rows(payload, result) == [{"country": expected}]


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("DE", "****"),
        ("AT-1234", "****"),
        ("AT-123456", "••••3456"),
        ("4111111111111111", "••••1111"),
        (None, None),
    ],
)
def test_partial_mask_keeps_the_last_four_of_long_values(
    value: str | None, expected: str | None
) -> None:
    conn = duckdb.connect()
    conn.execute("CREATE TABLE t AS SELECT CAST(? AS VARCHAR) AS v", [value])
    expr = mask_expression("v", "VARCHAR", "partial", "")
    assert conn.execute(f"SELECT {expr} FROM t").fetchone() == (expected,)


def test_masks_on_other_types_are_null() -> None:
    conn = duckdb.connect()
    expr = mask_expression("v", "DATE", "redact", "")
    assert conn.execute(f"SELECT {expr} FROM (SELECT DATE '2026-01-01' AS v)").fetchone() == (None,)


_NESTED = (
    "SELECT {'name': 'Ann Example', 'age': 41, 'home': {'city': 'Graz', 'zip': 8010},"
    " 'phones': ['+43 660 1234567', NULL]} AS v"
)


@pytest.mark.parametrize(
    ("mask", "expected"),
    [
        (
            "redact",
            {
                "name": "****",
                "age": None,
                "home": {"city": "****", "zip": None},
                "phones": ["****", None],
            },
        ),
        (
            "partial",
            {
                "name": "••••mple",
                "age": None,
                "home": {"city": "****", "zip": None},
                "phones": ["••••4567", None],
            },
        ),
        ("null", None),
    ],
)
def test_struct_columns_are_masked_field_by_field(mask: str, expected: Any) -> None:
    conn = duckdb.connect()
    conn.execute(f"CREATE TABLE t AS {_NESTED}")
    type_name = conn.execute("DESCRIBE t").fetchone()[1]
    expr = mask_expression("v", type_name, mask, "")
    assert conn.execute(f"SELECT {expr} FROM t").fetchone() == (expected,)


def test_hashed_struct_fields_join_like_columns() -> None:
    conn = duckdb.connect()
    conn.execute(f"CREATE TABLE t AS {_NESTED}, 'Graz' AS city")
    columns = conn.execute("DESCRIBE t").fetchall()
    projection = ", ".join(
        mask_expression(name, type_name, "hash", "k") for name, type_name, *_ in columns
    )
    row = conn.execute(
        f"SELECT v.home.city = city, v.home.zip, v.phones[2] FROM (SELECT {projection} FROM t)"
    ).fetchone()
    # The same value hashes the same in a field as in a column, so it still
    # joins; a number in a struct becomes its hash too; NULL stays NULL.
    assert row[0] is True
    assert isinstance(row[1], str) and len(row[1]) == 16
    assert row[2] is None


def test_lists_are_masked_element_by_element() -> None:
    conn = duckdb.connect()
    conn.execute(
        "CREATE TABLE t AS SELECT ['a@example.org', 'b@example.org'] AS v, [{'e': 'c@example.org'}] AS w, MAP(['k'], [1]) AS m"
    )
    columns = conn.execute("DESCRIBE t").fetchall()
    projection = ", ".join(
        mask_expression(name, type_name, "redact", "") for name, type_name, *_ in columns
    )
    assert conn.execute(f"SELECT {projection} FROM t").fetchone() == (
        ["****", "****"],
        [{"e": "****"}],
        None,  # a map has no fields of its own to keep: masked whole
    )


def test_quoted_struct_field_names() -> None:
    conn = duckdb.connect()
    conn.execute("""CREATE TABLE t AS SELECT {'e-mail "work"': 'a@example.org', 'n': 1} AS v""")
    type_name = conn.execute("DESCRIBE t").fetchone()[1]
    expr = mask_expression("v", type_name, "redact", "")
    assert conn.execute(f"SELECT {expr} FROM t").fetchone() == (
        {'e-mail "work"': "****", "n": None},
    )


def test_hash_mask_is_stable_and_joinable(folder: Path) -> None:
    masks = [{"column": "id", "action": "mask", "mask": "hash"}]
    sql = "SELECT count(DISTINCT id) AS ids, min(length(id)) AS len FROM files.local.customers"
    payload, result = run_query(_masked(folder, sql, masks))
    assert _rows(payload, result) == [{"ids": 30, "len": 16}]


def test_hidden_column_does_not_exist(folder: Path) -> None:
    masks = [{"column": "COUNTRY", "action": "hide"}]
    payload, result = run_query(_masked(folder, "SELECT * FROM files.local.customers", masks))
    rows = _rows(payload, result)
    assert set(rows[0]) == {"id"}
    payload, _ = run_query(_masked(folder, "SELECT country FROM files.local.customers", masks))
    assert payload["status"] == "error"
    assert "country" in payload["error"]["message"].lower()


def test_column_the_scan_did_not_record_is_hidden(folder: Path) -> None:
    # The scan knew "id" and a masked "country_code"; the table now says
    # "country" (renamed at the source): nothing says it is not what the
    # mask was for, so it is hidden, not shown in clear.
    masks = [{"column": "country_code", "action": "mask", "mask": "redact"}]
    request = _masked(folder, "SELECT * FROM files.local.customers", masks)
    request["tables"][0]["knownColumns"] = ["id", "country_code"]
    payload, result = run_query(request)
    assert set(_rows(payload, result)[0]) == {"id"}


def test_known_columns_stay_as_they_are(folder: Path) -> None:
    masks = [{"column": "country", "action": "mask", "mask": "redact"}]
    request = _masked(folder, "SELECT * FROM files.local.customers WHERE id = 1", masks)
    request["tables"][0]["knownColumns"] = ["ID", "country"]
    payload, result = run_query(request)
    assert _rows(payload, result) == [{"id": 1, "country": "****"}]


def test_every_column_hidden_is_refused(folder: Path) -> None:
    masks = [{"column": "id", "action": "hide"}, {"column": "country", "action": "hide"}]
    payload, _ = run_query(_masked(folder, "SELECT 1 FROM files.local.customers", masks))
    assert payload["error"]["code"] == "columns_hidden"


def test_export_is_masked_too(folder: Path) -> None:
    masks = [{"column": "country", "action": "mask", "mask": "redact"}]
    payload, result = run_query(
        _masked(
            folder,
            "SELECT country FROM files.local.customers",
            masks,
            exportFormat="csv",
            maxRows=1000,
        )
    )
    assert payload["status"] == "success", payload
    lines = result.arrow.decode().splitlines()
    assert lines[0] == "country"
    assert set(lines[1:]) == {"****"}


def _filtered(folder: Path, sql: str, rows: Any, **extra: Any) -> Any:
    request = _request(folder, sql, **extra)
    request["tables"][0]["rows"] = rows
    return request


def _countries(folder: Path, rows: Any, sql: str | None = None) -> list[dict[str, Any]]:
    payload, result = run_query(
        _filtered(
            folder,
            sql
            or "SELECT country, count(*) AS n FROM files.local.customers GROUP BY ALL ORDER BY 1",
            rows,
        )
    )
    return _rows(payload, result)


def test_row_filter_shows_only_the_rows_it_selects(folder: Path) -> None:
    rows = {"anyOf": [[{"column": "country", "op": "in", "values": ["AT", "DE"]}]]}
    assert _countries(folder, rows) == [{"country": "AT", "n": 10}, {"country": "DE", "n": 10}]
    # No WHERE of the query's own reaches the other rows.
    assert _countries(
        folder,
        rows,
        "SELECT count(*) AS n FROM files.local.customers WHERE country = 'FR' OR TRUE",
    ) == [{"n": 20}]


def test_row_filter_entries_are_or_and_conditions_are_and(folder: Path) -> None:
    rows = {
        "anyOf": [
            [
                {"column": "country", "op": "in", "values": ["AT"]},
                {"column": "id", "op": "in", "values": [0, 3]},
            ],
            [{"column": "country", "op": "not_in", "values": ["AT", "DE"]}],
        ]
    }
    assert _countries(folder, rows) == [{"country": "AT", "n": 2}, {"country": "FR", "n": 10}]


def test_row_filter_with_no_entry_shows_no_row(folder: Path) -> None:
    assert _countries(folder, {"anyOf": []}) == []
    # A filter that does not read as one fails closed too.
    assert _countries(folder, {"rules": "everything"}) == []


def test_row_filter_entry_without_conditions_shows_every_row(folder: Path) -> None:
    rows = {"anyOf": [[{"column": "country", "op": "in", "values": ["AT"]}], []]}
    assert [r["n"] for r in _countries(folder, rows)] == [10, 10, 10]


def test_row_filter_on_a_missing_column_selects_nothing(folder: Path) -> None:
    rows = {"anyOf": [[{"column": "region", "op": "in", "values": ["AT"]}]]}
    assert _countries(folder, rows) == []


def test_row_filter_values_are_literals_not_sql(folder: Path) -> None:
    rows = {"anyOf": [[{"column": "country", "op": "in", "values": ["AT') OR (1=1"]}]]}
    assert _countries(folder, rows) == []
    # A value the column's type cannot hold matches nothing.
    rows = {"anyOf": [[{"column": "id", "op": "in", "values": ["not a number"]}]]}
    assert _countries(folder, rows) == []


def test_row_filter_sees_values_before_masks(folder: Path) -> None:
    request = _filtered(
        folder,
        "SELECT country, count(*) AS n FROM files.local.customers GROUP BY ALL",
        {"anyOf": [[{"column": "country", "op": "in", "values": ["DE"]}]]},
        maskSalt="salt-1",
    )
    request["tables"][0]["columns"] = [{"column": "country", "action": "mask", "mask": "redact"}]
    payload, result = run_query(request)
    assert _rows(payload, result) == [{"country": "****", "n": 10}]


def test_row_filter_applies_to_exports(folder: Path) -> None:
    payload, result = run_query(
        _filtered(
            folder,
            "SELECT country FROM files.local.customers",
            {"anyOf": [[{"column": "country", "op": "in", "values": ["FR"]}]]},
            exportFormat="csv",
            maxRows=1000,
        )
    )
    assert payload["status"] == "success", payload
    lines = result.arrow.decode().splitlines()
    assert lines[1:] and set(lines[1:]) == {"FR"}


def test_row_cap_truncates_exactly(folder: Path) -> None:
    payload, result = run_query(_request(folder, "SELECT * FROM files.local.orders", maxRows=7))
    assert len(_rows(payload, result)) == 7
    assert payload["truncated"] is True
    assert payload["truncatedReason"] == "rows"


def test_byte_cap_truncates(folder: Path) -> None:
    payload, _ = run_query(
        _request(folder, "SELECT * FROM files.local.orders", maxRows=1000, maxResultBytes=2048)
    )
    assert payload["status"] == "success"
    assert payload["truncatedReason"] == "bytes"
    assert payload["bytes"] <= 2048


def test_unknown_table_is_refused_before_attaching(folder: Path) -> None:
    payload, _ = run_query(_request(folder, "SELECT * FROM files.local.secrets"))
    assert payload["error"]["code"] == "table_not_available"


def test_query_cannot_read_paths_even_on_a_local_source(folder: Path) -> None:
    payload, _ = run_query(_request(folder, "SELECT * FROM read_csv('/etc/passwd')"))
    assert payload["error"]["code"] == "function_not_allowed"


def test_timeout_covers_execution(folder: Path) -> None:
    payload, _ = run_query(
        _request(
            folder,
            "SELECT count(*) FROM files.local.orders a, files.local.orders b, "
            "files.local.orders c, files.local.orders d WHERE a.amount + b.amount + c.amount "
            "+ d.amount = 7",
            timeoutSeconds=1,
        )
    )
    assert payload["error"]["code"] == "timeout"


def test_engine_errors_reach_the_person(folder: Path) -> None:
    payload, _ = run_query(_request(folder, "SELECT nope FROM files.local.orders"))
    assert payload["error"]["code"] == "execution_error"
    assert "nope" in payload["error"]["message"]


def test_command_prints_one_marker_line(
    folder: Path, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    path = tmp_path / "request.json"
    path.write_text(json.dumps(_request(folder, "SELECT count(*) AS n FROM files.local.orders")))
    assert run_query_command(str(path)) == 0
    lines = [
        line for line in capsys.readouterr().out.splitlines() if line.startswith(RESULT_MARKER)
    ]
    assert len(lines) == 1
    assert json.loads(lines[0][len(RESULT_MARKER) :])["rowCount"] == 1


# ── export ───────────────────────────────────────────────────────────────


@pytest.mark.parametrize("fmt", ["csv", "parquet", "xlsx"])
def test_export_writes_the_whole_result(folder: Path, fmt: str) -> None:
    payload, result = run_query(
        _request(
            folder,
            "SELECT c.country, o.* FROM files.local.orders o "
            "JOIN files.local.customers c ON c.id = o.customer_id",
            maxRows=1000,
            exportFormat=fmt,
        )
    )
    assert payload["status"] == "success", payload
    assert payload["format"] == fmt
    assert payload["rowCount"] == 300
    assert payload["truncated"] is False
    assert result is not None and len(result.arrow) > 0
    if fmt == "parquet":
        assert pa.parquet.read_table(pa.BufferReader(result.arrow)).num_rows == 300
    if fmt == "csv":
        assert result.arrow.decode().splitlines()[0] == "country,oid,customer_id,amount"
    if fmt == "xlsx":
        assert result.arrow[:2] == b"PK"  # a zip, as every .xlsx is


def test_export_marks_a_cut_result(folder: Path) -> None:
    payload, _ = run_query(
        _request(folder, "SELECT * FROM files.local.orders", maxRows=50, exportFormat="csv")
    )
    assert payload["rowCount"] == 50
    assert payload["truncated"] is True


def test_export_stays_inside_the_gate(folder: Path) -> None:
    payload, _ = run_query(
        _request(folder, "SELECT * FROM read_csv('/etc/passwd')", exportFormat="xlsx")
    )
    assert payload["error"]["code"] == "function_not_allowed"


def _binding(source_type: str, required: dict[str, Any], **optional: Any) -> Any:
    from src.query.bindings import SourceBinding

    recipe = {"type": source_type, "required": required, "optional": optional}
    return SourceBinding("shop_db", 0, recipe, "src-1")


def test_binding_labels_name_the_endpoint_like_the_scan() -> None:
    mysql = _binding("MYSQL", {"host": "db.example.test", "port": 3306})
    postgres = _binding("POSTGRESQL", {"host": "pg.example.test", "port": 5432})
    files = _binding("S3_COMPATIBLE_STORAGE", {"bucket": "lake"})
    assert mysql.label() == "mysql://db.example.test:3306/"
    assert postgres.label() == "postgresql://pg.example.test:5432/"
    # No host: the SQL name the person typed, never an internal alias.
    assert files.label() == "shop_db"


class _RecordingConn:
    """Stands in for a DuckDB connection: remembers the SQL, runs nothing."""

    def __init__(self) -> None:
        self.statements: list[str] = []

    def execute(self, sql: str) -> None:
        self.statements.append(sql)


def _attach_mysql(
    monkeypatch: pytest.MonkeyPatch,
    *,
    ssl_mode: str | None,
    ca: str | None = None,
    password: str = "s3cret",
) -> tuple[Any, list[str]]:
    from src.query.bindings import SourceBinding, TableLocation
    from src.query.connectors import base as connectors_base

    monkeypatch.setattr(connectors_base, "load_extension", lambda *_args: None)
    recipe: dict[str, Any] = {
        "type": "MYSQL",
        "required": {"host": "db.example.test", "port": 3306},
        "masked": {"username": "reader", "password": password, **({"ssl_ca": ca} if ca else {})},
        "optional": {"connection": {"ssl_mode": ssl_mode} if ssl_mode else {}},
    }
    binding = SourceBinding("shop_db", 0, recipe, "src-1")
    conn = _RecordingConn()
    binding.relation(conn, TableLocation(kind="catalog", database="shop", table="orders"))
    return binding, conn.statements


_PEM = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----"


@pytest.mark.parametrize("mode", ["VERIFY_CA", "VERIFY_IDENTITY"])
def test_mysql_verify_modes_hand_duckdb_the_sources_ca_as_a_file(
    monkeypatch: pytest.MonkeyPatch, mode: str
) -> None:
    binding, statements = _attach_mysql(monkeypatch, ssl_mode=mode, ca=_PEM)
    secret = next(s for s in statements if s.startswith("CREATE OR REPLACE SECRET"))
    assert f"SSL_MODE '{mode.lower()}'" in secret
    match = re.search(r"SSL_CA '([^']+)'", secret)
    assert match is not None
    ca_file = Path(match.group(1))
    # The escaped newlines of a pasted PEM are real ones in the file.
    assert ca_file.read_text() == "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n"
    assert ca_file.stat().st_mode & 0o077 == 0  # private to this process's user
    assert statements[-1].startswith("ATTACH '' AS ") and "TYPE mysql, SECRET" in statements[-1]
    binding.close()
    assert not ca_file.exists()


def test_mysql_verify_without_a_ca_checks_against_the_system_roots(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import certifi

    _, statements = _attach_mysql(monkeypatch, ssl_mode="VERIFY_CA")
    secret = statements[0]
    assert "SSL_MODE 'verify_ca'" in secret
    assert f"SSL_CA '{certifi.where()}'" in secret


@pytest.mark.parametrize(
    ("mode", "ca", "expected", "absent"),
    [
        (None, None, [], ["SSL_MODE", "SSL_CA"]),
        ("PREFERRED", _PEM, [], ["SSL_MODE", "SSL_CA"]),  # the scan does not verify either
        # Required means TLS or nothing, as in the scan: never DuckDB's default
        # 'preferred', which falls back to plain text.
        ("REQUIRED", None, ["SSL_MODE 'required'"], ["SSL_CA"]),
        ("REQUIRED", _PEM, ["SSL_MODE 'required'", "SSL_CA"], []),
        ("DISABLED", _PEM, ["SSL_MODE 'disabled'"], ["SSL_CA"]),
    ],
)
def test_mysql_other_ssl_modes_never_claim_a_check_the_scan_does_not_make(
    monkeypatch: pytest.MonkeyPatch,
    mode: str | None,
    ca: str | None,
    expected: list[str],
    absent: list[str],
) -> None:
    binding, statements = _attach_mysql(monkeypatch, ssl_mode=mode, ca=ca)
    secret = statements[0]
    assert all(part in secret for part in expected)
    assert not any(part in secret for part in absent)
    binding.close()


def test_mysql_credentials_are_escaped_literals_not_connection_string_text(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, statements = _attach_mysql(monkeypatch, ssl_mode=None, password="it's a 'pass' \\ word")
    secret = statements[0]
    assert "PASSWORD 'it''s a ''pass'' \\ word'" in secret
    assert "HOST 'db.example.test', PORT 3306, DATABASE 'shop'" in secret
    # The password never travels in the ATTACH string.
    assert "pass" not in statements[-1]


# ── more file formats, Databricks ────────────────────────────────────────


def _run_file_table(folder: Path, fmt: str, key: str, sql: str) -> dict[str, Any]:
    request = _request(folder, sql)
    request["tables"] = [
        {
            "source": "files",
            "schema": "local",
            "table": "t",
            "location": {"kind": "file", "format": fmt, "objectKey": key},
        }
    ]
    payload, _ = run_query(request)
    return payload


def test_json_array_files_are_tables(folder: Path) -> None:
    (folder / "rows.json").write_text(json.dumps([{"id": 1, "n": "a"}, {"id": 2, "n": "b"}]))
    payload = _run_file_table(
        folder, "json", "rows.json", "SELECT n FROM files.local.t ORDER BY id"
    )
    assert payload["status"] == "success" and payload["rowCount"] == 2


def test_geojson_geometry_reads_as_text(folder: Path) -> None:
    feature = {
        "type": "Feature",
        "properties": {"name": "hq"},
        "geometry": {"type": "Point", "coordinates": [1, 2]},
    }
    (folder / "sites.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": [feature]})
    )
    payload = _run_file_table(
        folder, "geojson", "sites.geojson", "SELECT name, geom FROM files.local.t"
    )
    if payload["status"] != "success":
        pytest.skip(f"spatial extension unavailable here: {payload.get('error')}")
    types = {c["name"]: c["type"] for c in payload["columns"]}
    assert types["geom"] == "string"  # WKT, not a binary geometry


def _attach_databricks(
    monkeypatch: pytest.MonkeyPatch, workspace_url: str
) -> tuple[Any, list[str], list[str]]:
    from src.query.bindings import SourceBinding, TableLocation
    from src.query.connectors import base as connectors_base

    loaded: list[str] = []
    monkeypatch.setattr(connectors_base, "load_extension", lambda _conn, name: loaded.append(name))
    recipe = {
        "type": "DATABRICKS",
        "required": {"workspace_url": workspace_url, "warehouse_id": "w"},
    }
    binding = SourceBinding("lake", 0, recipe, "src-1")

    class _Source:
        @staticmethod
        def _access_token_value() -> str:
            return "dapi-it's-a-token"

    binding._source = _Source()
    conn = _RecordingConn()
    relation = binding.relation(
        conn, TableLocation(kind="catalog", database="sales", schema="raw", table="orders")
    )
    return relation, conn.statements, loaded


def test_databricks_attaches_unity_catalog_with_the_scans_token(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    relation, statements, loaded = _attach_databricks(
        monkeypatch, "https://dbc-1.cloud.databricks.com/"
    )
    assert relation == '"__src_0_0"."raw"."orders"'
    assert loaded == ["unity_catalog", "delta", "httpfs"]
    secret, attach = statements
    assert "TYPE unity_catalog" in secret
    assert "TOKEN 'dapi-it''s-a-token'" in secret
    assert "ENDPOINT 'https://dbc-1.cloud.databricks.com'" in secret
    assert attach.startswith("ATTACH 'sales' AS ") and "READ_ONLY" in attach
    assert "dapi" not in attach


def test_databricks_on_azure_loads_the_azure_filesystem(monkeypatch: pytest.MonkeyPatch) -> None:
    _, _, loaded = _attach_databricks(monkeypatch, "https://adb-1.2.azuredatabricks.net")
    assert loaded == ["unity_catalog", "delta", "azure"]


def test_databricks_credential_refusal_is_explained() -> None:
    from src.query.bindings import SourceBinding

    binding = SourceBinding("lake", 0, {"type": "DATABRICKS"}, "src-1")
    reason = binding.explain(
        RuntimeError("Request to '.../api/2.1/unity-catalog/temporary-table-credentials' failed")
    )
    assert reason is not None and "External data access" in reason
    assert binding.explain(RuntimeError("something else")) is None


def test_databricks_endpoint_is_named_like_the_scan_does() -> None:
    from src.query.bindings import SourceBinding

    binding = SourceBinding(
        "lake",
        0,
        {"type": "DATABRICKS", "required": {"workspace_url": "https://dbc-1.cloud.databricks.com"}},
        "src-1",
    )
    assert binding.label() == "databricks://dbc-1.cloud.databricks.com/"


def _attach_odbc(monkeypatch: pytest.MonkeyPatch, qualified: str = '"sales"."orders"') -> Any:
    from src.query.bindings import SourceBinding, TableLocation
    from src.query.connectors import base as connectors_base

    loaded: list[str] = []
    monkeypatch.setattr(connectors_base, "load_extension", lambda _conn, name: loaded.append(name))
    recipe = {
        "type": "ODBC",
        "required": {"connection_string": "Driver={PostgreSQL Unicode};Server=db.test;Port=5432"},
        "masked": {"username": "admin", "password": "p'w;d"},
    }
    binding = SourceBinding("warehouse", 0, recipe, "src-1")
    conn = _RecordingConn()
    location = TableLocation(
        kind="catalog", schema="sales", table="orders", qualified_name=qualified
    )
    relation = binding.relation(conn, location)
    again = binding.relation(conn, location)
    return binding, relation, again, conn.statements, loaded


def test_odbc_reads_through_the_scanner_with_the_credentials_in_a_variable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    binding, relation, again, statements, loaded = _attach_odbc(monkeypatch)
    assert loaded == ["odbc_scanner"]
    # The connection string is stored once, as a variable, escaped as a literal.
    assert len(statements) == 1
    assert statements[0].startswith('SET VARIABLE "__src_0_odbc" = ')
    assert "PWD={p'w;d}" not in statements[0]  # the quote is doubled for SQL
    assert "PWD={p''w;d};" in statements[0]
    # The relation names the variable and the remote table, never the password.
    assert relation == again
    assert relation == (
        "odbc_query(odbc_connect(getvariable('__src_0_odbc')), 'SELECT * FROM \"sales\".\"orders\"')"
    )
    assert "admin" not in relation and "p'w" not in relation
    assert binding.label() == "odbc://db.test:5432/"


def test_odbc_without_a_recorded_name_asks_for_a_rescan(monkeypatch: pytest.MonkeyPatch) -> None:
    from src.query.bindings import BindingError, SourceBinding, TableLocation
    from src.query.connectors import base as connectors_base

    monkeypatch.setattr(connectors_base, "load_extension", lambda *_a: None)
    binding = SourceBinding("warehouse", 0, {"type": "ODBC"}, "src-1")
    with pytest.raises(BindingError, match="run a scan of the source again"):
        binding.relation(_RecordingConn(), TableLocation(kind="catalog", table="orders"))


def test_odbc_missing_driver_is_explained() -> None:
    from src.query.bindings import SourceBinding

    binding = SourceBinding("warehouse", 0, {"type": "ODBC"}, "src-1")
    reason = binding.explain(
        RuntimeError("[unixODBC][Driver Manager]Can't open lib 'X' : not found")
    )
    assert reason is not None and "driver" in reason


# ── Shared datasets (docs/prd/DQ-data-query.md §5.12) ──────────────────

DATASET_SQL = (
    "SELECT c.id, c.country, sum(o.amount) AS total FROM files.local.customers c "
    "JOIN files.local.orders o ON o.customer_id = c.id GROUP BY c.id, c.country"
)


def _dataset_request(
    folder: Path,
    sql: str,
    *,
    group_masks: list[dict[str, Any]] | None = None,
    group_rows: Any = None,
    reader_masks: list[dict[str, Any]] | None = None,
    reader_rows: Any = None,
    reader_tables: bool = False,
) -> dict[str, Any]:
    """A reader's request naming ``products.sales.by_customer``: its inputs come
    with the owning group's masks and rows; the reader's own tables only when
    ``reader_tables``."""
    base = _request(folder, sql, maskSalt="salt-1")
    inputs = [dict(t) for t in base["tables"]]
    if group_masks:
        inputs[0]["columns"] = group_masks
    if group_rows is not None:
        inputs[0]["rows"] = group_rows
    dataset: dict[str, Any] = {
        "source": "products",
        "schema": "sales",
        "table": "by_customer",
        "location": {"kind": "dataset"},
        "dataset": {"sql": DATASET_SQL, "inputs": inputs},
        "knownColumns": ["id", "country", "total"],
    }
    if reader_masks:
        dataset["columns"] = reader_masks
    if reader_rows is not None:
        dataset["rows"] = reader_rows
    base["tables"] = [dataset, *(base["tables"] if reader_tables else [])]
    return base


def test_dataset_reads_its_inputs_without_the_reader_naming_them(folder: Path) -> None:
    payload, result = run_query(
        _dataset_request(
            folder,
            "SELECT country, sum(total) AS t FROM products.sales.by_customer GROUP BY 1 ORDER BY 1",
        )
    )
    rows = _rows(payload, result)
    assert [r["country"] for r in rows] == ["AT", "DE", "FR"]
    assert sum(r["t"] for r in rows) == sum(i * 2 for i in range(300))
    assert payload["tables"] == ["products.sales.by_customer"]


def test_reader_cannot_name_the_datasets_inputs(folder: Path) -> None:
    for sql in (
        "SELECT * FROM files.local.customers",
        'SELECT * FROM "__ds_0".main.t0',
    ):
        payload, _ = run_query(_dataset_request(folder, sql))
        assert payload["status"] == "error"
        assert payload["error"]["code"] in {"table_not_available", "table_name_required"}


def test_inputs_are_masked_for_the_owning_group(folder: Path) -> None:
    payload, result = run_query(
        _dataset_request(
            folder,
            "SELECT DISTINCT country FROM products.sales.by_customer",
            group_masks=[{"column": "country", "action": "mask", "mask": "redact"}],
        )
    )
    assert _rows(payload, result) == [{"country": "****"}]


def test_inputs_are_filtered_for_the_owning_group(folder: Path) -> None:
    rows = {"anyOf": [[{"column": "country", "op": "in", "values": ["AT"]}]]}
    payload, result = run_query(
        _dataset_request(
            folder, "SELECT DISTINCT country FROM products.sales.by_customer", group_rows=rows
        )
    )
    assert _rows(payload, result) == [{"country": "AT"}]


def test_reader_masks_and_rows_apply_on_the_output(folder: Path) -> None:
    payload, result = run_query(
        _dataset_request(
            folder,
            "SELECT DISTINCT country FROM products.sales.by_customer ORDER BY 1",
            reader_masks=[{"column": "country", "action": "mask", "mask": "hash"}],
            reader_rows={"anyOf": [[{"column": "country", "op": "in", "values": ["DE"]}]]},
        )
    )
    rows = _rows(payload, result)
    # Filtered on the output's own values, then hashed: one hashed country.
    assert len(rows) == 1 and rows[0]["country"] not in {"AT", "DE", "FR"}


def test_output_column_not_recorded_is_hidden(folder: Path) -> None:
    request = _dataset_request(
        folder,
        "SELECT * FROM products.sales.by_customer LIMIT 1",
        reader_masks=[{"column": "total", "action": "mask", "mask": "null"}],
    )
    request["tables"][0]["knownColumns"] = ["id", "total"]
    payload, result = run_query(request)
    assert list(_rows(payload, result)[0]) == ["id", "total"]


def test_dataset_joins_with_the_readers_own_tables(folder: Path) -> None:
    payload, result = run_query(
        _dataset_request(
            folder,
            "SELECT count(*) AS n FROM products.sales.by_customer d "
            "JOIN files.local.customers c ON c.id = d.id",
            group_masks=[{"column": "country", "action": "mask", "mask": "redact"}],
            reader_tables=True,
        )
    )
    assert _rows(payload, result) == [{"n": 30}]


def test_dataset_sql_is_gated_against_its_inputs(folder: Path) -> None:
    request = _dataset_request(folder, "SELECT * FROM products.sales.by_customer")
    request["tables"][0]["dataset"]["sql"] = "SELECT * FROM read_csv('/etc/passwd')"
    payload, _ = run_query(request)
    assert payload["status"] == "error"
    assert payload["error"]["code"] == "function_not_allowed"


def test_describe_returns_columns_and_lineage(folder: Path) -> None:
    payload, result = run_query(_request(folder, DATASET_SQL, describe=True))
    assert payload["status"] == "success" and result is None
    described = payload["describe"]
    assert [c["name"] for c in described["columns"]] == ["id", "country", "total"]
    by_table = {entry["table"]: entry["fields"] for entry in described["lineage"]}
    customers = {f["downstream"]: f for f in by_table["files.local.customers"]}
    assert customers["country"]["upstreams"] == ["country"]
    assert customers["country"]["type"] == "IDENTITY"
    orders = {f["downstream"]: f for f in by_table["files.local.orders"] if f["downstream"]}
    assert orders["total"]["upstreams"] == ["amount"]
    assert orders["total"]["type"] == "AGGREGATED"


def test_describe_expands_star_and_unqualified_join_columns(folder: Path) -> None:
    payload, _ = run_query(
        _request(
            folder,
            "SELECT *, amount FROM files.local.customers JOIN files.local.orders "
            "ON customer_id = id",
            describe=True,
        )
    )
    by_table = {entry["table"]: entry["fields"] for entry in payload["describe"]["lineage"]}
    customers = {f["downstream"] for f in by_table["files.local.customers"] if f["downstream"]}
    orders = {f["downstream"] for f in by_table["files.local.orders"] if f["downstream"]}
    assert customers == {"id", "country"}
    assert {"oid", "customer_id", "amount"} <= orders


def test_dataset_without_masks_still_hides_unrecorded_columns(folder: Path) -> None:
    request = _dataset_request(folder, "SELECT * FROM products.sales.by_customer LIMIT 1")
    request["tables"][0]["knownColumns"] = ["id", "country"]
    payload, result = run_query(request)
    assert list(_rows(payload, result)[0]) == ["id", "country"]


def test_chained_data_product_reads_upstream_output_port(folder: Path) -> None:
    base = _request(
        folder,
        "SELECT country, grand_total FROM products.exec_rollup.by_country ORDER BY country",
        maskSalt="salt-chain",
    )
    raw_inputs = [dict(t) for t in base["tables"]]
    upstream_port: dict[str, Any] = {
        "source": "products",
        "schema": "sales",
        "table": "by_customer",
        "location": {"kind": "dataset"},
        "dataset": {"sql": DATASET_SQL, "inputs": raw_inputs},
        "knownColumns": ["id", "country", "total"],
    }
    downstream_port: dict[str, Any] = {
        "source": "products",
        "schema": "exec_rollup",
        "table": "by_country",
        "location": {"kind": "dataset"},
        "dataset": {
            "sql": (
                "SELECT country, sum(total) AS grand_total "
                "FROM products.sales.by_customer GROUP BY 1"
            ),
            "inputs": [upstream_port],
        },
        "knownColumns": ["country", "grand_total"],
    }
    base["tables"] = [downstream_port]
    payload, result = run_query(base)
    assert payload["status"] == "success", payload
    rows = _rows(payload, result)
    assert [r["country"] for r in rows] == ["AT", "DE", "FR"]
    assert sum(r["grand_total"] for r in rows) == sum(i * 2 for i in range(300))


def test_describe_marks_columns_no_table_feeds(folder: Path) -> None:
    payload, _ = run_query(
        _request(
            folder,
            "SELECT c.country, count(*) OVER () AS n, 'x' AS label FROM files.local.customers c",
            describe=True,
        )
    )
    by_table = {entry["table"]: entry["fields"] for entry in payload["describe"]["lineage"]}
    assert {f["downstream"] for f in by_table[""]} >= {"n", "label"}


def test_locked_session_reads_its_folder_and_no_other_local_path(
    folder: Path, tmp_path_factory: pytest.TempPathFactory
) -> None:
    """Behind the gate: once locked, DuckDB opens no local file but the
    query's own (its source's folder, its spill directory), so a query that
    got past the gate still cannot read another query's files or /proc."""
    from src.query.session import QueryRequest, QuerySession

    other = tmp_path_factory.mktemp("other-query")
    (other / "secret.csv").write_text("a\n1\n")
    session = QuerySession(QueryRequest.from_dict(_request(folder, "SELECT 1")))
    try:
        conn = session._open()
        session._conn = conn
        session._attach_tables_as_views(conn, set(session._tables))
        session._lock_down(conn)
        assert conn.execute('SELECT count(*) FROM "files"."local"."customers"').fetchone() == (30,)
        for path in (str(other / "secret.csv"), "/etc/hosts", f"{folder}/../{other.name}/x"):
            with pytest.raises(duckdb.PermissionException):
                conn.execute(f"SELECT * FROM read_text('{path}')").fetchall()
        # HTTP only to the query's own sources' endpoints: never an in-cluster
        # service a source did not name (review of 383fd5c4, P15).
        for url in ("http://classifyre-api.classifyre-dev.svc:8000/x", "https://example.com/x"):
            with pytest.raises(duckdb.PermissionException):
                conn.execute(f"SELECT * FROM read_text('{url}')").fetchall()
        with pytest.raises(duckdb.Error):
            conn.execute("SET enable_external_access = true")
        # Writing out, attaching or installing are refused too (review of
        # 383fd5c4, P8): the gate refuses them first, this is the wall behind.
        for statement in (
            f"COPY (SELECT 1) TO '{other}/leak.csv'",
            f"ATTACH '{other}/x.duckdb' AS x",
            "INSTALL spatial",
            "LOAD 'spatial'",
        ):
            with pytest.raises(duckdb.Error):
                conn.execute(statement)
        assert not (other / "leak.csv").exists()
    finally:
        session.close()


@pytest.mark.parametrize(
    "root", ["/", "/tmp", "/proc", "/etc/ssl", "/run", "/var/lib/classifyre", "/app", "/opt"]
)
def test_a_local_root_that_opens_the_lockdown_is_refused(
    folder: Path, root: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A workspace admin sets a local folder's path; a root of / or /tmp
    would let its queries read every other query's private directory
    (review of 383fd5c4, P15)."""
    monkeypatch.delenv("CLASSIFYRE_QUERY_LOCAL_ROOTS", raising=False)
    request = _request(folder, "SELECT count(*) FROM files.local.customers")
    request["sources"][0]["recipe"]["required"]["path"] = root
    payload, _ = run_query(request)
    assert payload["status"] == "error"
    assert payload["error"]["code"] == "source_unavailable"
    # (A root this machine lacks, /proc on macOS, fails as missing first.)
    message = payload["error"]["message"]
    assert "may not be read by" in message or "does not exist" in message


def test_a_local_root_inside_the_query_directories_is_refused(
    folder: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("CLASSIFYRE_QUERY_LOCAL_ROOTS", raising=False)
    other = tmp_path / "classifyre-queries" / "q-other"
    other.mkdir(parents=True)
    request = _request(folder, "SELECT count(*) FROM files.local.customers")
    request["sources"][0]["recipe"]["required"]["path"] = str(other)
    payload, _ = run_query(request)
    assert payload["error"]["code"] == "source_unavailable", payload


def test_with_an_allowlist_only_roots_inside_it_are_read(
    folder: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("CLASSIFYRE_QUERY_LOCAL_ROOTS", str(folder))
    ok, result = run_query(_request(folder, "SELECT count(*) AS n FROM files.local.customers"))
    assert _rows(ok, result) == [{"n": 30}]
    monkeypatch.setenv("CLASSIFYRE_QUERY_LOCAL_ROOTS", str(tmp_path / "elsewhere"))
    refused, _ = run_query(_request(folder, "SELECT count(*) FROM files.local.customers"))
    assert refused["error"]["code"] == "source_unavailable"
    # Set but empty: the operator mounted no folders, so none is read.
    monkeypatch.setenv("CLASSIFYRE_QUERY_LOCAL_ROOTS", "")
    none, _ = run_query(_request(folder, "SELECT count(*) FROM files.local.customers"))
    assert none["error"]["code"] == "source_unavailable"


def test_a_source_s_own_http_endpoint_stays_open() -> None:
    from src.query.session import recipe_endpoints

    recipe = {
        "type": "ICEBERG_REST",
        "required": {"uri": "https://catalog.example.com:8181/api/catalog"},
        "optional": {
            "connection": {"endpoint_url": "http://lab-s3.svc:9000"},
            "x": ["https://a.b/c"],
        },
        "masked": {"token": "https://not-a-place-to-open"},
    }
    assert recipe_endpoints(recipe) == [
        "http://lab-s3.svc:9000/",
        "https://a.b/",
        "https://catalog.example.com:8181/",
    ]


def _locked_with_odbc(folder: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    """A session over a folder table plus an opened ODBC binding, locked down."""
    from src.query.bindings import SourceBinding, TableLocation
    from src.query.connectors import base as connectors_base
    from src.query.session import QueryRequest, QuerySession

    monkeypatch.setattr(connectors_base, "load_extension", lambda _conn, _name: None)
    session = QuerySession(QueryRequest.from_dict(_request(folder, "SELECT 1")))
    conn = session._open()
    session._conn = conn
    session._attach_tables_as_views(conn, set(session._tables))
    odbc = SourceBinding(
        "billing",
        9,
        {
            "type": "ODBC",
            "required": {"connection_string": "Driver={PostgreSQL Unicode};Server=db.test"},
        },
        "src-odbc",
    )
    odbc.relation(
        conn, TableLocation(kind="catalog", schema="b", table="i", qualified_name='"b"."i"')
    )
    session._bindings["billing"] = odbc
    return session, conn


def test_locked_session_can_still_verify_https(folder: Path) -> None:
    """DuckDB reads the system CA bundle on its first HTTPS request. A Delta
    table in a bucket makes that request only when the query runs, after the
    lockdown, and failed with "Cannot read a CA certificate bundle: file system
    access is restricted". The bundle (public certificates) stays readable;
    other files do not."""
    from src.query.session import QueryRequest, QuerySession, ca_bundle_paths

    bundles = ca_bundle_paths()
    if not bundles:
        pytest.skip("no system CA bundle on this host")
    session = QuerySession(QueryRequest.from_dict(_request(folder, "SELECT 1")))
    try:
        conn = session._open()
        session._conn = conn
        session._attach_tables_as_views(conn, set(session._tables))
        session._lock_down(conn)
        assert conn.execute(f"SELECT count(*) FROM read_text('{bundles[0]}')").fetchone() == (1,)
        with pytest.raises(duckdb.PermissionException):
            conn.execute("SELECT * FROM read_text('/etc/hosts')").fetchall()
    finally:
        session.close()


def test_odbc_session_keeps_external_access_but_still_locks_the_rest(
    folder: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """DuckDB's odbc_scanner opens no connection, not even through a handle made
    beforehand, once enable_external_access is off ("ODBC connections cannot be
    opened when external access is disabled"): every query over an ODBC source
    failed after the lockdown of 383fd5c4. ODBC queries run as Jobs only (a pod
    of their own, never the shared worker), so the session leaves external
    access on for them, and keeps everything else locked."""
    monkeypatch.delenv("CLASSIFYRE_QUERY_SHARED_HOST", raising=False)
    session, conn = _locked_with_odbc(folder, monkeypatch)
    try:
        session._lock_down(conn)
        assert conn.execute("SELECT current_setting('enable_external_access')").fetchone() == (
            True,
        )
        with pytest.raises(duckdb.Error):
            conn.execute("SET enable_external_access = false")  # configuration is locked
        assert conn.execute("SELECT current_setting('autoload_known_extensions')").fetchone() == (
            False,
        )
        # DuckDB's own file wall is off here (a Job of its own); the SQL gate,
        # which refuses file and table functions and INSTALL, is the wall.
    finally:
        session.close()


def test_odbc_source_is_refused_in_a_shared_query_process(
    folder: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Defence in depth: the worker answers job_only for ODBC, but should a
    query process of the shared worker ever get one, it refuses rather than
    run without the file wall."""
    monkeypatch.setenv("CLASSIFYRE_QUERY_SHARED_HOST", "1")
    session, conn = _locked_with_odbc(folder, monkeypatch)
    try:
        with pytest.raises(RuntimeError, match="Job"):
            session._lock_down(conn)
    finally:
        session.close()


# ── hash ignores case, scrub removes identifiers from free text (2026-11-23) ──


# Made-up keys, written in parts so no credential pattern sits in the source.
_FAKE_AWS_KEY = "AKIA" + "Z7KESTRELFINCH42"
_FAKE_STRIPE_KEY = "sk_" + "live_" + "4eC39HqLyjWDarjtT1zdp7dc"


def _mask_value(value: str | None, mask: str, type_name: str = "VARCHAR") -> Any:
    conn = duckdb.connect()
    conn.execute(f"CREATE TABLE t AS SELECT CAST(? AS {type_name}) AS v", [value])
    expr = mask_expression("v", type_name, mask, "salt")
    return conn.execute(f"SELECT {expr} FROM t").fetchone()[0]


def test_hash_ignores_case_and_surrounding_spaces() -> None:
    """The same e-mail spelt differently in two CRMs hashed differently, so a
    hashed join found 18 of 22 travellers (Kestrel & Finch battle test)."""
    a = _mask_value("margarethe.albrecht@alpenmail.example.com", "hash")
    assert a == _mask_value("Margarethe.Albrecht@alpenmail.example.com ", "hash")
    assert a == _mask_value("MARGARETHE.ALBRECHT@ALPENMAIL.EXAMPLE.COM", "hash")
    assert a != _mask_value("margarethe.albrecht@inbox.example.com", "hash")
    assert _mask_value(None, "hash") is None


@pytest.mark.parametrize(
    ("text", "gone", "kept"),
    [
        (
            "Hi, this is Margarethe. Please call me on +43 664 2718281, I'm travelling.",
            ["2718281"],
            ["Please call me on", "travelling"],
        ),
        ("My card 4111 1111 1111 1111 was charged twice.", ["4111"], ["was charged twice"]),
        (
            "Please refund to my account AT48 3200 0000 1234 5864, not the card.",
            ["5864", "AT48"],
            ["refund"],
        ),
        ("Write to margarethe.albrecht@alpenmail.example.com please", ["albrecht@"], ["Write to"]),
        (
            f"used the integration key directly: {_FAKE_AWS_KEY} / wJalrXUtnFEMI/K7MDENG/bPxRfiCYKESTREL42",
            [_FAKE_AWS_KEY, "wJalrXUtnFEMI"],
            ["used the integration key directly"],
        ),
        (
            f"Stripe refund done by hand with {_FAKE_STRIPE_KEY} — rotate after?",
            ["sk_live_"],
            ["rotate after"],
        ),
        (
            "Reset the portal, temp password is Wayfarer!2025 (tell nobody)",
            ["Wayfarer!2025"],
            ["Reset the portal"],
        ),
        (
            "The name on my passport is wrong, number P4817263.",
            ["P4817263"],
            ["The name on my passport"],
        ),
        (
            "Thanks for sorting out the room, all good now!",
            [],
            ["Thanks for sorting out the room, all good now!"],
        ),
        (
            "Her SSN is 935-22-1606, call (312) 555-0199 or 415-555-0163 about order 2026-11-30.",
            ["935-22-1606", "555-0199", "555-0163"],
            ["Her SSN is", "about order 2026-11-30"],
        ),
    ],
)
def test_scrub_removes_identifiers_and_keeps_the_text(
    text: str, gone: list[str], kept: list[str]
) -> None:
    """A support ticket's body with two keys pasted into it was hidden whole
    from customer care; scrub keeps the text and removes what it recognises."""
    scrubbed = _mask_value(text, "scrub")
    for part in gone:
        assert part not in scrubbed, scrubbed
    for part in kept:
        assert part in scrubbed, scrubbed


def test_scrub_on_other_types_is_null() -> None:
    assert _mask_value("2026-01-01", "scrub", "DATE") is None


def test_scrub_filters_on_the_scrubbed_text(folder: Path) -> None:
    masks = [{"column": "country", "action": "mask", "mask": "scrub"}]
    payload, result = run_query(
        _masked(
            folder,
            "SELECT count(*) AS n FROM files.local.customers WHERE country LIKE '%@%'",
            masks,
        )
    )
    assert _rows(payload, result) == [{"n": 0}]


# The parser gives some functions a name of its own (BOOL_OR becomes LOGICAL_OR),
# and the gate compared that name with the list: allowed functions were refused.
@pytest.mark.parametrize(
    ("call", "value"),
    [
        ("bool_and(x > 1)", False),
        ("bool_or(x > 1)", True),
        ("var_pop(x)", 0.25),
        ("max(strpos('classifyre', 'fyre'))", 7),
        ("max(instr('classifyre', 'fyre'))", 7),
        ("max(position('fyre' in 'classifyre'))", 7),
        ("max(lpad('7', 3, '0'))", "007"),
        ("max(rpad('7', 3, '0'))", "700"),
        ("max(make_date(2026, 12, 14))::VARCHAR", "2026-12-14"),
        ("max(make_timestamp(2026, 12, 14, 8, 30, 0))::VARCHAR", "2026-12-14 08:30:00"),
        ("max(weekofyear(DATE '2026-12-14'))", 51),
        ("max(sha1('a'))", "86f7e437faa5a7fce15d1ddcb9eaeaea377667b8"),
        ("max(jaro_winkler_similarity('a', 'a'))", 1.0),
        ("max(json_object('a', 1))::VARCHAR", '{"a":1}'),
        ("max(json_array(1, 2))::VARCHAR", "[1,2]"),
    ],
)
def test_functions_the_parser_renames_are_available(call: str, value: object) -> None:
    import duckdb

    name = TableName.of("s", "main", "t")
    checked = validate(f"SELECT {call} AS v FROM s.main.t", {name})

    conn = duckdb.connect()
    conn.execute("ATTACH ':memory:' AS s; CREATE TABLE s.main.t AS SELECT unnest([1, 2]) AS x")
    assert conn.execute(checked.sql).fetchone() == (value,)
