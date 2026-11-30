"""Create the Quillmere workspace, its detectors and its three sources.

    development/quillmere-payroll/run.sh workspace.py [--scan] [name…]

Detectors and sources are matched by key and name, so a rerun updates them in
place. A detector's column level is left alone here: ``govern.py levels`` sets
it, so the demo can show a column before and after.
"""

from __future__ import annotations

import json
import sys
import time
from typing import Any

from qm import ADMIN, OWNER, WS, Api, ApiError, groups
from sf import Salesforce, env

BUILT_IN = [{"type": "PII", "enabled": True}, {"type": "SECRETS", "enabled": True}]
DONE = ("COMPLETED", "ERROR", "WARNING", "STOPPED")

DETECTORS: list[dict[str, Any]] = [
    {
        "key": "bank_change_code",
        "name": "Bank-change code",
        "description": "The code a customer quotes to change the account their payroll is paid from. "
                       "Whoever has it can ask for a payroll to be redirected.",
        "pipelineSchema": {
            "type": "REGEX",
            "patterns": {"bank_change_code": {
                "pattern": r"\bBCA-[A-Z0-9]{4}-[A-Z0-9]{4}\b",
                "description": "BCA-XXXX-XXXX", "severity": "critical"}},
        },
    },
    {
        "key": "deal_terms",
        "name": "Competitors and discounts in deal notes",
        "description": "Competing vendors and discounts mentioned in opportunity notes.",
        "pipelineSchema": {
            "type": "GLINER2",
            # A model reads slowly: it gets the deal notes, not every object.
            "scope": {"metadata": {"object_name": "Opportunity"}},
            "entities": {
                "competing vendor": {"description": "A rival software company named in a sales note"},
                "discount": {"description": "A percentage off the price offered or asked for"},
            },
            "validation": {
                "confidence_threshold": 0.7,
                # A table's rows also hold ids, amounts and true/false: without
                # these rules the model takes some of them for names or discounts.
                "rules": [
                    {"field": "competing vendor", "type": "regex", "pattern": r"^[A-Z][A-Za-z .&'-]+$"},
                    {"field": "discount", "type": "regex", "pattern": r"^\d{1,2}(\.\d+)?\s?%$"},
                ],
            },
            "severity_map": [{"pattern": "vendor|discount", "severity": "medium"}],
        },
    },
    {
        "key": "data_domain",
        "name": "Data domain",
        "description": "Which team's data an asset is, from Quillmere's ownership register.",
        "pipelineSchema": {"type": "TAG", "label": "Data domain", "severity": "info"},
    },
]

#: Salesforce object → who answers for its data.
REGISTER = {
    "Account": "Customer master / Revenue Operations",
    "Contact": "Customer master / Revenue Operations",
    "Lead": "Demand / Marketing",
    "Opportunity": "Revenue / Sales",
    "Case": "Support / Customer Care",
}

AUGMENT = '''\
import json

PRODUCT_CUSTOMERS = "postgres://lab-shop-pg.classifyre-dev.svc/quillmere_product/product/customers"


def setup():
    ctx.state["register"] = json.loads(ctx.var("register"))


def augment(asset):
    domain = ctx.state["register"].get(asset.name)
    if not domain:
        return
    asset.tag("data_domain", domain)
    asset.set("data_domain", domain)
    if asset.name == "Account":
        # The same customer in the product database, by Customer_Ref__c.
        yield references(
            asset.ref,
            Ref.urn(PRODUCT_CUSTOMERS),
            evidence={"from": "Customer_Ref__c", "to": "customer_ref"},
        )
'''


