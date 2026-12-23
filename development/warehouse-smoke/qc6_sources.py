"""Oracle, MongoDB, Excel, TimescaleDB and CockroachDB on the dev stack (QC6).

Run through qc6.sh, after the seeds. Over REST, the SQL gateway and MCP, as two
people: an admin, and a reader for whom e-mail is masked (by what the scans
found) and rows are filtered. What MongoDB and Oracle were asked is read from
the servers themselves.
"""

from __future__ import annotations

import datetime as dt
import io
import json
import os
import statistics
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import boto3
import httpx
import openpyxl
import oracledb
import psycopg
from pymongo import MongoClient
from qc6_common import (
    PII,
    WS,
    Api,
    check,
    finish,
    readers_group,
    refused,
    scan,
    tables_of,
    workspace,
)
from kf import API  # isort: skip  (qc6_common puts it on the path)

SVC = "classifyre-dev.svc"
SQL_PORT = int(os.environ.get("SQL_PORT", "25432"))
S3 = {"aws_access_key_id": "lab-access-key", "aws_secret_access_key": "lab-secret-key-0123456789"}
SAMPLE = {"strategy": "RANDOM", "rows_per_page": 60}
ORACLE_ADMIN = {"user": "system", "password": "Lab-oracle-Admin-1", "dsn": "localhost:15210/FREEPDB1"}


def postgres(host: str, port: int, user: str, password: str, database: str) -> dict[str, Any]:
    return {
        "type": "POSTGRESQL",
        "required": {"host": f"{host}.{SVC}", "port": port},
        "masked": {"username": user, "password": password},
        "optional": {"connection": {"ssl_mode": "disable"}, "scope": {"database": database}},
    }


SOURCES: dict[str, dict[str, Any]] = {
    "QC6 Oracle": {
        "type": "ORACLE",
        "required": {"host": f"lab-oracle.{SVC}", "port": 1521, "service_name": "FREEPDB1"},
        "masked": {"username": "lab_reader", "password": "Lab-oracle-Reader-1"},
        "optional": {"scope": {"include_schemas": ["SHOP", "HR"]}},
    },
    "QC6 MongoDB": {
        "type": "MONGODB",
        "required": {"deployment": "ON_PREM", "host": f"lab-mongo.{SVC}", "port": 27017},
        "masked": {"username": "lab_reader", "password": "Lab-mongo-Reader-1"},
        "optional": {"scope": {"database": "shop", "exclude_collections": ["system.profile"]}},
    },
    "QC6 Excel": {
        "type": "S3_COMPATIBLE_STORAGE",
        "required": {"bucket": "lake"},
        "masked": S3,
        "optional": {
            "connection": {"endpoint_url": f"http://lab-s3.{SVC}:9000", "region_name": "us-east-1"},
            "scope": {"prefix": "qc6/"},
        },
    },
    "QC6 Timescale": postgres("lab-timescale", 5432, "lab", "Lab-timescale-1", "metrics"),
    "QC6 Cockroach": postgres("lab-cockroach", 26257, "root", "unused", "shop"),
}


def seed_excel() -> None:
    book = openpyxl.Workbook()
    book.active.title = "Vienna"
    book.active.append(["Staff, as of today"])
    book.active.append([])
    book.active.append(["id", "E-mail", "salary", "started"])
    book.create_sheet("Graz").append(["id", "e-mail", "team"])
    for i in range(1, 101):
        book["Vienna"].append([i, f"maria.keller{i}@example.com", i + 0.5, dt.date(2026, 1, 1)])
        book["Graz"].append([100 + i, f"jonas.bauer{i}@example.com", "blue"])
    buffer = io.BytesIO()
    book.save(buffer)
    s3 = boto3.client("s3", endpoint_url="http://localhost:19000", region_name="us-east-1", **S3)
    s3.put_object(Bucket="lake", Key="qc6/staff.xlsx", Body=buffer.getvalue())


def setup(admin: Api) -> None:
    workspace(admin)
    seed_excel()

    def one(item: tuple[str, dict[str, Any]]) -> None:
        name, config = item
        scan(admin, {"type": config["type"], "name": name,
                     "config": {**config, "sampling": SAMPLE, "detectors": PII}})

    # Two at a time: a scan's pod asks for a good part of a laptop.
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(one, SOURCES.items()))


def only_rows(admin: Api, asset: str, column: str, values: list[Any]) -> None:
    """The reader sees only rows with these values; admins all."""
    if admin.call("GET", f"assets/{asset}/rows").get("enabled"):
        return  # once on, only an owner or a steward may change it
    root = Api(admin.username, workspace=None)
    admins = next(g["id"] for g in root.call("GET", "namespaces/owning-groups") if g["path"] == "/admins")
    rule = [{"column": column, "op": "in", "values": values}]
    admin.call("PUT", f"assets/{asset}/rows", json={"enabled": True, "rules": [
        {"principalRef": f"group:{readers_group(admin)}", "conditions": rule},
        {"principalRef": f"group:{admins}", "conditions": []},
    ]})


