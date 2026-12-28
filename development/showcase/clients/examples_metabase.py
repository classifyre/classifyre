"""Metabase over the Data Product Examples: Ana's SQL login as a PostgreSQL database,
four questions and a dashboard. Two are clicked together, two are written in SQL.

    kubectl -n classifyre-dev create configmap dp-gateway-ca --from-file=ca.crt=out/classifyre-sql-ca.crt
    kubectl -n classifyre-dev apply -f development/showcase/clients/metabase.yaml
    kubectl -n classifyre-dev port-forward svc/dp-metabase 3032:3000 &
    uv run --with httpx development/showcase/clients/examples_metabase.py

Needs out/examples-connections.json (./run.sh examples.py connections). Prints one
PASS/FAIL line per check and the address of the dashboard.
"""

from __future__ import annotations

import json
import sys
import time
from typing import Any

import metabase_setup as mb

mb.CONN = json.loads((mb.OUT / "examples-connections.json").read_text())
mb.DB_NAME = "Data Product Examples (Classifyre, Ana's login)"
DASHBOARD = "Bergfeld: sales, visits and forecast"


def tables_of(db: int, wanted: int) -> dict[str, dict[str, Any]]:
    mb.call("POST", f"database/{db}/sync_schema")
    started, found = time.monotonic(), []
    while time.monotonic() - started < 240:
        found = mb.call("GET", f"database/{db}/metadata").get("tables", [])
        if len(found) >= wanted and all(t.get("fields") for t in found):
            break
        time.sleep(3)
    names = {f"{t['schema']}.{t['name']}": t for t in found}
    mb.report("E1", len(names) >= wanted and all(n.startswith("products.") for n in names),
              f"{len(names)} tables found in {time.monotonic() - started:.0f} s, all of them Data Products")
    return names


def main() -> None:
    mb.sign_in()
    db = mb.database()
    tables = tables_of(db, 13)

    sales, articles = (tables[f"products.metrics_03_star_model_retail.{n}"] for n in ("sales", "articles"))
    s, a = ({f["name"]: f["id"] for f in t["fields"]} for t in (sales, articles))
    clicked = {
        "Revenue per category": ("bar", {
            "source-table": sales["id"], "aggregation": [["sum", ["field", s["revenue_eur"], None]]],
            "joins": [{"source-table": articles["id"], "alias": "Articles", "fields": "none", "strategy": "left-join",
                       "condition": ["=", ["field", s["sku"], None], ["field", a["sku"], {"join-alias": "Articles"}]]}],
            "breakout": [["field", a["category"], {"join-alias": "Articles"}]], "order-by": [["desc", ["aggregation", 0]]]}),
        "Orders per month and channel": ("line", {
            "source-table": sales["id"], "aggregation": [["distinct", ["field", s["order_id"], None]]],
            "breakout": [["field", s["order_date"], {"temporal-unit": "month"}], ["field", s["channel"], None]]})}
    written = {
        "Revenue per week and the forecast": ("line", "SELECT week, country, revenue FROM products.workflow_07_revenue_forecast.forecast ORDER BY week"),
        "Visits per hour of the day": ("bar", "SELECT extract(hour FROM hour) AS hour_of_day, sum(sessions) AS visits "
                                              "FROM products.outside_07_delta_shop_visits_per_hour.main GROUP BY 1 ORDER BY 1")}
    cards = []
    questions = [(n, d, mb.query(db, body)) for n, (d, body) in clicked.items()] + [(n, d, mb.query(db, sql=text)) for n, (d, text) in written.items()]
    for number, (name, display, body) in enumerate(questions, start=2):
        rows, seconds = mb.dataset(body)
        mb.report(f"E{number}", len(rows) >= 3, f"{name}: {len(rows)} rows in {seconds:.1f} s, first {rows[0]}")
        cards.append(mb.card(name, display, body, {"graph.dimensions": ["week", "country"], "graph.metrics": ["revenue"]} if name.startswith("Revenue per week") else
                             {"graph.dimensions": ["hour_of_day"], "graph.metrics": ["visits"]} if name.startswith("Visits") else None))
    try:
        mb.dataset(mb.query(db, sql='SELECT count(*) FROM "shop.shop".customers'))
        mb.report("E6", False, "read a raw table outside the login")
    except RuntimeError as error:
        mb.report("E6", True, f"raw table refused: {str(error)[:120]}")

    for old in mb.call("GET", "dashboard"):
        if old["name"] == DASHBOARD:
            mb.call("DELETE", f"dashboard/{old['id']}")
    board = mb.call("POST", "dashboard", json={"name": DASHBOARD, "description": "Every tile reads a Data Product over a normal PostgreSQL login."})
    mb.call("PUT", f"dashboard/{board['id']}", json={"dashcards": [
        {"id": -n - 1, "card_id": c, "row": n // 2 * 7, "col": n % 2 * 12, "size_x": 12, "size_y": 7} for n, c in enumerate(cards)]})
    print(f"dashboard: http://localhost:3032/dashboard/{board['id']}")
    if mb.failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
