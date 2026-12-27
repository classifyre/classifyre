"""``python -m src.main query <request.json>``: run one query, report back.

The result goes to the API as an Arrow IPC stream, posted to
``callbackUrl`` with the run's own token (``X-Query-Run-Token``). The job holds
no API key: the token is good for this one run's result and nothing else.
Whatever happens, one line starting with :data:`RESULT_MARKER` is printed, so
the API can still tell what went wrong when the callback never arrived.
"""

from __future__ import annotations

import base64
import json
import logging
import sys
import time
import zlib
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any

from ..utils.file_transfer import TransferError
from ..utils.process_secrets import consume_request_file
from ..utils.redaction import (
    ENCRYPTED_CONFIG_PATHS,
    Redactor,
    _leaves_at_path,
    without_signatures,
)

if TYPE_CHECKING:
    from .session import QueryRequest, QueryResult, StickyDuckDbState

logger = logging.getLogger(__name__)

RESULT_MARKER = "__CLASSIFYRE_QUERY_RESULT__"
TOKEN_HEADER = "X-Query-Run-Token"
META_HEADER = "X-Query-Run-Meta"
#: A longer one is sent compressed.
MAX_PLAIN_META = 4_096
ARROW_STREAM = "application/vnd.apache.arrow.stream"


def _redactor(request_data: dict[str, Any]) -> Callable[[str], str]:
    """The source secrets and the callback token out of an error message, and
    every URL's query string: a pre-signed file link (Delta Sharing, S3) is a
    key to the file, and the person may not be allowed the file's raw rows."""
    secrets: list[str] = []
    for source in request_data.get("sources") or []:
        recipe = source.get("recipe") if isinstance(source, dict) else None
        if isinstance(recipe, dict):
            for path in ENCRYPTED_CONFIG_PATHS:
                secrets.extend(str(leaf) for leaf in _leaves_at_path(recipe, path))
    token = request_data.get("callbackToken")
    if isinstance(token, str) and token:
        secrets.append(token)
    redactor = Redactor(secrets)
    return lambda text: without_signatures(redactor(text))


