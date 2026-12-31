"""Every kind of event a webhook can carry, each made to happen for real, in a workspace of its own.

    development/showcase/run.sh webhook_events.py make       the workspace, one source, a webhook for everything
    development/showcase/run.sh webhook_events.py scans      sources, scans that fail, stop and recover, a spike, a drop
    development/showcase/run.sh webhook_events.py cases      findings, detectors, watches, incidents
    development/showcase/run.sh webhook_events.py products   Data Products, access, requests, SQL connections, reads
    development/showcase/run.sh webhook_events.py agents     an agent that asks, one that finishes, one that fails
    development/showcase/run.sh webhook_events.py workflow   a workflow fails and works again
    development/showcase/run.sh webhook_events.py report     which kinds arrived, and what is wrong with them
    development/showcase/run.sh webhook_events.py away       the workspace and its webhook deleted

After make the middle five are independent of one another. Needs what webhooks.py needs.
"""

from __future__ import annotations

import datetime as dt
import json
import sys
import time
import traceback
from collections import Counter
from collections.abc import Callable
from typing import Any

import dataproducts as dp
import webhooks as w
import incidents
from incidents import done, expect, until
from sc import ADMIN, EUROPE, STEWARD, Api, ApiError, Workspace, groups, postgres, steps

ws = Workspace("webhook-check", "Webhook check", "Every kind of event, made to happen once. Safe to delete.", ["Data Products"], [])
INBOX = "everything"
SHOP = "shop.shop"
LATER = (dt.date.today() + dt.timedelta(days=60)).isoformat() + "T00:00:00.000Z"


def say(*what: Any) -> None:
    incidents.say(" ".join(str(x) for x in what))


def step(what: str, do: Callable[[], Any]) -> Any:
    """One thing going wrong must not hide the rest."""
    try:
        return do()
    except Exception as error:  # noqa: BLE001
        text = error.text[:300] if isinstance(error, ApiError) else "".join(traceback.format_exception_only(error)).strip()
        expect(False, what, text)
        return None


def shop(name: str = "Shop", detectors: list[dict[str, Any]] | None = None, tables: tuple[str, ...] = ()) -> dict[str, Any]:
    scope: dict[str, Any] = {"include_schemas": ["shop"], **({"include_tables": list(tables)} if tables else {})}
    return postgres(name, "dp_commerce", scope=scope, detectors=detectors, sampling={"strategy": "RANDOM", "rows_per_page": 100})


def product(who: str, slug: str, name: str, group: str | None, sql: str) -> dict[str, Any]:
    return dp.make(who, slug, name, ["Sales"], group, f"{name}, to see its events arrive.", dp.sql_port("main", name, name, sql))


def make() -> None:
    ws.create()
    ws.grants([("/commerce-analytics", "data-product-publisher"), ("/finance", "data-product-publisher"), ("/bi-analysts", "viewer"), ("/data-platform", "code-author"), ("/commerce-analytics", "viewer"),
               ("/commercial-data-owners", "viewer"), ("/commercial-data-owners", "agent-author")])
    kinds = sorted({t["category"] for t in w.tenant.get("tenant/webhooks/options")["eventTypes"]})
    for old in w.tenant.get("tenant/webhooks"):
        if old["name"] == w.MARK + INBOX:
            w.tenant.call("DELETE", f"tenant/webhooks/{old['id']}")
    made = w.tenant.post("tenant/webhooks", {"name": w.MARK + INBOX, "url": f"{w.HOOKS}/{INBOX}", "workspaceIds": [w.workspace_id(ws.slug)],
                                             "eventTypes": [f"{k}.*" for k in kinds]})
    w.receiver("DELETE", INBOX)
    w.receiver("PUT", f"{INBOX}/secret", made["secret"])
    ws.sources([shop()])


def _scan(source: str, stop: bool = False) -> str:
    run = ws.platform.post(f"sources/{source}/run", {"forceFullRescan": True})
    if stop:
        ws.platform.call("PATCH", f"runners/{run['id']}/stop", {})
    return str((until("the scan", lambda: (r := ws.platform.get(f"runners/{run['id']}"))["status"] in ("COMPLETED", "ERROR", "WARNING", "STOPPED") and r,
                      180) or {"status": "running"})["status"])


