"""SQL Server on the dev stack, end to end: REST, the SQL gateway and MCP.

Run through skaffold.sh. Works only in its own tenant and workspace (qc5-lab).
Signs in as two people: an admin, and a reader with a masked column and a row
rule. What SQL Server was asked is read from SQL Server itself.
"""

from __future__ import annotations

import json
import os
import statistics
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "kestrel-finch" / "setup"))

import httpx
import psycopg
import pymssql
from kf import API, ORG, WS, Api, ApiError
from seed_mssql import ADMIN

LAB = Path(__file__).resolve().parents[1] / "lakehouse-lab" / "sources"
DONE = ("COMPLETED", "ERROR", "WARNING", "STOPPED")
#: Skaffold picks another local port when this one is taken (25433, ...).
SQL_PORT = int(os.environ.get("SQL_PORT", "25432"))
results: list[bool] = []


def check(name: str, ok: bool, detail: Any = "") -> None:
    results.append(bool(ok))
    print(f"[{'PASS' if ok else 'FAIL'}] {name} {str(detail)[:260]}", flush=True)


def sources() -> list[dict[str, Any]]:
    mssql = json.loads((LAB / "mssql.json").read_text())
    tiers = json.loads((LAB / "shop-postgres.json").read_text())
    tiers["name"] = "Lab · Tiers"
    tiers["config"]["optional"]["scope"]["database"] = "qc5"
    return [mssql, tiers]


def wait_for(call: Any, seconds: float = 180) -> Any:
    """The dev API restarts when files change: try again for a while."""
    deadline = time.monotonic() + seconds
    while True:
        try:
            return call()
        except (ApiError, httpx.HTTPError) as error:
            if time.monotonic() > deadline:
                raise
            print(f"  (waiting: {str(error)[:90]})", flush=True)
            time.sleep(4)


def setup(admin: Api) -> None:
    root = Api(admin.username, workspace=None)
    groups = wait_for(lambda: root.call("GET", "namespaces/owning-groups"))
    gid = {g["path"]: g["id"] for g in groups}
    if not any(n["slug"] == WS for n in root.call("GET", "namespaces")):
        body = {"name": "QC5 lab", "slug": WS, "ownerGroupId": gid["/admins"]}
        root.call("POST", "namespaces", json=body)
    existing = {s["name"]: s["id"] for s in wait_for(lambda: admin.call("GET", "sources"))}
    for body in sources():
        source_id = existing.get(body["name"])
        if source_id:
            admin.call("PUT", f"sources/{source_id}", json=body)
        else:
            source_id = admin.call("POST", "sources", json=body)["id"]
        started = time.monotonic()
        run = admin.call("POST", f"sources/{source_id}/run", json={"forceFullRescan": True})
        while True:
            state = wait_for(lambda run=run: admin.call("GET", f"runners/{run['id']}"))
            if state["status"] in DONE:
                break
            time.sleep(4)
        check(
            f"scan {body['name']}",
            state["status"] in ("COMPLETED", "WARNING"),
            f"{state['status']} in {time.monotonic() - started:.0f}s {state.get('errorMessage') or ''}",
        )


def govern(admin: Api, customers: dict[str, Any], orders: dict[str, Any]) -> None:
    root = Api(admin.username, workspace=None)
    readers = next(
        g["id"] for g in root.call("GET", "namespaces/owning-groups") if g["path"] == "/readers"
    )
    group = {"subjectType": "group", "subjectId": readers}
    for body in (
        {**group, "roleKey": "viewer"},
        {**group, "roleKey": "data-reader", "scopeType": "asset", "resourceId": customers["assetId"]},
        {**group, "roleKey": "data-reader", "scopeType": "asset", "resourceId": orders["assetId"]},
    ):
        try:
            admin.call("POST", "access/grants", json=body)
        except ApiError as error:
            if error.status not in (400, 409):  # already granted
                raise
    asset = customers["assetId"]
    columns = {c["name"]: c["name"] for c in customers["columns"]}
    admin.call(
        "PUT",
        f"assets/{asset}/columns/{columns['email']}",
        json={"access": "mask", "maskKind": "redact"},
    )
    if admin.call("GET", f"assets/{asset}/rows").get("enabled"):
        return  # once filtering is on, only an owner or a steward may change it
    admin.call(
        "PUT",
        f"assets/{asset}/rows",
        json={
            "enabled": True,
            "rules": [
                {
                    "principalRef": f"group:{readers}",
                    "conditions": [{"column": "region", "op": "in", "values": ["EU"]}],
                },
                *(
                    {"principalRef": f"group:{g['id']}", "conditions": []}
                    for g in root.call("GET", "namespaces/owning-groups")
                    if g["path"] == "/admins"
                ),
            ],
        },
    )


