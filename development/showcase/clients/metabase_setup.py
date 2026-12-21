"""Metabase over the Data Products workspace: Ana's SQL connection (scoped to six
Data Products) as a PostgreSQL database, synced, with questions (query builder and
native SQL at products.<slug>.<port>) and a dashboard.

    kubectl -n classifyre-dev create configmap dp-gateway-ca --from-file=ca.crt=out/classifyre-sql-ca.crt
    kubectl -n classifyre-dev apply -f development/showcase/clients/metabase.yaml
    kubectl -n classifyre-dev port-forward svc/dp-metabase 3032:3000 &
    uv run --with httpx development/showcase/clients/metabase_setup.py

Needs out/dataproducts-connections.json (./run.sh dataproducts.py connections).
Metabase keeps its data on an emptyDir: after a pod restart, run this again.
Prints one PASS/FAIL line per check, and the dashboard's URL.
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

import httpx

MB = "http://127.0.0.1:3032/api/"
EMAIL, PASSWORD = "ana.petrovic@bergfeld-outdoor.example.com", "Bergfeld-BI-2026"
OUT = Path(__file__).resolve().parent.parent / "out"
CONN = json.loads((OUT / "dataproducts-connections.json").read_text())
GATEWAY = "classifyre-sql-gateway.classifyre-dev.svc"
DB_NAME = "Bergfeld Data Products (Classifyre, Ana's connection)"
http = httpx.Client(base_url=MB, timeout=300)
failed: list[str] = []


def call(method: str, path: str, **kwargs: Any) -> Any:
    response = http.request(method, path, **kwargs)
    if response.status_code >= 400:
        raise RuntimeError(f"{method} {path} → {response.status_code} {response.text[:400]}")
    return response.json() if response.content else None


def report(cid: str, ok: bool, detail: str) -> None:
    if not ok:
        failed.append(cid)
    print(f"{'PASS' if ok else 'FAIL'} {cid:4} {detail}", flush=True)


def sign_in() -> None:
    props = call("GET", "session/properties")
    if props.get("setup-token") and not props.get("has-user-setup"):
        session = call("POST", "setup", json={
            "token": props["setup-token"],
            "user": {"email": EMAIL, "password": PASSWORD, "first_name": "Ana", "last_name": "Petrović",
                     "site_name": "Bergfeld BI"},
            "prefs": {"site_name": "Bergfeld BI", "allow_tracking": False},
        })
    else:
        session = call("POST", "session", json={"username": EMAIL, "password": PASSWORD})
    http.headers["X-Metabase-Session"] = session["id"]
    call("PUT", "setting/report-timezone", json={"value": "Europe/Vienna"})


def database() -> int:
    c = CONN["ana.petrovic"]
    details = {"host": GATEWAY, "port": 5432, "dbname": CONN["_endpoint"]["database"], "user": c["username"],
               "password": c["password"], "ssl": True, "ssl-mode": "verify-full",
               "ssl-root-cert-options": "local", "ssl-root-cert-path": "/ca/ca.crt",
               "schema-filters-type": "all", "advanced-options": False}
    for db in call("GET", "database").get("data", []):
        if db["name"] == DB_NAME:
            # The connection is issued again on every setup run: keep the login current.
            call("PUT", f"database/{db['id']}", json={"details": details})
            return int(db["id"])
    started = time.monotonic()
    db = call("POST", "database", json={"engine": "postgres", "name": DB_NAME, "details": details,
                                        "is_full_sync": True, "is_on_demand": False})
    report("M1", True, f"database added (connection tested by Metabase) in {time.monotonic() - started:.1f}s")
    return int(db["id"])


def sync(db: int) -> dict[str, dict[str, Any]]:
    call("POST", f"database/{db}/sync_schema")
    started = time.monotonic()
    tables: list[dict[str, Any]] = []
    while time.monotonic() - started < 300:
        tables = call("GET", f"database/{db}/metadata").get("tables", [])
        if len(tables) >= 10 and all(t.get("fields") for t in tables):
            break
        time.sleep(3)
    names = {f"{t['schema']}.{t['name']}": t for t in tables}
    report("M2", len(tables) == 10 and all(n.startswith("products.") for n in names),
           f"synced in {time.monotonic() - started:.0f}s: {len(names)} ports, all products.*")
    return names


def query(db: int, mbql: dict[str, Any] | None = None, sql: str | None = None) -> dict[str, Any]:
    return ({"database": db, "type": "native", "native": {"query": sql}} if sql
            else {"database": db, "type": "query", "query": mbql})


def dataset(body: dict[str, Any]) -> tuple[list[Any], float]:
    started = time.monotonic()
    result = call("POST", "dataset", json=body)
    if result.get("status") != "completed":
        raise RuntimeError(str(result.get("error"))[:400])
    return result["data"]["rows"], time.monotonic() - started


def card(name: str, display: str, body: dict[str, Any], viz: dict[str, Any] | None = None) -> int:
    for existing in call("GET", "card"):
        if existing["name"] == name:
            call("DELETE", f"card/{existing['id']}")
    return int(call("POST", "card", json={"name": name, "display": display, "dataset_query": body,
                                          "visualization_settings": viz or {}})["id"])


def main() -> None:
    sign_in()
    db = database()
    tables = sync(db)
    sales = tables["products.daily_store_sales.main"]
    f = {x["name"]: x["id"] for x in sales["fields"]}

    # Query builder (MBQL): Metabase writes the SQL, quoting the product's schema itself.
    by_country = query(db, {"source-table": sales["id"], "aggregation": [["sum", ["field", f["net_revenue"], None]]],
                            "breakout": [["field", f["country"], None], ["field", f["currency"], None]],
                            "order-by": [["desc", ["aggregation", 0]]]})
    rows, secs = dataset(by_country)
    report("M3", len(rows) >= 4, f"query builder, revenue by country on Daily Store Sales in {secs:.1f}s: {rows[:3]}…")
    by_month = query(db, {"source-table": sales["id"], "aggregation": [["sum", ["field", f["orders"], None]]],
                          "breakout": [["field", f["sales_date"], {"temporal-unit": "month"}]],
                          # the last twelve complete months: the current one is not over yet
                          "filter": ["time-interval", ["field", f["sales_date"], None], -12, "month"]})
    rows, secs = dataset(by_month)
    report("M4", len(rows) >= 6, f"query builder, orders per month ({len(rows)} months) in {secs:.1f}s")

    c360 = tables["products.customer_360.main"]
    cf = {x["name"]: x["id"] for x in c360["fields"]}
    customers = query(db, {"source-table": c360["id"], "limit": 5, "fields": [
        ["field", cf[n], None] for n in ("customer_id", "full_name", "email", "phone", "segment", "net_revenue")]})
    rows, _ = dataset(customers)
    report("M5", all(r[1] == "****" and "@" not in str(r[2]) for r in rows),
           f"Customer 360 rows arrive masked (name redacted, e-mail hashed): {rows[:2]}")

    # Native SQL, written the way the product page shows the address.
    segments_sql = """