def scans() -> None:
    """A source nobody finds anything in; then its detectors are switched on, off, and its password is wrong."""
    api = ws.platform
    for old in api.get("sources"):
        if old["name"] == "Shop staging":
            api.call("DELETE", f"sources/{old['id']}")
    source = api.post("sources", shop("Shop staging", []))["id"]
    say("     stopped:", _scan(source, stop=True))
    say("     two quiet scans:", _scan(source), _scan(source))
    api.call("PUT", f"sources/{source}", shop("Shop staging"))
    say("     with detectors (spike):", _scan(source))
    api.call("PUT", f"sources/{source}", shop("Shop staging", []))
    say("     without (drop):", _scan(source))
    wrong = shop("Shop staging", [])
    wrong["config"]["masked"] = {**wrong["config"]["masked"], "password": "not-this-one"}
    api.call("PUT", f"sources/{source}", wrong)
    say("     wrong password:", _scan(source))
    api.call("PUT", f"sources/{source}", shop("Shop staging", []))
    say("     right again:", _scan(source))
    api.call("DELETE", f"sources/{source}/findings")
    api.call("DELETE", f"sources/{source}")


def cases() -> None:
    api = ws.platform
    found = ws.findings(limit=60)
    first = found[0]["id"] if "id" in found[0] else found[0]["finding"]["id"]
    ids = [f.get("id") or f["finding"]["id"] for f in found]
    kinds = Counter((f.get("findingType") or f.get("finding", {}).get("findingType")) for f in found)
    step("triage", lambda: api.call("PATCH", f"findings/{first}", {"status": "FALSE_POSITIVE"}))

    def detector() -> None:
        made = api.post("custom-detectors", {k: v for k, v in dp_detector().items()})
        api.call("PATCH", f"custom-detectors/{made['id']}", {"name": "Order numbers in texts"})
        api.post(f"custom-detectors/{made['id']}/train", {})
        api.call("DELETE", f"custom-detectors/{made['id']}")
    step("detector", detector)

    def incident() -> None:
        made = api.post("cases", {"title": "Customer e-mails in a free text field", "severity": "HIGH", "status": "OPEN",
                                  "description": "Support pasted them there."})
        path = f"cases/{made['id']}"
        api.post(f"{path}/findings", {"findingIds": ids[:5]})
        api.call("PATCH", path, {"severity": "CRITICAL"})
        # A watch with an escalation rule: what a scan finds next is told as escalated.
        watch = api.post("inquiries", {"title": "E-mail addresses in the shop", "matchAllSources": True, "findingTypes": [k for k in kinds if k][:3]})
        api.post(f"{path}/inquiries", {"inquiryIds": [watch["id"]]})
        api.post(f"{path}/finding-filters", {"action": "ESCALATE", "rules": [{"kind": "VALUE_PATTERN", "pattern": "@"}]})
        api.call("PATCH", f"inquiries/{watch['id']}", {"description": "Every scan"})
        extra = api.post("sources", shop("Shop archive"))["id"]
        say("     another source, so the watch has new matches:", _scan(extra))
        until("the watch", lambda: any(g["body"]["type"] == "inquiry.new_matches" for g in w.receiver("GET", INBOX)), 60)
        api.post(f"{path}/close", {"conclusion": "The field is masked now."})
        api.call("PATCH", path, {"status": "OPEN"})
        api.call("DELETE", path)
        api.call("DELETE", f"inquiries/{watch['id']}")
    step("incident", incident)
    step("settings", lambda: ws.admin.call("PUT", "instance-settings", {"timezone": "Europe/Vienna"}))


def dp_detector() -> dict[str, Any]:
    import examples_products as x
    return {**x.DETECTORS[0], "key": f"check-{int(time.time())}", "name": "Order numbers"}


