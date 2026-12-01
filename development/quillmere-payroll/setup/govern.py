"""Who owns what, how each column shows, who reads which tables and rows.

    development/quillmere-payroll/run.sh govern.py [roles|levels|columns|grants|rows|query] …

Each step is done by the person who would do it at Quillmere:

* roles   — Mara (tenant admin): Idris owns every source, /privacy-office
            stewards them, /data-platform is their custodian.
* levels  — Idris (workspace admin): what the company's own detectors make a
            column. This alone masks the bank-change codes, without a scan.
* columns — Lena (steward): corrects what the scan got wrong, adds what no
            detector knows, and chooses how each column is masked.
* grants  — Mara: Viewer for the teams, Data reader (masked or not) on tables.
* rows    — Idris (owner): West sees West.
* query   — Nora saves the renewals question.

Safe to rerun: everything is set to the same values again.
"""

from __future__ import annotations

import sys
from typing import Any

from qm import ADMIN, KIT, OWNER, STEWARD, Api, ApiError, groups, user_ref

SF = "salesforce.objects"
INVOICES = "billing_lakehouse.quillmere_billing.invoices"
CUSTOMERS = "product_database.product.customers"
SOURCES = ("salesforce", "product_database", "billing_lakehouse")

LEVELS = {"bank_change_code": "sensitive", "deal_terms": "confidential"}

INTERNAL = {"classification": "internal"}
HASH = {"access": "mask", "maskKind": "hash"}
LAST_FOUR = {"access": "mask", "maskKind": "partial"}

# table → column → body of PUT assets/:id/columns/:name
COLUMNS: dict[str, dict[str, dict[str, Any]]] = {
    f"{SF}.account": {
        # Company names, sites and countries are not personal data.
        "Name": INTERNAL, "Website": INTERNAL, "BillingCountry": INTERNAL, "BillingCountryCode": INTERNAL,
        "Phone": LAST_FOUR,
        "Billing_Email__c": HASH,
        # The detector masks it. The steward goes further: not even people who
        # read accounts in clear see it, only the owner and the stewards.
        "Bank_Change_Code__c": {"access": "restrict"},
    },
    f"{SF}.contact": {
        # The scan recognises first names and full names, not a column of
        # surnames alone.
        "LastName": {"classification": "personal"},
        "Email": HASH, "Phone": LAST_FOUR, "MobilePhone": LAST_FOUR,
    },
    f"{SF}.lead": {"LastName": {"classification": "personal"}, "Email": HASH, "Phone": LAST_FOUR},
    f"{SF}.case": {
        # A key in two cases makes this column secret, which hides it. Its SSNs
        # and codes must stay unreadable, but people may see that a case has
        # text. Not "identifiers removed": that mask does not know BCA codes.
        "Description": {"access": "mask", "maskKind": "redact"},
        # Salesforce copies the contact's details onto every case.
        "ContactEmail": HASH, "ContactPhone": LAST_FOUR, "ContactMobile": LAST_FOUR,
        # No detector recognises these: a person has to say what they are.
        "Account_Number__c": {"classification": "sensitive", **LAST_FOUR},
        "Routing_Number__c": {"classification": "sensitive", **LAST_FOUR},
    },
    f"{SF}.opportunity": {
        "Name": INTERNAL,
        "Discount_Floor__c": {"classification": "confidential", "access": "hide"},
        # "Confidential" is only a label, so the steward also sets the mask.
        "Description": {"access": "mask", "maskKind": "redact"},
    },
    INVOICES: {
        "billing_email": HASH,
        "bank_account": {"classification": "sensitive", **LAST_FOUR},
    },
    CUSTOMERS: {"customer_name": INTERNAL},
}

VIEWERS = ("/privacy-office", "/revops", "/sales", "/finance")
# Answers dataset requests: it reads every row, so a dataset it owns does too.
PUBLISHERS = ("/revops",)

# (group, role, "asset" | "source", SQL name)
DATA_GRANTS = [
    *[("/revops", "data-reader", "source", name) for name in SOURCES],
    *[("/sales/sales-west", "data-reader-unmasked", "asset", f"{SF}.{t}")
      for t in ("account", "contact", "opportunity")],
    ("/finance", "data-reader", "asset", INVOICES),
    # Stewards read in clear but still need a grant to query.
    *[("/privacy-office", "data-reader", "source", name) for name in SOURCES],
]

# table → [(group, [(column, op, values)])]; no condition gives every row.
ROWS = {
    f"{SF}.{table}": [
        ("/revops", []),
        ("/sales/sales-west", [("Region__c", "in", ["West"])]),
    ]
    for table in ("account", "contact", "opportunity")
}


