"""8 · Supplier Insolvency & NIS2 Risk: open orders and advance payments next to
what the company register and the signed contracts say.
"""

from __future__ import annotations

from sc import (HASH, INTERNAL, LAST_FOUR, PERSONAL, RESTRICT, SIDE, Workspace, connector, pii, postgres, s3, steps)

ws = Workspace(
    "dach-supplier-insolvency-nis2", "Supplier Risk & NIS2",
    "Which suppliers are at risk, and how much money is open? Payments, contracts and company-register notices in one list.",
    ["DACH & EU Compliance"],
    [("Case study: Austrian Company Register Watch (Firmenbuch)",
      "https://www.classifyre.com/de/blog/cases/austrian-firmenbuch-counterparty-due-diligence"),
     ("Custom Python Connectors for Local ERPs & Registers",
      "https://www.classifyre.com/blog/articles/custom-python-connectors-source-augmentation"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

AP, REG = "erp_payables.ap", "company_register.main"

REGISTER = [
    ("intro", """
# Company register

Reads companies, filings and officers from a register API with the shape of the Austrian *Firmenbuch*.
Every company becomes one asset with its filings as text, so detectors can read them. `tables()` and `scan()` make the same
data available to SQL: a query asks the API at that moment, nothing is stored.
"""),
    ("imports", """
import requests

from classifyre import Asset, Ref, Table, ctx, references


def register(timeout=20):
    answer = requests.get(ctx.var("register_url"), timeout=timeout)
    answer.raise_for_status()
    return answer.json()
"""),
    ("test-connection", """
def test_connection() -> dict:
    return {"status": "SUCCESS", "message": f"{len(register()['companies'])} companies."}
"""),
    ("extract", """
def extract():
    data = register()
    for company in data["companies"]:
        filings = [f for f in data["filings"] if f["fnr"] == company["fnr"]]
        officers = [o for o in data["officers"] if o["fnr"] == company["fnr"]]
        lines = [f"{company['name']}, FN {company['fnr']}, {company['seat']}. Status: {company['status']}.",
                 f"Equity {company['equity_eur']} EUR, last accounts {company['accounts_year']}."]
        lines += [f"{f['filed_on']} {f['kind']}: {f['text']}" for f in filings]
        lines += [f"{o['role']}: {o['name']} since {o['since']}" + (f" until {o['until']}" if o["until"] else "")
                  for o in officers]
        yield Asset(id=company["fnr"], name=company["name"], kind="document", content="\\n".join(lines),
                    metadata={"fnr": company["fnr"], "status": company["status"], "seat": company["seat"]},
                    updated_at=filings[-1]["filed_on"] if filings else company["founded"])


def relationships():
    for company in register()["companies"]:
        yield references(Ref.asset(company["fnr"]), Ref.urn(ctx.var("suppliers_urn")))
"""),
    ("sql-tables", """
def tables():
    return [
        Table("companies", {"fnr": "VARCHAR", "name": "VARCHAR", "legal_form": "VARCHAR", "seat": "VARCHAR", "founded": "DATE",
                            "status": "VARCHAR", "equity_eur": "BIGINT", "accounts_year": "INTEGER"},
              description="One row per company, with its status and last accounts."),
        Table("filings", {"fnr": "VARCHAR", "filed_on": "DATE", "kind": "VARCHAR", "text": "VARCHAR"},
              description="What was filed, and when: accounts, officer changes, penalties, insolvency."),
        Table("officers", {"fnr": "VARCHAR", "name": "VARCHAR", "role": "VARCHAR", "since": "DATE", "until": "DATE"},
              description="Managing directors, past and present.", classify={"name": "personal"}),
    ]


def scan(table, request):
    numbers = request.values("fnr")
    request.count_request()
    for row in register(request.seconds_left())[table]:
        if numbers is None or row["fnr"] in numbers:
            yield row
"""),
]

ADDENDUM = """
from classifyre import Finding


def detect(asset, ctx):
    '''A contract with an essential or important supplier that has no security addendum.'''
    text = " ".join(asset.text().split())  # a PDF breaks lines anywhere
    for level in ("essential", "important"):
        if f"Supplier class under NIS2: {level}" in text and "Security addendum" not in text:
            yield Finding(label="missing_security_addendum", value=f"no security addendum ({level} supplier)",
                          message=f"{asset.name}: the supplier is {level} under NIS2, the contract has no security addendum",
                          severity="critical" if level == "essential" else "high", identity="addendum")
"""
DETECTORS = [
    {"key": "insolvency_signals", "name": "Insolvency warning signs",
     "description": "Filings that come before, or announce, an insolvency. A sign to look closer, not a credit rating.",
     "pipelineSchema": {"type": "REGEX", "patterns": {
         "insolvency_proceedings": {"pattern": "Eröffnung eines (?:Sanierungs|Konkurs)verfahrens", "severity": "critical",
                                    "description": "Proceedings opened"},
         "penalty_for_late_accounts": {"pattern": "Zwangsstrafe wegen nicht eingereichtem Jahresabschluss", "severity": "high",
                                       "description": "Accounts were not filed"},
         "negative_equity": {"pattern": "Negatives Eigenkapital", "severity": "high", "description": "Debts exceed assets"},
         "director_removed": {"pattern": "Geschäftsführung abberufen", "severity": "medium",
                              "description": "A managing director was replaced"}}}},
    {"key": "bank_details_change", "name": "Letter changes the bank account",
     "description": "A supplier's letter asks to pay to another account: the usual start of invoice fraud.",
     "pipelineSchema": {"type": "REGEX", "patterns": {"bank_details_change": {
         "pattern": "bank details have changed", "severity": "critical", "description": "Call the supplier back first"}}}},
    {"key": "nis2_addendum", "name": "Missing NIS2 security addendum",
     "description": "Contracts with essential or important suppliers that do not have the security addendum. Written in Python, "
                    "in this workspace.",
     "pipelineSchema": {"type": "CODE_DETECTOR", "severity": "critical", "category": "COMPLIANCE", "notebook": {
         "revision": 1, "cells": [{"id": "detect", "type": "code", "source": ADDENDUM.strip() + "\n"}]}}},
    {"key": "approval_code", "name": "Bank approval code",
     "description": "The code that allows a change of a supplier's bank account.",
     "pipelineSchema": {"type": "REGEX", "patterns": {"approval_code": {
         "pattern": r"\bIBF-[0-9]{4}-[A-H][0-9]{2}\b", "severity": "critical", "description": "IBF-0000-X00"}}}},
]


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def sources(only: str | None = None) -> None:
    ids = ws.detectors(DETECTORS, {"approval_code": "sensitive"})
    found = pii("IBAN_CODE")
    ws.sources([
        postgres("ERP payables", "erp_payables", detectors=found, custom_detectors=[ids["approval_code"]]),
        connector("Company register", REGISTER, {
            "register_url": f"http://api.{SIDE}.svc:8080/register.json",
            "suppliers_urn": f"postgres://postgres.{SIDE}.svc/erp_payables/ap/suppliers"},
            detectors=[], custom_detectors=[ids["insolvency_signals"]]),
        s3("Supplier contracts", "supplier-contracts", detectors=found,
           custom_detectors=[ids["bank_details_change"], ids["nis2_addendum"]]),
    ], only=only)


def contracts_again() -> None:
    sources("Supplier contracts")


def govern() -> None:
    ws.grants([("/procurement", "investigator"), ("/finance", "viewer"), ("/security", "viewer"),
               ("/finance/group-controlling", "dataset-publisher")])
    ws.roles([(s, role, who) for s in ("erp_payables", "company_register", "supplier_contracts")
              for role, who in (("OWNER", "sofia.marino"), ("STEWARD", "/privacy-office"), ("CUSTODIAN", "/data-platform"))])
    ws.describe({
        f"{AP}.suppliers": {"description": "The supplier master. `firmenbuchnummer` is the number in the company register, "
                                           "`nis2_criticality` how much we depend on the supplier.", "legalBasis": "CONTRACT"},
        f"{AP}.open_purchase_orders": {"description": "Ordered and not yet delivered or paid."},
        f"{AP}.advance_payments": {"description": "Paid before delivery. This is the money that is lost first."},
        f"{REG}.companies": {"description": "Read live from the register for every query."},
        f"{REG}.filings": {"description": "Filings are early signs. They are not a credit rating."}})
    ws.columns({f"{AP}.suppliers": {"supplier_name": INTERNAL, "contact_name": PERSONAL, "contact_email": HASH,
                                    "contact_phone": LAST_FOUR, "iban": LAST_FOUR, "approval_code": RESTRICT}})
    ws.grants([(g, "data-reader", "source", s) for g in ("/procurement", "/finance/group-controlling", "/privacy-office")
               for s in ("erp_payables", "company_register")])
    ws.certify(
        "erp_payables.ap.suppliers",
        "erp_payables.ap.open_purchase_orders",
        "erp_payables.ap.advance_payments",
        "company_register.main.companies",
        "company_register.main.filings",
    )


WATCHLIST = f"""
-- Exposure: open orders plus advance payments that were not delivered.
SELECT
  s.supplier_name,
  s.firmenbuchnummer,
  s.nis2_criticality,
  s.contact_email,
  o.open_orders,
  o.open_amount_eur,
  coalesce(a.advance_eur, 0) AS advance_eur,
  o.open_amount_eur + coalesce(a.advance_eur, 0) AS exposure_eur,
  r.status AS register_status,
  r.accounts_year AS last_accounts,
  r.equity_eur,
  f.warnings
FROM {AP}.suppliers s
JOIN (
  SELECT supplier_id, count(*) AS open_orders, sum(open_amount_eur) AS open_amount_eur
  FROM {AP}.open_purchase_orders GROUP BY 1
) o ON o.supplier_id = s.supplier_id
LEFT JOIN (
  SELECT supplier_id, sum(amount_eur) AS advance_eur
  FROM {AP}.advance_payments WHERE NOT delivered GROUP BY 1
) a ON a.supplier_id = s.supplier_id
JOIN {REG}.companies r ON r.fnr = s.firmenbuchnummer
JOIN (
  SELECT fnr, string_agg(DISTINCT kind, ', ' ORDER BY kind) AS warnings
  FROM {REG}.filings
  WHERE kind IN ('insolvency', 'penalty', 'officer change') OR text LIKE '%Negatives Eigenkapital%'
  GROUP BY 1
) f ON f.fnr = s.firmenbuchnummer
WHERE o.open_amount_eur + coalesce(a.advance_eur, 0) > 50000
"""


def products() -> None:
    watch = ws.dataset(
        "markus.ebner", "cfo_high_exposure_suppliers_watchlist", "finance",
        "Suppliers we owe or prepaid more than 50,000 EUR whose register filings show a warning sign. Payables come from the "
        "ERP and filings from the register, both at the moment of the query.",
        WATCHLIST, "/finance/group-controlling", [("/procurement", "data-reader"), ("/security", "data-reader")])
    ws.quality(watch, [
        {"name": "Each supplier appears once", "dimension": "uniqueness", "type": "library", "metric": "duplicateValues",
         "columnName": "firmenbuchnummer", "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "HIGH",
         "businessImpact": "The exposure would be counted twice."},
        {"name": "Exposure is above the limit", "dimension": "accuracy", "type": "sql", "metric": "query",
         "arguments": {"query": "SELECT count(*) FROM {object} WHERE exposure_eur <= 50000"}, "operator": "mustBe",
         "threshold": 0, "schedule": "daily", "severity": "MEDIUM"}])
    request, new = ws.request(
        "sofia.marino", "Which suppliers could fail before they deliver?",
        "We paid 118,000 EUR in advance to a supplier two weeks before it opened insolvency proceedings. Please show open "
        "orders and advance payments next to the company register, so we see it before the next payment run.",
        "/data-platform", "/procurement",
        ws.canvas({
            "s": (f"{AP}.suppliers", ["supplier_name", "firmenbuchnummer", "nis2_criticality"], 1, 0),
            "o": (f"{AP}.open_purchase_orders", ["po_number", "due_on", "open_amount_eur"], 0, 0),
            "a": (f"{AP}.advance_payments", ["paid_on", "amount_eur", "delivered"], 0, 1),
            "r": (f"{REG}.companies", ["fnr", "status", "equity_eur", "accounts_year"], 2, 0),
            "f": (f"{REG}.filings", ["filed_on", "kind", "text"], 2, 1),
        }, [("s.supplier_id", "o.supplier_id", "INNER"), ("s.supplier_id", "a.supplier_id", "LEFT"),
            ("s.firmenbuchnummer", "r.fnr", "INNER"), ("r.fnr", "f.fnr", "LEFT")]), "HIGH")
    if new:
        ws.deliver("jakob.lindner", request, watch, "The register is read live in every query. Contact e-mails show as a hash.")


def questions() -> None:
    have = {i["title"] for i in ws._items(ws.admin.get("inquiries"))}
    sofia = ws.as_("sofia.marino")
    for title, text, body in (
            ("Which suppliers show insolvency warning signs?", "New filings are added by themselves after each scan of the register.",
             {"customDetectorKeys": ["insolvency_signals"]}),
            ("Which critical suppliers have no security addendum?", "NIS2 asks for security in the supply chain.",
             {"customDetectorKeys": ["nis2_addendum"]}),
            ("Did a supplier ask us to pay to another account?", "Call back before paying.",
             {"customDetectorKeys": ["bank_details_change"]})):
        if title not in have:
            sofia.post("inquiries", {"title": title, "description": text, "matchAllSources": True, **body})
            print("inquiry:", title)


def cases() -> None:
    found, files = ws.all_findings(), ws.files()
    ids = {i["title"]: i["id"] for i in ws._items(ws.admin.get("inquiries"))}

    def of(*keys: str) -> list[dict]:
        return [f for f in found if any(k in f["findingType"] for k in keys)]

    def asset(part: str) -> str:
        return next(i for n, i in files.items() if part in n)

    ws.not_copies("custom://", "Two companies in the register, not one twice.")
    ws.not_copies("master-agreements", "Two contracts from one template, not a copy.")
    sofia = ws.as_("sofia.marino")
    signs = of("insolvency_proceedings", "penalty_for", "negative_equity", "director_removed", "bank_details_change")
    ws.case(
        sofia, "CFO watchlist: suppliers with warning signs and open payments", "CRITICAL", "IN_PROGRESS",
        "Five suppliers show warning signs in the register. Two of them hold an advance payment from us.\n\n"
        "**Act first:** Kaltwasser Hydraulik opened insolvency proceedings on 2 December. 118,000 EUR are paid and not delivered. "
        "Register the claim by 20 January 2027.\n\n"
        "**Do not pay to the new account.** A letter of 4 December, after the proceedings were opened, names another bank "
        "account. Nobody at the supplier confirmed it.",
        signs,
        [(ws.asset(f"{AP}.advance_payments"), "118,000 EUR and 64,000 EUR are paid and not delivered."),
         (asset("neue-bankverbindung"), "The letter with the new account.")],
        [("2026-10-14", "Penalties for missing accounts", "Three suppliers did not file their accounts for 2024."),
         ("2026-11-03", "Third managing director in a year", "Feldkamm IT-Betrieb, an essential supplier."),
         ("2026-12-02", "Insolvency proceedings opened", "Kaltwasser Hydraulik."),
         ("2026-12-04", "Letter with new bank details", "Arrives two days after the proceedings were opened."),
         ("2026-12-07", "Payment run stopped for two suppliers", "Finance waits for Procurement.")],
        [("SUPPORTED", "The letter with the new account is not from the supplier",
          "After proceedings are opened, the administrator writes, not the company. The letter says nobody can be called."),
         ("PROPOSED", "Feldkamm IT-Betrieb will not deliver in January", "Three directors in a year. Meeting on 16 December.")])
    ws.case(
        sofia, "NIS2 supply chain: critical suppliers without a security addendum", "HIGH", "OPEN",
        "Eight suppliers are essential or important for us. Their contracts need a security addendum: reports within 24 hours, "
        "multi-factor sign-in for remote access and one audit a year. The eight are marked in the column nis2_criticality of the ERP's "
        "supplier table.\n\nThree contracts do not have it.",
        of("missing_security_addendum"), [],
        [("2026-12-03", "Contracts read", "24 master agreements in one scan."),
         ("2026-12-10", "Addendum sent to three suppliers", "Answer expected by 15 January 2027.")],
        [("SUPPORTED", "Remote maintenance is the largest gap", "Oberthal Fernwartung signs in to our machines and has no addendum.")])
    cases_ = {c["title"]: c["id"] for c in ws._items(ws.admin.get("cases"))}
    for case, inquiry in (("CFO watchlist: suppliers with warning signs and open payments", "Which suppliers show insolvency warning signs?"),
                          ("NIS2 supply chain: critical suppliers without a security addendum", "Which critical suppliers have no security addendum?")):
        sofia.post(f"cases/{cases_[case]}/inquiries", {"inquiryIds": [ids[inquiry]], "autoPullInquiryIds": [ids[inquiry]]})


def meaning() -> None:
    ws.glossary("Supplier risk terms", {
        "Exposure": "What we would lose if a supplier failed today: open orders plus advance payments that were not delivered.",
        "Insolvency warning sign": "A filing that often comes before an insolvency: late accounts, a penalty, negative equity, or "
                                   "directors who change quickly. A reason to ask, not a verdict.",
        "Essential supplier": "A supplier whose failure stops production or our network. Under NIS2 its contract needs a security "
                              "addendum.",
        "Security addendum": "The part of a contract with reporting times, sign-in rules and audits.",
        "Call-back rule": "A new bank account is used only after a call to a number we already had.",
        "Firmenbuchnummer": "The number of a company in the Austrian company register. It links the ERP to the register.",
    })


def activity() -> None:
    sofia, markus = ws.as_("sofia.marino"), ws.as_("markus.ebner")
    for row in sofia.query("SELECT * FROM shared.finance.cfo_high_exposure_suppliers_watchlist ORDER BY exposure_eur DESC"):
        print({k: str(v)[:40] for k, v in row.items()})
    print(markus.query(f"SELECT sum(amount_eur) AS not_delivered FROM {AP}.advance_payments WHERE NOT delivered"))
    print(sofia.query(f"SELECT supplier_name, iban, approval_code FROM {AP}.suppliers LIMIT 2"))


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "products", "questions", "cases", "meaning", "activity"])
