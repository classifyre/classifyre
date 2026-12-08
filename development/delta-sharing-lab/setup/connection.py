"""Ben's own SQL connection to the shared dataset: Jonas opens the dataset and
its inputs to connections, Ben makes a personal, expiring login (TLS 1.3 only).

    uv run --with httpx --with pyarrow python setup/connection.py
Writes work/connection.json (user, password, CA) for psql.
"""

from __future__ import annotations

import json
from pathlib import Path

from govern import LAKE, LOYALTY, SUPPORT
from tw import Api, ApiError

DS = "shared.partners.eu_deliveries"
OPEN = [f"{LAKE}.customers", f"{LAKE}.orders", f"{LOYALTY}.members", f"{SUPPORT}.support_tickets", DS]
OUT = Path(__file__).resolve().parent.parent / "work" / "connection.json"

jonas = Api("jonas.huber")
catalog = jonas.catalog()
exposed = {(e["type"], e["id"]) for e in jonas.call("GET", "data-connections/exposures")}
for name in OPEN:
    asset = catalog[name]["assetId"]
    if ("asset", asset) not in exposed:
        try:
            jonas.call("PUT", f"assets/{asset}/data-connections/exposure", json={"open": True})
            print("opened", name)
        except ApiError as error:
            print("open", name, error)
endpoint = jonas.call("GET", "data-connections/endpoint")
ben = Api("ben.okafor")
for c in ben.call("GET", "data-connections")["items"]:
    if c.get("name") == "Pellbrook route planner" and not c.get("revokedAt"):
        ben.call("POST", f"data-connections/{c['id']}/revoke", json={})
cat = ben.catalog()
made = ben.call("POST", "data-connections", json={
    "name": "Pellbrook route planner", "expiresInDays": 30, "scope": [f"asset:{cat[DS]['assetId']}"]})
OUT.write_text(json.dumps({"username": made["connection"]["username"], "password": made["password"],
                           "expiresAt": made["connection"].get("expiresAt"),
                           "ca": endpoint.get("caCertificate"), "database": "tarnwick"}, indent=1))
print("connection", made["connection"]["username"], made["connection"].get("expiresAt"))
