"""A workflow's notebook: its ``ctx``, how it talks to the API, and what is
refused (docs/prd/WF-workflows.md)."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time
import types
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

import pytest

pa = pytest.importorskip("pyarrow")
import pyarrow.parquet as pq  # noqa: E402

from src.notebook.cli import run_request  # noqa: E402
from src.workflow import sdk  # noqa: E402
from src.workflow.client import WorkflowClient, WorkflowError  # noqa: E402
from src.workflow.sdk import (  # noqa: E402
    WorkflowContext,
    to_arrow,
    to_reader,
    write_parquet,
)


class Api:
    """The run's endpoints, as the API serves them."""

    def __init__(self) -> None:
        self.table = pa.table({"region": ["EU", "US"], "amount": [1, 2]})
        self.reads: list[dict[str, Any]] = []
        self.staged: dict[str, tuple[dict[str, Any], bytes]] = {}
        self.uploads: dict[str, bytes] = {}
        #: The rows as a file in storage, as a real run gets them.
        self.file: bytes | None = None
        self.busy = 0
        self.tokens_at_storage: list[str | None] = []
        self.results: list[dict[str, Any]] = []
        self.read_state: dict[str, Any] = {"status": "SUCCESS"}
        self.fail_first = 0
        #: Set when results go into a database: the format it wants the rows in.
        self.rows: str | None = None
        self.sent: list[bytes] = []
        self.announced: list[dict[str, Any]] = []
        api = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_: Any) -> None:
                pass

            def _send(self, status: int, body: bytes) -> None:
                self.send_response(status)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def _body(self) -> bytes:
                if self.headers.get("Transfer-Encoding") != "chunked":
                    return self.rfile.read(int(self.headers.get("Content-Length") or 0))
                body = b""
                while size := int(self.rfile.readline(), 16):
                    body += self.rfile.read(size)
                    self.rfile.readline()
                self.rfile.readline()
                return body

            def _handle(self) -> None:
                body = self._body()
                if api.fail_first > 0:
                    api.fail_first -= 1
                    return self._send(503, b"")
                if self.path.startswith("/storage/"):
                    api.tokens_at_storage.append(self.headers.get("X-Workflow-Run-Token"))
                    if self.command == "PUT":
                        api.uploads[self.path] = body
                        return self._send(200, b"")
                    return self._send(200, api.file or b"")
                if self.headers.get("X-Workflow-Run-Token") != "run-token":
                    return self._send(401, b'{"message": "This run has ended."}')
                if self.command == "POST" and self.path == "/reads":
                    api.reads.append(json.loads(body))
                    return self._send(201, b'{"id": "r1"}')
                if self.path == "/reads/r1" and api.busy:
                    api.busy -= 1
                    return self._send(200, b'{"status": "BUSY", "message": "All taken."}')
                if self.path == "/reads/r1" and api.file is not None:
                    state = {"status": "SUCCESS", "file": f"{api.url}/storage/rows?sig=1"}
                    return self._send(200, json.dumps(state).encode())
                if self.path == "/reads/r1":
                    return self._send(200, json.dumps(api.read_state).encode())
                if self.path == "/reads/r1/result":
                    sink = pa.BufferOutputStream()
                    with pa.ipc.new_stream(sink, api.table.schema) as writer:
                        writer.write_table(api.table)
                    return self._send(200, sink.getvalue().to_pybytes())
                if self.path.startswith("/outputs/") and self.path.endswith("/upload"):
                    api.announced.append(json.loads(body))
                    if api.rows:
                        return self._send(201, json.dumps({"rows": api.rows}).encode())
                    place = f"/storage/{self.path.split('/')[2]}"
                    return self._send(201, json.dumps({"url": api.url + place}).encode())
                if self.path.startswith("/outputs/") and self.path.endswith("/rows"):
                    assert self.headers["Content-Type"] == "application/vnd.classifyre.rows"
                    api.sent.append(body)
                    return self._send(204, b"")
                if self.path.startswith("/outputs/"):
                    name = self.path.rsplit("/", 1)[1]
                    meta = json.loads(body)
                    stored = api.uploads.get(f"/storage/{name}", b"")
                    size = meta.pop("bytes")
                    assert api.rows or size == len(stored)
                    api.staged[name] = (meta, stored)
                    return self._send(204, b"")
                if self.path == "/result":
                    api.results.append(json.loads(body))
                    return self._send(204, b"")
                return self._send(404, b"")

            do_GET = do_POST = do_PUT = _handle  # noqa: N815

        self.server = HTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()


