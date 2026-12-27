"""Versions of metrics: what makes a major one, old ones, and ports that change.

    ./run.sh version_check.py

Works on the product `version_trial` only. Every run leaves a few versions more.
"""

from __future__ import annotations

import sys
from typing import Any

from api_check import Product, failed, model, ok, same, status_of
from lab import COLM

trial = Product("version_trial")
owner = trial.owner
REVENUE = "order_lines.net_revenue"


def details() -> dict[str, Any]:
    return dict(owner.get(f"data-products/{trial.id}"))


def released(semantics: dict[str, Any], **more: Any) -> str:
    trial.save(semantics)
    draft = trial.check()
    if draft["check"]["status"] != "passed":
        raise SystemExit(f"check: {draft['check']['problems']}")
    trial.publish(**more)
    return str(max(details()["versions"], key=lambda v: tuple(map(int, v["version"].split("."))))["version"])


def number(version: str | None = None) -> list[tuple[Any, ...]]:
    run, rows = trial.ask(COLM, REVENUE, **({"version": version} if version else {}))
    return rows or [(str(run["error"]),)]


total = trial.sql(COLM, "SELECT sum(net_amount) FROM {p}.order_lines")
paid = trial.sql(COLM, "SELECT sum(net_amount) FROM {p}.order_lines WHERE status = 'paid'")
port = next(p for p in details()["outputPorts"] if p["portName"] == "order_lines")
FULL = "SELECT * FROM shop.shop.order_lines"

# Start from the plain model, whatever an earlier run left.
if FULL != port["sqlDefinition"]:
    owner.call("PATCH", f"data-products/{trial.id}/output-ports/{port['id']}", {"sqlDefinition": FULL})
base = model(trial.port)
trial.save(base)
if trial.draft()["next"]:
    released(base, makeMain=True)
first = details()["currentVersion"]
ok("the main version counts all lines", same(number(), total), number())

suggested = owner.get(f"data-products/{trial.id}/semantics/suggestions")
by_name = {v: k for k, v in trial.port.items()}
ok("keys are suggested from the source",
   {by_name[k["table"]]: k["columns"] for k in suggested["keys"]}
   == {"customers": ["customer_id"], "order_lines": ["order_line_id"], "returns": ["return_id"], "visits": ["visit_id"]}, suggested["keys"])
ok("links are suggested by name",
   {(by_name[x["from"]], by_name[x["to"]]) for x in suggested["links"]}
   == {("order_lines", "customers"), ("returns", "customers"), ("visits", "customers")}, suggested["links"])
ok("and first metrics", {"net_amount", "order_lines_count"} <= {m["name"] for m in suggested["metrics"]}, suggested["metrics"])

# Words: a patch. A calculation: a major version beside the main one.
changed = model(trial.port)
changed["metrics"][0]["description"] = f"In other words, after {first}."
trial.save(changed)
ok("other words make a patch", trial.draft()["next"]["bump"] == "patch", trial.draft()["next"])
changed["metrics"][0]["calculation"]["where"] = [{"column": "status", "op": "in", "values": ["paid"]}]
trial.save(changed)
draft = trial.draft()
ok("another calculation makes a major version", draft["next"]["bump"] == "major", draft["next"])
second = released(changed)
ok("readers stay on the main version", details()["currentVersion"] == first and same(number(), total), number())
ok("the new one answers at its version", same(number(second), paid), number(second))
ok("nothing is left to publish", trial.draft()["next"] is None, trial.draft()["next"])

ids = {v["version"]: v["id"] for v in details()["versions"]}
owner.post(f"data-products/{trial.id}/versions/{ids[second]}/main", {"previous": "keep"})
ok("made main, it is what readers get", same(number(), paid), number())
ok("the one before still answers", same(number(first), total), number(first))
owner.post(f"data-products/{trial.id}/versions/{ids[first]}/main", {"previous": "retire"})
ok("brought back, the old metrics are back", details()["currentVersion"] == first and same(number(), total), number())
code, text = status_of(lambda: trial.ask(COLM, REVENUE, version=second))
ok("a retired version says so", code == 409 and "VERSION_RETIRED" in text, (code, text))

# A port that loses a column metrics use.
without = "SELECT order_line_id, order_id, customer_id, order_date, status, quantity FROM shop.shop.order_lines"
code, text = status_of(lambda: owner.call(
    "PATCH", f"data-products/{trial.id}/output-ports/{port['id']}", {"sqlDefinition": without}))
ok("a port cannot leave broken metrics", code == 409 and "METRICS_WOULD_BREAK" in text and "Net revenue" in text, (code, text))
owner.call("PUT", f"data-products/{trial.id}/output-ports/{port['id']}/draft",
           {"spec": {"tables": [], "joins": [], "groups": []}, "sql": without, "sqlEdited": True})
coming = owner.get(f"data-products/{trial.id}/versions/next")
ok("the next version names them", {"net_revenue", "return_rate"} <= {m["name"] for m in coming["brokenMetrics"]}, coming)
owner.post(f"data-products/{trial.id}/publish-version", {"metrics": "drop_broken", "makeMain": True})
left = {m["name"] for m in owner.get(f"data-products/{trial.id}/metrics")["metrics"]}
ok("or goes without them", left == {"line_count", "returned", "visits"}, left)

print(f"{len(failed)} failed" if failed else "all ok")
sys.exit(bool(failed))