def error_payload(code: str, message: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
    error: dict[str, Any] = {"code": code, "message": message}
    if details:
        error["details"] = details
    return {"status": "error", "error": error}


def _post(url: str, token: str | None, body: bytes, headers: dict[str, str]) -> None:
    import requests

    if token:
        headers = {**headers, TOKEN_HEADER: token}
    last: Exception | None = None
    for attempt in range(3):
        try:
            response = requests.post(url, data=body, headers=headers, timeout=(10, 60))
            if response.status_code < 500:
                if response.status_code >= 400:
                    logger.error("The API refused the query result: HTTP %s", response.status_code)
                return
            last = RuntimeError(f"HTTP {response.status_code}")
        except Exception as exc:  # network blip: retry
            last = exc
        time.sleep(0.5 * (attempt + 1))
    logger.error("Could not deliver the query result: %s", last)


def _meta_header(payload: dict[str, Any]) -> str:
    """What a result says about itself, as one header.

    Servers refuse more than about 16 KB of headers, and the SQL of twenty
    metrics alone is 27 KB in base64. A long one is compressed and marked
    ``z:`` (``:`` never occurs in base64).
    """
    data = json.dumps(payload).encode("utf-8")
    meta = base64.b64encode(data).decode("ascii")
    if len(meta) <= MAX_PLAIN_META:
        return meta
    return "z:" + base64.b64encode(zlib.compress(data, 9)).decode("ascii")


def report_result(
    request: QueryRequest | None,
    payload: dict[str, Any],
    arrow: bytes | None,
    *,
    echo: bool = True,
) -> None:
    """Post the result to the API; with ``echo``, print the status line too
    (a Job's log is how the API learns what happened when the callback did
    not arrive; the query worker answers with the payload instead)."""
    if request is not None and request.callback_url:
        if arrow is not None:
            meta = _meta_header(payload)
            _post(
                request.callback_url,
                request.callback_token,
                arrow,
                {
                    # Every body is posted as a stream of bytes; what they are
                    # is in the meta (`format`), so the API needs one parser.
                    "Content-Type": ARROW_STREAM,
                    META_HEADER: meta,
                },
            )
        else:
            _post(
                request.callback_url,
                request.callback_token,
                json.dumps(payload).encode("utf-8"),
                {"Content-Type": "application/json"},
            )
    if echo:
        print(f"{RESULT_MARKER} {json.dumps(payload)}", flush=True)


#: The optional groups every query needs, and a module of each.
QUERY_GROUPS: dict[str, tuple[str, ...]] = {
    "file-processing": ("duckdb", "pyarrow"),
    "lineage": ("sqlglot",),
}


def ensure_dependencies() -> None:
    """DuckDB and pyarrow (file-processing) and SQLGlot (lineage): optional
    groups of the CLI image, installed on first use into the shared uv cache."""
    from ..detectors.dependencies import require_module
    from ..utils.uv_sync import keep_installed

    # Installed with the image but never recorded: a source's own group
    # synced later (Neo4j's) must not uninstall these.
    keep_installed(QUERY_GROUPS)
    require_module("duckdb", "SQL query", ["file-processing"])
    require_module("pyarrow", "SQL query", ["file-processing"])
    require_module("sqlglot", "SQL query", ["lineage"])


def run_query(
    request_data: dict[str, Any], *, sticky: StickyDuckDbState | None = None
) -> tuple[dict[str, Any], QueryResult | None]:
    """Run a request; return the status payload and, on success, the result."""
    redact = _redactor(request_data)
    try:
        ensure_dependencies()
    except Exception as exc:
        return error_payload("engine_unavailable", redact(str(exc).splitlines()[0][:500])), None
    from .bindings import BindingError
    from .gate import QueryRefusedError
    from .session import QueryRequest, QuerySession, QueryTimeoutError

    request = QueryRequest.from_dict(request_data)
    try:
        with QuerySession(request, sticky=sticky) as session:
            result = session.run()
            if result.file is not None:
                # Before the session ends, which deletes the file.
                size = _deliver_file(request, result.file)
    except TransferError as exc:
        return error_payload("no_result", str(exc)), None
    except QueryRefusedError as exc:
        return error_payload(exc.code, redact(str(exc)), getattr(exc, "details", None)), None
    except QueryTimeoutError as exc:
        return error_payload("timeout", str(exc)), None
    except BindingError as exc:
        from .connectors.arrow import ConnectorError

        # A connector's refusal has its own code (connector_limit).
        code = exc.code if isinstance(exc, ConnectorError) else "source_unavailable"
        return error_payload(code, redact(str(exc))), None
    except Exception as exc:
        message = str(exc).strip().splitlines()
        text = message[0] if message else type(exc).__name__
        # DuckDB's own errors (a missing column, a type mismatch) are useful
        # to the person; they pass through the redactor in case a connection
        # string ever reaches one.
        return error_payload("execution_error", redact(text[:2000])), None
    if result.description is not None:
        # A describe: columns and lineage only, sent as JSON (no rows).
        return {
            "status": "success",
            "format": "describe",
            "rowCount": 0,
            "columns": result.columns,
            "timings": result.timings,
            "tables": result.tables,
            "describe": result.description,
            **({"metric": result.metric} if result.metric else {}),
        }, None
    payload = {
        "status": "success",
        "rowCount": result.row_count,
        "truncated": result.truncated,
        "truncatedReason": result.truncated_reason,
        "columns": result.columns,
        "timings": result.timings,
        "tables": result.tables,
        "bytes": size if result.file is not None else len(result.arrow),
        "format": result.export_format or "arrow",
        "mediaType": result.media_type,
    }
    if result.scans:
        payload["scans"] = result.scans
    if result.metric:
        payload["metric"] = result.metric
    # A delivered file is in place already: only what it is goes to the API.
    return payload, None if result.file is not None else result


def _deliver_file(request: QueryRequest, file: Path) -> int:
    """Upload the rows to the one place the API names for this run."""
    import requests

    from ..utils.file_transfer import put_file

    size = file.stat().st_size

    def target() -> dict[str, Any]:
        response = requests.post(
            str(request.upload_url),
            json={"bytes": size},
            headers={TOKEN_HEADER: request.callback_token or ""},
            timeout=(10, 60),
        )
        if response.status_code >= 500:
            raise requests.ConnectionError(f"HTTP {response.status_code}")
        if response.status_code >= 400:
            raise TransferError(f"The API gave no place for the rows: HTTP {response.status_code}.")
        place = response.json()
        return place if isinstance(place, dict) else {}

    put_file(target, file)
    return size


def run_query_command(path: str | None) -> int:
    if not path:
        print(f"{RESULT_MARKER} {json.dumps(error_payload('invalid_request', 'No request file.'))}")
        return 2
    try:
        request_data = json.loads(Path(path).read_text(encoding="utf-8"))
        consume_request_file(path)
    except Exception as exc:
        print(f"{RESULT_MARKER} {json.dumps(error_payload('invalid_request', str(exc)[:300]))}")
        return 2
    payload, result = run_query(request_data)
    from .session import QueryRequest

    request = QueryRequest.from_dict(request_data)
    report_result(request, payload, result.arrow if result is not None else None)
    return 0 if payload["status"] == "success" else 1


if __name__ == "__main__":  # pragma: no cover
    sys.exit(run_query_command(sys.argv[1] if len(sys.argv) > 1 else None))
