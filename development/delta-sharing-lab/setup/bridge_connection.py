"""A SQL connection of Ben's just for the Delta Sharing bridge (bridge/), so
the read record names the bridge: one connection per thing that reads.

    uv run --with httpx --with pyarrow python setup/bridge_connection.py
Writes work/bridge/connection.json (user, password) for bridge.json.
"""

from __future__ import annotations

import json
from pathlib import Path

from tw import Api

DS = "shared.partners.eu_deliveries"
NAME = "Delta Sharing bridge"
OUT = Path(__file__).resolve().parent.parent / "work" / "bridge" / "connection.json"

ben = Api("ben.okafor")
for c in ben.call("GET", "data-connections")["items"]:
    if c.get("name") == NAME and not c.get("revokedAt"):
        ben.call("POST", f"data-connections/{c['id']}/revoke", json={})
made = ben.call("POST", "data-connections", json={
    "name": NAME, "expiresInDays": 30, "scope": [f"asset:{ben.catalog()[DS]['assetId']}"]})
OUT.write_text(json.dumps({"username": made["connection"]["username"], "password": made["password"],
                           "expiresAt": made["connection"].get("expiresAt")}, indent=1))
print("connection", made["connection"]["username"], made["connection"].get("expiresAt"))
