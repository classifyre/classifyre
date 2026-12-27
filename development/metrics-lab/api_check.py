"""Metrics from draft to answer, asked of the API as each kind of reader.

    ./run.sh api_check.py [shop_numbers file_numbers]

Publishes the lab's metrics when they changed, then compares every number with
SQL the same person could have written.
"""

from __future__ import annotations

import sys
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pyarrow as pa
from lab import COLM, EDDA, NOOR, PETRA, SLUG, TILO
from sc import Api, ApiError

failed: list[str] = []


def ok(name: str, good: bool, seen: Any = "") -> None:
    print(f"{'ok  ' if good else 'FAIL'} {name}" + ("" if good else f": {str(seen)[:600]}"), flush=True)
    if not good:
        failed.append(name)


def simple(name: str, label: str, table: str, aggregation: str, column: str | None = None, **more: Any) -> dict[str, Any]:
    return {"id": name, "name": name, "label": label, "description": f"{label}, for the lab.", "table": table,
            "calculation": {"kind": "simple", "aggregation": aggregation, "column": column, "where": more.pop("where", [])},
            **more}


def formula(name: str, label: str, table: str | None, sql: str, **more: Any) -> dict[str, Any]:
    return {"id": name, "name": name, "label": label, "description": f"{label}, for the lab.", "table": table,
            "calculation": {"kind": "formula", "sql": sql}, **more}


def model(port: dict[str, str]) -> dict[str, Any]:
    keys = {"customers": "customer_id", "order_lines": "order_line_id", "returns": "return_id", "visits": "visit_id"}
    times = {"order_lines": "order_date", "returns": "returned_on", "visits": "visited_at"}
    lines = port["order_lines"]
    return {
        "tables": {port[t]: {"key": [key], "timeColumn": times.get(t), "columns": {}} for t, key in keys.items()},
        "links": [{"id": f"{t}-customers", "name": "", "from": port[t], "to": port["customers"],
                   "fromColumns": ["customer_id"], "toColumns": ["customer_id"], "cardinality": "many_to_one"}
                  for t in ("order_lines", "returns", "visits")],
        "metrics": [
            simple("net_revenue", "Net revenue", lines, "sum", "net_amount", unit="EUR", format="currency", decimals=2,
                   betterWhen="higher"),
            simple("paid_revenue", "Paid revenue", lines, "sum", "net_amount", unit="EUR",
                   where=[{"column": "status", "op": "in", "values": ["paid"]}]),
            simple("line_count", "Lines", lines, "count_rows"),
            formula("basket", "Average basket", lines, "SUM(net_amount) / COUNT(DISTINCT order_id)", unit="EUR"),
            simple("returned", "Returned amount", port["returns"], "sum", "amount", unit="EUR"),
            simple("visits", "Visits", port["visits"], "count_rows"),
            formula("return_rate", "Return rate", None,
                    "AGG(returns.returned) / NULLIF(AGG(order_lines.net_revenue), 0)", format="percent", betterWhen="lower"),
        ],
    }


class Product:
    def __init__(self, slug: str) -> None:
        self.slug = slug
        self.owner = Api(TILO, SLUG)
        self.id = next(p["id"] for p in self.owner.get("data-products") if p["slug"] == slug)
        draft = self.draft()
        self.port = {t["name"]: t["id"] for t in draft["tables"]}

    def draft(self) -> dict[str, Any]:
        return dict(self.owner.get(f"data-products/{self.id}/semantics/draft"))

    def save(self, semantics: dict[str, Any], version: int | None = None) -> dict[str, Any]:
        at = self.draft()["draftVersion"] if version is None else version
        return dict(self.owner.call("PUT", f"data-products/{self.id}/semantics/draft",
                                    {"draftVersion": at, "semantics": semantics}))

    def check(self, who: str = TILO) -> dict[str, Any]:
        api = Api(who, SLUG)
        draft = api.post(f"data-products/{self.id}/semantics/check", {"draftVersion": self.draft()["draftVersion"]})
        for _ in range(240):
            if draft["check"]["status"] != "running":
                return dict(draft)
            time.sleep(0.5)
            draft = api.get(f"data-products/{self.id}/semantics/draft")
        raise TimeoutError("the check did not end")

    def publish(self, **more: Any) -> dict[str, Any]:
        return dict(self.owner.post(f"data-products/{self.id}/semantics/publish",
                                    {"draftVersion": self.draft()["draftVersion"], **more}))

    def ask(self, who: str, *metrics: str, **more: Any) -> tuple[dict[str, Any], list[tuple[Any, ...]]]:
        api = Api(who, SLUG)
        run = api.post(f"data-products/{self.id}/metrics/query", {"metrics": list(metrics), **more})
        while run["status"] in ("PENDING", "RUNNING"):
            time.sleep(0.25)
            run = api.get(f"query-runs/{run['id']}")
        if run["status"] != "SUCCESS":
            return run, []
        raw = api.raw("GET", f"query-runs/{run['id']}/result")
        raw.raise_for_status()
        return run, [tuple(r.values()) for r in pa.ipc.open_stream(raw.content).read_all().to_pylist()]

    def sql(self, who: str, sql: str) -> list[tuple[Any, ...]]:
        return [tuple(r.values()) for r in Api(who, SLUG).query(sql.replace("{p}", f"products.{self.slug}"))]