def roles() -> None:
    admin = Api(ADMIN)
    gid = groups()
    wanted = [("OWNER", user_ref(OWNER)), ("STEWARD", f"group:{gid['/privacy-office']}"),
              ("CUSTODIAN", f"group:{gid['/data-platform']}")]
    sources = {s["sqlName"]: s["id"] for s in admin.call("GET", "data-query/catalog")["sources"]}
    for name in SOURCES:
        current = admin.call("GET", f"sources/{sources[name]}/governance").get("roles", [])
        have = {(r["role"], r["principal"]["ref"]) for r in current}
        for role, ref in wanted:
            if (role, ref) not in have:
                admin.call("POST", f"sources/{sources[name]}/governance/roles",
                           json={"role": role, "principalRef": ref})
                print(f"{name}: {role} {ref.split(':')[0]}")


def levels() -> None:
    owner = Api(OWNER)
    ids = {d["key"]: d["id"] for d in owner.call("GET", "custom-detectors")}
    for key, level in LEVELS.items():
        saved = owner.call("PATCH", f"custom-detectors/{ids[key]}", json={"columnClassification": level})
        print(f"{key}: {saved['columnClassification']}")


def columns() -> None:
    steward = Api(STEWARD)
    catalog = Api(OWNER).catalog()
    refused = []
    for table, settings in COLUMNS.items():
        for column, body in settings.items():
            try:
                steward.call("PUT", f"assets/{catalog[table]['assetId']}/columns/{column}",
                             json={**body, "reviewClassification": True})
            except ApiError as error:
                refused.append(f"{table}.{column}: {error}")
        print(f"{table}: {len(settings)} columns")
    if refused:
        sys.exit("refused:\n  " + "\n  ".join(refused))


def grants() -> None:
    admin = Api(ADMIN)
    gid = groups()
    tables = Api(OWNER).catalog()
    sources = {s["sqlName"]: s["id"] for s in admin.call("GET", "data-query/catalog")["sources"]}
    # A grant on one source or table names it as "<workspace>/<id>".
    have = {(g["subjectId"], g["roleKey"],
             g["scopeId"].rpartition("/")[2] if g["scopeType"] in ("source", "asset") else None)
            for g in admin.call("GET", "access/grants")}
    bodies: list[dict[str, Any]] = [
        {"subjectType": "group", "subjectId": gid[g], "roleKey": role}
        for role, members in (("viewer", VIEWERS), ("dataset-publisher", PUBLISHERS)) for g in members]
    for group, role, scope, name in DATA_GRANTS:
        bodies.append({"subjectType": "group", "subjectId": gid[group], "roleKey": role, "scopeType": scope,
                       "resourceId": tables[name]["assetId"] if scope == "asset" else sources[name]})
    for body in bodies:
        if (body["subjectId"], body["roleKey"], body.get("resourceId")) in have:
            continue
        try:
            admin.call("POST", "access/grants", json=body)
        except ApiError as error:
            if error.status != 409:  # already there
                raise
            continue
        print(f"granted {body['roleKey']} ({body.get('scopeType', 'workspace')})")


def rows() -> None:
    owner = Api(OWNER)
    gid = groups()
    catalog = owner.catalog()
    for table, rules in ROWS.items():
        owner.call("PUT", f"assets/{catalog[table]['assetId']}/rows", json={"enabled": True, "rules": [
            {"principalRef": f"group:{gid[group]}",
             "conditions": [{"column": c, "op": op, "values": v} for c, op, v in conditions]}
            for group, conditions in rules]})
        print(f"{table}: {len(rules)} rules")


def query() -> None:
    nora = Api("nora.castell")
    sql = (KIT / "renewals_at_risk.sql").read_text()
    body = {"name": "Renewals at risk", "sql": sql,
            "description": "Renewals closing in 90 days where use fell, an invoice is overdue and "
                           "three or more cases are open."}
    saved = nora.call("GET", "saved-queries")
    items = saved if isinstance(saved, list) else saved.get("items", [])
    found = next((q for q in items if q["name"] == body["name"]), None)
    if found:
        nora.call("PATCH", f"saved-queries/{found['id']}", json=body)
    else:
        nora.call("POST", "saved-queries", json=body)
    print("saved: Renewals at risk")


if __name__ == "__main__":
    for step in sys.argv[1:] or ["roles", "levels", "columns", "grants", "rows", "query"]:
        print(f"── {step}")
        globals()[step]()
