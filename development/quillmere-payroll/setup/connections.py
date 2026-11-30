"""A SQL connection for Nora, as she would make one for a BI tool.

    development/quillmere-payroll/run.sh connections.py

Idris (owner) opens the tables to SQL connections, Nora makes her own. Its
password and the gateway's CA go to the gitignored .runs/.
"""

from __future__ import annotations

import json

from qm import KIT, OWNER, Api

TABLES = [*(f"salesforce.objects.{t}" for t in ("account", "contact", "opportunity", "case")),
          "product_database.product.customers", "product_database.product.usage_monthly",
          "billing_lakehouse.quillmere_billing.invoices"]
NAME = "BI tool"

if __name__ == "__main__":
    owner, nora = Api(OWNER), Api("nora.castell")
    catalog = owner.catalog()
    exposed = {(e["type"], e["id"]) for e in owner.call("GET", "data-connections/exposures")}
    for table in TABLES:
        asset = catalog[table]["assetId"]
        if ("asset", asset) not in exposed:
            owner.call("PUT", f"assets/{asset}/data-connections/exposure", json={"open": True})
    for old in nora.call("GET", "data-connections")["items"]:
        if old.get("name") == NAME and not old.get("revokedAt"):
            nora.call("POST", f"data-connections/{old['id']}/revoke", json={})
    mine = nora.catalog()
    made = nora.call("POST", "data-connections", json={
        "name": NAME, "expiresInDays": 30, "scope": [f"asset:{mine[t]['assetId']}" for t in TABLES]})
    runs = KIT / ".runs"
    runs.mkdir(exist_ok=True)
    secret = runs / "connections.json"
    secret.touch(mode=0o600)
    secret.write_text(json.dumps({"nora.castell": {
        "username": made["connection"]["username"], "password": made["password"]}}))
    (runs / "ca.crt").write_text(owner.call("GET", "data-connections/endpoint")["caCertificate"])
    print(f"connection for nora.castell over {len(TABLES)} tables")