class ServerLog:
    """What SQL Server ran, from an Extended Events session of its own."""

    def __enter__(self) -> ServerLog:
        self.conn = pymssql.connect(**ADMIN, database="sales", autocommit=True)
        cur = self.conn.cursor()
        cur.execute(
            "IF EXISTS (SELECT 1 FROM sys.server_event_sessions WHERE name = 'qc5') "
            "DROP EVENT SESSION qc5 ON SERVER"
        )
        cur.execute(
            "CREATE EVENT SESSION qc5 ON SERVER "
            "ADD EVENT sqlserver.sql_batch_completed(SET collect_batch_text = (1) "
            "WHERE sqlserver.username = N'lab_reader'), "
            "ADD EVENT sqlserver.rpc_completed(SET collect_statement = (1) "
            "WHERE sqlserver.username = N'lab_reader') "
            "ADD TARGET package0.ring_buffer(SET max_memory = 4096) "
            "WITH (MAX_DISPATCH_LATENCY = 1 SECONDS)"
        )
        cur.execute("ALTER EVENT SESSION qc5 ON SERVER STATE = START")
        return self

    def text(self) -> str:
        time.sleep(2.5)
        cur = self.conn.cursor()
        cur.execute(
            "SELECT CAST(t.target_data AS nvarchar(max)) FROM sys.dm_xe_session_targets t "
            "JOIN sys.dm_xe_sessions s ON s.address = t.event_session_address "
            "WHERE s.name = 'qc5'"
        )
        return str(cur.fetchone()[0])

    def __exit__(self, *_: object) -> None:
        self.conn.cursor().execute("DROP EVENT SESSION qc5 ON SERVER")
        self.conn.close()


def refused(api: Api, sql: str) -> tuple[bool, str]:
    try:
        state = api.run(sql)
    except ApiError as error:
        return True, f"{error.status} {error.text[:120]}"
    return state.get("status") != "SUCCESS", str(state.get("error") or state.get("status"))


def rest(admin: Api, reader: Api, c: str, o: str, t: str) -> None:
    _, rows, state = admin.query(f"SELECT count(*) AS n, sum(amount) AS s FROM {o}")
    cur = pymssql.connect(**ADMIN, database="sales").cursor()
    cur.execute("SELECT count(*), sum(amount) FROM dbo.orders")
    n, total = cur.fetchone()
    check("REST: 500,000 rows counted and summed exactly", rows == [{"n": n, "s": total}],
          (rows, state.get("scans")))
    _, rows, state = admin.query(f"SELECT customer_id FROM {o} WHERE id = 777")
    check("REST: a lookup reads one row", state["scans"][0]["rows"] == 1, state["scans"])
    _, rows, _ = admin.query(f"SELECT CAST(valid_to AS VARCHAR) AS v FROM {c} WHERE id = 1")
    check("REST: the temporal end date is a value, not NULL",
          rows == [{"v": "9999-12-31 23:59:59.999999"}], rows)
    _, rows, state = admin.query(
        f"SELECT count(*) AS n FROM {c} WHERE valid_to >= TIMESTAMP '9000-01-01'"
    )
    check("REST: a date filter runs at SQL Server",
          rows == [{"n": 300}] and state["scans"][0]["rows"] == 300, (rows, state["scans"]))
    _, rows, _ = admin.query(
        f"SELECT t.tier, count(*) AS n FROM {c} c JOIN {t} t ON t.customer_id = c.id "
        "GROUP BY ALL ORDER BY 1"
    )
    check("REST: joined with PostgreSQL",
          rows == [{"tier": "basic", "n": 540}, {"tier": "gold", "n": 60}], rows)

    _, rows, _ = reader.query(f"SELECT DISTINCT region FROM {c}")
    check("reader: the row rule shows only 'EU', never 'eu'", rows == [{"region": "EU"}], rows)
    with ServerLog() as log:
        _, rows, _ = reader.query(f"SELECT id, email FROM {c} WHERE id = 3")
        check("reader: e-mail is masked", rows == [{"id": 3, "email": "****"}], rows)
        _, rows, _ = reader.query(
            f"SELECT c.id FROM {c} c JOIN {o} o ON o.customer_id = c.id "
            "WHERE c.email = 'customer3@example.com' AND o.id < 10"
        )
        check("reader: a filter on e-mail sees only the mask", rows == [], rows)
        seen = log.text()
    check("SQL Server's log has our reads", "customers" in seen)
    check("...and never a masked value", "customer3@example.com" not in seen)

    for sql in (
        f"DELETE FROM {c}",
        f"SELECT mssql_exec('__side_0', 'SELECT 1') FROM {c}",
        "SELECT * FROM mssql_scan('__side_0', 'SELECT 1')",
        "SELECT * FROM __side_0.dbo.customers",
    ):
        ok, why = refused(reader, sql)
        check(f"refused: {sql[:50]}", ok, why)

    def sample(sql: str, times: int = 10) -> str:
        took = []
        for _ in range(times):
            started = time.monotonic()
            admin.query(sql)
            took.append(time.monotonic() - started)
        took.sort()
        return f"p50 {statistics.median(took):.2f}s, slowest {took[-1]:.2f}s of {times}"

    print("  lookup:", sample(f"SELECT customer_id FROM {o} WHERE id = 777"))
    print("  sum of 500,000 rows:", sample(f"SELECT sum(amount) FROM {o}"))