def same(a: list[tuple[Any, ...]], b: list[tuple[Any, ...]]) -> bool:
    def rounded(rows: list[tuple[Any, ...]]) -> list[tuple[str, ...]]:
        return sorted(tuple(f"{float(v):.6g}" if hasattr(v, "__float__") else str(v) for v in row) for row in rows)
    return bool(a) and rounded(a) == rounded(b)


def status_of(call: Any) -> tuple[int, str]:
    try:
        call()
    except ApiError as error:
        return error.status, str(error)
    return 200, ""


def publish(product: Product) -> None:
    slug = product.slug
    wanted = model(product.port)
    broken = {**wanted, "tables": {**wanted["tables"], product.port["order_lines"]: {"key": ["order_id"]}},
              "metrics": [*wanted["metrics"], formula("wrong", "Wrong", product.port["order_lines"], "SUM(nothing)")]}
    stale = product.draft()["draftVersion"]
    product.save(broken)
    ok(f"{slug}: a stale save is refused", status_of(lambda: product.save(broken, stale))[0] == 409)
    ok(f"{slug}: an unchecked draft is not published", status_of(product.publish)[0] == 409)
    found = {(p["code"], p.get("metricId")) for p in product.check()["check"]["problems"]}
    ok(f"{slug}: the check finds a key that repeats", ("key_not_unique", None) in found, found)
    product.save({**broken, "tables": wanted["tables"]})
    found = {(p["code"], p.get("metricId")) for p in product.check()["check"]["problems"]}
    ok(f"{slug}: the check names the broken formula and only it", found == {("calculation", "wrong")}, found)

    product.save(wanted)
    started = time.monotonic()
    draft = product.check()
    ok(f"{slug}: the check passes", draft["check"]["status"] == "passed", draft["check"]["problems"])
    print(f"     in {time.monotonic() - started:.1f} s; next {draft['next'] and draft['next']['version']}")
    value = {m["id"]: m["value"] for m in draft["check"]["metrics"]}
    ok(f"{slug}: every metric shows its value", len(value) == 7 and all(v is not None for v in value.values()), value)
    if draft["next"]:
        product.publish(changeSummary="Metrics of the lab", makeMain=True)
        after = product.draft()
        ok(f"{slug}: published, nothing left to publish", after["next"] is None and not after["hasDraft"], after["next"])


