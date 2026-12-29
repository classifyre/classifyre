"""Delta Sharing source: the protocol answer, the views over shared files, and
the scan, against local Parquet files standing in for pre-signed URLs.

The lab (``development/delta-sharing-lab``) runs the same code against a real
OpenSharing server and real pre-signed S3 URLs.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, ClassVar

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
    UrlPolicy,
    parse_query_response,
)
from src.sources.delta_sharing.source import (
    DeltaSharingSource,
    duckdb_type,
    location_urn,
    view_sql,
)

CUSTOMERS = SharedTable("partner_share", "sales", "customers")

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


def _ndjson(
    files: list[tuple[str, str, int]], partitioned: bool = True, location: str | None = None
) -> str:
    meta: dict[str, Any] = {
        "id": "t",
        "format": {"provider": "parquet"},
        "schemaString": json.dumps(SCHEMA),
        "partitionColumns": ["region"] if partitioned else [],
    }
    if location:
        meta["location"] = location
    lines: list[dict[str, Any]] = [{"protocol": {"minReaderVersion": 1}}, {"metaData": meta}]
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
    return parse_query_response(
        _ndjson([(eu, "EU", 8), (us, "US", 4)], location="s3://tarnwick-share/sales/customers/"),
        version=3,
    )


def test_parse_query_response(shared: TableSnapshot) -> None:
    assert shared.version == 3
    assert shared.partition_columns == ["region"]
    assert [f["name"] for f in shared.schema_fields] == ["id", "email", "region"]
    assert [f.partition_values for f in shared.files] == [{"region": "EU"}, {"region": "US"}]
    assert shared.num_records == 12
    assert shared.location == "s3://tarnwick-share/sales/customers/"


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
    assert duckdb_type("decimal(10,2)") == "DECIMAL(10, 2)"
    assert duckdb_type("decimal( 38 , 0 )") == "DECIMAL(38, 0)"
    assert duckdb_type("timestamp_ntz") == "TIMESTAMP"
    assert duckdb_type({"type": "array", "elementType": "integer"}) == "INTEGER[]"
    assert (
        duckdb_type({"type": "struct", "fields": [{"name": "a", "type": "string"}]})
        == 'STRUCT("a" VARCHAR)'
    )


@pytest.mark.parametrize(
    "spark_type",
    [
        "decimal(10,2)) AS x FROM read_text('/etc/passwd') --",
        "decimal(10,2); ATTACH 'x'",
        "decimal(39,2)",
        "decimal(5,6)",
        "decimal",
        "VARCHAR); DROP TABLE t; --",
    ],
)
def test_a_type_the_server_made_up_reads_as_text(spark_type: str) -> None:
    """The type comes from the sharing server and ends up in SQL (CAST … AS)."""
    assert duckdb_type(spark_type) == "VARCHAR"


def test_location_urn_names_the_table_like_its_storage_source() -> None:
    assert location_urn("s3://tarnwick-share/sales/customers/") == (
        "delta://tarnwick-share/sales/customers"
    )
    assert location_urn("s3a://Bucket/Sales/Orders") == "delta://bucket/sales/orders"
    assert location_urn("abfss://lake@acct.dfs.core.windows.net/t/orders") == (
        "delta://acct/lake/t/orders"
    )
    assert location_urn("file:///tmp/x") is None
    assert location_urn(None) is None


# ── Which URLs a sharing server may send the source to ───────────────────


@pytest.mark.parametrize(
    ("url", "policy", "allowed"),
    [
        ("https://93.184.216.34/share", UrlPolicy(), True),
        ("http://93.184.216.34/share", UrlPolicy(), False),
        ("http://93.184.216.34/share", UrlPolicy(allow_http=True), True),
        ("file:///etc/passwd", UrlPolicy(allow_http=True, allow_private_network=True), False),
        ("s3://other-bucket/x.parquet", UrlPolicy(allow_private_network=True), False),
        ("https://user:pw@93.184.216.34/x", UrlPolicy(), False),
        ("https://93.184.216.34/a/../b", UrlPolicy(), False),
        ("https://169.254.169.254/latest/meta-data/", UrlPolicy(), False),
        ("https://10.1.2.3/x", UrlPolicy(), False),
        ("https://[::1]/x", UrlPolicy(), False),
        ("https://[::ffff:127.0.0.1]/x", UrlPolicy(), False),
        ("https://localhost/x", UrlPolicy(), False),
        ("https://10.1.2.3/x", UrlPolicy(allow_private_network=True), True),
    ],
)
def test_url_policy(url: str, policy: UrlPolicy, allowed: bool) -> None:
    if allowed:
        assert policy.check(url, "link") == url
    else:
        with pytest.raises(DeltaSharingError):
            policy.check(url, "link")


def test_a_file_link_outside_the_policy_refuses_the_table() -> None:
    text = _ndjson([("http://169.254.169.254/latest/x.parquet?sig=1", "EU", 1)])
    with pytest.raises(DeltaSharingError, match="private, loopback or link-local"):
        parse_query_response(text, policy=UrlPolicy(allow_http=True))


def test_too_many_files_are_refused_while_reading() -> None:
    lines = _ndjson([(f"https://93.184.216.34/f{i}.parquet", "EU", 1) for i in range(5)])
    with pytest.raises(DeltaSharingError, match="more than 2 files"):
        parse_query_response(lines, max_files=2)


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

    def iter_lines(self, chunk_size: int = 512) -> Any:
        del chunk_size
        return iter(line.encode() for line in self.text.splitlines())

    def __enter__(self) -> _Response:
        return self

    def __exit__(self, *_: Any) -> None:
        return None


class _Session:
    def __init__(self, answers: dict[str, list[_Response]]) -> None:
        self.headers: dict[str, str] = {}
        self.auth: Any = None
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
    client = _client(session, timeout=7)
    assert client.list_shares() == ["a", "b"]
    assert session.calls[1][2]["params"]["pageToken"] == "p2"
    assert all(call[2]["timeout"] == 7 and call[2]["verify"] is True for call in session.calls)
    assert all(call[2]["allow_redirects"] is False for call in session.calls)
    assert session.headers["delta-sharing-capabilities"] == "responseformat=parquet"
    # The token is requests auth, so no .netrc entry can replace it.
    import requests

    prepared = session.auth(requests.Request("GET", "https://x").prepare())
    assert prepared.headers["Authorization"] == "Bearer tok"


def _client(session: _Session, **kwargs: Any) -> DeltaSharingClient:
    return DeltaSharingClient(
        "https://93.184.216.34/api",
        "tok",
        session=session,  # type: ignore[arg-type]
        **kwargs,
    )


def test_the_endpoint_must_be_https() -> None:
    with pytest.raises(DeltaSharingError, match="https"):
        DeltaSharingClient("http://93.184.216.34/api", "tok", session=_Session({}))  # type: ignore[arg-type]


def test_a_redirect_is_not_followed() -> None:
    session = _Session({"/shares": [_Response(302, {}, {"Location": "http://169.254.169.254/"})]})
    with pytest.raises(DeltaSharingError, match="redirect"):
        _client(session).list_shares()


def test_a_page_token_seen_before_stops_the_listing() -> None:
    page = {"items": [{"name": "a"}], "nextPageToken": "same"}
    session = _Session({"/shares": [_Response(200, page) for _ in range(3)]})
    with pytest.raises(DeltaSharingError, match="repeated a page token"):
        _client(session).list_shares()


def test_an_error_never_quotes_the_body() -> None:
    session = _Session({"/shares": [_Response(500, "<html>internal secret dump</html>")]})
    with pytest.raises(DeltaSharingError) as raised:
        _client(session).list_shares()
    assert "secret" not in str(raised.value)


def test_client_explains_a_refused_token() -> None:
    session = _Session({"/shares": [_Response(403, {"message": "token expired"})]})
    with pytest.raises(DeltaSharingError, match=r"refused the token.*token expired"):
        _client(session).list_shares()


def test_client_query_reads_version_header() -> None:
    text = _ndjson([("https://93.184.216.34/b/x.parquet?sig=1", "EU", 1)])
    session = _Session(
        {
            "/shares/s/schemas/sales/tables/orders/query": [
                _Response(200, text, {"Delta-Table-Version": "5"})
            ]
        }
    )
    snapshot = _client(session).query(SharedTable("s", "sales", "orders"))
    assert snapshot.version == 5 and len(snapshot.files) == 1
    assert session.calls[0][2]["stream"] is True


def test_client_query_refuses_a_file_link_to_the_metadata_service() -> None:
    text = _ndjson([("https://169.254.169.254/latest/meta-data/x.parquet", "EU", 1)])
    session = _Session({"/shares/s/schemas/sales/tables/orders/query": [_Response(200, text)]})
    with pytest.raises(DeltaSharingError, match="link-local"):
        _client(session).query(SharedTable("s", "sales", "orders"))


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
    """A source whose client answers with ``snapshot`` for every table."""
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
    assert table.metadata["location"] == "s3://tarnwick-share/sales/customers/"
    fetched: list[int] = []
    fetchmany = source._cursor_fetchmany

    def counted(cursor: Any, size: int) -> list[tuple[Any, ...]]:
        rows = fetchmany(cursor, size)
        fetched.append(len(rows))
        return rows

    monkeypatch.setattr(source, "_cursor_fetchmany", counted)
    pages = [text async for _raw, text in source.fetch_content_pages(table.hash)]
    assert fetched[:2] == [10, 2]  # one streamed scan, read 10 rows at a time
    assert len(pages) == 12
    text = "\n".join(pages)
    assert text.count("row_") == 12
    assert "person12@example.com" in text and "US" in text
    assert source._client.queries == 1  # type: ignore[union-attr]
    source.cleanup()


async def test_shared_table_links_back_to_the_delta_table_it_is_stored_as(
    monkeypatch: pytest.MonkeyPatch, shared: TableSnapshot
) -> None:
    source = _source(
        monkeypatch,
        shared,
        {"strategy": "LATEST"},
        include_shares=["partner_share"],
        include_schemas=["sales"],
    )
    assets = [a async for batch in source.extract_raw() for a in batch]
    edges = [e for e in source.drain_edges() if e.relation_class == "FLOW"]
    assert len(edges) == 1
    edge = edges[0]
    assert edge.from_urn == "delta://tarnwick-share/sales/customers"
    assert edge.to_hash == assets[0].hash
    assert edge.relation_type == "VIEW" and edge.method == "SYSTEM_CATALOG"
    source.cleanup()


async def test_table_limit_counts_across_shares_and_marks_the_listing_partial(
    monkeypatch: pytest.MonkeyPatch, shared: TableSnapshot
) -> None:
    source = _source(monkeypatch, shared, {"strategy": "LATEST"}, table_limit=3)
    assets = [a async for batch in source.extract_raw() for a in batch]
    assert len(assets) == 3  # 2 shares x 2 tables, capped for the run
    assert source._listing_is_limited()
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
    source.view_for(conn, "catalog", CUSTOMERS)
    source.view_for(conn, "catalog", CUSTOMERS)
    assert source._client.queries == 1  # type: ignore[union-attr]
    source._views[("catalog", CUSTOMERS)] = 0.0
    fqn = source.view_for(conn, "catalog", CUSTOMERS)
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
        deadline = float("inf")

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
    # Local files stand in for the signed links: not http(s), so nothing opens.
    assert binding.remote_prefixes() == []


def test_binding_allows_only_the_signed_files_directories() -> None:
    from src.query.connectors.delta_sharing import url_directory

    url = (
        "http://172.18.10.10:9000/bucket/sales/orders/region%3DEU/part-0.parquet?X-Amz-Signature=x"
    )
    assert url_directory(url) == "http://172.18.10.10:9000/bucket/sales/orders/region%3DEU/"
    assert url_directory("file:///etc/passwd") is None
    assert url_directory("s3://other/x.parquet") is None
    assert url_directory("https://u:p@host/x.parquet") is None


def test_a_query_error_never_shows_a_signed_link() -> None:
    from src.query.connectors.delta_sharing import DeltaSharingBinding

    error = RuntimeError(
        "HTTP Error: 500 for https://lake.example.com/b/t/part-0.parquet?X-Amz-Credential=AK"
        "&X-Amz-Signature=deadbeef (Internal)"
    )
    text = DeltaSharingBinding.explain(None, error)  # type: ignore[arg-type]
    assert text is not None
    assert "X-Amz" not in text and "deadbeef" not in text
    assert "https://lake.example.com/b/t/part-0.parquet?…" in text


def test_runner_strips_signed_links_from_every_error() -> None:
    from src.query.runner import _redactor

    redact = _redactor({"sources": [{"recipe": {"masked": {"bearer_token": "sekret-token-1"}}}]})
    text = redact("failed: https://h/x.parquet?sig=abc with sekret-token-1")
    assert "sig=abc" not in text and "sekret-token-1" not in text


def test_lockdown_opens_only_http_directories_a_binding_names() -> None:
    """A binding's remote_prefixes go into allowed_directories only when they
    are http(s) directories: never a file:// path or one with '..'."""
    from src.query.session import QueryRequest, QuerySession

    request = QueryRequest.from_dict(
        {
            "runId": "r",
            "sql": "SELECT 1",
            "maxRows": 10,
            "timeoutSeconds": 30,
            "sources": [],
            "tables": [],
        }
    )
    session = QuerySession(request)

    class _Binding:
        recipe: ClassVar[dict[str, Any]] = {}

        def remote_prefixes(self) -> list[str]:
            return [
                "https://lake.example.com/bucket/t/",
                "file:///etc/",
                "https://lake.example.com/bucket/../secret/",
                "https://u:p@lake.example.com/x/",
            ]

        def local_paths(self) -> list[str]:
            return []

        def local_files(self) -> list[str]:
            return []

        def close(self) -> None:
            return None

        def needs_external_access(self) -> bool:
            return False

    try:
        conn = session._open()
        session._bindings = {"share": _Binding()}  # type: ignore[dict-item]
        session._lock_down(conn)
        allowed = str(conn.execute("SELECT current_setting('allowed_directories')").fetchone())
        assert "https://lake.example.com/bucket/t/" in allowed
        assert "file:///etc/" not in allowed
        assert "secret" not in allowed and "u:p@" not in allowed
    finally:
        session.close()