def names(api: Api, source: str) -> dict[str, dict[str, Any]]:
    found = tables_of(api, source)
    check(f"{source}: every table can be queried", bool(found) and all(t["canQuery"] for t in found.values()),
          {k: t.get("reason") for k, t in found.items() if not t["canQuery"]} or sorted(found))
    return found


def oracle(admin: Api, reader: Api) -> None:
    t = names(admin, "QC6 Oracle")
    customers, orders = t["customers"]["sqlName"], t["orders"]["sqlName"]
    _, rows, state = admin.query(f"SELECT count(*) AS n, sum(amount) AS s FROM {orders}")
    with oracledb.connect(**ORACLE_ADMIN) as conn:
        [(n, total)] = conn.cursor().execute("SELECT count(*), sum(amount) FROM SHOP.ORDERS").fetchall()
    check("Oracle: 500,000 rows counted and summed", (rows[0]["n"], float(rows[0]["s"])) == (n, float(total)),
          (rows, state["scans"]))
    _, _, state = admin.query(f"SELECT customer_id FROM {orders} WHERE id = 777")
    check("Oracle: a lookup reads one row", state["scans"][0]["rows"] == 1, state["scans"])
    _, rows, _ = admin.query(f"SELECT CAST(created AS VARCHAR) AS c, CAST(born AS VARCHAR) AS b FROM {customers} WHERE id = 1")
    check("Oracle: far dates are values", rows and rows[0]["c"].startswith("9999-12-31 23:59:59"), rows)
    only_rows(admin, t["customers"]["assetId"], "REGION", ["US  "])
    # Oracle keeps what each statement was; the shared pool is emptied first.
    with oracledb.connect(**ORACLE_ADMIN) as conn:
        conn.cursor().execute("ALTER SYSTEM FLUSH SHARED_POOL")
        _, rows, _ = reader.query(f"SELECT region, email FROM {customers} WHERE email = 'customer2@example.com'")
        check("Oracle: a filter on e-mail sees only the mask", rows == [], rows)
        _, rows, _ = reader.query(f"SELECT DISTINCT region, email FROM {customers}")
        check("Oracle: mask and row rule", rows == [{"REGION": "US  ", "EMAIL": "****"}], rows)
        seen = [str(r[0]) for r in conn.cursor().execute(
            "SELECT sql_text FROM v$sql WHERE parsing_schema_name = 'LAB_READER' AND sql_text LIKE '%CUSTOMERS%'")]
    check("Oracle's own record has our reads", bool(seen), seen[:1])
    check("...only SELECTs, none with a masked value",
          all(s.lstrip().upper().startswith("SELECT") and "customer2@" not in s for s in seen))
    for sql in (f"DELETE FROM {customers}", "SELECT * FROM oracle_query('__side_0_secret', 'SELECT 1 FROM dual')",
                f"SELECT oracle_execute('x', 'DROP TABLE SHOP.ORDERS') FROM {customers}"):
        check(f"Oracle refused: {sql[:44]}", *refused(admin, sql))


def mongodb(admin: Api, reader: Api) -> None:
    t = names(admin, "QC6 MongoDB")
    customers, orders = t["customers"]["sqlName"], t["orders"]["sqlName"]
    _, rows, state = admin.query(f"SELECT count(*) AS n, sum(amount) AS s FROM {orders}")
    check("MongoDB: 300,000 documents counted and summed", rows == [{"n": 300000, "s": 14925000.0}],
          (rows, state["scans"]))
    _, rows, state = admin.query(f"SELECT name, balance, contact FROM {customers} WHERE _id = '{3:024x}'")
    check("MongoDB: an ObjectId lookup reads one document",
          state["scans"][0]["rows"] == 1 and str(rows[0]["balance"]).startswith("3.1"), (rows, state["scans"]))
    only_rows(admin, t["customers"]["assetId"], "region", ["EU"])
    log = MongoClient("localhost", 27018, username="root", password="Lab-mongo-Admin-1")["shop"]["system.profile"]
    since = dt.datetime.now(dt.UTC).replace(tzinfo=None) - dt.timedelta(seconds=1)
    _, rows, _ = reader.query(f"SELECT name FROM {customers} WHERE email = 'customer3@example.com'")
    check("MongoDB: a filter on e-mail sees only the mask", rows == [], rows)
    _, rows, _ = reader.query(f"SELECT DISTINCT region, email FROM {customers}")
    check("MongoDB: mask and row rule ('EU', never 'eu')", rows == [{"region": "EU", "email": "****"}], rows)
    _, rows, _ = reader.query(f"SELECT contact FROM {customers} LIMIT 1")
    check("MongoDB: e-mail inside an object is masked", "@example.com" not in str(rows), rows)
    sent = [json.dumps(d["command"], default=str) for d in log.find({"ts": {"$gte": since}, "user": {"$regex": "^lab_reader"}})]
    check("MongoDB's own log has our reads", bool(sent), sent[:1])
    check("...only reads, none with a masked value",
          all('"find"' in s or '"getMore"' in s for s in sent) and "customer3@" not in str(sent), len(sent))
    check("MongoDB refused: DELETE", *refused(admin, f"DELETE FROM {customers}"))


