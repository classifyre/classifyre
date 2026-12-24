"""A workflow's notebook: its ``ctx``, how it talks to the API, and what is
refused (docs/prd/WF-workflows.md)."""

from __future__ import annotations

import base64
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

import pytest

pa = pytest.importorskip("pyarrow")
import pyarrow.parquet as pq  # noqa: E402

from src.notebook.cli import run_request  # noqa: E402
from src.workflow.client import WorkflowClient, WorkflowError  # noqa: E402
from src.workflow.sdk import WorkflowContext, to_arrow  # noqa: E402


class Api:
    """The run's endpoints, as the API serves them."""

    def __init__(self) -> None:
        self.table = pa.table({"region": ["EU", "US"], "amount": [1, 2]})
        self.reads: list[dict[str, Any]] = []
        self.staged: dict[str, tuple[dict[str, Any], bytes]] = {}
        self.results: list[dict[str, Any]] = []
        self.read_state: dict[str, Any] = {"status": "SUCCESS"}
        self.fail_first = 0
        api = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *_: Any) -> None:
                pass

            def _send(self, status: int, body: bytes) -> None:
                self.send_response(status)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def _handle(self) -> None:
                body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                if api.fail_first > 0:
                    api.fail_first -= 1
                    return self._send(503, b"")
                if self.headers.get("X-Workflow-Run-Token") != "run-token":
                    return self._send(401, b'{"message": "This run has ended."}')
                if self.command == "POST" and self.path == "/reads":
                    api.reads.append(json.loads(body))
                    return self._send(201, b'{"id": "r1"}')
                if self.path == "/reads/r1":
                    return self._send(200, json.dumps(api.read_state).encode())
                if self.path == "/reads/r1/result":
                    sink = pa.BufferOutputStream()
                    with pa.ipc.new_stream(sink, api.table.schema) as writer:
                        writer.write_table(api.table)
                    return self._send(200, sink.getvalue().to_pybytes())
                if self.path.startswith("/outputs/"):
                    meta = json.loads(base64.b64decode(self.headers["X-Workflow-Output-Meta"]))
                    api.staged[self.path.rsplit("/", 1)[1]] = (meta, body)
                    return self._send(204, b"")
                if self.path == "/result":
                    api.results.append(json.loads(body))
                    return self._send(204, b"")
                return self._send(404, b"")

            do_GET = do_POST = _handle  # noqa: N815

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
    api: Api, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("src.workflow.client.time.sleep", lambda _: None)
    api.fail_first = 3
    assert WorkflowClient(api.url, "run-token").read({"input": "orders"})
    with pytest.raises(WorkflowError, match="This run has ended"):
        WorkflowClient(api.url, "other").read({"input": "orders"})


def test_the_same_read_is_asked_for_once(api: Api) -> None:
    context = WorkflowContext(inputs=["orders"], client=WorkflowClient(api.url, "run-token"))
    assert context.read("orders") is context.read("orders")
    assert len(api.reads) == 1


def test_what_write_accepts() -> None:
    rows = to_arrow([{"a": 1}, {"a": 2, "b": "x"}], "t")
    assert rows.to_pylist() == [{"a": 1, "b": None}, {"a": 2, "b": "x"}]
    with pytest.raises(WorkflowError, match="own name"):
        to_arrow(pa.table([[1], [2]], names=["Id", "id"]), "t")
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
