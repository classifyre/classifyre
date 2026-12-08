"""The recipient side: Pellbrook Logistics' workspace, with the Delta share
Tarnwick sent them as a source (endpoint + bearerToken from work/profile.json).

    uv run --with httpx --with pyarrow python setup/pellbrook.py [--scan]
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

os.environ.setdefault("WORKSPACE", "pellbrook")
os.environ.setdefault("ORG", "pellbrook")

from tw import Api, ApiError  # noqa: E402
from workspace import scan  # noqa: E402

WS = os.environ["WORKSPACE"]
PROFILE = Path(__file__).resolve().parent.parent / "work" / "profile.json"


def source_body(profile_path: Path = PROFILE, name: str = "Tarnwick partner share (Delta Sharing)") -> dict:
    profile = json.loads(profile_path.read_text())
    return {
        "type": "DELTA_SHARING",
        "name": name,
        "config": {
            "type": "DELTA_SHARING",
            "required": {"endpoint": profile["endpoint"]},
            "masked": {"bearer_token": profile["bearerToken"]},
            # The lab's OpenSharing speaks plain HTTP on the k3d network.
            "optional": {"connection": {"allow_http": True, "allow_private_network": True}},
            "sampling": {"strategy": "RANDOM", "rows_per_page": 500},
            "detectors": [{"type": "PII", "enabled": True}, {"type": "SECRETS", "enabled": True}],
        },
    }


def workspace(admin: Api) -> None:
    root = Api(admin.username, workspace=None)
    body = {
        "name": "Pellbrook Logistics",
        "description": "Pellbrook Logistics: the data other companies share with us.",
    }
    found = next((n for n in root.call("GET", "namespaces") if n["slug"] == WS), None)
    if found:
        root.call("PATCH", f"namespaces/{found['id']}", json=body)
        return
    group = next(g for g in root.call("GET", "namespaces/owning-groups") if g["path"] == "/admins")
    root.call("POST", "namespaces", json={**body, "slug": WS, "ownerGroupId": group["id"]})
    for _ in range(60):
        try:
            admin.call("GET", "sources")
            return
        except ApiError:
            time.sleep(3)
    sys.exit("workspace did not come up")


def analysts(admin: Api) -> None:
    """Lena (route analyst) may read the share's rows, masked: the protocol has
    no masks, so Pellbrook adds its own for its own people."""
    gid = {g["path"]: g["id"] for g in Api(admin.username, None).call("GET", "namespaces/owning-groups")}
    source_id = next(s["id"] for s in admin.call("GET", "sources") if s["type"] == "DELTA_SHARING")
    have = {(g.get("subjectId"), g.get("roleKey")) for g in admin.call("GET", "access/grants")}
    for body in ({"subjectType": "group", "subjectId": gid["/route-analysts"], "roleKey": "viewer"},
                 {"subjectType": "group", "subjectId": gid["/route-analysts"], "roleKey": "data-reader",
                  "scopeType": "source", "resourceId": source_id}):
        if (body["subjectId"], body["roleKey"]) not in have:
            admin.call("POST", "access/grants", json=body)
            print("grant", body["roleKey"])


if __name__ == "__main__":
    admin = Api("ben.okafor")
    workspace(admin)
    body = source_body()
    existing = {s["name"]: s["id"] for s in admin.call("GET", "sources")}
    if body["name"] in existing:
        admin.call("PUT", f"sources/{existing[body['name']]}", json=body)
        source_id = existing[body["name"]]
    else:
        source_id = admin.call("POST", "sources", json=body)["id"]
    print("source", source_id)
    if "--scan" in sys.argv:
        scan(admin, body["name"], source_id)
    analysts(admin)