@pytest.fixture
def api():
    server = Api()
    yield server
    server.server.shutdown()
    server.server.server_close()


def request(api: Api, *sources: str, kind: str = "run", mode: str = "all", **extra: Any):
    return {
        "recipe": {},
        "scope": "workflow",
        "mode": mode,
        "executionId": "run-1",
        "targetCellId": extra.pop("target", None),
        "workflow": {
            "kind": kind,
            "cells": [
                {"id": f"c{i}", "type": "code", "source": source}
                for i, source in enumerate(sources, start=1)
            ],
            "inputs": ["orders"],
            "outputs": ["totals"],
            "secrets": {"API_KEY": "s3cret-value"},
            "variables": {"region": "EU"},
            "callbackUrl": api.url,
            "callbackToken": "run-token",
            **extra,
        },
    }


BUILD = 'from classifyre import ctx\norders = ctx.read("orders")\nctx.write("totals", orders)'


def test_a_run_reads_stages_and_reports(api: Api) -> None:
    response = run_request(request(api, BUILD))
    assert response.error is None
    assert api.reads == [{"input": "orders"}]
    meta, body = api.staged["totals"]
    assert (meta["rowCount"], [c["name"] for c in meta["columns"]]) == (2, ["region", "amount"])
    assert pq.read_table(pa.BufferReader(body)).equals(api.table)
    assert api.results[0]["status"] == "success"
    assert api.results[0]["result"] == {"outputs": [meta]}


@pytest.mark.parametrize("kind", ["cell", "test"])
def test_a_cell_and_a_test_store_nothing(api: Api, kind: str) -> None:
    response = run_request(request(api, BUILD, kind=kind))
    assert response.error is None
    assert api.staged == {}
    assert response.result == {
        "outputs": [
            {
                "name": "totals",
                "rowCount": 2,
                "columns": [
                    {"name": "region", "type": "string"},
                    {"name": "amount", "type": "int64"},
                ],
            }
        ]
    }


def test_a_run_that_skips_an_output_fails(api: Api) -> None:
    response = run_request(request(api, 'ctx.read("orders")'))
    assert response.error is not None
    assert response.error.type == "MissingOutput"
    assert "totals" in response.error.message
    # One cell on its own need not write anything.
    alone = run_request(request(api, 'ctx.read("orders")', kind="cell", mode="cell", target="c1"))
    assert alone.error is None


def test_undeclared_names_are_refused_before_the_api_is_asked(api: Api) -> None:
    read = run_request(request(api, 'ctx.read("customers")'))
    assert read.error is not None and "No input named 'customers'" in read.error.message
    write = run_request(request(api, 'ctx.write("other", [{"a": 1}])'))
    assert write.error is not None and "No output named 'other'" in write.error.message
    assert api.reads == [] and api.staged == {}


def test_code_that_does_not_parse_runs_no_cell(api: Api) -> None:
    response = run_request(request(api, 'ctx.read("orders")', "def broken(:"))
    assert response.error is not None
    assert (response.error.type, response.error.cell_id) == ("SyntaxError", "c2")
    assert api.reads == []
    assert api.results[0]["status"] == "error"


def test_a_refused_read_says_why(api: Api) -> None:
    api.read_state = {"status": "ERROR", "message": "This read has more than 1,000,000 rows."}
    response = run_request(request(api, 'ctx.sql("SELECT * FROM orders")'))
    assert response.error is not None
    assert "more than 1,000,000 rows" in response.error.message
    assert api.reads == [{"sql": "SELECT * FROM orders"}]


