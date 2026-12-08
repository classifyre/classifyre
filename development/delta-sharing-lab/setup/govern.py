"""Tarnwick Outdoor's governance, mirroring what the Delta share gave Pellbrook:

* roles   — Mara (tenant admin): Jonas owns every source, /privacy-office
            stewards, /data-platform is custodian.
* columns — Eva (privacy officer, steward): e-mail as a deterministic hash (joins
            still work), IBAN last four, phone and name redacted, country clear.
* grants  — Mara: /data-platform runs the workspace, /privacy-office views it,
            the partner group gets Data consumer only (sees just what is shared
            with it), expiring 31 Jan 2027.
* rows    — Jonas: the partner sees EU rows only; the data platform sees all.
* dataset — Jonas publishes shared.partners.eu_deliveries for the partner group,
            with its own row rules: a dataset reads its inputs as its owning
            group, so the partner's EU filter lives on the dataset.

    uv run --with httpx --with pyarrow python setup/govern.py [step …]

Safe to rerun.
"""

from __future__ import annotations

import json
import sys
from typing import Any

from tw import Api, ApiError, as_admin

LAKE = "tarnwick_lake_delta_on_s3.sales"
LOYALTY = "loyalty_postgresql.loyalty"
SUPPORT = "support_desk_iceberg.tarnwick"
EXPIRES = "2027-01-31T23:59:59.000Z"

COLUMNS: dict[str, dict[str, dict[str, Any]]] = {
    f"{LAKE}.customers": {
        "email": {"access": "mask", "maskKind": "hash"},
        "iban": {"access": "mask", "maskKind": "partial"},
        "phone": {"access": "mask", "maskKind": "redact"},
        "full_name": {"access": "mask", "maskKind": "redact"},
        "country": {"classification": "internal", "access": "clear"},
    },
}

ROWS = {
    f"{LAKE}.customers": [("/data-platform", []), ("/privacy-office", []),
                          ("/partners/partner-pellbrook", [("region", "in", ["EU"])])],
    f"{LAKE}.orders": [("/data-platform", []), ("/privacy-office", []),
                       ("/partners/partner-pellbrook", [("region", "in", ["EU"])])],
}

DATASET_SQL = f"""
SELECT
  o.order_id,
  o.order_date,
  o.sku,
  o.quantity,
  o.amount_eur,
  o.region,
  c.email            AS customer_email,
  c.country,
  m.tier             AS loyalty_tier,
  count(t.ticket_id) AS open_tickets
FROM {LAKE}.orders o
JOIN {LAKE}.customers c ON c.customer_id = o.customer_id
LEFT JOIN {LOYALTY}.members m ON m.customer_id = o.customer_id
LEFT JOIN {SUPPORT}.support_tickets t ON t.customer_id = o.customer_id
GROUP BY ALL
""".strip()


def gids() -> dict[str, str]:
    return {g["path"]: g["id"] for g in Api("mara.lind", None).call("GET", "namespaces/owning-groups")}


def roles() -> None:
    mara = as_admin()
    gid = gids()
    jonas = mara.call("GET", "governance/principals?q=jonas")[0]["ref"]
    for source in mara.call("GET", "sources"):
        sid = source["id"]
        have = {(r["role"], r["principal"]["ref"])
                for r in mara.call("GET", f"sources/{sid}/governance").get("roles", [])}
        for role, ref in [("OWNER", jonas), ("STEWARD", f"group:{gid['/privacy-office']}"),
                          ("CUSTODIAN", f"group:{gid['/data-platform']}")]:
            if (role, ref) not in have:
                mara.call("POST", f"sources/{sid}/governance/roles", json={"role": role, "principalRef": ref})
                print(f"{source['name']}: {role}")


def columns() -> None:
    eva = Api("eva.berger")
    catalog = as_admin().catalog()
    for table, cols in COLUMNS.items():
        for column, body in cols.items():
            try:
                eva.call("PUT", f"assets/{catalog[table]['assetId']}/columns/{column}", json=body)
                print(f"{table}.{column}: {body}")
            except ApiError as error:
                print(f"{table}.{column}: REFUSED {error}")