SELECT segment, count(*) AS customers, round(avg(net_revenue), 2) AS avg_revenue,
       round(avg(avg_satisfaction)::numeric, 2) AS satisfaction
FROM products.customer_360.main GROUP BY segment ORDER BY avg_revenue DESC"""
    rows, secs = dataset(query(db, sql=segments_sql))
    report("M6", len(rows) >= 3, f"native SQL at products.customer_360.main in {secs:.1f}s: {rows}")
    regional_sql = """
WITH v2 AS (SELECT region, sum(net_revenue_eur) AS eur FROM products.regional_revenue.main GROUP BY region),
     v1 AS (SELECT region, string_agg(DISTINCT currency, ', ' ORDER BY currency) AS currencies
            FROM products.regional_revenue.main_v1_0_0 GROUP BY region)
SELECT v2.region, round(v2.eur) AS net_revenue_eur, v1.currencies AS v1_reported_in
FROM v2 JOIN v1 USING (region) ORDER BY 2 DESC"""
    rows, secs = dataset(query(db, sql=regional_sql))
    report("M7", len(rows) >= 3, f"v2 (one currency) beside pinned v1.0.0 (local currencies) in {secs:.1f}s: {rows}")
    roas_sql = """
SELECT c.campaign_name, c.channel, round(c.spend_eur) AS spend_eur, c.attributed_revenue,
       round(c.roas::numeric, 2) AS roas, coalesce(r.refunds, 0) AS refunds
FROM products.marketing_attribution.campaign_performance c
LEFT JOIN products.marketing_attribution.refunds_by_campaign r USING (campaign_id)
ORDER BY c.roas DESC NULLS LAST"""
    rows, secs = dataset(query(db, sql=roas_sql))
    report("M8", len(rows) >= 3, f"two ports of Marketing Attribution, joined, in {secs:.1f}s: {rows[:2]}…")
    for cid, sql in (("M9", 'SELECT count(*) FROM "commerce.shop".orders'),
                     ("M10", "SELECT count(*) FROM products.executive_kpis.revenue")):
        try:
            dataset(query(db, sql=sql))
            report(cid, False, f"read outside the connection: {sql}")
        except RuntimeError as error:
            report(cid, True, f"outside the connection: {str(error)[:120]}")

    cards = [
        card("Net revenue by country (Daily Store Sales)", "bar", by_country,
             {"graph.dimensions": ["country", "currency"], "graph.metrics": ["sum"]}),
        card("Orders per month (complete months)", "line", by_month),
        card("Customer segments (Customer 360)", "table", query(db, sql=segments_sql)),
        card("Regional revenue — v2 EUR beside v1", "bar", query(db, sql=regional_sql),
             {"graph.dimensions": ["region"], "graph.metrics": ["net_revenue_eur"]}),
        card("Campaign return on ad spend", "table", query(db, sql=roas_sql)),
        card("Customer 360 — what the BI team sees", "table", customers),
    ]
    dash_name = "Bergfeld — Data Products"
    for existing in call("GET", "dashboard"):
        if existing["name"] == dash_name:
            call("DELETE", f"dashboard/{existing['id']}")
    dash = call("POST", "dashboard", json={"name": dash_name, "description":
                "Built on governed Data Products through a Classifyre SQL connection: masks, versions and "
                "consent apply."})
    layout = [(0, 0, 12, 6), (12, 0, 12, 6), (0, 6, 12, 6), (12, 6, 12, 6), (0, 12, 24, 6), (0, 18, 24, 6)]
    call("PUT", f"dashboard/{dash['id']}", json={"dashcards": [
        {"id": -(i + 1), "card_id": cid, "col": col, "row": row, "size_x": w, "size_y": h}
        for i, (cid, (col, row, w, h)) in enumerate(zip(cards, layout, strict=True))]})
    started = time.monotonic()
    for cid in cards:
        result = call("POST", f"card/{cid}/query")
        assert result.get("status") == "completed", result.get("error")
    report("M11", True, f"dashboard {dash['id']}: {len(cards)} cards refreshed in {time.monotonic() - started:.1f}s")
    print(f"open http://localhost:3032/dashboard/{dash['id']}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