def sources(detector_ids: dict[str, str]) -> list[dict[str, Any]]:
    cfg = env()
    Salesforce("reader")  # fail here, clearly, if the read-only login is refused
    return [
        {
            "type": "SALESFORCE",
            "name": "Salesforce",
            "config": {
                "type": "SALESFORCE",
                "required": {"instance_url": cfg["SF_INSTANCE_URL"]},
                # The read-only login. The writer's is never stored in Classifyre.
                "masked": {"client_id": cfg["SF_READER_CLIENT_ID"],
                           "client_secret": cfg["SF_READER_CLIENT_SECRET"]},
                "optional": {"scope": {
                    "include_objects": list(REGISTER),
                    # This org has only Salesforce's own sample reports.
                    "include_reports": False, "include_dashboards": False,
                }},
                "sampling": {"strategy": "ALL", "rows_per_page": 100},
                "detectors": BUILT_IN,
                "custom_detectors": [detector_ids["bank_change_code"], detector_ids["deal_terms"]],
                "augmentation": {
                    "enabled": True,
                    "variables": {"register": json.dumps(REGISTER)},
                    "notebook": {"cells": [{"id": "augment", "type": "code", "source": AUGMENT}]},
                },
            },
        },
        {
            "type": "POSTGRESQL",
            "name": "Product database",
            "config": {
                "type": "POSTGRESQL",
                "required": {"host": "lab-shop-pg.classifyre-dev.svc", "port": 5432},
                "masked": {"username": "lab", "password": "lab-shop-pass"},
                "optional": {"scope": {"database": "quillmere_product"}},
                "sampling": {"strategy": "ALL", "rows_per_page": 100},
                "detectors": BUILT_IN,
            },
        },
        {
            "type": "ICEBERG_REST",
            "name": "Billing lakehouse",
            "config": {
                "type": "ICEBERG_REST",
                "required": {"catalog_uri": "http://lab-polaris.classifyre-dev.svc:8181/api/catalog",
                             "auth_mode": "oauth2"},
                "masked": {"client_id": "root", "client_secret": "s3cr3t",
                           "storage_access_key_id": "lab-access-key",
                           "storage_secret_access_key": "lab-secret-key-0123456789"},
                "optional": {
                    "connection": {"storage_s3_endpoint": "http://lab-s3.classifyre-dev.svc:9000",
                                   "storage_s3_region": "us-east-1", "warehouse": "lab_polaris",
                                   "oauth2_scope": "PRINCIPAL_ROLE:ALL", "access_delegation": "none"},
                    "scope": {"include_namespaces": ["quillmere_billing"]},
                },
                "sampling": {"strategy": "ALL"},
                "detectors": BUILT_IN,
            },
        },
    ]


def workspace(admin: Api) -> None:
    root = Api(ADMIN, workspace=None)
    body = {
        "name": "Quillmere Payroll · Renewals at risk",
        "description": "Which renewals are at risk? Live Salesforce, the product database and "
                       "billing, answered with one set of access rules.",
    }
    found = next((n for n in root.call("GET", "namespaces") if n["slug"] == WS), None)
    if found:
        root.call("PATCH", f"namespaces/{found['id']}", json=body)
        return
    root.call("POST", "namespaces", json={**body, "slug": WS, "ownerGroupId": groups()["/data-platform"]})
    for _ in range(60):
        try:
            admin.call("GET", "sources")
            break
        except ApiError:
            time.sleep(3)
    else:
        sys.exit("workspace did not come up")
    # Over the API an owning group gets no role by itself: the data platform
    # team runs the workspace.
    admin.call("POST", "access/grants", json={
        "subjectType": "group", "subjectId": groups()["/data-platform"], "roleKey": "workspace-admin"})
    print(f"created workspace {WS}")


def detectors(api: Api) -> dict[str, str]:
    have = {d["key"]: d for d in api.call("GET", "custom-detectors?includeInactive=true")}
    ids = {}
    for body in DETECTORS:
        found = have.get(body["key"])
        saved = (api.call("PATCH", f"custom-detectors/{found['id']}", json=body) if found
                 else api.call("POST", "custom-detectors", json=body))
        ids[body["key"]] = saved["id"]
        print(f"detector {body['key']}: level={saved['columnClassification']}")
    return ids


def upsert(api: Api, bodies: list[dict[str, Any]], only: list[str]) -> dict[str, str]:
    have = {s["name"]: s["id"] for s in api.call("GET", "sources")}
    ids = {}
    for body in bodies:
        if only and not any(word.lower() in body["name"].lower() for word in only):
            continue
        name = body["name"]
        if name in have:
            api.call("PUT", f"sources/{have[name]}", json=body)
            ids[name] = have[name]
        else:
            ids[name] = api.call("POST", "sources", json=body)["id"]
        print(f"source {name}: {ids[name]}")
    return ids


def scan(api: Api, name: str, source_id: str) -> bool:
    started = time.monotonic()
    run = api.call("POST", f"sources/{source_id}/run", json={"forceFullRescan": True})
    while True:
        try:
            status = api.call("GET", f"runners/{run['id']}")
        except Exception as error:  # noqa: BLE001 - the dev API restarts on source edits
            print(f"  (polling {name}: {error!s:.80}; retrying)")
            time.sleep(5)
            continue
        if status["status"] in DONE:
            break
        time.sleep(4)
    print(f"{name}: {status['status']} in {time.monotonic() - started:.0f}s, "
          f"findings={status.get('totalFindings')}"
          + (f" error={status.get('errorMessage')}" if status.get("errorMessage") else ""))
    return status["status"] in ("COMPLETED", "WARNING")


if __name__ == "__main__":
    args = sys.argv[1:]
    admin = Api(ADMIN)
    workspace(admin)
    owner = Api(OWNER)
    ids = upsert(owner, sources(detectors(owner)), [a for a in args if not a.startswith("--")])
    for name, source_id in ids.items():
        result = owner.call("POST", f"sources/{source_id}/test")
        print(f"test {name}: {result.get('status')} {result.get('message')}")
    if "--scan" in args and not all([scan(owner, name, sid) for name, sid in ids.items()]):
        sys.exit(1)
