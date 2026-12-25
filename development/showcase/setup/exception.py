"""2 · Approve-by-Exception Governance: routine requests are clear from the rules,
exceptions wait for a person. Three things went wrong in the data this week.

The four agents are created paused. `./run.sh exception.py agents_on` adds the AI
provider from SHOWCASE_AI_KEY / _MODEL / _URL and starts them. Do that before
`access`: the agents then decide and comment themselves. Without them the script
waits two minutes per request, and a person answers.
"""

from __future__ import annotations

import os
import sys
import time
from collections.abc import Callable
from typing import Any

from sc import HASH, INTERNAL, LAST_FOUR, PERSONAL, Workspace, groups, pii, postgres, s3, steps

ws = Workspace(
    "approve-by-exception", "Data Access Requests",
    "Who may read which data, and for how long? Requests for masked data follow clear rules. Requests for clear data go to a person.",
    ["AI & Automation"],
    [("Case study: Automate routine requests, escalate the rest", "https://www.classifyre.com/blog/cases/approve-by-exception/"),
     ("Guide: Approve-by-Exception Data Governance", "https://www.classifyre.com/automated-data-governance"),
     ("Docs: Automated Agents & Safety Guardrails", "https://docs.classifyre.com/agents/"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

CORE, LAKE, LANDING = "core_operations.core", "analytics_lake.analytics_lake", "landing_zone.landing_zone"
REUSE = "Q4 revenue for EU customers, per month"
EXTRA = "Orders per sales channel and month"


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def sources() -> None:
    found = pii("IBAN_CODE")
    ws.sources([postgres("Core operations", "operations", detectors=found), s3("Analytics lake", "analytics-lake", detectors=found),
                s3("Landing zone", "landing-zone", detectors=found)])


def govern() -> None:
    ws.grants([(g, "viewer") for g in ("/finance", "/bi-analysts", "/ai-enablement", "/sales")])
    ws.grants([("/finance/group-controlling", "dataset-publisher"), ("/bi-analysts", "dataset-publisher"), ("/privacy-office", "dataset-publisher")])
    ws.grants([(g, "agent-author") for g in ("/data-governance", "/privacy-office")])
    ws.roles([(s, role, who) for s in ("core_operations", "analytics_lake", "landing_zone")
              for role, who in (("OWNER", "helena.brandt"), ("STEWARD", "/privacy-office"), ("CUSTODIAN", "/data-platform"))])
    ws.describe({
        f"{CORE}.customers": {"description": "One row per customer.", "legalBasis": "CONTRACT"},
        f"{CORE}.orders": {"description": "Orders of all channels. The import of 9 December wrote five orders twice and lost the "
                                          "customer of fourteen others: both quality rules fail until it is repeated.",
                           "legalBasis": "CONTRACT"},
        f"{CORE}.payments": {"description": "Payments with the payer's bank account. Reading the account in clear needs a "
                                            "reason and a person who agrees.", "legalBasis": "CONTRACT"},
        f"{CORE}.employees": {"description": "Staff. Not shared with other teams.", "legalBasis": "CONTRACT"},
        f"{LAKE}.daily_revenue": {"description": "Orders and net revenue per day, country and channel."}})
    ws.columns({
        f"{CORE}.customers": {"full_name": PERSONAL, "email": HASH, "phone": LAST_FOUR},
        f"{CORE}.payments": {"iban": LAST_FOUR},
        f"{CORE}.employees": {"full_name": PERSONAL, "email": HASH, "iban": LAST_FOUR},
        f"{LAKE}.daily_revenue": {"channel": INTERNAL}})
    ws.grants([(g, "data-reader", "source", s) for g in ("/data-governance", "/privacy-office", "/finance/group-controlling")
               for s in ("core_operations", "analytics_lake")]
              + [("/bi-analysts", "data-reader", "source", "analytics_lake")])
    ws.certify("core_operations.core.customers", "core_operations.core.payments", f"{LAKE}.daily_revenue")


REVENUE = f"""
SELECT date_trunc('month', o.ordered_on) AS month, o.country, c.segment, count(DISTINCT o.order_id) AS orders,
       CAST(sum(o.net_amount) AS DECIMAL(14, 2)) AS revenue_eur
FROM {CORE}.orders o
JOIN {CORE}.customers c ON c.customer_id = o.customer_id
WHERE o.country IN ('AT', 'DE') AND o.status <> 'returned'
GROUP BY 1, 2, 3
"""
CHANNELS = f"""
SELECT channel, date_trunc('month', ordered_on) AS month, count(*) AS orders
FROM {CORE}.orders
GROUP BY 1, 2
"""
CHANNELS_WITH_RETURNS = CHANNELS.replace("AS orders", "AS orders,\n       count(*) FILTER (WHERE status = 'returned') AS returned_orders")
OPEN_ORDERS = f"""
SELECT order_id, customer_id, ordered_on, country, channel, net_amount, status, imported_on
FROM {CORE}.orders
WHERE ordered_on >= DATE '2026-11-01'
"""


def products() -> None:
    revenue = ws.dataset(
        "markus.ebner", "certified_eu_customer_revenue_v2", "finance",
        "Net revenue per month, country and customer segment for Austria and Germany, without returns. The one to use for EU "
        "revenue: please ask for a column here before you ask for another dataset.",
        REVENUE, "/finance/group-controlling", [("/finance", "data-reader"), ("/bi-analysts", "data-reader"), ("/sales", "data-reader")])
    channels = ws.dataset(
        "ana.petrovic", "orders_per_channel", "sales", "Orders and returns per sales channel and month.",
        CHANNELS_WITH_RETURNS if "REDO" in os.environ else CHANNELS,
        "/bi-analysts", [("/sales", "data-reader"), ("/finance", "data-reader")]) if _can_read("ana.petrovic") else None
    recent = ws.dataset(
        "markus.ebner", "recent_orders", "finance",
        "Every order since November, one row per order. Two checks fail at the moment: see Quality.",
        OPEN_ORDERS, "/finance/group-controlling", [("/finance", "data-reader")], certify=False)
    ws.quality(revenue, [
        {"name": "Segment is known", "dimension": "completeness", "type": "library", "metric": "nullValues", "columnName": "segment",
         "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "MEDIUM"},
        {"name": "Revenue is positive", "dimension": "accuracy", "type": "sql", "metric": "query",
         "arguments": {"query": "SELECT count(*) FROM {object} WHERE revenue_eur <= 0"}, "operator": "mustBe", "threshold": 0,
         "schedule": "daily", "severity": "HIGH", "businessImpact": "The board report would show a wrong month."}])
    if channels:
        ws.quality(channels, [
            {"name": "Only known channels", "dimension": "conformity", "type": "library", "metric": "invalidValues",
             "columnName": "channel", "arguments": {"validValues": ["Web shop", "Field sales", "Marketplace"]}, "operator": "mustBe",
             "threshold": 0, "schedule": "daily", "severity": "MEDIUM"}])
    for table in (recent, f"{CORE}.orders"):
        ws.quality(table, [
            {"name": "Each order number appears once", "dimension": "uniqueness", "type": "library", "metric": "duplicateValues",
             "columnName": "order_id", "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "HIGH",
             "businessImpact": "Revenue is counted twice for these orders."},
            {"name": "Every order has a customer", "dimension": "completeness", "type": "library", "metric": "nullValues",
             "columnName": "customer_id", "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "HIGH",
             "businessImpact": "These orders are missing in every report per customer."}])


def _can_read(person: str) -> bool:
    """Analysts get the orders table through the approved request below, so the channel dataset comes after it."""
    return bool(ws.as_(person).tables().get(f"{CORE}.orders", {}).get("canQuery"))


def _agent(path: str, item: str, done: Callable[[dict[str, Any]], bool], seconds: int = 150) -> dict[str, Any]:
    """Gives the agent time to act on what just happened; returns what it left behind."""
    until = time.monotonic() + seconds
    while True:
        state = next(i for i in ws._items(ws.admin.get(path)) if i["id"] == item)
        if done(state) or time.monotonic() > until:
            return dict(state)
        time.sleep(4)


def access() -> None:
    """One routine request that the rules cover, one exception that waits."""
    have = {(r.get("reason") or "")[:40] for r in ws._items(ws.admin.get("data-access-requests"))}
    ana, yusuf = ws.as_("ana.petrovic"), ws.as_("yusuf.demir")
    masked = "Orders per channel for the weekly sales report. Masked is fine, we only count orders."
    if masked[:40] not in have:
        made = ana.post("data-access-requests", {"scopeType": "asset", "scopeId": ws.asset(f"{CORE}.orders"),
                                                 "groupId": groups()["/bi-analysts"], "roleKey": "data-reader", "reason": masked,
                                                 "durationDays": 90})
        state = _agent("data-access-requests", made["id"], lambda r: r["status"] != "PENDING")
        if state["status"] == "PENDING":
            ws.admin.post(f"data-access-requests/{made['id']}/approve",
                          {"durationDays": 90, "note": "Masked, 90 days, clear reason: the routine case."})
        print("access: masked orders:", state["status"], "· decided by", "a person" if state["status"] == "PENDING" else "the agent")
    clear = "We want to match bank accounts of returned payments with a list from the bank."
    if clear[:40] not in have:
        made = yusuf.post("data-access-requests", {"scopeType": "asset", "scopeId": ws.asset(f"{CORE}.payments"),
                                            "groupId": groups()["/ai-enablement"], "roleKey": "data-reader-unmasked",
                                            "reason": clear, "durationDays": 30})
        print("access: unmasked payments:", _agent("data-access-requests", made["id"], lambda r: r["status"] != "PENDING", 60)["status"])


def requests() -> None:
    """Three requests: closed with what exists, waiting for a person, delivered again with one more column."""
    datasets = {d["name"]: str(d.get("assetId") or d["id"]) for d in ws._items(ws.admin.get("shared-datasets"))}
    revenue = ws.canvas({"o": (f"{CORE}.orders", ["ordered_on", "country", "net_amount", "status"], 0, 0),
                         "c": (f"{CORE}.customers", ["segment"], 1, 0)}, [("o.customer_id", "c.customer_id", "INNER")])
    reuse, new = ws.request(
        "oliver.grant", REUSE,
        "For the sales review we need revenue of EU customers in the fourth quarter, per month and segment. Please create a "
        "dataset for us.", "/data-governance", "/sales", revenue)
    if _agent("data-requests?scope=all", reuse, lambda r: r["state"] == "DELIVERED")["state"] != "DELIVERED":
        ws.admin.post(f"data-requests/{reuse}/comments", {"body":
            "This exists: certified_eu_customer_revenue_v2 has revenue per month, country and segment, and Sales may already read "
            "it. I link it here instead of building a second one."})
        ws.deliver("helena.brandt", reuse, datasets["certified_eu_customer_revenue_v2"],
                   "Nothing new was built. Filter on the months October to December.")
    waiting, new = ws.request(
        "yusuf.demir", "Payments with the full bank account",
        "We want to train a model that finds returned payments, and need the IBAN of every payer.",
        "/privacy-office", "/ai-enablement",
        ws.canvas({"p": (f"{CORE}.payments", ["payment_id", "iban", "amount", "paid_on", "method"], 0, 0),
                   "c": (f"{CORE}.customers", ["customer_id", "country"], 1, 0)}, [("p.customer_id", "c.customer_id", "INNER")]), "HIGH")
    if new:
        ws.steward.post(f"data-requests/{waiting}/comments", {"body":
            "This one needs a person. The IBAN is personal data, and a model does not need it in clear: a hash tells the same "
            "payers apart. Finance and Privacy decide together on Wednesday."})
    if "orders_per_channel" in datasets:
        again, new = ws.request(
            "nina.vogel", EXTRA, "How many orders does each channel bring per month?", "/bi-analysts", "/sales",
            ws.canvas({"o": (f"{CORE}.orders", ["order_id", "channel", "ordered_on", "status"], 0, 0)}, []))
        if new:
            channels, ana = datasets["orders_per_channel"], ws.as_("ana.petrovic")
            ana.call("PATCH", f"shared-datasets/{channels}", {"sql": CHANNELS.strip()})
            ws.deliver("ana.petrovic", again, channels, "One row per channel and month.")
            ws.as_("nina.vogel").post(f"data-requests/{again}/request-changes",
                                      {"reason": "Thank you. Could you add the number of returned orders?"})
            ana.call("PATCH", f"shared-datasets/{channels}", {"sql": CHANNELS_WITH_RETURNS.strip()})
            ana.post(f"data-requests/{again}/deliver", {
                "datasetAssetId": channels, "note": "New version with the column returned_orders. Same dataset, same link."})


def agents() -> None:
    """Four agents from the product's templates, each owned by the person it acts for."""
    templates = {t["id"]: t for t in ws.admin.get("agents/templates")["templates"]}
    have = {a["name"] for a in ws._items(ws.admin.get("agents"))}
    for owner, template in (("helena.brandt", "access-request-reviewer"), ("helena.brandt", "data-request-triage"),
                            ("helena.brandt", "data-quality-watchdog"), ("miriam.adler", "finding-spike-triage")):
        t = templates[template]
        if t["name"] in have:
            continue
        api = ws.as_(owner)
        made = api.post("agents", {"name": t["name"], "description": t["description"], "category": t["category"], "templateId": template,
                                   "instructions": t["instructions"], "eventTypes": t["eventTypes"], "scopeType": t["defaultScopeType"],
                                   "toolGroups": t["defaultToolGroups"], "maxRunsPerHour": 20})
        api.post(f"agents/{made['id']}/pause")
        print("agent (paused):", owner, t["name"])


def agents_on() -> None:
    key = os.environ.get("SHOWCASE_AI_KEY") or sys.exit("SHOWCASE_AI_KEY is empty")
    if not ws._items(ws.admin.get("ai-provider-configs")):
        ws.admin.post("ai-provider-configs", {"name": "Agent model", "provider": "OPENAI_COMPATIBLE", "apiKey": key,
                                              "model": os.environ["SHOWCASE_AI_MODEL"], "baseUrl": os.environ["SHOWCASE_AI_URL"]})
    model = ws._items(ws.admin.get("ai-provider-configs"))[0]["id"]
    print("model:", ws.admin.post(f"ai-provider-configs/{model}/test"))
    # Only the agents use it: no chat assistant, no detector.
    ws.admin.call("PUT", "instance-settings", {"agentAiProviderConfigId": model})
    for agent in ws._items(ws.admin.get("agents")):
        owner = ws.as_("miriam.adler" if agent["templateId"] == "finding-spike-triage" else "helena.brandt")
        owner.post(f"agents/{agent['id']}/resume")
        print(agent["name"], owner.post(f"agents/{agent['id']}/test", {"dryRun": True}))


def cases() -> None:
    """The spike of 10 December, followed up by a person."""
    files = [a for a in ws.assets("signups_2026-12-10")]
    wanted = {a["id"] for a in files}
    ws.case(
        ws.steward, "Sign-up file of 10 December holds e-mails in clear", "HIGH", "IN_PROGRESS",
        "The daily sign-up file always arrives with hashed contacts. The file of 10 December has 40 e-mail addresses in clear.\n\n"
        "The team that writes the file skipped one step after an update. They send it again; then the old file is deleted.",
        [f for f in ws.all_findings() if f["assetId"] in wanted], [(i, "The file with clear addresses.") for i in wanted],
        [("2026-12-10", "File arrives with 40 addresses", "The two files before it have none."),
         ("2026-12-11", "Cause found", "Hashing was switched off by mistake in the export.")],
        [("SUPPORTED", "Only one file is affected", "8 and 9 December hold hashes only.")])


def meaning() -> None:
    ws.glossary("Governance in plain words", {
        "Approve by exception": "Requests that meet the rules go through. People look only at what does not: personal data in clear, "
                                "vague reasons, long periods.",
        "Strict-floor masking": "What is masked in a table stays masked in everything built on it. No query and no owner of a "
                                "dataset can undo it there.",
        "Certified shared dataset": "A saved question with an owner, a description, checks and an audience. Others build on it "
                                    "instead of copying tables.",
        "Human-in-the-loop escalation": "An agent stops and writes down what it found when a person has to decide.",
        "Search before create": "Look for an existing dataset before building one. It keeps five versions of the same number away.",
        "Personal governance agent": "An assistant that acts for one person, with that person's rights and no more. It never writes to "
                                     "a source.",
    })


def activity() -> None:
    markus, ana = ws.as_("markus.ebner"), ws.as_("ana.petrovic")
    print(markus.query("SELECT month, sum(revenue_eur) AS revenue FROM shared.finance.certified_eu_customer_revenue_v2 GROUP BY 1 ORDER BY 1"))
    print(markus.query("SELECT count(*) AS orders, count(*) - count(DISTINCT order_id) AS twice, count(*) - count(customer_id) AS "
                       "no_customer FROM shared.finance.recent_orders"))
    print(ana.query(f"SELECT country, sum(net_revenue) AS revenue FROM {LAKE}.daily_revenue GROUP BY 1"))


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "agents", "access", "products", "requests", "cases", "meaning", "activity"])
