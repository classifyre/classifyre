"""10 · MCP Access for Every Team. Three people ask through their own assistant:
IT repairs a source, Sales France asks for data, the data owners deliver it."""

from __future__ import annotations

import json
import time

from sc import DONE, HASH, INTERNAL, LAST_FOUR, PERSONAL, ApiError, Assistant, Workspace, groups, postgres, s3, secrets, steps

ws = Workspace(
    "mcp-for-every-team", "MCP Access for Every Team",
    "IT uses Claude Code, Sales uses ChatGPT, data owners use Copilot. One MCP server, and each person gets only the data they may read.",
    ["AI & Automation"],
    [("Article: Governed MCP Across Claude, ChatGPT & Copilot",
      "https://www.classifyre.com/blog/articles/governed-mcp-across-claude-chatgpt-copilot"),
     ("Docs: Connect an assistant", "https://docs.classifyre.com/settings/mcp-server/"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

LAKE, CRM = "commerce_lakehouse.commerce_lakehouse", "service_crm.crm.service_contracts"
CUSTOMERS, ORDERS = f"{LAKE}.customers", f"{LAKE}.orders"
IT, SALES, OWNERS = "/it-operations", "/sales/sales-france", "/commercial-data-owners"
PETR = ("petr.novotny", "Claude Code · IT operations")
MANON = ("manon.girard", "ChatGPT · Sales France")
KARIN = ("karin.schubert", "Microsoft Copilot · data owners")
TITLE = "French accounts with orders and contract tier"


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def service_crm(port: int) -> dict:
    body = postgres("Service CRM", "service_crm")
    body["config"]["required"]["port"] = port
    return body


def sources() -> None:
    ws.sources([s3("Commerce lakehouse", "commerce-lakehouse")])


def govern() -> None:
    ws.grants([(IT, "source-manager"), (SALES, "viewer"), (OWNERS, "curator"), (OWNERS, "data-reader"),
               (OWNERS, "dataset-publisher"), (SALES, "data-reader", "asset", ORDERS)])
    ws.roles([("commerce_lakehouse", "OWNER", "karin.schubert"), ("commerce_lakehouse", "STEWARD", "/privacy-office"),
              ("commerce_lakehouse", "CUSTODIAN", IT)])
    ws.describe({
        CUSTOMERS: {"description": "Customers in Germany, France and Austria with contact, e-mail, phone and bank account. Sales has "
                                   "no access to this table, also not through an assistant.", "legalBasis": "CONTRACT"},
        ORDERS: {"description": "Orders of the last twelve months. Sales France reads French orders only: a row filter decides, in "
                                "the app, over SQL and over MCP."}})
    ws.columns({CUSTOMERS: {"contact_name": PERSONAL, "email": HASH, "phone": PERSONAL, "iban": LAST_FOUR,
                            "company_name": INTERNAL, "customer_id": INTERNAL}})
    ws.rows({ORDERS: [(OWNERS, []), ("/privacy-office", []), ("/data-governance", []), (SALES, [("country", "in", ["FR"])])]},
            "karin.schubert")
    ws.wrong("A company or a product, not a person.",
             lambda f: f["findingType"] == "PERSON" and f.get("metadata", {}).get("tabular_column_name") in ("company_name", "product"))


def it_repairs() -> None:
    """IT operations with Claude Code: a scan fails on a wrong port; found, corrected and run again over MCP."""
    if any(s["name"] == "Service CRM" for s in ws.platform.get("sources")):
        print("Service CRM is already repaired")
        return
    made = ws.platform.post("sources", {**service_crm(5439), "scheduleEnabled": True, "scheduleCron": "20 2 * * 0",
                                        "scheduleTimezone": "Europe/Vienna"})
    print("first scan:", ws.scan("Service CRM", made["id"]))
    claude = Assistant(*PETR, ws.slug)
    print("tools for IT:", len(claude.tools()))
    runs = claude.do("list_source_runs", sourceId=made["id"])
    runs = runs if isinstance(runs, list) else ws._items(runs)
    print("log:", str(claude.do("get_run_logs", runnerId=runs[0]["id"], limit=50))[:260])
    found = claude.do("get_source", id=made["id"])
    config = {**found["config"], "required": {**found["config"]["required"], "port": 5432},
              "masked": {"username": "classifyre_reader", "password": secrets()["postgresReader"]}}
    claude.do("update_source", id=made["id"], type=found["type"], name=found["name"], config=config)
    print("test:", str(claude.do("test_source_connection", id=made["id"]))[:160])
    run = claude.do("start_source_run", sourceId=made["id"])
    run_id = run.get("runnerId") or run["id"]
    while (state := claude.do("get_run", runnerId=run_id))["status"] not in DONE:
        time.sleep(4)
    print("second scan:", state["status"])
    ws.__dict__.pop("_assets", None)  # it found the contracts table


def crm_rules() -> None:
    ws.roles([("service_crm", "OWNER", "karin.schubert"), ("service_crm", "STEWARD", "/privacy-office"), ("service_crm", "CUSTODIAN", IT)])
    ws.describe({CRM: {"description": "Service contract of each customer: tier, yearly fee, renewal date and satisfaction. No personal data."}})
    ws.certify(CUSTOMERS, ORDERS, CRM)


def sales_asks() -> None:
    """Sales France with ChatGPT: reads French orders, is refused the customer table, asks for a dataset."""
    chatgpt = Assistant(*MANON, ws.slug)
    tools = chatgpt.tools()
    print("tools for Sales:", len(tools), "· may change sources:", "update_source" in tools)
    refused, _ = chatgpt.try_("query_data", sql=f"SELECT * FROM {CUSTOMERS} LIMIT 5")
    assert refused, "Sales must not read the customer table"
    rows = chatgpt.do("query_data", sql=f"SELECT country, count(*) AS orders, sum(net_eur) AS net_eur FROM {ORDERS} GROUP BY 1")["rows"]
    print("orders:", rows)
    assert [r["country"] for r in rows] == ["FR"], rows
    seen = json.dumps(chatgpt.do("search_findings", page={"limit": 50}))
    assert "@example.com" not in seen, "Sales must not see matched values"
    if any(c["title"] == TITLE for c in ws._items(ws.admin.get("cases"))):
        return
    canvas = ws.canvas({
        "customers": (CUSTOMERS, ["customer_id", "company_name", "email", "segment", "country"], 0, 0),
        "orders": (ORDERS, ["order_id", "ordered_on", "product", "net_eur"], 1, 0),
        "contracts": (CRM, ["contract_tier", "renews_on", "satisfaction"], 2, 0)},
        [("customers.customer_id", "orders.customer_id", "INNER"), ("customers.customer_id", "contracts.customer_id", "LEFT")])
    made = chatgpt.do("create_data_request", title=TITLE, priority="HIGH", routeGroupId=groups()[OWNERS],
                      audienceGroupId=groups()[SALES], spec=canvas,
                      description="For the yearly account reviews in France: each French customer with the orders of the last twelve "
                                  "months, the contract tier and the renewal date. No contact names, phone numbers or bank accounts.")
    request = made.get("caseId") or made["id"]
    print("request:", chatgpt.do("submit_data_request", id=request).get("state"))


ACCOUNTS = f"""
SELECT
  c.customer_id,
  c.company_name,
  c.email AS customer_email,
  c.segment,
  c.country,
  s.contract_tier,
  s.renews_on,
  s.satisfaction,
  count(o.order_id) AS orders,
  sum(o.net_eur) AS net_eur
FROM {CUSTOMERS} c
JOIN {ORDERS} o ON o.customer_id = c.customer_id
LEFT JOIN {CRM} s ON s.customer_id = c.customer_id
GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
"""


def owners_deliver() -> None:
    """The data owners: Copilot reads the request and the rules, a person publishes and delivers."""
    copilot = Assistant(*KARIN, ws.slug)
    print("tools for the owners:", len(copilot.tools()))
    request = next(c["id"] for c in ws._items(ws.admin.get("cases")) if c["title"] == TITLE)
    copilot.do("list_data_requests", scope="team")
    state = copilot.do("get_data_request", id=request)
    copilot.do("get_asset_governance", assetId=ws.asset(CUSTOMERS))
    accounts = ws.dataset("karin.schubert", "accounts_with_orders", "commerce",
                          "One row per customer with orders, revenue, contract tier and renewal date. Contact name, phone and bank "
                          "account are left out, the e-mail is a hash. Each sales team sees its own country.",
                          ACCOUNTS, OWNERS, [(SALES, "data-reader")])
    ws.rows({"shared.commerce.accounts_with_orders": [(OWNERS, []), ("/data-governance", []), (SALES, [("country", "in", ["FR"])])]},
            "karin.schubert")
    if state.get("state") == "SUBMITTED":
        ws.deliver("karin.schubert", request, accounts, "Delivered as shared.commerce.accounts_with_orders. You see the French accounts. "
                   "Contact name, phone and bank account are not in it, because a review does not need them.")
    ws.quality(accounts, [
        {"name": "Each customer appears once", "dimension": "uniqueness", "type": "library", "metric": "duplicateValues",
         "columnName": "customer_id", "operator": "mustBe", "threshold": 0, "severity": "HIGH",
         "businessImpact": "An assistant would report too much revenue."}])


def sales_reads() -> None:
    chatgpt = Assistant(*MANON, ws.slug)
    rows = chatgpt.do("query_data", sql="SELECT country, contract_tier, count(*) AS accounts, sum(orders) AS orders, sum(net_eur) AS net_eur "
                                        "FROM shared.commerce.accounts_with_orders GROUP BY 1, 2 ORDER BY net_eur DESC")["rows"]
    print("accounts:", rows)
    assert {r["country"] for r in rows} == {"FR"}, rows
    top = chatgpt.do("query_data", sql="SELECT company_name, customer_email, contract_tier, renews_on, net_eur FROM "
                                       "shared.commerce.accounts_with_orders ORDER BY net_eur DESC LIMIT 5")["rows"]
    print("top:", top[:2])
    assert "@" not in json.dumps(top), "the e-mail must stay a hash"


def meaning() -> None:
    ws.glossary("How assistants get access", {
        "MCP": "Model Context Protocol, the open standard with which Claude, ChatGPT, Copilot and others call tools.",
        "Personal MCP token": "Each person creates one for their own assistant. It carries that person's rights and nothing more. There is "
                              "no shared service account.",
        "Row filter": "A rule that decides which rows a group reads. Sales France reads rows with country FR, also through an assistant.",
        "Refused table": "A table the person has no access to. Their assistant gets the same answer as they do: it cannot be queried.",
        "Data request": "How Sales asks the data owners for data they do not have yet. An assistant can prepare and send it; a person decides.",
        "Shared dataset": "The answer to a data request: one query, published by the data owners, with the masks of its tables."})


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "it_repairs", "crm_rules", "sales_asks", "owners_deliver", "sales_reads", "meaning"])
