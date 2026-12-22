"""What the QC6 smoke test shares: the workspace, scans, grants and checks.

Works only in workspace ``qc6-lab`` of the smoke tenant ``qc5-lab`` (iam.sh).
Two people: an admin, and a reader who sees masks and row rules.
"""

from __future__ import annotations

import os
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

os.environ["WORKSPACE"], os.environ["ORG"] = "qc6-lab", "qc5-lab"
os.environ.setdefault("KF_PASSWORD", os.environ.get("SMOKE_PASSWORD", "Qc5-Lab-Local-2026"))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "kestrel-finch" / "setup"))

import httpx  # noqa: E402
from kf import WS, Api, ApiError  # noqa: E402

DONE = ("COMPLETED", "ERROR", "WARNING", "STOPPED")
PII = [{"type": "PII", "enabled": True}]
results: list[tuple[str, bool]] = []


def check(name: str, ok: bool, detail: Any = "") -> bool:
    results.append((name, bool(ok)))
    print(f"[{'PASS' if ok else 'FAIL'}] {name}  {str(detail)[:300]}", flush=True)
    return bool(ok)


def wait_for(call: Callable[[], Any], seconds: float = 240) -> Any:
    """The dev API restarts when files change: try again for a while."""
    deadline = time.monotonic() + seconds
    while True:
        try:
            return call()
        except (ApiError, httpx.HTTPError) as error:
            if isinstance(error, ApiError) and error.status in (400, 403, 409, 422):
                raise
            if time.monotonic() > deadline:
                raise
            print(f"  (waiting: {str(error)[:90]})", flush=True)
            time.sleep(4)


def workspace(admin: Api) -> None:
    root = Api(admin.username, workspace=None)
    groups = {g["path"]: g["id"] for g in wait_for(lambda: root.call("GET", "namespaces/owning-groups"))}
    if not any(n["slug"] == WS for n in root.call("GET", "namespaces")):
        body = {"name": "QC6 lab", "slug": WS, "ownerGroupId": groups["/admins"]}
        root.call("POST", "namespaces", json=body)
    grant(admin, {"roleKey": "viewer"})


def readers_group(admin: Api) -> str:
    root = Api(admin.username, workspace=None)
    return next(g["id"] for g in root.call("GET", "namespaces/owning-groups") if g["path"] == "/readers")


def grant(admin: Api, what: dict[str, Any]) -> None:
    body = {"subjectType": "group", "subjectId": readers_group(admin), **what}
    try:
        wait_for(lambda: admin.call("POST", "access/grants", json=body))
    except ApiError as error:
        if error.status not in (400, 409):  # already granted
            raise


def upsert(admin: Api, body: dict[str, Any]) -> str:
    existing = {s["name"]: s["id"] for s in wait_for(lambda: admin.call("GET", "sources"))}
    if source_id := existing.get(body["name"]):
        admin.call("PUT", f"sources/{source_id}", json=body)
        return source_id
    return str(admin.call("POST", "sources", json=body)["id"])


def scan(admin: Api, body: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """Create or update a source, scan it whole, and let the reader query it."""
    source_id = upsert(admin, body)
    started = time.monotonic()
    run = wait_for(lambda: admin.call("POST", f"sources/{source_id}/run", json={"forceFullRescan": True}))
    while True:
        state = wait_for(lambda: admin.call("GET", f"runners/{run['id']}"))
        if state["status"] in DONE:
            break
        time.sleep(3)
    check(
        f"scan {body['name']}",
        state["status"] in ("COMPLETED", "WARNING"),
        f"{state['status']} in {time.monotonic() - started:.0f}s {state.get('errorMessage') or ''}",
    )
    grant(admin, {"roleKey": "data-reader", "scopeType": "source", "resourceId": source_id})
    return source_id, state


def tables_of(api: Api, source_name: str) -> dict[str, dict[str, Any]]:
    """The source's tables by their last SQL name part."""
    data = wait_for(lambda: api.call("GET", "data-query/catalog"))
    source = next((s for s in data["sources"] if s["name"] == source_name), None)
    return {t["sqlName"].rsplit(".", 1)[1]: t for t in (source or {}).get("tables", [])}


def refused(api: Api, sql: str) -> tuple[bool, str]:
    try:
        state = api.run(sql)
    except ApiError as error:
        return True, f"{error.status} {error.text[:200]}"
    return state.get("status") != "SUCCESS", str(state.get("error") or state.get("status"))


def finish() -> None:
    failed = [name for name, ok in results if not ok]
    print(f"{len(results) - len(failed)}/{len(results)} passed" + (f"; failed: {failed}" if failed else ""))
    sys.exit(1 if failed else 0)
