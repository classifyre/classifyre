"""3 · Multi-Entity Group Reporting: one revenue view over the Austrian ERP and the
German portal (two PostgreSQL databases), an old UK CRM in Parquet, a loyalty
programme in Iceberg and a branch ledger that only has an API.
"""

from __future__ import annotations

from sc import HASH, INTERNAL, LAST_FOUR, PERSONAL, SIDE, Workspace, connector, iceberg, pii, postgres, s3, steps

ws = Workspace(
    "multi-entity-reporting", "Group Revenue Reporting",
    "One revenue report from five systems in three countries, without moving data. Each controller sees only their own country.",
    ["Reporting & Sharing", "DACH & EU Compliance"],
    [("Case study: One revenue figure across three countries", "https://www.classifyre.com/blog/cases/multi-entity-reporting/"),
     ("Guide: Sovereign Data Access Governance", "https://www.classifyre.com/data-access-governance"),
     ("Comparison: Classifyre vs. Immuta", "https://www.classifyre.com/immuta-alternative"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

ERP, PORTAL, LEGACY, LOYALTY, LEDGER = ("austria_erp.erp", "germany_portal.portal", "uk_legacy_crm.uk_legacy_crm",
                                        "group_loyalty.group_loyalty", "graz_branch_ledger.main")
SOURCES = ("austria_erp", "germany_portal", "uk_legacy_crm", "group_loyalty", "graz_branch_ledger")

REGIONAL = [("/finance/controlling-austria", "AT"), ("/finance/controlling-germany", "DE"), ("/finance/controlling-uk", "UK")]

NOTEBOOK = [
    ("intro", """
# Branch ledger (Graz)

The Graz branch books in a small regional ERP that has no database access, only a JSON API. This notebook makes it a source:
`tables()` names the table, and `scan()` fetches the bookings when somebody runs a query. Nothing is copied.
"""),
    ("imports", """
import requests

from classifyre import Asset, Table, ctx


def ledger(timeout=20):
    answer = requests.get(ctx.var("ledger_url"), timeout=timeout)
    answer.raise_for_status()
    return answer.json()
"""),
    ("test-connection", """
def test_connection() -> dict:
    data = ledger()
    return {"status": "SUCCESS", "message": f"{len(data['entries'])} bookings of the {data['branch']} branch."}
"""),
    ("extract", """
def extract():
    data = ledger()
    for month in data["months"]:
        rows = [e for e in data["entries"] if e["posted"].startswith(month[:7])]
        if rows:
            yield Asset(id=f"ledger-{month[:7]}", name=f"Ledger {data['branch']} {month[:7]}", kind="document",
                        content="\\n".join(f"{e['posted']} {e['doc']} {e['account']} {e['contact']} {e['text']} {e['net']} EUR"
                                          for e in rows),
                        metadata={"branch": data["branch"], "bookings": len(rows)})
"""),
    ("sql-tables", """
def tables():
    return [Table("bookings", {"doc": "VARCHAR", "account": "VARCHAR", "contact": "VARCHAR", "entity": "VARCHAR",
                               "branch": "VARCHAR", "posted": "DATE", "net": "DOUBLE", "cost": "DOUBLE", "text": "VARCHAR"},
                  description="One row per booking. `account` is the customer number of the Austrian ERP.",
                  classify={"contact": "personal"})]


def scan(table, request):
    request.count_request()
    entities = request.values("entity")
    for entry in ledger(request.seconds_left())["entries"]:
        if entities is None or entry["entity"] in entities:
            yield entry
"""),
]


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def sources() -> None:
    found = pii("IBAN_CODE")
    ws.sources([
        postgres("Austria ERP", "austria_erp", detectors=found), postgres("Germany portal", "germany_portal", detectors=found),
        s3("UK legacy CRM", "uk-legacy-crm", detectors=found), iceberg("Group loyalty", "group_loyalty", detectors=found),
        connector("Graz branch ledger", NOTEBOOK, {"ledger_url": f"http://api.{SIDE}.svc:8080/ledger.json"}, detectors=found),
    ])


def govern() -> None:
    ws.grants([("/finance", "viewer"), ("/bi-analysts", "viewer"), ("/finance/group-controlling", "dataset-publisher")])
    ws.roles([(s, role, who) for s in SOURCES
              for role, who in (("STEWARD", "/privacy-office"), ("CUSTODIAN", "/data-platform"))])
    ws.roles([(s, "OWNER", "jakob.lindner") for s in SOURCES])
    ws.describe({
        f"{ERP}.erp_orders": {"description": "Orders of the Austrian companies, read live from the ERP's database.", "legalBasis": "CONTRACT"},
        f"{ERP}.erp_customers": {"description": "Customers of the Austrian companies.", "legalBasis": "CONTRACT"},
        f"{PORTAL}.portal_accounts": {"description": "Customers of the German company, from its web portal. Twelve of them are also "
                                                     "customers in Austria: same VAT id, other spelling."},
        f"{PORTAL}.subsidiary_invoices": {"description": "Invoices of the German company."},
        f"{LEGACY}.legacy_accounts": {"description": "The CRM the UK company used before the takeover, exported once to Parquet."},
        f"{LEGACY}.legacy_contracts": {"description": "Signed UK contracts, in pounds and converted to euros at 1.15."},
        f"{LOYALTY}.group_members": {"description": "The group's loyalty programme. `customer_ref` is the customer number in each "
                                                    "company's own system."},
        f"{LEDGER}.bookings": {"description": "Bookings of the Graz branch, read from its API for every query."}})
    ws.columns({
        f"{ERP}.erp_customers": {"company_name": INTERNAL, "contact_name": PERSONAL, "email": HASH, "phone": LAST_FOUR,
                                 "iban": LAST_FOUR, "vat_id": INTERNAL, "city": INTERNAL},
        f"{PORTAL}.portal_accounts": {"account_name": INTERNAL, "contact_person": PERSONAL, "contact_email": HASH,
                                      "contact_phone": LAST_FOUR, "vat_id": INTERNAL, "city": INTERNAL},
        f"{PORTAL}.subsidiary_invoices": {"payer_iban": LAST_FOUR},
        f"{LEGACY}.legacy_accounts": {"account_name": INTERNAL, "main_contact": PERSONAL, "email": HASH, "telephone": LAST_FOUR,
                                      "vat_id": INTERNAL, "town": INTERNAL},
        f"{LOYALTY}.group_members": {"member_name": PERSONAL, "email": HASH}})
    words = ("GmbH", "Ges.m.b.H.", "Ltd", "Fa.", "Wien", "Linz")
    ws.wrong("This is the name of a company, not of a person.",
             lambda f: f["findingType"] == "PERSON" and any(w in str(f["matchedContent"]) for w in words))
    ws.grants([(g, "data-reader", "source", s) for s in SOURCES for g in ("/finance", "/bi-analysts", "/privacy-office")])
    everyone = ("/finance/group-controlling", "/bi-analysts", "/privacy-office", "/data-platform")
    ws.rows({table: [(g, []) for g in everyone] + [(g, [(column, "in", [code])]) for g, code in REGIONAL]
             for table, column in ((f"{ERP}.erp_orders", "entity_code"), (f"{ERP}.erp_customers", "entity_code"),
                                   (f"{PORTAL}.portal_accounts", "entity_code"), (f"{PORTAL}.subsidiary_invoices", "entity_code"),
                                   (f"{LEGACY}.legacy_accounts", "entity_code"), (f"{LEGACY}.legacy_contracts", "entity_code"),
                                   (f"{LOYALTY}.group_members", "entity_code"), (f"{LEDGER}.bookings", "entity"))})
    ws.certify(
        f"{ERP}.erp_customers",
        f"{ERP}.erp_orders",
        "germany_portal.portal.portal_accounts",
        "germany_portal.portal.subsidiary_invoices",
        "group_loyalty.group_loyalty.group_members",
    )


BOOKINGS = f"""
  SELECT entity_code AS entity, 'ERP (PostgreSQL)' AS system, order_date AS booked_on, net_amount_eur AS revenue, cost_eur AS cost
  FROM {ERP}.erp_orders
  UNION ALL
  SELECT entity, 'Branch ledger (API)', posted, net, cost FROM {LEDGER}.bookings
  UNION ALL
  SELECT entity_code, 'Portal (PostgreSQL)', invoice_date, net_amount_eur, cost_eur FROM {PORTAL}.subsidiary_invoices
  UNION ALL
  SELECT entity_code, 'Legacy CRM (Parquet)', signed_on, net_amount_eur, cost_eur FROM {LEGACY}.legacy_contracts
"""
BY_ENTITY = f"""
SELECT entity, system, date_trunc('month', booked_on) AS month, count(*) AS bookings,
       CAST(sum(revenue) AS DECIMAL(14, 2)) AS revenue_eur
FROM ({BOOKINGS}) b
GROUP BY 1, 2, 3
"""
MARGIN = f"""
SELECT entity, date_trunc('quarter', booked_on) AS quarter, CAST(sum(revenue) AS DECIMAL(14, 2)) AS revenue_eur,
       CAST(sum(revenue) - sum(cost) AS DECIMAL(14, 2)) AS margin_eur,
       round(100 * (sum(revenue) - sum(cost)) / sum(revenue), 1) AS margin_percent
FROM ({BOOKINGS}) b
GROUP BY 1, 2
"""


def products() -> None:
    revenue = ws.dataset(
        "markus.ebner", "group_consolidated_revenue_by_entity", "group",
        "Revenue per month for Austria, Germany and the United Kingdom, from four systems that were never merged. Amounts in "
        "euros. Read live: what was booked this morning is in it.",
        BY_ENTITY, "/finance/group-controlling", [("/finance/group-controlling", "data-reader"), ("/bi-analysts", "data-reader")])
    margin = ws.dataset(
        "markus.ebner", "regional_controller_margin_view", "group",
        "Revenue and margin per quarter. The controller in Vienna sees Austria, the one in Munich sees Germany, group controlling "
        "sees everything: a row filter on this dataset decides, in SQL, Excel and Power BI alike.",
        MARGIN, "/finance/group-controlling", [("/finance", "data-reader")])
    # A dataset reads its tables with the rows of the group that owns it. Who sees which rows is set here.
    ws.rows({"shared.group.regional_controller_margin_view":
             [(g, []) for g in ("/finance/group-controlling", "/privacy-office", "/data-governance")]
             + [(g, [("entity", "in", [code])]) for g, code in REGIONAL]}, "markus.ebner")
    ws.quality(revenue, [
        {"name": "All three countries report", "dimension": "completeness", "type": "sql", "metric": "query",
         "arguments": {"query": "SELECT count(DISTINCT entity) FROM {object}"}, "operator": "mustBe", "threshold": 3,
         "schedule": "daily", "severity": "CRITICAL", "businessImpact": "The group figure would be too low, without anybody noticing."},
        {"name": "No negative month", "dimension": "accuracy", "type": "sql", "metric": "query",
         "arguments": {"query": "SELECT count(*) FROM {object} WHERE revenue_eur < 0"}, "operator": "mustBe", "threshold": 0,
         "schedule": "daily", "severity": "HIGH"}])
    ws.quality(margin, [
        {"name": "Margin between 0 and 60 percent", "dimension": "accuracy", "type": "sql", "metric": "query",
         "arguments": {"query": "SELECT count(*) FROM {object} WHERE margin_percent NOT BETWEEN 0 AND 60"}, "operator": "mustBe",
         "threshold": 0, "schedule": "daily", "severity": "HIGH",
         "businessImpact": "Outside this range a cost or a currency is booked wrong."}])
    request, new = ws.request(
        "markus.ebner", "One revenue figure for the whole group",
        "Every month three controllers send a spreadsheet and we spend four days merging them. Please join the systems of "
        "Austria, Germany and the UK as they are. We do not want to move anybody to a new ERP for this.",
        "/data-platform", "/finance/group-controlling",
        ws.canvas({
            "c": (f"{ERP}.erp_customers", ["customer_no", "company_name", "vat_id"], 0, 0),
            "o": (f"{ERP}.erp_orders", ["order_date", "net_amount_eur", "cost_eur"], 0, 1),
            "g": (f"{LEDGER}.bookings", ["posted", "net", "branch"], 0, 2),
            "a": (f"{PORTAL}.portal_accounts", ["account_id", "account_name"], 1, 0),
            "i": (f"{PORTAL}.subsidiary_invoices", ["invoice_date", "net_amount_eur"], 1, 1),
            "l": (f"{LEGACY}.legacy_accounts", ["legacy_id", "account_name"], 2, 0),
            "k": (f"{LEGACY}.legacy_contracts", ["signed_on", "net_amount_eur"], 2, 1),
            "m": (f"{LOYALTY}.group_members", ["member_no", "tier"], 1, 2),
        }, [("c.customer_no", "o.customer_no", "INNER"), ("c.customer_no", "g.account", "LEFT"), ("c.vat_id", "a.vat_id", "LEFT"),
            ("a.account_id", "i.account_id", "LEFT"), ("a.vat_id", "l.vat_id", "LEFT"), ("l.legacy_id", "k.legacy_id", "LEFT"),
            ("c.customer_no", "m.customer_ref", "LEFT")]), "HIGH")
    if new:
        ws.deliver("jakob.lindner", request, revenue, "Four systems in one query, read live. Contacts and bank accounts are not in it.")


def meaning() -> None:
    ws.glossary("Group reporting terms", {
        "Entity": "A company of the group: AT for Austria, DE for Germany, UK for the United Kingdom.",
        "Consolidated revenue": "Revenue of all entities in euros, without VAT and without sales between entities.",
        "Margin": "Revenue minus the cost of goods, in percent of revenue. Salaries and rent are not in it.",
        "Regional view": "The same report, with only the rows of the reader's own entity. Set once on the dataset, so it also "
                         "holds in Excel and Power BI.",
        "Overlapping customer": "A company that buys from two entities. It has one VAT id and often two spellings.",
        "Group controlling": "The team that sees all entities.",
    })


def activity() -> None:
    markus, paul, katharina, emily, ana = (ws.as_(p) for p in (
        "markus.ebner", "paul.steiner", "katharina.lang", "emily.hart", "ana.petrovic"))
    print(markus.query("SELECT entity, sum(revenue_eur) AS revenue FROM shared.group.group_consolidated_revenue_by_entity GROUP BY 1 ORDER BY 1"))
    for person in (paul, katharina, emily):
        print(person.username, person.query("SELECT entity, sum(revenue_eur) AS revenue FROM shared.group.regional_controller_margin_view GROUP BY 1"))
        print("   own rows:", person.query(f"SELECT entity_code, count(*) AS invoices FROM {PORTAL}.subsidiary_invoices GROUP BY 1"))
    print("in two entities:", ana.query(
        f"SELECT c.company_name, a.account_name, c.email = a.contact_email AS same_email FROM {ERP}.erp_customers c "
        f"JOIN {PORTAL}.portal_accounts a ON a.vat_id = c.vat_id LIMIT 3"))


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "products", "meaning", "activity"])
