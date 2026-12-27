"""Fennmark Supply: the workspace that metrics and business objects are tried in.

    development/metrics-lab/run.sh lab.py [create sources govern products]

Uses the client of the showcase kit (../showcase/setup/sc.py) with the people of
iam.sh. Every step can be repeated.
"""

from __future__ import annotations

import os
import sys
import time
from pathlib import Path
from typing import Any

os.environ.setdefault("ORG_ALIAS", "fennmark")
os.environ.setdefault("SHOWCASE_PASSWORD", os.environ.get("LAB_PASSWORD", "Metrics-Lab-2026"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "showcase" / "setup"))

import sc  # noqa: E402
from sc import HASH, REDACT, Api, ApiError  # noqa: E402

SIGNE = "signe.aldous"    # tenant admin
TILO = "tilo.brackmann"   # data platform: owns the sources, builds the products
PETRA = "petra.iversen"   # analyst: reads the products, masks apply
COLM = "colm.hadley"      # controlling: reads in clear
NOOR = "noor.beekman"     # sales north: sees the rows of one region
EDDA = "edda.ruiter"      # partner: no access
sc.ADMIN, sc.PLATFORM, sc.STEWARD = SIGNE, TILO, TILO

SLUG = "metrics-lab"
ws = sc.Workspace.__new__(sc.Workspace)
ws.slug = SLUG
ws.admin, ws.platform, ws.steward = (Api(who, SLUG) for who in (SIGNE, TILO, TILO))

SAMPLE = {"strategy": "RANDOM", "rows_per_page": 50}
SOURCES = [
    sc.source("Shop", "POSTGRESQL", {"host": "odbc-smoke-postgres.classifyre-dev.svc", "port": 5432},
              {"username": "admin", "password": "admin"}, {"scope": {"database": "metrics_lab"}}, sampling=SAMPLE),
    sc.source("Files", "S3_COMPATIBLE_STORAGE", {"bucket": "classifyre"},
              {"aws_access_key_id": "dev-access-key", "aws_secret_access_key": "dev-secret-key-0123456789"},
              {"connection": {"endpoint_url": "http://dev-s3.classifyre-dev.svc:9000", "region_name": "us-east-1"},
               "scope": {"prefix": "metrics-lab/"}}, sampling=SAMPLE),
]


def create() -> None:
    root = Api(SIGNE, None)
    if not any(n["slug"] == SLUG for n in root.get("namespaces")):
        root.post("namespaces", {"name": "Fennmark Supply · Metrics", "slug": SLUG,
                                 "description": "A trading company's numbers, each calculated in one place.",
                                 "ownerGroupId": sc.groups()["/data-platform"]})
        for _ in range(60):
            try:
                ws.admin.get("sources")
                break
            except ApiError:
                time.sleep(3)
        print(f"created {SLUG}")
    ws.grants([("/admins", "workspace-admin"), ("/data-platform", "workspace-admin"),
               ("/data-platform", "data-product-publisher"), ("/analysts", "data-consumer"),
               ("/controlling", "data-consumer"), ("/sales-north", "data-consumer")])


def sources() -> None:
    ws.sources(SOURCES)
    print("\n".join(sorted(ws.admin.tables())))


def govern() -> None:
    names = ["shop", "files"]
    ws.roles([(name, "OWNER", TILO) for name in names])
    # In clear everywhere: they build the products and give clear access on.
    ws.grants([("/data-platform", "data-reader-unmasked")])
    # Shop: the number of a customer is hashed everywhere, so tables still join.
    # Files: amounts and one of the numbers are redacted, so metrics over them are refused.
    ws.columns({
        "shop.shop.customers": {"customer_id": HASH, "full_name": REDACT, "email": HASH},
        **{f"shop.shop.{table}": {"customer_id": HASH} for table in ("order_lines", "returns", "visits")},
        "files.metrics_lab.customers": {"full_name": REDACT, "email": HASH},
        "files.metrics_lab.order_lines": {"net_amount": REDACT},
        "files.metrics_lab.returns": {"customer_id": REDACT},
    })


def product(slug: str, name: str, schema: str, tables: dict[str, str]) -> dict[str, Any]:
    """A product with one port per table, each passing its table on."""
    found = next((p for p in ws.platform.get("data-products") if p["slug"] == slug), None)
    if not found:
        found = ws.platform.post("data-products", {
            "name": name, "slug": slug, "description": f"{name}: customers, orders, returns and visits.",
            "domainIds": domains(), "buildKind": "live_sql", "owningGroupId": sc.groups()["/data-platform"],
            "audience": [{"groupId": sc.groups()[group], "role": role} for group, role in (
                ("/analysts", "data-reader"), ("/sales-north", "data-reader"),
                ("/controlling", "data-reader-unmasked"), ("/data-platform", "data-reader-unmasked"))]})
    row = ws.platform.get(f"data-products/{found['id']}")
    for table, label in tables.items():
        if not any(port["portName"] == table for port in row["outputPorts"]):
            row = ws.platform.post(f"data-products/{row['id']}/output-ports", {
                "portName": table, "displayName": label, "description": f"{label}, one row each.",
                "sqlDefinition": f"SELECT * FROM {schema}.{table}"})
    return dict(row)


def domains() -> list[str]:
    options = ws.platform.get("data-products/options")
    known = {d["term"]: d["id"] for d in options["domains"]}
    return [known.get("Sales") or ws.platform.post("data-products/domains", {"name": "Sales"})["id"]]


TABLES = {"customers": "Customers", "order_lines": "Order lines", "returns": "Returns", "visits": "Visits"}


def products() -> None:
    for slug, name, schema in (("shop_numbers", "Shop numbers", "shop.shop"),
                               ("file_numbers", "File numbers", "files.metrics_lab"),
                               # version_check.py changes this one on every run.
                               ("version_trial", "Version trial", "shop.shop")):
        row = product(slug, name, schema, TABLES)
        print(slug, row["currentVersion"], {p["portName"]: p["isPublished"] for p in row["outputPorts"]})
        if slug == "version_trial":
            continue
        # Sales North sees its region's customers; everyone else sees all of them.
        port = next(p for p in row["outputPorts"] if p["portName"] == "customers")
        north = [{"column": "region", "op": "in", "values": ["North"]}]
        ws.platform.call("PUT", f"assets/{port['backingAssetId']}/rows", {"enabled": True, "rules": [
            {"principalRef": sc.group_ref(group), "conditions": north if group == "/sales-north" else []}
            for group in ("/sales-north", "/analysts", "/controlling", "/data-platform")]})


if __name__ == "__main__":
    steps = {"create": create, "sources": sources, "govern": govern, "products": products}
    for step in sys.argv[1:] or steps:
        print(f"== {step}")
        steps[step]()