def gateway(admin: Api, reader: Api, customers: dict[str, Any], c: str) -> None:
    asset = customers["assetId"]
    admin.call("PUT", f"assets/{asset}/data-connections/exposure", json={"open": True})
    for old in reader.call("GET", "data-connections")["items"]:
        if old.get("name") == "qc5-smoke" and not old.get("revokedAt"):
            reader.call("POST", f"data-connections/{old['id']}/revoke", json={})
    made = reader.call(
        "POST",
        "data-connections",
        json={"name": "qc5-smoke", "expiresInDays": 1, "scope": [f"asset:{asset}"]},
    )
    ca = reader.call("GET", "data-connections/endpoint")["caCertificate"]
    source, schema, table = c.split(".")
    name = f'"{source}.{schema}".{table}'
    try:
        with tempfile.NamedTemporaryFile("w", suffix=".pem") as file:
            file.write(ca)
            file.flush()
            with psycopg.connect(
                host="localhost", port=SQL_PORT, dbname=WS, sslmode="verify-ca", sslrootcert=file.name,
                user=made["connection"]["username"], password=made["password"], autocommit=True,
            ) as conn:
                rows = conn.execute(
                    f"SELECT id, region, email, valid_to::text FROM {name} WHERE id IN (2, 3, 9) ORDER BY id"
                ).fetchall()
                check(
                    "gateway: same mask, row rule and dates",
                    [(r[0], r[1], r[2]) for r in rows] == [(3, "EU", "****"), (9, "EU", "****")]
                    and all(str(r[3]).startswith("9999-12-31") for r in rows),
                    rows,
                )
                try:
                    conn.execute(f"DELETE FROM {name}")
                    check("gateway: DELETE is refused", False)
                except psycopg.Error as error:
                    check("gateway: DELETE is refused", True, str(error).splitlines()[0])
    finally:
        reader.call("POST", f"data-connections/{made['connection']['id']}/revoke", json={})


def mcp(admin: Api, reader: Api, c: str) -> None:
    if not admin.call("GET", "instance-settings").get("mcpEnabled"):
        admin.call("PUT", "instance-settings", json={"mcpEnabled": True})
    made = reader.call("POST", "tenant/mcp/tokens", ns=False, json={"name": "qc5-smoke"})
    headers = {
        "Authorization": f"Bearer {made['plainTextToken']}",
        "Accept": "application/json, text/event-stream",
    }

    def rpc(method: str, params: dict[str, Any], number: int) -> dict[str, Any]:
        body = {"jsonrpc": "2.0", "id": number, "method": method, "params": params}
        text = httpx.post(f"{API}/mcp", headers=headers, json=body, timeout=120).text
        if not text.lstrip().startswith("{"):
            text = next(line[5:] for line in text.splitlines() if line.startswith("data:"))
        return json.loads(text)

    try:
        client = {"name": "qc5-smoke", "version": "1"}
        rpc("initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": client}, 1)
        sql = f"SELECT id, region, email FROM {c} WHERE id IN (2, 3)"
        answer = json.dumps(
            rpc("tools/call", {"name": "query_data", "arguments": {"workspace": WS, "sql": sql}}, 2)
        )
        check(
            "MCP: same mask and row rule",
            "****" in answer and "customer" not in answer.replace("customers", "")
            and '"eu"' not in answer.replace("\\", ""),
            answer,
        )
    finally:
        reader.call("DELETE", f"tenant/mcp/tokens/{made['id']}", ns=False)


def main() -> None:
    if WS != "qc5-lab" or ORG != "qc5-lab":
        raise SystemExit("run this through skaffold.sh: it only works in its own workspace")
    admin, reader = Api("qc5.admin"), Api("qc5.reader")
    if "--check" not in sys.argv:
        setup(admin)
    catalog = admin.catalog()
    tables = {name.rsplit(".", 1)[1]: name for name in catalog}
    c, o, t = tables["customers"], tables["orders"], tables["tiers"]
    check("the catalog offers SQL Server's tables", catalog[c]["canQuery"] and catalog[o]["canQuery"],
          (c, o, t))
    govern(admin, catalog[c], catalog[o])
    govern(admin, catalog[tables["qc5_orders"]], catalog[o])  # for smoke.py
    for part in (
        lambda: rest(admin, reader, c, o, t),
        lambda: gateway(admin, reader, catalog[c], c),
        lambda: mcp(admin, reader, c),
    ):
        try:
            part()
        except Exception as error:  # one part failing must not hide the others
            check("part finished", False, f"{type(error).__name__}: {error}")
    print(f"{sum(results)}/{len(results)} passed")
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
