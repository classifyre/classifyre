"""9 · Open Lakehouse & Multi-Source: the same shop customers in every table format
and system, with one set of rules. SQL Server and Trino run on demand (README.md).
"""

from __future__ import annotations

import os
import sys

from sc import (HASH, INTERNAL, LAST_FOUR, PERSONAL, SCRUB, SIDE, Workspace, connector, iceberg, mssql, pii, postgres, s3,
                secrets, source, steps)

ws = Workspace(
    "open-lakehouse-multi-source", "Lakehouse & Database Governance",
    "One catalog and one set of access rules for Delta, Iceberg, DuckLake, PostgreSQL, SQL Server, S3 and more, without copying data.",
    ["Lakehouses & Sources"],
    [("All Supported Sources & Connectors", "https://www.classifyre.com/sources"),
     ("Article: Tables Made of Files — Governing Open Lakehouses",
      "https://www.classifyre.com/blog/articles/tables-made-of-files-lakehouse"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

BRICKS = "bakery_samples_databricks.bakehouse"
SHOP, FILES, RETAIL, DUCK = "shop_postgresql.shop", "object_storage_s3", "retail_iceberg.retail", "marketing_ducklake.marketing"
SENSORS = [
    ("intro", "# Store sensors\n\nA small in-house API. A few lines of Python make it a source like any other, with a table for SQL."),
    ("imports", "import requests\n\nfrom classifyre import Asset, Table, ctx\n\n\ndef ledger(timeout=20):\n"
                "    answer = requests.get(ctx.var(\"api_url\"), timeout=timeout)\n    answer.raise_for_status()\n"
                "    return answer.json()"),
    ("test-connection", "def test_connection() -> dict:\n    return {\"status\": \"SUCCESS\", \"message\": f\"{len(ledger())} readings.\"}"),
    ("extract", "def extract():\n    rows = ledger()\n    yield Asset(id=\"sensors\", name=\"Store sensors\", kind=\"document\",\n"
                "                content=\"\\n\".join(f\"{r['store']} {r['hour']}:00 {r['celsius']} °C\" for r in rows))"),
    ("sql-tables", "def tables():\n    return [Table(\"readings\", {\"store\": \"VARCHAR\", \"hour\": \"INTEGER\", \"celsius\": \"DOUBLE\"},\n"
                   "                  description=\"Temperature per store and hour.\")]\n\n\n"
                   "def scan(table, request):\n    request.count_request()\n    yield from ledger(request.seconds_left())"),
]


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def _bodies() -> list[dict]:
    found, key = pii("IBAN_CODE"), secrets()
    bodies = [
        postgres("Shop (PostgreSQL)", "shop", detectors=found),
        s3("Object storage (S3)", "open-lakehouse", detectors=found),
        iceberg("Retail (Iceberg)", "retail", detectors=found),
        source("Marketing (DuckLake)", "DUCKLAKE",
               {"catalog": f"postgres:dbname=ducklake host=postgres.{SIDE}.svc user=classifyre_reader"},
               {"catalog_password": key["postgresReader"], "s3_access_key_id": key["s3ReaderKey"],
                "s3_secret_access_key": key["s3ReaderSecret"]},
               {"connection": {"data_path": "s3://ducklake-files/", "s3_endpoint_url": f"http://s3.{SIDE}.svc:9000",
                               "s3_region": "us-east-1"}}, found),
        source("Finance exports (Azure)", "AZURE_BLOB_STORAGE",
               {"account_url": f"http://azure.{SIDE}.svc:10000/showcase", "container": "finance-exports"},
               {"azure_account_key": key["azureAccountKey"]}, {"scope": {"include_content_preview": True}}, found),
        mssql("Warehouse (SQL Server)", "warehouse", detectors=found),
        source("Query engine (Trino)", "TRINO", {"host": f"trino.{SIDE}.svc", "port": 8080}, {"username": "classifyre"},
               {"connection": {"http_scheme": "http"}, "scope": {"include_catalogs": ["iceberg"], "include_schemas": ["retail"]}},
               found),
        connector("Store sensors (Python)", SENSORS, {"api_url": f"http://api.{SIDE}.svc:8080/sensors.json"}, detectors=found),
    ]
    # Databricks' own public sample data; the token comes from the environment, never from this file.
    if token := os.environ.get("DATABRICKS_TOKEN"):
        bodies.append(source(
            "Bakery samples (Databricks)", "DATABRICKS",
            {"auth_mode": "PAT_TOKEN", "workspace_url": os.environ["DATABRICKS_URL"], "warehouse_id": os.environ["DATABRICKS_WAREHOUSE"]},
            {"token": token}, {"scope": {"include_catalogs": ["samples"], "include_schemas": ["bakehouse"],
                                         "include_hive_metastore": False}},
            found, sampling={"strategy": "LATEST", "rows_per_page": 20}))
    else:
        print("no DATABRICKS_TOKEN: Databricks left out", file=sys.stderr)
    return bodies


def sources() -> None:
    ws.sources(_bodies())


def govern() -> None:
    ws.grants([(g, "viewer") for g in ("/bi-analysts", "/customer-care")])
    ws.grants([("/bi-analysts", "dataset-publisher")])
    names = [s["sqlName"] for s in ws.admin.get("data-query/catalog")["sources"] if s["sqlName"] != "shared"]
    ws.roles([(s, role, who) for s in names for role, who in (("OWNER", "jakob.lindner"), ("STEWARD", "/privacy-office"))])
    ws.describe({
        f"{SHOP}.customers": {"description": "The shop's customers. `customer_id` is the same in every system of this workspace.",
                              "legalBasis": "CONTRACT"},
        f"{RETAIL}.order_items": {"description": "Lines of each order, in an Iceberg table behind a REST catalog."},
        f"{DUCK}.consents": {"description": "Who agreed to the newsletter and to profiling.", "legalBasis": "CONSENT"}}
        | ({f"{BRICKS}.{table}": {"description": f"{what} Found and checked for personal data in Databricks. SQL does not read it here: "
                                                 "the Databricks account keeps external data access switched off."}
            for table, what in (("sales_customers", "Customers of the bakery chain."), ("sales_transactions", "Sales of the bakery chain."))}
           if "bakery_samples_databricks" in names else {}))
    ws.columns({f"{SHOP}.customers": {"full_name": PERSONAL, "email": HASH, "phone": LAST_FOUR, "country": INTERNAL},
                f"{RETAIL}.support_cases": {"message": SCRUB}, f"{DUCK}.consents": {"email": HASH},
                f"{FILES}.csv.newsletter_optins": {"email": HASH}, f"{FILES}.json.product_reviews": {"text": SCRUB},
                f"{FILES}.delta.web_sessions": {"client_ip": HASH}, f"{FILES}.avro.card_authorisations": {"card_number": LAST_FOUR},
                "finance_exports_azure.root.gift_cards": {"recipient_email": HASH},
                "warehouse_sql_server.dbo.deliveries": {"driver_phone": LAST_FOUR}}
               | ({f"{BRICKS}.sales_customers": {"first_name": PERSONAL, "last_name": PERSONAL, "email_address": HASH,
                                                 "phone_number": LAST_FOUR}} if "bakery_samples_databricks" in names else {}))
    ws.certify(f"{SHOP}.customers", f"{SHOP}.orders", f"{RETAIL}.order_items", f"{FILES}.delta.web_sessions", f"{DUCK}.consents")
    ws.grants([(g, "data-reader", "source", s) for s in names for g in ("/bi-analysts", "/privacy-office")])


def catalog() -> None:
    for name, table in sorted(ws.admin.tables().items()):
        print(name, [c["name"] for c in table.get("columns", [])][:8])


C360 = f"""
SELECT
  c.customer_id,
  c.full_name,
  c.email,
  c.country,
  o.orders,
  o.spent_eur,
  i.products,
  w.web_visits,
  n.newsletter
FROM {SHOP}.customers c
LEFT JOIN (
  SELECT customer_id, count(*) AS orders, sum(total_eur) AS spent_eur FROM {SHOP}.orders GROUP BY 1
) o ON o.customer_id = c.customer_id
LEFT JOIN (
  SELECT so.customer_id, count(DISTINCT oi.product) AS products
  FROM {RETAIL}.order_items oi JOIN {SHOP}.orders so ON so.order_id = oi.order_id GROUP BY 1
) i ON i.customer_id = c.customer_id
LEFT JOIN (
  SELECT customer_id, count(*) AS web_visits FROM {FILES}.delta.web_sessions GROUP BY 1
) w ON w.customer_id = c.customer_id
LEFT JOIN (
  SELECT customer_id, bool_or(granted) AS newsletter FROM {DUCK}.consents WHERE purpose = 'newsletter' GROUP BY 1
) n ON n.customer_id = c.customer_id
"""


def products() -> None:
    c360 = ws.dataset(
        "ana.petrovic", "unified_lakehouse_customer_360", "retail",
        "One row per customer from four systems: PostgreSQL, a Delta table on S3, an Iceberg catalog and DuckLake. Names are masked "
        "and e-mails hashed, as in the tables it reads.",
        C360, "/bi-analysts", [("/bi-analysts", "data-reader"), ("/customer-care", "data-reader")])
    ws.quality(c360, [
        {"name": "Each customer appears once", "dimension": "uniqueness", "type": "library", "metric": "duplicateValues",
         "columnName": "customer_id", "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "HIGH",
         "businessImpact": "Joins over four systems multiply rows easily."},
        {"name": "All customers are there", "dimension": "completeness", "type": "library", "metric": "rowCount",
         "operator": "mustBe", "threshold": 150, "schedule": "daily", "severity": "MEDIUM"}])
    request, new = ws.request(
        "ana.petrovic", "One customer view over four table formats",
        "Shop data is in PostgreSQL, web visits in Delta, order lines in Iceberg and consents in DuckLake. We want one row per "
        "customer without loading anything into a new warehouse.",
        "/data-platform", "/bi-analysts",
        ws.canvas({
            "c": (f"{SHOP}.customers", ["customer_id", "country"], 1, 0),
            "o": (f"{SHOP}.orders", ["order_id", "total_eur"], 1, 1),
            "w": (f"{FILES}.delta.web_sessions", ["session_id", "pages"], 0, 0),
            "i": (f"{RETAIL}.order_items", ["product", "quantity"], 2, 1),
            "n": (f"{DUCK}.consents", ["purpose", "granted"], 2, 0),
        }, [("c.customer_id", "o.customer_id", "LEFT"), ("c.customer_id", "w.customer_id", "LEFT"),
            ("o.order_id", "i.order_id", "LEFT"), ("c.customer_id", "n.customer_id", "LEFT")]))
    if new:
        ws.deliver("jakob.lindner", request, c360, "One query over four systems, read live.")


def meaning() -> None:
    ws.glossary("Lakehouse terms", {
        "Open table format": "A way to keep a table as files with a history: Delta, Iceberg, DuckLake, Paimon. Several tools can "
                             "read it.",
        "Queryable table": "A table you can read here with SQL: databases, Delta, Iceberg, DuckLake, Parquet, CSV, JSON and Avro.",
        "Scanned only": "Found, listed and checked for personal data, but not readable with SQL here: Lance, Paimon, ORC, Arrow "
                        "files and Trino. Databricks needs its external data access switched on.",
        "Cross-source join": "One query over tables in different systems. Up to eight sources at a time.",
        "Catalog": "The service that knows which files belong to a table. Iceberg uses a REST catalog, DuckLake a database.",
    })


def activity() -> None:
    ana, david = ws.as_("ana.petrovic"), ws.as_("david.okafor")
    data = "shared.retail.unified_lakehouse_customer_360"
    print(ana.query(f"SELECT country, count(*) AS customers, sum(web_visits) AS visits, sum(spent_eur) AS spent FROM {data} GROUP BY 1"))
    print(david.query(f"SELECT * FROM {data} ORDER BY customer_id LIMIT 2"))


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "products", "meaning", "activity"])
