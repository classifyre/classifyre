"""How a workflow run talks to the API: with its own token, for its own run.

The job holds no other credential. The token reads the inputs the workflow
declares and stages the outputs it declares, only while the run is active
(docs/prd/WF-workflows.md §5). The API may restart while a run is going on, so
every call is tried again for a few minutes before it fails the run.
"""

from __future__ import annotations

import base64
import json
import logging
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import requests

logger = logging.getLogger(__name__)

TOKEN_HEADER = "X-Workflow-Run-Token"
META_HEADER = "X-Workflow-Output-Meta"

#: How long a call is tried again while the API cannot be reached.
RETRY_SECONDS = 300.0
#: The API answers a wait for a read within 25 s, finished or not.
CALL_TIMEOUT = (10, 90)
TRANSFER_TIMEOUT = (10, 600)
#: A read that waits for a free query slot is asked for again.
BUSY_STATUS = 409


class WorkflowError(RuntimeError):
    """What went wrong with an input or an output, worded for the author."""


class WorkflowClient:
    def __init__(self, base_url: str, token: str, *, retry_seconds: float = RETRY_SECONDS) -> None:
        self._base = base_url.rstrip("/")
        self._session = requests.Session()
        self._session.headers[TOKEN_HEADER] = token
        self._retry_seconds = retry_seconds

    def read(self, request: dict[str, Any]) -> bytes:
        """Run one governed read and return its Arrow stream."""
        read_id = str(self._json("POST", "/reads", json_body=request)["id"])
        while True:
            state = self._json("GET", f"/reads/{read_id}")
            status = state.get("status")
            if status == "SUCCESS":
                break
            if status not in ("PENDING", "RUNNING"):
                raise WorkflowError(str(state.get("message") or "The read failed."))
        return self._call("GET", f"/reads/{read_id}/result", timeout=TRANSFER_TIMEOUT).content

    def stage(self, name: str, file: Path, meta: dict[str, Any]) -> None:
        """Store one output for the check that comes before it is published."""
        encoded = base64.b64encode(json.dumps(meta).encode("utf-8")).decode("ascii")
        self._call(
            "POST",
            f"/outputs/{name}",
            open_body=lambda: file.open("rb"),
            headers={"Content-Type": "application/octet-stream", META_HEADER: encoded},
            timeout=TRANSFER_TIMEOUT,
        )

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
        open_body: Callable[[], Any] | None = None,
        headers: dict[str, str] | None = None,
        timeout: tuple[int, int] = CALL_TIMEOUT,
    ) -> requests.Response:
        deadline = time.monotonic() + self._retry_seconds
        delay = 1.0
        while True:
            problem: str
            body = open_body() if open_body else None
            try:
                response = self._session.request(
                    method,
                    f"{self._base}{path}",
                    json=json_body,
                    data=body,
                    headers=headers,
                    timeout=timeout,
                )
                if response.status_code < 400:
                    return response
                problem = _message(response)
                if response.status_code < 500 and response.status_code != BUSY_STATUS:
                    raise WorkflowError(problem)
            except requests.RequestException as exc:
                problem = f"The API could not be reached ({type(exc).__name__})."
            finally:
                if body is not None:
                    body.close()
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