def test_secrets_and_the_run_token_stay_out_of_the_output(api: Api) -> None:
    code = 'print(ctx.secret("API_KEY"), "run-token", ctx.var("region"))'
    response = run_request(request(api, code, kind="cell"))
    text = json.dumps(response.to_dict())
    assert "s3cret-value" not in text and "run-token" not in text
    assert "EU" in text


def test_a_call_survives_an_api_restart_but_not_a_refusal(
    api: Api, monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    monkeypatch.setattr("src.workflow.client.time.sleep", lambda _: None)
    api.fail_first = 3
    assert WorkflowClient(api.url, "run-token").read({"input": "orders"}, tmp_path / "r").exists()
    with pytest.raises(WorkflowError, match="This run has ended"):
        WorkflowClient(api.url, "other").read({"input": "orders"}, tmp_path / "r")


def as_file(table: Any) -> bytes:
    sink = pa.BufferOutputStream()
    pq.write_table(table, sink)
    return sink.getvalue().to_pybytes()


def test_rows_in_storage_are_read_from_disk_without_the_run_token(
    api: Api, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("src.workflow.client.time.sleep", lambda _: None)
    api.file, api.busy = as_file(api.table), 2
    context = WorkflowContext(inputs=["orders"], client=WorkflowClient(api.url, "run-token"))
    assert context.read("orders").equals(api.table)
    assert context.open("orders").to_table().equals(api.table)
    # Asked again while every query job was taken, then once for both.
    assert len(api.reads) == 3
    assert api.tokens_at_storage == [None]


def test_a_table_larger_than_memory_is_refused_by_read_and_open_to_open(
    api: Api, monkeypatch: pytest.MonkeyPatch
) -> None:
    api.file = as_file(pa.table({"n": list(range(200_000))}))
    monkeypatch.setattr("src.workflow.sdk.get_effective_memory_mb", lambda: 1)
    context = WorkflowContext(inputs=["orders"], client=WorkflowClient(api.url, "run-token"))
    with pytest.raises(WorkflowError, match=r"ctx\.open"):
        context.read("orders")
    assert context.open("orders").count_rows() == 200_000


def test_open_works_in_a_test_run(api: Api) -> None:
    context = WorkflowContext(
        inputs=["orders"], kind="test", client=WorkflowClient(api.url, "run-token")
    )
    assert context.open("orders").to_table().equals(api.table)


def test_large_results_are_written_in_pieces(api: Api) -> None:
    duckdb = pytest.importorskip("duckdb")
    context = WorkflowContext(
        outputs=["batches", "duck"], kind="run", client=WorkflowClient(api.url, "run-token")
    )
    schema = pa.schema([("n", pa.int64())])
    batches = (
        pa.RecordBatch.from_arrays([pa.array(range(at, at + 1000))], schema=schema)
        for at in range(0, 300_000, 1000)
    )
    context.write("batches", pa.RecordBatchReader.from_batches(schema, batches))
    context.write("duck", duckdb.connect().sql("SELECT range AS n FROM range(300000)"))
    for name in ("batches", "duck"):
        meta, body = api.staged[name]
        file = pq.ParquetFile(pa.BufferReader(body))
        assert meta["rowCount"] == file.metadata.num_rows == 300_000
        assert file.metadata.num_row_groups == 3
        assert sum(file.read().column("n").to_pylist()) == sum(range(300_000))


def test_the_same_read_is_asked_for_once(api: Api) -> None:
    context = WorkflowContext(inputs=["orders"], client=WorkflowClient(api.url, "run-token"))
    assert context.read("orders") is context.read("orders")
    assert len(api.reads) == 1


def test_what_write_accepts(tmp_path: Any) -> None:
    rows = to_arrow([{"a": 1}, {"a": 2, "b": "x"}], "t")
    assert rows.to_pylist() == [{"a": 1, "b": None}, {"a": 2, "b": "x"}]
    with pytest.raises(WorkflowError, match="own name"):
        to_reader(pa.table([[1], [2]], names=["Id", "id"]), "t", tmp_path)
    with pytest.raises(WorkflowError, match="not str"):
        to_arrow("a,b", "t")
    with pytest.raises(WorkflowError, match="at least one row"):
        to_arrow([], "t")


def test_staged_results_are_scanned_as_tables(tmp_path: Any) -> None:
    from src.sources.workflow import WorkflowSource
    from src.utils.validation import validate_input

    file = tmp_path / "x"
    pq.write_table(pa.table({"email": ["ann@example.com"]}), file)
    recipe = {
        "type": "WORKFLOW",
        "required": {
            "files": [{"name": "totals", "uri": str(file), "size": 9, "version": "run-1"}]
        },
        "sampling": {"strategy": "ALL"},
    }
    validate_input(recipe)
    source = WorkflowSource(recipe, source_id="s1", runner_id="r1")
    (ref,) = source._list_objects()
    assert (ref.key, ref.etag, source._object_file_name(ref)) == (
        "totals",
        "run-1",
        "totals.parquet",
    )
    assert source._external_url(ref.key) == "workflow://s1/totals"
    assert source._download_object(ref)[0] == file.read_bytes()
    assert b"".join(source._stream_object(ref)) == file.read_bytes()
    with source._open_object_range_reader(ref) as handle:
        assert pq.read_table(handle).to_pylist() == [{"email": "ann@example.com"}]


def test_a_check_reads_only_parts_of_a_large_result(monkeypatch: Any) -> None:
    from src.sources.workflow import WorkflowSource

    body = as_file(pa.table({"email": [f"person{n}@example.com" for n in range(50_000)]}))
    asked: list[str] = []

    class Session:
        def get(self, url: str, *, headers: dict[str, str], **_: Any) -> Any:
            asked.append(headers["Range"])
            start, end = (int(n) for n in headers["Range"].removeprefix("bytes=").split("-"))

            class Response:
                status_code = 206
                content = body[start : end + 1]

                def raise_for_status(self) -> None: ...

            return Response()

    monkeypatch.setattr("src.sources.workflow.source.requests.Session", Session)
    monkeypatch.setattr(WorkflowSource, "_max_object_bytes", lambda _: 1000)
    recipe = {
        "type": "WORKFLOW",
        "required": {
            "files": [{"name": "t", "uri": "https://s3/t?sig=1", "size": len(body), "version": "1"}]
        },
        "sampling": {"strategy": "ALL"},
    }
    source = WorkflowSource(recipe, source_id="s1", runner_id="r1")
    (ref,) = source._list_objects()
    handle, _mime = source._open_object(ref)
    assert pq.ParquetFile(handle).metadata.num_rows == 50_000
    assert asked


def test_a_query_opens_only_the_published_file(tmp_path: Any, monkeypatch: Any) -> None:
    """In the all-in-one image results lie in Classifyre's own data folder,
    which queries may not read otherwise (``local_folder_denylist.json``)."""
    from src.query.connectors import TableLocation, binding_class
    from src.query.connectors.base import BindingError

    class Source:
        alias = "revenue"

    results = tmp_path / "workflows"
    results.mkdir()
    monkeypatch.setenv("WORKFLOW_RESULTS_DIR", str(results))
    binding = binding_class("WORKFLOW")(Source())  # type: ignore[arg-type]

    def read(path: Any) -> str:
        return binding.relation(None, TableLocation(kind="file", object_key=str(path)))

    file = results / "t.parquet"
    file.write_bytes(b"")
    assert read(file) == f"read_parquet('{file.resolve()}')"
    assert binding.local_files() == [str(file.resolve())]
    assert binding.local_paths() == []
    assert binding.remote_prefixes() == []

    outside = tmp_path / "other.parquet"
    outside.write_bytes(b"")
    (results / "link.parquet").symlink_to(outside)
    (results / "note.txt").write_text("")
    for path in (
        outside,
        results / "link.parquet",
        results / "../other.parquet",
        results / "note.txt",
    ):
        with pytest.raises(BindingError, match="not the result of a workflow"):
            read(path)
    assert binding.local_files() == [str(file.resolve())]


def test_a_result_in_classifyres_own_folder_is_read_by_a_query(
    tmp_path: Any, monkeypatch: Any
) -> None:
    pytest.importorskip("sqlglot")
    from src.query.runner import run_query

    results = tmp_path / "classifyre-query-results"  # a name no local folder may have
    results.mkdir()
    pq.write_table(pa.table({"orders": [7]}), results / "totals.parquet")
    monkeypatch.setenv("WORKFLOW_RESULTS_DIR", str(results))
    monkeypatch.setenv("CLASSIFYRE_QUERY_LOCAL_ROOTS", "/data")
    location = {"kind": "file", "objectKey": str(results / "totals.parquet")}
    payload, result = run_query(
        {
            "runId": "run-1",
            "sql": "SELECT orders FROM revenue.main.totals",
            "maxRows": 10,
            "timeoutSeconds": 60,
            "sources": [
                {
                    "alias": "revenue",
                    "sourceId": "src-1",
                    "recipe": {"type": "WORKFLOW", "required": {"files": []}},
                }
            ],
            "tables": [
                {"source": "revenue", "schema": "main", "table": "totals", "location": location}
            ],
        }
    )
    assert payload["status"] == "success", payload
    assert pa.ipc.open_stream(result.arrow).read_all().to_pylist() == [{"orders": 7}]


def file_read(sql: str, upload: Any, **extra: Any) -> dict[str, Any]:
    from src.query.runner import run_query

    payload, result = run_query(
        {
            "runId": "run-1",
            "sql": sql,
            "maxRows": 10,
            "timeoutSeconds": 60,
            "sources": [],
            "tables": [],
            "callbackToken": "tok",
            "delivery": "file",
            "uploadUrl": upload,
            **extra,
        }
    )
    assert result is None, "rows go to storage only"
    return payload


@pytest.fixture
def storage(monkeypatch: pytest.MonkeyPatch, tmp_path: Any):
    """Where the API sends the rows: a path, as in the all-in-one image."""
    pytest.importorskip("sqlglot")
    asked: list[dict[str, Any]] = []

    class Answer:
        status_code = 201

        def json(self) -> dict[str, str]:
            return {"path": str(tmp_path / "rows.parquet")}

    def post(url: str, **kwargs: Any) -> Any:
        asked.append({"url": url, **kwargs})
        return Answer()

    monkeypatch.setattr("requests.post", post)
    return asked, tmp_path / "rows.parquet"


def test_a_file_that_grows_too_large_is_stopped_while_it_is_written(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    pytest.importorskip("sqlglot")
    import duckdb

    from src.query import session

    monkeypatch.setattr(session, "WATCH_SECONDS", 0.01)
    query = types.SimpleNamespace(request=types.SimpleNamespace(max_result_bytes=1_000_000))
    path = tmp_path / "rows.parquet"
    conn = duckdb.connect()
    conn.execute("SET preserve_insertion_order = false")
    started = time.monotonic()
    with (
        pytest.raises(session.QueryRefusedError, match="too large"),
        session.QuerySession._no_larger(query, conn, path, "too large"),  # type: ignore[arg-type]
    ):
        # Hours of random numbers, which do not compress.
        conn.execute(
            "COPY (SELECT random() AS n FROM range(100000000000)) "
            f"TO '{path}' (FORMAT parquet, USE_TMP_FILE false)"
        )
    assert time.monotonic() - started < 15
    assert list(tmp_path.iterdir()) == []
    # The connection still works, and other errors stay what they are.
    with (
        pytest.raises(duckdb.CatalogException),
        session.QuerySession._no_larger(query, conn, path, "too large"),  # type: ignore[arg-type]
    ):
        conn.execute("SELECT * FROM nothing")


def test_a_query_delivers_its_rows_as_a_file(storage: Any) -> None:
    asked, file = storage
    payload = file_read(
        "SELECT sum(x) AS total, INTERVAL 1 DAY AS span "
        "FROM (VALUES (9007199254740993::BIGINT), (2)) t(x)",
        "http://api/query-runs/run-1/upload",
    )
    assert (payload["status"], payload["format"], payload["rowCount"]) == ("success", "file", 1)
    assert payload["bytes"] == file.stat().st_size == asked[0]["json"]["bytes"]
    assert asked[0]["headers"] == {"X-Query-Run-Token": "tok"}
    (row,) = pq.read_table(file).to_pylist()
    # A sum of whole numbers stays exact; Parquet alone would round it.
    assert (int(row["total"]), row["span"]) == (9007199254740995, "1 day")


@pytest.mark.parametrize(
    ("limits", "says"),
    [({"maxRows": 10}, "more than 10 rows"), ({"maxRows": 99, "maxResultBytes": 50}, "MB")],
)
def test_a_read_over_a_limit_delivers_nothing(storage: Any, limits: Any, says: str) -> None:
    asked, file = storage
    rows = ", ".join(f"({n})" for n in range(20))
    payload = file_read(f"SELECT * FROM (VALUES {rows}) t(n)", "http://api/up", **limits)
    assert payload["error"]["code"] == "result_too_large"
    assert says in payload["error"]["message"]
    assert asked == [] and not file.exists()


def test_an_output_stops_at_the_most_a_table_may_be(tmp_path: Any) -> None:
    rows = pa.table({"n": range(300_000)})
    with pytest.raises(WorkflowError, match="split it"):
        write_parquet(rows.to_reader(100_000), tmp_path / "t.parquet", 1000)
    assert write_parquet(rows.to_reader(100_000), tmp_path / "t.parquet", 10**9) == 300_000


def test_closing_a_run_leaves_nothing_on_the_disk() -> None:
    ctx = WorkflowContext(inputs=["orders"])
    ctx._folder, ctx._writing = sdk._new_folder(), sdk._new_folder()
    folders = [Path(ctx._folder.name), Path(ctx._writing.name)]
    (folders[1] / "half.parquet").write_bytes(b"x")
    ctx._close()
    ctx._close()
    assert not any(folder.exists() for folder in folders)


def test_what_a_killed_run_left_is_swept_and_a_running_one_kept(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(sdk.tempfile, "gettempdir", lambda: str(tmp_path))
    ended = subprocess.Popen([sys.executable, "-c", ""])
    ended.wait()
    names = [f"workflow-{ended.pid}-a", f"workflow-{os.getpid()}-b", "workflow-other"]
    for name in names:
        (tmp_path / name).mkdir()
    sdk.sweep_folders()
    assert sorted(p.name for p in tmp_path.iterdir()) == sorted(names[1:])


def test_a_lazy_frame_is_streamed_without_a_second_copy(tmp_path: Any) -> None:
    class Piece:
        def __init__(self, table: Any) -> None:
            self.table = table

        def to_arrow(self) -> Any:
            return self.table

    class LazyFrame:
        table = pa.table({"n": [1, 2, 3], "t": ["a", None, "c"]})

        def limit(self, rows: int) -> Any:
            return types.SimpleNamespace(collect=lambda: Piece(self.table.slice(0, rows)))

        def collect_batches(self, chunk_size: int) -> Any:
            assert chunk_size > 0
            yield from (Piece(self.table.slice(n, 1)) for n in range(3))

    assert to_reader(LazyFrame(), "t", tmp_path).read_all().equals(LazyFrame.table)
    assert list(tmp_path.iterdir()) == []


def test_a_run_is_closed_before_the_api_hears_that_it_ended(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from src.notebook import cli
    from src.workflow import run

    order: list[str] = []
    monkeypatch.setattr(cli, "warm_interactive_group", lambda: None)
    monkeypatch.setattr(cli, "_end_on_stop", lambda _context: None)
    monkeypatch.setattr(run, "deliver", lambda _client, _response: order.append("answered"))
    monkeypatch.setattr(WorkflowContext, "_close", lambda _self: order.append("closed"))

    def broken(*_args: Any) -> Any:
        raise RuntimeError("the runtime itself failed")

    request = {"recipe": {}, "scope": "workflow", "mode": "all", "workflow": {"cells": []}}
    cli.run_request(request)
    assert order == ["closed", "answered"]
    monkeypatch.setattr(run, "execute_workflow", broken)
    with pytest.raises(RuntimeError):
        cli.run_request(request)
    assert order == ["closed", "answered", "closed"]
