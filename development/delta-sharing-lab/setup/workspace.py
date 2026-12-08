"""Create the Tarnwick Outdoor workspace and its three sources, then scan them.

    uv run --with httpx --with pyarrow python development/delta-sharing-lab/setup/workspace.py [--scan] [name…]

Sources are matched by name, so a rerun updates them in place.
"""

from __future__ import annotations

import sys
import time

from tw import WS, Api, ApiError, as_admin

DETECTORS = [{"type": "PII", "enabled": True}, {"type": "SECRETS", "enabled": True}]
S3_KEYS = {"aws_access_key_id": "lab-access-key", "aws_secret_access_key": "lab-secret-key-0123456789"}

S3 = "http://lab-s3.classifyre-dev.svc:9000"
SOURCES = [
    {
        "type": "S3_COMPATIBLE_STORAGE",
        "name": "Tarnwick lake (Delta on S3)",
        "config": {
            "type": "S3_COMPATIBLE_STORAGE",
            "required": {"bucket": "tarnwick-share"},
            "masked": S3_KEYS,
            "optional": {
                "connection": {"endpoint_url": S3, "region_name": "us-east-1"},
                "scope": {"prefix": "sales/"},
            },
            "sampling": {"strategy": "RANDOM", "rows_per_page": 500},
            "detectors": DETECTORS,
        },
    },
    {
        "type": "ICEBERG_REST",
        "name": "Support desk (Iceberg)",
        "config": {
            "type": "ICEBERG_REST",
            "required": {"catalog_uri": "http://lab-polaris.classifyre-dev.svc:8181/api/catalog",
                         "auth_mode": "oauth2"},
            "masked": {"client_id": "root", "client_secret": "s3cr3t",
                       "storage_access_key_id": "lab-access-key",
                       "storage_secret_access_key": "lab-secret-key-0123456789"},
            "optional": {
                "connection": {"storage_s3_endpoint": S3,
                               "storage_s3_region": "us-east-1", "warehouse": "lab_polaris",
                               "oauth2_scope": "PRINCIPAL_ROLE:ALL", "access_delegation": "none"},
                "scope": {"include_namespaces": ["tarnwick"]},
            },
            "sampling": {"strategy": "ALL"},
            "detectors": DETECTORS,
        },
    },
    {
        "type": "POSTGRESQL",
        "name": "Loyalty (PostgreSQL)",
        "config": {
            "type": "POSTGRESQL",
            "required": {"host": "lab-shop-pg.classifyre-dev.svc", "port": 5432},
            "masked": {"username": "lab", "password": "lab-shop-pass"},
            "optional": {"scope": {"database": "tarnwick"}},
            "sampling": {"strategy": "ALL", "rows_per_page": 100},
            "detectors": DETECTORS,
        },
    },
]

DONE = ("COMPLETED", "ERROR", "WARNING", "STOPPED")


def workspace(admin: Api) -> None:
    root = Api(admin.username, workspace=None)
    found = next((n for n in root.call("GET", "namespaces") if n["slug"] == WS), None)
    body = {
        "name": "Tarnwick Outdoor",
        "description": (
            "Tarnwick Outdoor, an invented outdoor-gear retailer: Delta tables on S3, "
            "support tickets in Iceberg and a loyalty database in PostgreSQL, shared with "
            "a logistics partner."
        ),
    }
    if found:
        root.call("PATCH", f"namespaces/{found['id']}", json=body)
        return
    group = next(g for g in root.call("GET", "namespaces/owning-groups") if g["path"] == "/data-platform")
    root.call("POST", "namespaces", json={**body, "slug": WS, "ownerGroupId": group["id"]})
    print(f"created workspace {WS}; waiting for it")
    for _ in range(60):
        try:
            admin.call("GET", "sources")
            return
        except ApiError:
            time.sleep(3)
    sys.exit("workspace did not come up")


def upsert(admin: Api, only: list[str]) -> dict[str, str]:
    existing = {s["name"]: s["id"] for s in admin.call("GET", "sources")}
    ids = {}
    for body in SOURCES:
        if only and not any(word.lower() in body["name"].lower() for word in only):
            continue
        if body["name"] in existing:
            admin.call("PUT", f"sources/{existing[body['name']]}", json=body)
            ids[body["name"]] = existing[body["name"]]
        else:
            ids[body["name"]] = admin.call("POST", "sources", json=body)["id"]
        print(f"source {body['name']}: {ids[body['name']]}")
    return ids


def scan(admin: Api, name: str, source_id: str) -> None:
    started = time.monotonic()
    run = admin.call("POST", f"sources/{source_id}/run", json={"forceFullRescan": True})
    while True:
        try:
            status = admin.call("GET", f"runners/{run['id']}")
        except Exception as error:  # noqa: BLE001 - the dev API restarts on source edits
            print(f"  (polling {name}: {error!s:.80}; retrying)")
            time.sleep(5)
            continue
        if status["status"] in DONE:
            break
        time.sleep(4)
    print(f"{name}: {status['status']} in {time.monotonic() - started:.0f}s, findings={status.get('totalFindings')}"
          + (f" error={status.get('errorMessage')}" if status.get("errorMessage") else ""))


if __name__ == "__main__":
    args = sys.argv[1:]
    admin = as_admin()
    workspace(admin)
    ids = upsert(admin, [a for a in args if a != "--scan"])
    if "--scan" in args:
        for name, source_id in ids.items():
            scan(admin, name, source_id)