def excel(admin: Api, reader: Api) -> None:
    staff = names(admin, "QC6 Excel")["staff"]
    types = {c["name"]: c["type"] for c in staff["columns"]}
    check("Excel: one table with typed columns", types == {
        "sheet": "VARCHAR", "id": "BIGINT", "E-mail": "VARCHAR", "salary": "DOUBLE", "started": "DATE",
        "team": "VARCHAR"}, types)
    _, rows, _ = admin.query(f'SELECT sheet, count(*) AS n, count("E-mail") AS mails FROM {staff["sqlName"]} GROUP BY 1 ORDER BY 1')
    check("Excel: both sheets, no title row", rows == [
        {"sheet": "Graz", "n": 100, "mails": 100}, {"sheet": "Vienna", "n": 100, "mails": 100}], rows)
    _, rows, _ = reader.query(f'SELECT DISTINCT "E-mail" AS mail FROM {staff["sqlName"]}')
    check("Excel: one mask covers the column on every sheet", rows == [{"mail": "****"}], rows)


def relatives(admin: Api, reader: Api) -> None:
    t = names(admin, "QC6 Timescale")
    check("TimescaleDB: no chunk or catalog table is listed", set(t) == {"readings", "readings_daily"}, sorted(t))
    _, rows, _ = reader.query(f"SELECT count(*) AS n, min(email) AS m FROM {t['readings']['sqlName']}")
    check("TimescaleDB: a hypertable reads whole and masked", rows == [{"n": 5000, "m": "****"}], rows)
    source = t["readings"]["sqlName"].split(".")[0]
    check("TimescaleDB: a chunk is refused", *refused(admin, f"SELECT * FROM {source}._timescaledb_internal._hyper_1_1_chunk"))
    t = names(admin, "QC6 Cockroach")
    check("CockroachDB: only the user's tables are listed", set(t) == {"orders", "nokey"}, sorted(t))
    _, rows, _ = admin.query(f"SELECT count(*) AS n, sum(amount) AS s FROM {t['orders']['sqlName']}")
    check("CockroachDB: rows counted and summed exactly", str(rows) == "[{'n': 20000, 's': Decimal('250012500.00')}]", rows)


def joined(admin: Api) -> None:
    o, m = tables_of(admin, "QC6 Oracle"), tables_of(admin, "QC6 MongoDB")
    x, c = tables_of(admin, "QC6 Excel"), tables_of(admin, "QC6 Cockroach")
    _, rows, state = admin.query(
        f"SELECT count(*) AS n FROM {o['customers']['sqlName']} o JOIN {m['customers']['sqlName']} m ON m.email = o.email "
        f"JOIN {x['staff']['sqlName']} x ON x.id = o.id JOIN {c['orders']['sqlName']} c ON c.id = o.id WHERE o.id <= 50")
    check("one query joins Oracle, MongoDB, Excel and CockroachDB", rows == [{"n": 50}], (rows, state.get("scans")))


def wrong_password(admin: Api) -> None:
    for name in ("QC6 Oracle", "QC6 MongoDB"):
        config = SOURCES[name]
        secret = "Wr0ng-Secret-77"
        bad = {**config, "masked": {**config["masked"], "password": secret}}
        source_id = next(s["id"] for s in admin.call("GET", "sources") if s["name"] == name)

        def put(value: dict[str, Any], source_id: str = source_id, name: str = name) -> None:
            admin.call("PUT", f"sources/{source_id}", json={"type": value["type"], "name": name, "config": {
                **value, "sampling": SAMPLE, "detectors": PII}})

        sql = f"SELECT count(*) FROM {tables_of(admin, name)['customers']['sqlName']}"
        put(bad)
        try:
            no, why = refused(admin, sql)
            check(f"{name}: a wrong password says so, without it", no and "password" in why and secret not in why, why)
        finally:
            put(config)