def products() -> None:
    dp.ws = ws
    admin, table = ws.admin, ws.asset(f"{SHOP}.products")
    owner = dp.KARIN
    shop_id = next(s["id"] for s in ws.platform.get("sources") if s["name"] == "Shop")
    ws.roles([("shop", "OWNER", owner)])
    ws.certify(f"{SHOP}.products")

    def grants() -> None:
        made = admin.post("access/grants", {"subjectType": "group", "subjectId": groups()["/commerce-analytics"], "roleKey": "data-reader",
                                            "scopeType": "source", "resourceId": shop_id})
        other = admin.post("access/grants", {"subjectType": "group", "subjectId": groups()["/finance"], "roleKey": "viewer"})
        admin.call("DELETE", f"access/grants/{other['id']}")
        say("     grants", made["id"][:8], other["id"][:8])
    step("grants", grants)

    def requests() -> None:
        ana, asks = ws.as_(dp.ANA), []
        for old in ws._items(ana.get("data-access-requests?view=mine&status=pending")):
            ana.post(f"data-access-requests/{old['id']}/withdraw", {})
        for name, days in ((f"{SHOP}.orders", 30), (f"{SHOP}.stores", 30), (f"{SHOP}.customers", 7)):
            asks.append(ana.post("data-access-requests", {"scopeType": "asset", "scopeId": ws.asset(name), "groupId": groups()["/bi-analysts"],
                                                          "roleKey": "data-reader", "durationDays": days, "reason": "For the weekly sales report."})["id"])
        ws.as_(owner).post(f"data-access-requests/{asks[0]}/approve", {"durationDays": 30, "note": "Fine for the report."})
        ws.as_(owner).post(f"data-access-requests/{asks[1]}/deny", {"note": "Use the product Stores instead."})
        ana.post(f"data-access-requests/{asks[2]}/withdraw", {})
    step("access requests", requests)

    def connection() -> None:
        made = admin.post("data-connections", {"name": "Reporting tool", "expiresInDays": 7})
        admin.post(f"data-connections/{made['connection']['id']}/revoke")
    step("connection", connection)
    step("read", lambda: admin.query(f"SELECT count(*) AS n FROM {SHOP}.products"))
    step("quality", lambda: ws.quality(f"{SHOP}.order_lines", [{
        "name": "A billion order lines", "dimension": "completeness", "type": "library", "metric": "rowCount", "operator": "mustBeGreaterOrEqualTo",
        "threshold": 1_000_000_000, "severity": "HIGH", "businessImpact": "Every sales number is too low."}], timer=False))

    step("rows", lambda: ws.rows({f"{SHOP}.stores": [("/bi-analysts", [("country", "in", ["AT"])])]}))

    def shared() -> None:
        made = dp.publish_ports(dp.FELIX, product(dp.FELIX, "catalog_check", "Catalog", "/commerce-analytics",
                                                  f"SELECT p.sku, p.product_name, p.category, p.list_price FROM {SHOP}.products AS p"))
        dp.decide(owner, made, f"{SHOP}.products", "approve", "Prices are public.")
        made = dp.publish_ports(dp.FELIX, dp.refresh(made))
        dp.lifecycle(dp.FELIX, made, lifecycleStatus="active") if made["lifecycleStatus"] == "draft" else None
        step("certify", lambda: dp.lifecycle(ADMIN, made, badge="certified"))
        dp.save_draft(dp.FELIX, made, "main", f"SELECT p.sku, p.product_name, p.category FROM {SHOP}.products AS p")
        made = dp.publish_version(dp.FELIX, made, changeSummary="The list price is gone.", acknowledgeBreaking=True)
        asked = ws.as_(dp.ANA).post(f"data-products/{made['id']}/access-requests", {"groupId": groups()["/bi-analysts"], "reason": "Weekly report.",
                                                                                     "durationDays": 30})
        step("answer", lambda: ws.as_(dp.FELIX).post(f"data-products/{made['id']}/access-requests/{asked['id']}/decide", {"decision": "approve", "note": "Yes.",
                                                                                                                           "durationDays": 30}))
        uses = ws.as_(owner).post(f"data-products/{made['id']}/blocks", {"scopeType": "asset", "scopeId": table, "reason": "Prices are being corrected."})
        inputs = [i for p in dp.refresh(made)["outputPorts"] for i in p["inputs"]] + dp.refresh(made)["inputPorts"]
        blocked = next(i for i in inputs if i["assetId"] == table)
        say("     blocked", len(uses), [k for k in blocked if k.lower().endswith("id")])
        ws.as_(owner).call("DELETE", f"data-products/{made['id']}/blocks/{blocked.get('id') or blocked['inputPortId']}")
        dp.lifecycle(dp.FELIX, made, lifecycleStatus="deprecated", sunsetAt=LATER, deprecationNote="Use the shop catalog.")
        dp.lifecycle(dp.FELIX, made, lifecycleStatus="retired")
    step("a product's life", shared)

    def metrics() -> None:
        """Metrics as a version, then a breaking version beside it that becomes the main one."""
        import examples
        import examples_products as x
        examples.ws = ws
        slug, sql = "stores_check", f"SELECT p.sku, p.brand, p.category FROM {SHOP}.products AS p"
        made = dp.publish_ports(dp.FELIX, product(dp.FELIX, slug, "Articles", "/commerce-analytics", sql))
        dp.decide(owner, made, f"{SHOP}.products", "approve", "Fine.")
        made = dp.publish_ports(dp.FELIX, dp.refresh(made))
        path = f"data-products/{made['id']}/semantics"
        draft = ws.as_(dp.FELIX).get(f"{path}/draft")
        main = draft["tables"][0]["id"]
        model = {"tables": {main: {"key": ["sku"], "columns": {}}}, "links": [],
                 "metrics": [x.simple("articles", "Articles", main, "count_distinct", "sku", "How many different articles.")]}
        examples._publish_metrics(next(p for p in x.METRICS if p.owner == dp.FELIX), path, draft, model, "The first metric: articles.")
        dp.save_draft(dp.FELIX, made, "main", f"SELECT p.sku, p.category AS article_group FROM {SHOP}.products AS p")
        dp.publish_version(dp.FELIX, made, changeSummary="Category is called article group.", acknowledgeBreaking=True, makeMain=True)
    step("metrics and a new main version", metrics)

    def proposal() -> None:
        made = product(dp.ANA, "returns_check", "Returns by reason", None, f"SELECT s.country, count(*) AS stores FROM {SHOP}.stores AS s GROUP BY 1")
        if made["lifecycleStatus"] == "proposed":
            ws.as_(dp.FELIX).post(f"data-products/{made['id']}/claim", {"owningGroupId": groups()["/commerce-analytics"]})
    step("a proposal", proposal)


