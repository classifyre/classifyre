"""How a workflow run talks to the API: with its own token, for its own run.

The job holds no other credential. The token reads the inputs the workflow
declares and stages the outputs it declares, only while the run is active
(docs/prd/WF-workflows.md §5). The API may restart while a run is going on, so
every call is tried again for a few minutes before it fails the run.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from itertools import chain
from pathlib import Path
from typing import Any

import requests

from ..utils.file_transfer import TransferError, fetch_file, put_file
from .tables import rows_as

logger = logging.getLogger(__name__)

TOKEN_HEADER = "X-Workflow-Run-Token"

#: How long a call is tried again while the API cannot be reached.
RETRY_SECONDS = 300.0
#: The API answers a wait for a read within 25 s, finished or not.
CALL_TIMEOUT = (10, 90)
TRANSFER_TIMEOUT = (10, 600)
#: The API answers once a database has the rows; a warehouse may start first.
ROWS_TIMEOUT = (10, 1800)
ROWS_MEDIA_TYPE = "application/vnd.classifyre.rows"
#: A read that waits for a free query slot is asked for again.
BUSY_STATUS = 409
#: How long a read waits for others to finish when every query job is taken.
BUSY_SECONDS = 900.0
BUSY_PAUSE = 5.0


class WorkflowError(RuntimeError):
    """What went wrong with an input or an output, worded for the author."""


class WorkflowClient:
    def __init__(self, base_url: str, token: str, *, retry_seconds: float = RETRY_SECONDS) -> None:
        self._base = base_url.rstrip("/")
        self._session = requests.Session()
        self._session.headers[TOKEN_HEADER] = token
        self._retry_seconds = retry_seconds

    def read(self, request: dict[str, Any], into: Path) -> Path:
        """Run one governed read and put its rows on disk.

        A Parquet file, or an Arrow stream (``.arrows``) in a test run and
        where Classifyre has no object storage.
        """
        deadline = time.monotonic() + BUSY_SECONDS
        while True:
            read_id = str(self._json("POST", "/reads", json_body=request)["id"])
            state = self._settled(read_id)
            if state.get("status") != "BUSY":
                break
            if time.monotonic() > deadline:
                raise WorkflowError(str(state.get("message") or "Too many reads are running."))
            time.sleep(BUSY_PAUSE)
        if state.get("status") != "SUCCESS":
            raise WorkflowError(str(state.get("message") or "The read failed."))
        if state.get("file"):
            try:
                return fetch_file(str(state["file"]), into.with_suffix(".parquet"))
            except TransferError as exc:
                raise WorkflowError(str(exc)) from None
        rows = into.with_suffix(".arrows")
        response = self._call("GET", f"/reads/{read_id}/result", timeout=TRANSFER_TIMEOUT)
        rows.write_bytes(response.content)
        return rows

    def _settled(self, read_id: str) -> dict[str, Any]:
        while True:
            state = self._json("GET", f"/reads/{read_id}")
            if state.get("status") not in ("PENDING", "RUNNING"):
                return state

    def stage(self, name: str, file: Path, meta: dict[str, Any]) -> None:
        """Store one output for the check that comes before it is published."""
        size = {"bytes": file.stat().st_size}
        announced = {**size, "columns": meta.get("columns")}

        def ask() -> dict[str, Any]:
            return self._json("POST", f"/outputs/{name}/upload", json_body=announced)

        place = ask()
        if place.get("rows"):
            self._call(
                "PUT",
                f"/outputs/{name}/rows",
                body=rows_as(str(place["rows"]), file),
                timeout=ROWS_TIMEOUT,
            )
        else:
            places = chain([place], iter(ask, None))
            try:
                put_file(lambda: next(places), file)
            except TransferError as exc:
                raise WorkflowError(f"{name}: {exc}") from None
        self._call("POST", f"/outputs/{name}", json_body={**meta, **size})

    def finish(self, payload: dict[str, Any]) -> None:
        """Hand over how the run went. The API reads the job's log if this is lost."""
        self._call("POST", "/result", json_body=payload)

    def _json(self, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
        body = self._call(method, path, **kwargs).json()
        return body if isinstance(body, dict) else {}

    def _call(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
        body: Callable[[], Any] | None = None,
        timeout: tuple[int, int] = CALL_TIMEOUT,
    ) -> requests.Response:
        deadline = time.monotonic() + self._retry_seconds
        delay = 1.0
        while True:
            problem: str
            try:
                response = self._session.request(
                    method,
                    f"{self._base}{path}",
                    json=json_body,
                    data=body() if body else None,
                    headers={"Content-Type": ROWS_MEDIA_TYPE} if body else None,
                    timeout=timeout,
                )
                if response.status_code < 400:
                    return response
                problem = _message(response)
                if response.status_code < 500 and response.status_code != BUSY_STATUS:
                    raise WorkflowError(problem)
            except requests.RequestException as exc:
                problem = f"The API could not be reached ({type(exc).__name__})."
            if time.monotonic() + delay > deadline:
                raise WorkflowError(problem)
            logger.info("Trying again in %.0f s: %s", delay, problem)
            time.sleep(delay)
            delay = min(delay * 2, 20.0)


def _message(response: requests.Response) -> str:
    try:
        message = response.json().get("message")
    except (ValueError, AttributeError):
        message = None
    if isinstance(message, list):
        message = "; ".join(str(entry) for entry in message)
    return str(message or f"The API answered HTTP {response.status_code}.")