def gateway(reader: Api, admin: Api) -> None:
    wanted = {"Oracle": ("QC6 Oracle", "customers", '"EMAIL"'), "MongoDB": ("QC6 MongoDB", "customers", "email"),
              "Excel": ("QC6 Excel", "staff", '"E-mail"')}
    found = {k: (tables_of(admin, s)[t], column) for k, (s, t, column) in wanted.items()}
    for table, _ in found.values():
        admin.call("PUT", f"assets/{table['assetId']}/data-connections/exposure", json={"open": True})
    for old in reader.call("GET", "data-connections")["items"]:
        if old.get("name") == "qc6-smoke" and not old.get("revokedAt"):
            reader.call("POST", f"data-connections/{old['id']}/revoke", json={})
    made = reader.call("POST", "data-connections", json={
        "name": "qc6-smoke", "expiresInDays": 1, "scope": [f"asset:{t['assetId']}" for t, _ in found.values()]})
    ca = reader.call("GET", "data-connections/endpoint")["caCertificate"]
    try:
        with tempfile.NamedTemporaryFile("w", suffix=".pem") as file:
            file.write(ca)
            file.flush()
            with psycopg.connect(
                host="localhost", port=SQL_PORT, dbname=WS, sslmode="verify-ca", sslrootcert=file.name,
                user=made["connection"]["username"], password=made["password"], autocommit=True,
            ) as conn:
                for label, (table, column) in found.items():
                    source, schema, name = table["sqlName"].split(".")
                    rows = conn.execute(f'SELECT DISTINCT {column} FROM "{source}.{schema}".{name}').fetchall()
                    check(f"gateway: {label} with the same mask", rows == [("****",)], rows)
    finally:
        reader.call("POST", f"data-connections/{made['connection']['id']}/revoke", json={})


def mcp(admin: Api, reader: Api) -> None:
    if not admin.call("GET", "instance-settings").get("mcpEnabled"):
        admin.call("PUT", "instance-settings", json={"mcpEnabled": True})
    made = reader.call("POST", "tenant/mcp/tokens", ns=False, json={"name": "qc6-smoke"})
    headers = {"Authorization": f"Bearer {made['plainTextToken']}", "Accept": "application/json, text/event-stream"}

    def rpc(method: str, params: dict[str, Any], number: int) -> str:
        body = {"jsonrpc": "2.0", "id": number, "method": method, "params": params}
        return httpx.post(f"{API}/mcp", headers=headers, json=body, timeout=120).text

    try:
        rpc("initialize", {"protocolVersion": "2025-03-26", "capabilities": {},
                           "clientInfo": {"name": "qc6-smoke", "version": "1"}}, 1)
        for source, table in (("QC6 Oracle", "customers"), ("QC6 MongoDB", "customers"), ("QC6 Excel", "staff")):
            sql = f"SELECT * FROM {tables_of(admin, source)[table]['sqlName']} LIMIT 2"
            answer = rpc("tools/call", {"name": "query_data", "arguments": {"workspace": WS, "sql": sql}}, 2)
            check(f"MCP: {source} with the same mask", "****" in answer and "@example.com" not in answer, answer[-200:])
    finally:
        reader.call("DELETE", f"tenant/mcp/tokens/{made['id']}", ns=False)


def load(admin: Api) -> None:
    """Eight people at once, small and large reads mixed."""
    o, m = tables_of(admin, "QC6 Oracle")["orders"]["sqlName"], tables_of(admin, "QC6 MongoDB")["orders"]["sqlName"]
    x = tables_of(admin, "QC6 Excel")["staff"]["sqlName"]
    mix = [f"SELECT sum(amount) FROM {o}", f"SELECT * FROM {o} WHERE id = 5", f"SELECT count(*) FROM {m} WHERE customer_id = 9",
           f"SELECT count(*) FROM {x}"] * 8

    def one(sql: str) -> float:
        started = time.monotonic()
        admin.query(sql)
        return time.monotonic() - started

    with ThreadPoolExecutor(8) as pool:
        took = sorted(pool.map(one, mix))
    check("32 queries, 8 at once, all answered", len(took) == len(mix),
          f"p50 {statistics.median(took):.1f}s, slowest {took[-1]:.1f}s")


def main() -> None:
    admin, reader = Api("qc5.admin"), Api("qc5.reader")
    if "--check" not in sys.argv:
        setup(admin)
    for part in (oracle, mongodb, excel, relatives):
        attempt(part.__name__, lambda part=part: part(admin, reader))
    attempt("join", lambda: joined(admin))
    attempt("gateway", lambda: gateway(reader, admin))
    attempt("mcp", lambda: mcp(admin, reader))
    attempt("load", lambda: load(admin))
    attempt("wrong password", lambda: wrong_password(admin))
    finish()


def attempt(name: str, part: Any) -> None:
    try:
        part()
    except Exception as error:  # one part failing must not hide the others
        check(f"{name} finished", False, f"{type(error).__name__}: {error}")


if __name__ == "__main__":
    main()