def readers(product: Product) -> None:
    slug = product.slug
    redacted = slug == "file_numbers"
    shown = {who: {m["name"]: m for m in Api(who, SLUG).get(f"data-products/{product.id}/metrics")["metrics"]}
             for who in (TILO, PETRA, COLM, NOOR)}
    state = {who: {n: m["readiness"]["state"] for n, m in shown[who].items()} for who in shown}
    ok(f"{slug}: the owner can use all", set(state[TILO].values()) == {"ready"}, state[TILO])
    ok(f"{slug}: controlling can use all", set(state[COLM].values()) == {"ready"}, state[COLM])
    refused = {n for n, s in state[PETRA].items() if s == "refused"}
    ok(f"{slug}: masked amounts are refused, the rest is not",
       refused == ({"net_revenue", "paid_revenue", "basket", "return_rate"} if redacted else set()), state[PETRA])

    asks: list[tuple[str, str, tuple[str, ...], dict[str, Any], str]] = [
        ("one number", COLM, ("order_lines.net_revenue",), {}, "SELECT sum(net_amount) FROM {p}.order_lines"),
        ("by region", COLM, ("order_lines.net_revenue", "returns.returned"), {"groupBy": [{"column": "customers.region"}]},
         "SELECT * FROM (SELECT region, sum(net_amount) FROM {p}.order_lines JOIN {p}.customers USING (customer_id) GROUP BY 1) a "
         "JOIN (SELECT region, sum(amount) FROM {p}.returns JOIN {p}.customers USING (customer_id) GROUP BY 1) b USING (region)"),
        ("by month, filtered, top 5", COLM, ("order_lines.paid_revenue",),
         {"groupBy": [{"column": "order_lines.order_date", "grain": "month"}],
          "filters": [{"column": "customers.region", "op": "in", "values": ["North", "East"]}],
          "orderBy": [{"name": "order_lines.paid_revenue", "direction": "desc"}], "limit": 5},
         "SELECT date_trunc('month', order_date) AS m, sum(net_amount) AS s FROM {p}.order_lines JOIN {p}.customers USING (customer_id) "
         "WHERE status = 'paid' AND region IN ('North', 'East') GROUP BY 1 ORDER BY 2 DESC LIMIT 5"),
        ("a rate over two tables", COLM, ("return_rate",), {},
         "SELECT (SELECT sum(amount) FROM {p}.returns)::DOUBLE / (SELECT sum(net_amount) FROM {p}.order_lines)"),
        ("counted with hashed keys", PETRA, ("order_lines.line_count", "visits.visits"), {"groupBy": [{"column": "customers.region"}]},
         "SELECT * FROM (SELECT region, count(*) FROM {p}.order_lines JOIN {p}.customers USING (customer_id) GROUP BY 1) a "
         "JOIN (SELECT region, count(*) FROM {p}.visits JOIN {p}.customers USING (customer_id) GROUP BY 1) b USING (region)"),
    ]

    def compare(item: tuple[str, str, tuple[str, ...], dict[str, Any], str]) -> tuple[str, bool, Any]:
        name, who, metrics, more, sql = item
        run, rows = product.ask(who, *metrics, **more)
        # By hand with the eyes of controlling: masks may not change a number.
        expected = product.sql(COLM, sql)
        return f"{slug}: {name}", same(rows, expected), (run["error"], rows[:3], expected[:3])

    with ThreadPoolExecutor(3) as pool:
        for name, good, seen in pool.map(compare, asks):
            ok(name, good, seen)

    run, _ = product.ask(COLM, "order_lines.net_revenue")
    ok(f"{slug}: the run keeps its SQL and question",
       run["sql"].lstrip().upper().startswith(("SELECT", "WITH")) and run["metricQuery"]["question"]["metrics"] == ["order_lines.net_revenue"],
       run["sql"])
    ok(f"{slug}: its SQL gives the same when run as SQL",
       same(product.sql(COLM, run["sql"]), product.sql(COLM, "SELECT sum(net_amount) FROM {p}.order_lines")))

    run, rows = product.ask(NOOR, "order_lines.line_count", groupBy=[{"column": "customers.region"}])
    ok(f"{slug}: a row filter is said with the answer", any(n["code"] == "row_filtered" for n in run["metricQuery"]["notes"]),
       (run["error"], run["metricQuery"]))
    code = status_of(lambda: Api(EDDA, SLUG).post(f"data-products/{product.id}/metrics/query", {"metrics": ["return_rate"]}))[0]
    ok(f"{slug}: someone without access is told nothing", code == 404, code)
    run, _ = product.ask(PETRA, "order_lines.net_revenu")
    ok(f"{slug}: an unknown metric", (run["error"] or {}).get("code") == "metric_not_found", run)
    if redacted:
        run, _ = product.ask(PETRA, "order_lines.net_revenue")
        ok(f"{slug}: a masked amount gives a reason, not a number", (run["error"] or {}).get("code") == "metric_masked", run)
        run, _ = product.ask(PETRA, "returns.returned", groupBy=[{"column": "customers.region"}])
        ok(f"{slug}: a redacted link gives a reason", (run["error"] or {}).get("code") == "metric_link_masked", run)
    code, text = status_of(lambda: Api(PETRA, SLUG).get(f"data-products/{product.id}/semantics/draft"))
    ok(f"{slug}: readers do not see the draft", code == 403, (code, text))


if __name__ == "__main__":
    for slug in sys.argv[1:] or ("shop_numbers", "file_numbers"):
        product = Product(slug)
        publish(product)
        readers(product)
    print(f"{len(failed)} failed" if failed else "all ok")
    sys.exit(bool(failed))