def grants() -> None:
    mara = as_admin()
    gid = gids()
    existing = {(g.get("subjectId"), g.get("roleKey")) for g in mara.call("GET", "access/grants")}
    bodies = [
        {"subjectType": "group", "subjectId": gid["/data-platform"], "roleKey": "workspace-admin"},
        {"subjectType": "group", "subjectId": gid["/privacy-office"], "roleKey": "viewer"},
        {"subjectType": "group", "subjectId": gid["/partners/partner-pellbrook"],
         "roleKey": "data-consumer", "expiresAt": EXPIRES},
    ]
    for body in bodies:
        if (body["subjectId"], body["roleKey"]) in existing:
            continue
        mara.call("POST", "access/grants", json=body)
        print(f"grant {body['roleKey']} → {body['subjectId'][:8]}")


def rows() -> None:
    jonas = Api("jonas.huber")
    gid = gids()
    catalog = as_admin().catalog()
    for table, rules in ROWS.items():
        body = {"enabled": True, "rules": [
            {"principalRef": f"group:{gid[group]}",
             "conditions": [{"column": c, "op": op, "values": v} for c, op, v in conds]}
            for group, conds in rules]}
        try:
            jonas.call("PUT", f"assets/{catalog[table]['assetId']}/rows", json=body)
            print(f"{table}: {len(rules)} row rules")
        except ApiError as error:
            print(f"{table}: REFUSED {error}")


def dataset() -> None:
    jonas = Api("jonas.huber")
    gid = gids()
    described = jonas.call("POST", "shared-datasets/describe",
                           json={"sql": DATASET_SQL, "owningGroupId": gid["/data-platform"]})
    print("described", len(described.get("columns", [])), "columns")
    found = [d for d in jonas.call("GET", "shared-datasets") if d.get("name") == "eu_deliveries"]
    if found:
        current = jonas.call("GET", f"shared-datasets/{found[0]['assetId']}")
        if (current.get("sql") or "").strip() != DATASET_SQL:
            jonas.call("PATCH", f"shared-datasets/{found[0]['assetId']}", json={"sql": DATASET_SQL})
            print("dataset: new version")
            dataset_rows()
        else:
            print("dataset exists")
        dataset_rows()
        return
    body = {
        "name": "eu_deliveries", "domain": "partners",
        "description": "Orders Pellbrook Logistics delivers: one row per order with the customer's "
                       "hashed e-mail, loyalty tier and open support tickets. Masks and EU row "
                       "filter inherited from the source tables.",
        "sql": DATASET_SQL, "owningGroupId": gid["/data-platform"],
        "audience": [{"groupId": gid["/partners/partner-pellbrook"], "roleKey": "data-reader"}],
    }
    try:
        made = jonas.call("POST", "shared-datasets", json=body)
        print("shared:", made.get("id"), made.get("sqlName") or made.get("name"))
    except ApiError as error:
        print("REFUSED", error)
    dataset_rows()


def dataset_rows() -> None:
    jonas = Api("jonas.huber")
    gid = gids()
    ds = next(d for d in jonas.call("GET", "shared-datasets") if d["name"] == "eu_deliveries")
    body = {"enabled": True, "rules": [
        {"principalRef": f"group:{gid['/data-platform']}", "conditions": []},
        {"principalRef": f"group:{gid['/privacy-office']}", "conditions": []},
        {"principalRef": f"group:{gid['/partners/partner-pellbrook']}",
         "conditions": [{"column": "region", "op": "in", "values": ["EU"]}]}]}
    jonas.call("PUT", f"assets/{ds['assetId']}/rows", json=body)
    print("eu_deliveries: 3 row rules (partner: EU only)")


if __name__ == "__main__":
    for step in sys.argv[1:] or ["roles", "columns", "grants", "rows", "dataset"]:
        print(f"── {step}")
        globals()[step]()