def agents() -> None:
    """Three agents hear of the same finished scan: one works, one asks, one has a model that does not exist."""
    dp.ws = ws
    dp.ai()
    key, _, url = dp.ai_key()
    configs = {c["name"]: c["id"] for c in ws._items(ws.admin.get("ai-provider-configs"))}
    if "No such model" not in configs:
        configs["No such model"] = ws.admin.post("ai-provider-configs", {"name": "No such model", "provider": "OPENAI_COMPATIBLE", "apiKey": key,
                                                                         "model": "nobody/no-such-model", "baseUrl": url})["id"]
    have = {a["name"] for a in ws._items(ws.admin.get("agents"))}
    for name, text, extra in (
            ("Settings reader", "Say in one sentence which workspace setting changed. Use no tool and finish.", {}),
            ("Careful reviewer", "Request a human review at once: ask whether the changed workspace setting is intended. Do nothing else.", {}),
            ("Broken agent", "Say in one sentence what changed.", {"aiProviderConfigId": configs["No such model"]})):
        if name not in have:
            ws.admin.post("agents", {"name": name, "instructions": text, "eventTypes": ["workspace.settings_changed"], "maxRunsPerHour": 5, **extra})
    ws.admin.call("PUT", "instance-settings", {"timezone": "Europe/Vienna"})
    wanted = {"agent.run_completed", "agent.review_requested", "agent.run_failed"}
    seen = until("the three agents", lambda: wanted <= (have := {g["body"]["type"] for g in w.receiver("GET", INBOX)}) and have, 150)
    expect(seen, "one agent finishes, one asks, one fails", wanted - {g["body"]["type"] for g in w.receiver("GET", INBOX)})


def workflow() -> None:
    api = ws.platform
    flow = api.post("workflows", {"name": f"Nightly margins {int(time.time())}", "description": "To see it fail and work again."})
    for source in ("raise ValueError('the price list is empty')", "print('fine')"):
        flow = api.call("PATCH", f"workflows/{flow['id']}", {"cells": [{"id": "one", "type": "code", "name": "one", "source": source}],
                                                             "revision": flow["revision"], "note": "Fix it"})
        run = api.post(f"workflows/{flow['id']}/runs", {"kind": "RUN"})
        state = until("the run", lambda: (r := api.get(f"workflow-runs/{run['id']}"))["status"] not in ("PENDING", "RUNNING", "CHECKING") and r, 200)
        say("     run:", (state or {}).get("status"))


def report() -> None:
    known = {t["type"]: t for t in w.tenant.get("tenant/webhooks/options")["eventTypes"]}
    got = [g for g in w.receiver("GET", INBOX)]
    kinds = Counter(g["body"]["type"] for g in got)
    say(f"{len(got)} events of {len(kinds)} kinds of {len(known)}")
    for kind in sorted(known):
        of = [g["body"] for g in got if g["body"]["type"] == kind]
        if not of:
            say(f"     never: {kind}")
            continue
        body = of[-1]
        subject = body.get("subject") or {}
        lacks = [k for k in ("name", "url") if not subject.get(k)]
        say(f"     {kind:38} {len(of):3}  {subject.get('type')}: {str(subject.get('name'))[:40]!r} {'· no ' + ' or '.join(lacks) if lacks else ''}")
    expect(all(g["signed"] for g in got), "every signature is good")
    ids = Counter(g["body"]["id"] for g in got)
    expect(max(ids.values(), default=1) == 1, "each once", [i for i, n in ids.items() if n > 1][:3])
    (dp.KIT / "out").mkdir(exist_ok=True)
    (dp.KIT / "out" / "webhook-events.json").write_text(json.dumps([g["body"] for g in got], indent=1))


def away() -> None:
    for old in w.tenant.get("tenant/webhooks"):
        if old["name"] == w.MARK + INBOX:
            w.tenant.call("DELETE", f"tenant/webhooks/{old['id']}")
    w.tenant.call("DELETE", f"namespaces/{w.workspace_id(ws.slug)}")


if __name__ == "__main__":
    try:
        steps(globals(), ["make", "scans", "cases", "products", "agents", "workflow", "report"])
    finally:
        done()
