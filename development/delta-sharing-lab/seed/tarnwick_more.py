"""Tarnwick Outdoor's other two systems (invented data):

* Iceberg in the lab's Polaris catalog: ``tarnwick.support_tickets`` (900 rows)
* PostgreSQL on the lab's shop-pg: database ``tarnwick``, ``loyalty.members`` (2,400 rows)

Run in the lab tools container after tarnwick.py (same customer ids).
"""

from __future__ import annotations

import datetime as dt
import random

import psycopg2
import pyarrow as pa
from pyiceberg.catalog import load_catalog
from pyiceberg.exceptions import NamespaceAlreadyExistsError, NoSuchTableError

rng = random.Random(1208)
IDS = [f"C-{n:05d}" for n in range(1, 2401)]

catalog = load_catalog(
    "polaris", type="rest", uri="http://172.18.10.21:8181/api/catalog", warehouse="lab_polaris",
    credential="root:s3cr3t", scope="PRINCIPAL_ROLE:ALL",
    **{"header.X-Iceberg-Access-Delegation": "", "s3.endpoint": "http://172.18.10.10:9000",
       "s3.access-key-id": "lab-access-key", "s3.secret-access-key": "lab-secret-key-0123456789",
       "s3.path-style-access": "true", "s3.region": "us-east-1"},
)
try:
    catalog.create_namespace("tarnwick")
except NamespaceAlreadyExistsError:
    pass
try:
    catalog.drop_table("tarnwick.support_tickets")
except NoSuchTableError:
    pass
SUBJECTS = ["Late delivery", "Wrong size", "Damaged tent pole", "Refund question", "Warranty claim"]
tickets = pa.table({
    "ticket_id": [f"T-{n:05d}" for n in range(1, 901)],
    "customer_id": [rng.choice(IDS) for _ in range(900)],
    "opened_at": [dt.date(2025, 1, 1) + dt.timedelta(days=rng.randint(0, 340)) for _ in range(900)],
    "channel": [rng.choice(["email", "phone", "chat"]) for _ in range(900)],
    "subject": [rng.choice(SUBJECTS) for _ in range(900)],
})
catalog.create_table("tarnwick.support_tickets", schema=tickets.schema).append(tickets)
print("iceberg tarnwick.support_tickets:", tickets.num_rows)

admin = psycopg2.connect(host="172.18.10.52", user="lab", password="lab-shop-pass", dbname="shop")
admin.autocommit = True
with admin.cursor() as cur:
    cur.execute("SELECT 1 FROM pg_database WHERE datname = 'tarnwick'")
    if not cur.fetchone():
        cur.execute("CREATE DATABASE tarnwick")
db = psycopg2.connect(host="172.18.10.52", user="lab", password="lab-shop-pass", dbname="tarnwick")
with db, db.cursor() as cur:
    cur.execute("CREATE SCHEMA IF NOT EXISTS loyalty")
    cur.execute("DROP TABLE IF EXISTS loyalty.members")
    cur.execute(
        "CREATE TABLE loyalty.members (customer_id text PRIMARY KEY, tier text NOT NULL, "
        "points integer NOT NULL, joined date NOT NULL)"
    )
    rows = [
        (cid, rng.choices(["Basecamp", "Ridge", "Summit"], [60, 30, 10])[0], rng.randint(0, 12000),
         dt.date(2022, 1, 1) + dt.timedelta(days=rng.randint(0, 1000)))
        for cid in IDS
    ]
    cur.executemany("INSERT INTO loyalty.members VALUES (%s, %s, %s, %s)", rows)
print("postgres tarnwick.loyalty.members:", len(rows))
