"""Delta Sharing source: the protocol answer, the views over shared files, and
the scan, against local Parquet files standing in for pre-signed URLs.

The lab (``development/delta-sharing-lab``) runs the same code against a real
OpenSharing server and real pre-signed S3 URLs.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq
import pytest

from src.sources.delta_sharing import source as ds_source
from src.sources.delta_sharing.client import (
    DeltaSharingClient,
    DeltaSharingError,
    SharedTable,
    TableSnapshot,
    parse_query_response,
)
from src.sources.delta_sharing.source import DeltaSharingSource, duckdb_type, view_sql

SCHEMA = {
    "type": "struct",
    "fields": [
        {"name": "id", "type": "long", "nullable": True, "metadata": {}},
        {"name": "email", "type": "string", "nullable": True, "metadata": {}},
        {"name": "region", "type": "string", "nullable": True, "metadata": {}},
    ],
}


def _write(path: Path, ids: range) -> str:
    table = pa.table(
        {"id": list(ids), "email": [f"person{i}@example.com" for i in ids]}
    )  # partition column not in the file, as Delta writes it
    pq.write_table(table, path)
    return str(path)


def _ndjson(files: list[tuple[str, str, int]], partitioned: bool = True) -> str:
    lines = [
        {"protocol": {"minReaderVersion": 1}},
        {
            "metaData": {
                "id": "t",
                "format": {"provider": "parquet"},
                "schemaString": json.dumps(SCHEMA),
                "partitionColumns": ["region"] if partitioned else [],
            }
        },
    ]
    for url, region, rows in files:
        lines.append(
            {
                "file": {
                    "url": url,
                    "id": url,
                    "partitionValues": {"region": region} if partitioned else {},
                    "size": 100,
                    "stats": json.dumps({"numRecords": rows}),
                    "expirationTimestamp": 4_102_444_800_000,
                }
            }
        )
    return "\n".join(json.dumps(line) for line in lines)


@pytest.fixture
def shared(tmp_path: Path) -> TableSnapshot:
    eu = _write(tmp_path / "eu.parquet", range(1, 9))
    us = _write(tmp_path / "us.parquet", range(9, 13))
    return parse_query_response(_ndjson([(eu, "EU", 8), (us, "US", 4)]), version=3)


def test_parse_query_response(shared: TableSnapshot) -> None:
    assert shared.version == 3
    assert shared.partition_columns == ["region"]
    assert [f["name"] for f in shared.schema_fields] == ["id", "email", "region"]
    assert [f.partition_values for f in shared.files] == [{"region": "EU"}, {"region": "US"}]
    assert shared.num_records == 12


def test_deletion_vectors_are_refused() -> None:
    text = _ndjson([("x", "EU", 1)]).replace(
        '"size": 100', '"size": 100, "deletionVector": {"x": 1}'
    )
    with pytest.raises(DeltaSharingError, match="deletion vectors"):
        parse_query_response(text)


def test_view_adds_partition_values_back(shared: TableSnapshot) -> None:
    rows = (
        duckdb.connect()
        .execute(
            f"SELECT region, count(*), min(id) FROM ({view_sql(shared, 100)}) GROUP BY ALL ORDER BY 1"
        )
        .fetchall()
    )
    assert rows == [("EU", 8, 1), ("US", 4, 9)]


def test_view_keeps_schema_order_and_types(shared: TableSnapshot) -> None:
    described = duckdb.connect().execute(f"DESCRIBE {view_sql(shared, 100)}").fetchall()
    assert [(r[0], r[1]) for r in described] == [
        ("id", "BIGINT"),
        ("email", "VARCHAR"),
        ("region", "VARCHAR"),
    ]


def test_empty_table_has_its_columns() -> None:
    snapshot = parse_query_response(_ndjson([], partitioned=False))
    conn = duckdb.connect()
    assert conn.execute(f"SELECT count(*) FROM ({view_sql(snapshot, 10)})").fetchone() == (0,)
    assert [r[0] for r in conn.execute(f"DESCRIBE {view_sql(snapshot, 10)}").fetchall()] == [
        "id",
        "email",
        "region",
    ]


def test_too_many_files_is_refused(shared: TableSnapshot) -> None:
    with pytest.raises(DeltaSharingError, match="more than the 1"):
        view_sql(shared, 1)


def test_duckdb_types() -> None:
    assert duckdb_type("decimal(10,2)") == "DECIMAL(10,2)"
    assert duckdb_type("timestamp_ntz") == "TIMESTAMP"
    assert duckdb_type({"type": "array", "elementType": "integer"}) == "INTEGER[]"
    assert (
        duckdb_type({"type": "struct", "fields": [{"name": "a", "type": "string"}]})
        == 'STRUCT("a" VARCHAR)'
    )


# ── The client ───────────────────────────────────────────────────────────


class _Response:
    def __init__(self, status: int, body: Any, headers: dict[str, str] | None = None) -> None:
        self.status_code = status
        self._body = body
        self.headers = headers or {}
        self.text = body if isinstance(body, str) else json.dumps(body)

    def json(self) -> Any:
        if isinstance(self._body, str):
            raise ValueError("not json")
        return self._body


class _Session:
    def __init__(self, answers: dict[str, list[_Response]]) -> None:
        self.headers: dict[str, str] = {}
        self.answers = answers
        self.calls: list[tuple[str, str, dict[str, Any]]] = []

    def _answer(self, method: str, url: str, **kwargs: Any) -> _Response:
        self.calls.append((method, url, kwargs))
        key = url.split("/api", 1)[-1]
        return self.answers[key].pop(0)

    def get(self, url: str, **kwargs: Any) -> _Response:
        return self._answer("GET", url, **kwargs)

    def post(self, url: str, **kwargs: Any) -> _Response:
        return self._answer("POST", url, **kwargs)


def test_client_pages_and_sets_timeouts() -> None:
    session = _Session(
        {
            "/shares": [
                _Response(200, {"items": [{"name": "a"}], "nextPageToken": "p2"}),
                _Response(200, {"items": [{"name": "b"}]}),
            ],
        }
    )
    client = DeltaSharingClient("https://x.example.com/api", "tok", timeout=7, session=session)  # type: ignore[arg-type]
    assert client.list_shares() == ["a", "b"]
    assert session.calls[1][2]["params"]["pageToken"] == "p2"
    assert all(call[2]["timeout"] == 7 and call[2]["verify"] is True for call in session.calls)
    assert session.headers["Authorization"] == "Bearer tok"
    assert session.headers["delta-sharing-capabilities"] == "responseformat=parquet"


def test_client_explains_a_refused_token() -> None:
    session = _Session({"/shares": [_Response(403, {"message": "token expired"})]})
    client = DeltaSharingClient("https://x.example.com/api", "tok", session=session)  # type: ignore[arg-type]
    with pytest.raises(DeltaSharingError, match=r"refused the token.*token expired"):
        client.list_shares()


def test_client_query_reads_version_header(tmp_path: Path) -> None:
    text = _ndjson([(str(tmp_path / "x.parquet"), "EU", 1)])
    session = _Session(
        {
            "/shares/s/schemas/sales/tables/orders/query": [
                _Response(200, text, {"Delta-Table-Version": "5"})
            ]
        }
    )
    client = DeltaSharingClient("https://x.example.com/api", "tok", session=session)  # type: ignore[arg-type]
    snapshot = client.query(SharedTable("s", "sales", "orders"))
    assert snapshot.version == 5 and len(snapshot.files) == 1


# ── The scan ─────────────────────────────────────────────────────────────


class _FakeClient:
    def __init__(self, snapshot: TableSnapshot) -> None:
        self.snapshot = snapshot
        self.queries = 0

    def list_shares(self) -> list[str]:
        return ["partner_share", "other_share"]

    def list_all_tables(self, share: str) -> list[SharedTable]:
        return [SharedTable(share, "sales", "customers"), SharedTable(share, "hr", "people")]

    def query(self, table: SharedTable, **_: Any) -> TableSnapshot:
        self.queries += 1
        return self.snapshot


def _source(
    monkeypatch: pytest.MonkeyPatch, snapshot: TableSnapshot, sampling: dict[str, Any], **scope: Any
) -> DeltaSharingSource:
    monkeypatch.setattr(ds_source, "load_extension", lambda _conn, _name: None)
    recipe: dict[str, Any] = {
        "type": "DELTA_SHARING",
        "required": {"endpoint": "https://sharing.example.com/delta-sharing"},
        "masked": {"bearer_token": "tok"},
        "sampling": sampling,
    }
    if scope:
        recipe["optional"] = {"scope": scope}
    source = DeltaSharingSource(recipe, source_id="s", runner_id="r")
    source._client = _FakeClient(snapshot)  # type: ignore[assignment]
    return source


async def test_delta_sharing_fetch_content_pages_batches_for_all_strategy(
    monkeypatch: pytest.MonkeyPatch, shared: TableSnapshot
) -> None:
    """rows_per_page=10 over 12 shared rows: every row, partition values included."""
    source = _source(
        monkeypatch,
        shared,
        {"strategy": "ALL", "rows_per_page": 10},
        include_shares=["partner_share"],
        include_schemas=["sales"],
    )
    assets = [a async for batch in source.extract_raw() for a in batch]
    assert [a.name for a in assets] == ["partner_share.sales.customers"]
    table = assets[0]
    assert table.metadata["table_format"] == "delta"
    assert table.metadata["share"] == "partner_share"
    assert table.metadata["row_count"] == 12
    assert table.metadata["num_files"] == 2
    assert table.metadata["partition_columns"] == ["region"]
    assert [c["name"] for c in table.metadata["columns"]] == ["id", "email", "region"]
    assert table.urn == "delta_sharing://sharing.example.com/partner_share/sales/customers"
    pages = [text async for _raw, text in source.fetch_content_pages(table.hash)]
    text = "\n".join(pages)
    assert text.count("row_") == 12
    assert "person12@example.com" in text and "US" in text
    assert source._client.queries == 1  # type: ignore[union-attr]
    source.cleanup()


def test_test_connection_counts_shares_and_tables(
    monkeypatch: pytest.MonkeyPatch, shared: TableSnapshot
) -> None:
    source = _source(monkeypatch, shared, {"strategy": "LATEST"})
    result = source.test_connection()
    assert result["status"] == "SUCCESS"
    assert "2 share(s), 4 table(s)" in result["message"]


def test_expired_view_is_rebuilt(monkeypatch: pytest.MonkeyPatch, shared: TableSnapshot) -> None:
    source = _source(monkeypatch, shared, {"strategy": "LATEST"})
    conn = source._duck_connection()
    source.view_for(conn, "catalog", "partner_share", "sales", "customers")
    source.view_for(conn, "catalog", "partner_share", "sales", "customers")
    assert source._client.queries == 1  # type: ignore[union-attr]
    source._views[("catalog", "partner_share", "sales", "customers")] = 0.0
    fqn = source.view_for(conn, "catalog", "partner_share", "sales", "customers")
    assert source._client.queries == 2  # type: ignore[union-attr]
    assert conn.execute(f"SELECT count(*) FROM {fqn}").fetchone() == (12,)


def test_query_binding_reads_the_view(
    monkeypatch: pytest.MonkeyPatch, shared: TableSnapshot
) -> None:
    from src.query.connectors import binding_class
    from src.query.connectors.base import TableLocation

    source = _source(monkeypatch, shared, {"strategy": "LATEST"})

    class _Ctx:
        hidden = "src_1"
        alias = "partner"

        def section(self, name: str) -> dict[str, Any]:
            return source.recipe.get(name) or {}

        def instance(self) -> DeltaSharingSource:
            return source

    binding = binding_class("DELTA_SHARING")(_Ctx())  # type: ignore[arg-type]
    monkeypatch.setattr(binding, "load", lambda _conn, _name: None)
    conn = duckdb.connect()
    relation = binding.relation(
        conn,
        TableLocation(kind="catalog", database="partner_share", schema="sales", table="customers"),
    )
    assert relation == '"src_1"."partner_share.sales"."customers"'
    assert conn.execute(f"SELECT count(*) FROM {relation} WHERE region = 'EU'").fetchone() == (8,)
    assert len(binding.remote_prefixes()) == 1  # both local files share one directory


def test_binding_allows_only_the_signed_files_directories() -> None:
    from src.query.connectors.delta_sharing import url_directory

    url = (
        "http://172.18.10.10:9000/bucket/sales/orders/region%3DEU/part-0.parquet?X-Amz-Signature=x"
    )
    assert url_directory(url) == "http://172.18.10.10:9000/bucket/sales/orders/region%3DEU/"
