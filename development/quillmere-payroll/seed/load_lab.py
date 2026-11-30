"""Write Quillmere's product usage and invoices into the lakehouse lab.

Runs in the lab's tools container, which sits on the k3d network:

    cd development/lakehouse-lab && docker compose --profile tools run --rm -T \
        -v "$PWD/../quillmere-payroll/seed:/qm" tools python /qm/load_lab.py

| What    | Where                                                                |
| ------- | -------------------------------------------------------------------- |
| Product | PostgreSQL ``quillmere_product`` on lab-shop-pg, schema ``product``   |
| Billing | Iceberg in Polaris, warehouse ``lab_polaris``, ns ``quillmere_billing`` |

Safe to rerun: only these tables, in the kit's own database and namespace, are
dropped and written again.
"""

from __future__ import annotations

import sys

import psycopg2
import psycopg2.extras
import pyarrow as pa
from pyiceberg.catalog import load_catalog
from pyiceberg.exceptions import NamespaceAlreadyExistsError, NoSuchTableError

sys.path.insert(0, "/qm")
import company  # noqa: E402

DATABASE, NAMESPACE = "quillmere_product", "quillmere_billing"
PG = {"host": "172.18.10.52", "user": "lab", "password": "lab-shop-pass"}
S3 = "http://172.18.10.10:9000"
POLARIS = "http://172.18.10.21:8181/api/catalog"

TABLES = {
    "customers": ("customer_ref text PRIMARY KEY, customer_name text NOT NULL, "
                  "region text NOT NULL, plan text NOT NULL"),
    "usage_monthly": ("customer_ref text NOT NULL REFERENCES product.customers, month date NOT NULL, "
                      "active_employees integer NOT NULL, pay_runs integer NOT NULL, "
                      "PRIMARY KEY (customer_ref, month)"),
}


def load_postgres(data: dict[str, list[company.Row]]) -> None:
    admin = psycopg2.connect(dbname="postgres", **PG)
    admin.autocommit = True
    with admin.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (DATABASE,))
        if not cur.fetchone():
            cur.execute(f"CREATE DATABASE {DATABASE}")
    admin.close()
    with psycopg2.connect(dbname=DATABASE, **PG) as conn, conn.cursor() as cur:
        cur.execute("CREATE SCHEMA IF NOT EXISTS product")
        for table in reversed(TABLES):
            cur.execute(f"DROP TABLE IF EXISTS product.{table}")
        for table, columns in TABLES.items():
            rows = data[table]
            names = list(rows[0])
            cur.execute(f"CREATE TABLE product.{table} ({columns})")
            psycopg2.extras.execute_values(
                cur, f"INSERT INTO product.{table} ({', '.join(names)}) VALUES %s",
                [tuple(row[n] for n in names) for row in rows])
            print(f"postgres {DATABASE}.product.{table}: {len(rows)}")


def load_iceberg(data: dict[str, list[company.Row]]) -> None:
    catalog = load_catalog(
        "polaris", type="rest", uri=POLARIS, warehouse="lab_polaris", credential="root:s3cr3t",
        scope="PRINCIPAL_ROLE:ALL",
        **{"header.X-Iceberg-Access-Delegation": "", "s3.endpoint": S3,
           "s3.access-key-id": "lab-access-key", "s3.secret-access-key": "lab-secret-key-0123456789",
           "s3.path-style-access": "true", "s3.region": "us-east-1"})
    try:
        catalog.create_namespace(NAMESPACE)
    except NamespaceAlreadyExistsError:
        pass
    for table, rows in data.items():
        try:
            catalog.drop_table(f"{NAMESPACE}.{table}")
        except NoSuchTableError:
            pass
        content = pa.Table.from_pylist(rows)
        catalog.create_table(f"{NAMESPACE}.{table}", schema=content.schema).append(content)
        print(f"iceberg {NAMESPACE}.{table}: {len(rows)}")


if __name__ == "__main__":
    built = company.everything()
    load_postgres(built["postgres"])
    load_iceberg(built["iceberg"])
