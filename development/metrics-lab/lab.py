"""Fennmark Supply: the workspace that metrics and business objects are tried in.

    development/metrics-lab/run.sh lab.py [create sources govern]

Uses the client of the showcase kit (../showcase/setup/sc.py) with the people of
iam.sh. Every step can be repeated.
"""

from __future__ import annotations

import os
import sys
import time
from pathlib import Path

os.environ.setdefault("ORG_ALIAS", "fennmark")
os.environ.setdefault("SHOWCASE_PASSWORD", os.environ.get("LAB_PASSWORD", "Metrics-Lab-2026"))
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "showcase" / "setup"))

import sc  # noqa: E402
from sc import Api, ApiError  # noqa: E402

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
    names = [s["sqlName"] for s in ws.admin.get("data-query/catalog")["sources"]]
    ws.roles([(name, "OWNER", TILO) for name in names])
    ws.grants([("/data-platform", "data-reader", "source", name) for name in names])


if __name__ == "__main__":
    steps = {"create": create, "sources": sources, "govern": govern}
    for step in sys.argv[1:] or steps:
        print(f"== {step}")
        steps[step]()
