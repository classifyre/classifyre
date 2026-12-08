"""The provider checks its own share: Tarnwick adds the share it gives Pellbrook
as a Delta Sharing source in its own workspace (a recipient of its own,
recipient/self_check.sh), scans it, and sees each shared table linked back to
the Delta table in its bucket it is served from.

    docker compose exec recipient sh /work/self_check.sh
    uv run --with httpx --with pyarrow python setup/self_check.py [--scan]
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

# Tarnwick's workspace and organisation (pellbrook.py defaults to Pellbrook's).
os.environ["WORKSPACE"] = "tarnwick"
os.environ["ORG"] = "tarnwick"

from pellbrook import source_body  # noqa: E402
from tw import as_admin  # noqa: E402
from workspace import scan  # noqa: E402

PROFILE = Path(__file__).resolve().parent.parent / "work" / "self-check-profile.json"
NAME = "Our partner share, as Pellbrook reads it"

if __name__ == "__main__":
    admin = as_admin()
    body = source_body(PROFILE, NAME)
    existing = {s["name"]: s["id"] for s in admin.call("GET", "sources")}
    if NAME in existing:
        admin.call("PUT", f"sources/{existing[NAME]}", json=body)
        source_id = existing[NAME]
    else:
        source_id = admin.call("POST", "sources", json=body)["id"]
    print("source", source_id)
    if "--scan" in sys.argv:
        scan(admin, NAME, source_id)
