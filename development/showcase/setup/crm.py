"""1 · CRM & Revenue Governance: which renewals are at risk?

Live Salesforce, the product database and billing. Salesforce is read with the
read-only login of ``development/quillmere-payroll/.env``, never the writer's.
"""

from __future__ import annotations

import json
from pathlib import Path

from sc import (HASH, HIDE, INTERNAL, LAST_FOUR, PERSONAL, RESTRICT, SCRUB, SIDE, Workspace, iceberg, postgres,
                source, pii, steps)

ws = Workspace(
    "crm-revenue-governance", "Salesforce CRM Governance",
    "Salesforce, billing and product usage in one report. Customer data is masked, and each sales region sees only its own accounts.",
    ["CRM & Revenue"],
    [("Guide: CRM & Salesforce Data Governance", "https://www.classifyre.com/salesforce-data-governance"),
     ("Case study: What is hiding in CRM support notes", "https://www.classifyre.com/blog/articles/what-is-in-your-salesforce-cases"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

ENV = dict(line.split("=", 1) for line in
           (Path(__file__).resolve().parents[2] / "quillmere-payroll/.env").read_text().splitlines()
           if "=" in line and not line.startswith("#"))

DETECTORS = [
    {"key": "bank_change_code", "name": "Bank-change code",
     "description": "The code a customer quotes to change the account they pay from. Whoever has it can redirect a payment.",
     "pipelineSchema": {"type": "REGEX", "patterns": {"bank_change_code": {
         "pattern": r"\bBCA-[A-Z0-9]{4}-[A-Z0-9]{4}\b", "description": "BCA-XXXX-XXXX", "severity": "critical"}}}},
    {"key": "deal_terms", "name": "Competitors and discounts in deal notes",
     "description": "Competing vendors and discounts mentioned in opportunity notes. The model runs on the CPU, inside "
                    "this installation.",
     "pipelineSchema": {
         "type": "GLINER2", "scope": {"metadata": {"object_name": "Opportunity"}},
         "entities": {"competing vendor": {"description": "A rival software company named in a sales note"},
                      "discount": {"description": "A percentage off the price offered or asked for"}},
         "validation": {"confidence_threshold": 0.7, "rules": [
             {"field": "competing vendor", "type": "regex", "pattern": r"^[A-Z][A-Za-z .&'-]+$"},
             {"field": "discount", "type": "regex", "pattern": r"^\d{1,2}(\.\d+)?\s?%$"}]},
         "severity_map": [{"pattern": "vendor|discount", "severity": "medium"}]}},
    {"key": "data_owner", "name": "Data owner",
     "description": "Which team answers for a CRM object, from the ownership register.",
     "pipelineSchema": {"type": "TAG", "label": "Data owner", "severity": "info"}},
]
REGISTER = {"Account": "Revenue Operations", "Contact": "Revenue Operations", "Lead": "Marketing",
            "Opportunity": "Sales", "Case": "Customer Care"}
AUGMENT = f'''\
import json

PRODUCT_CUSTOMERS = "postgres://postgres.{SIDE}.svc/product_usage/product/customers"


def setup():
    ctx.state["register"] = json.loads(ctx.var("register"))


def augment(asset):
    owner = ctx.state["register"].get(asset.name)
    if not owner:
        return
    asset.tag("data_owner", owner)
    asset.set("data_owner", owner)
    if asset.name == "Account":
        # The same customer in the product database, by Customer_Ref__c.
        yield references(
            asset.ref,
            Ref.urn(PRODUCT_CUSTOMERS),
            evidence={{"from": "Customer_Ref__c", "to": "customer_ref"}},
        )
'''


US_UK = pii("US_SSN")


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def sources() -> None:
    ids = ws.detectors(DETECTORS, {"bank_change_code": "sensitive", "deal_terms": "confidential"})
    ws.sources([
        postgres("Product usage", "product_usage", detectors=US_UK),
        iceberg("Billing lakehouse", "billing", detectors=US_UK),
        source("Salesforce", "SALESFORCE", {"instance_url": ENV["SF_INSTANCE_URL"]},
               {"client_id": ENV["SF_READER_CLIENT_ID"], "client_secret": ENV["SF_READER_CLIENT_SECRET"]},
               {"scope": {"include_objects": list(REGISTER), "include_reports": False, "include_dashboards": False}},
               US_UK, custom_detectors=[ids["bank_change_code"], ids["deal_terms"]],
               augmentation={"enabled": True, "variables": {"register": json.dumps(REGISTER)},
                             "notebook": {"cells": [{"id": "augment", "type": "code", "source": AUGMENT}]}}),
    ])


SF = "salesforce.objects"
USAGE, BILLING = "product_usage.product", "billing_lakehouse.billing"
SOURCES = ("salesforce", "product_usage", "billing_lakehouse")


def govern() -> None:
    ws.grants([(g, "viewer") for g in ("/revenue-operations", "/sales", "/finance", "/customer-care")])
    ws.grants([("/revenue-operations", "dataset-publisher")])
    ws.roles([(s, role, who) for s in SOURCES
              for role, who in (("STEWARD", "/privacy-office"), ("CUSTODIAN", "/data-platform"))])
    ws.roles([("salesforce", "OWNER", "clara.hofer"), ("product_usage", "OWNER", "jakob.lindner"),
              ("billing_lakehouse", "OWNER", "markus.ebner")])
    ws.describe({
        f"{SF}.account": {"description": "One row per customer. `Customer_Ref__c` is the number the product database and "
                                         "billing use for the same customer.", "legalBasis": "CONTRACT"},
        f"{SF}.contact": {"description": "People we talk to at each customer. E-mails show as a hash, so two lists can be "
                                         "matched without reading an address.", "legalBasis": "LEGITIMATE_INTERESTS"},
        f"{SF}.case": {"description": "Support cases. The free text holds social security numbers, bank details and keys "
                                      "that customers sent us.", "limitations": "Count cases and read subjects; the text "
                                      "itself is masked for everybody but the stewards.", "legalBasis": "CONTRACT"},
        f"{SF}.opportunity": {"description": "Renewals and new deals. The notes name competitors and discounts, so they "
                                             "are confidential."},
        f"{USAGE}.monthly_usage": {"description": "Employees paid through the product, per customer and month. A fall over "
                                                  "three months is the earliest sign of a customer leaving."},
        f"{BILLING}.invoices": {"description": "Every invoice of the last six months.", "legalBasis": "LEGAL_OBLIGATION",
                                "retention": "Seven years"},
    })
    ws.columns({
        f"{SF}.account": {"Name": INTERNAL, "Website": INTERNAL, "BillingCountry": INTERNAL,
                          "Phone": LAST_FOUR, "Billing_Email__c": HASH, "Bank_Change_Code__c": RESTRICT},
        f"{SF}.contact": {"FirstName": PERSONAL, "LastName": PERSONAL, "Name": PERSONAL, "Email": HASH,
                          "Phone": LAST_FOUR, "MobilePhone": LAST_FOUR},
        f"{SF}.lead": {"FirstName": PERSONAL, "LastName": PERSONAL, "Name": PERSONAL, "Email": HASH, "Phone": LAST_FOUR},
        f"{SF}.case": {
            # Not "identifiers removed": that mask cannot know a company's own codes.
            "Description": {"classification": "secret", "access": "mask", "maskKind": "redact"},
            "ContactEmail": HASH, "ContactPhone": LAST_FOUR, "ContactMobile": LAST_FOUR,
            "Account_Number__c": LAST_FOUR, "Routing_Number__c": LAST_FOUR},
        f"{SF}.opportunity": {"Name": INTERNAL, "Discount_Floor__c": {"classification": "confidential", **HIDE},
                              "Description": {"classification": "confidential", "access": "mask", "maskKind": "redact"}},
        f"{BILLING}.invoices": {"billing_email": HASH, "bank_account": LAST_FOUR},
        f"{BILLING}.overdue_balances": {"billing_email": HASH},
        f"{USAGE}.customers": {"customer_name": INTERNAL},
    })
    ws.wrong("This is the name of a company, not of a person.", lambda f: f["findingType"] == "PERSON" and (
        any(word in f["matchedContent"] for word in ("Clinics", "Foods", "Builders", "Schools"))))
    ws.grants([("/revenue-operations", "data-reader", "source", s) for s in SOURCES]
              + [("/privacy-office", "data-reader", "source", s) for s in SOURCES]
              + [("/sales/sales-west", "data-reader-unmasked", "asset", f"{SF}.{t}") for t in ("account", "contact", "opportunity")]
              + [("/finance", "data-reader", "source", "billing_lakehouse"),
                 ("/customer-care", "data-reader", "asset", f"{SF}.account"),
                 ("/customer-care", "data-reader", "asset", f"{SF}.case")])
    ws.rows({f"{SF}.{t}": [("/revenue-operations", []), ("/sales/sales-west", [("Region__c", "in", ["West"])]),
                           ("/customer-care", []), ("/privacy-office", []), ("/data-platform", [])]
             for t in ("account", "contact", "opportunity")})
    ws.certify(
        "salesforce.objects.account",
        "salesforce.objects.opportunity",
        "salesforce.objects.contact",
        "salesforce.objects.case",
        "billing_lakehouse.billing.invoices",
        "product_usage.product.monthly_usage",
    )


AT_RISK = f"""
-- Renewals of the next 90 days with their warning signs: usage, open cases and unpaid invoices.
SELECT
  o.Customer_Ref__c AS customer_ref,
  o.Region__c AS region,
  o.Name AS renewal,
  o.CloseDate AS closes_on,
  o.Amount AS amount,
  c.open_cases,
  round(100.0 * u.last_three / u.three_before - 100) AS usage_change_percent,
  b.balance AS overdue_balance,
  b.oldest_days AS oldest_overdue_days,
  b.billing_email
FROM {SF}.opportunity o
JOIN (
  SELECT Customer_Ref__c, count(*) AS open_cases
  FROM {SF}."case" WHERE NOT IsClosed GROUP BY 1
) c ON c.Customer_Ref__c = o.Customer_Ref__c
JOIN (
  SELECT customer_ref,
         sum(active_employees) FILTER (WHERE month >= DATE '2026-09-01') AS last_three,
         sum(active_employees) FILTER (WHERE month < DATE '2026-09-01') AS three_before
  FROM {USAGE}.monthly_usage GROUP BY 1
) u ON u.customer_ref = o.Customer_Ref__c
JOIN {BILLING}.overdue_balances b ON b.customer_ref = o.Customer_Ref__c
WHERE o.Type = 'Existing Business' AND NOT o.IsClosed
  AND o.CloseDate BETWEEN DATE '2026-11-30' AND DATE '2027-02-28'
  AND c.open_cases >= 3 AND u.last_three < 0.7 * u.three_before
"""


def products() -> None:
    dataset = ws.dataset(
        "clara.hofer", "renewal_risk_90_day_watchlist", "revenue",
        "Renewals that close within 90 days where three things are true at once: the customer pays through the product for "
        "fewer people than before, has an overdue invoice, and has three or more open support cases. Live from Salesforce, "
        "the product database and billing. No copy is made.",
        AT_RISK, "/revenue-operations", [("/sales", "data-reader"), ("/finance", "data-reader")])
    ws.quality(dataset, [
        {"name": "Every renewal appears once", "dimension": "uniqueness", "type": "library", "metric": "duplicateValues",
         "columnName": "customer_ref", "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "HIGH",
         "businessImpact": "A customer listed twice is called twice."},
        {"name": "The watchlist is not empty", "dimension": "completeness", "type": "library", "metric": "rowCount",
         "operator": "mustBeGreaterThan", "threshold": 0, "schedule": "daily", "severity": "HIGH",
         "businessImpact": "An empty list means one of the three systems stopped delivering, not that nobody is leaving."}])
    request, new = ws.request(
        "clara.hofer", "Which renewals are at risk this quarter?",
        "Sales asks every Monday which customers might not renew. The answer needs the renewal from Salesforce, how many "
        "people the customer still pays through the product, unpaid invoices and open cases. Today somebody exports four "
        "lists with customer e-mails into a spreadsheet. Please make one list without that.",
        "/data-platform", "/sales",
        ws.canvas({
            "acc": (f"{SF}.account", ["Customer_Ref__c", "Name", "Region__c", "Billing_Email__c"], 0, 0),
            "opp": (f"{SF}.opportunity", ["Customer_Ref__c", "Name", "CloseDate", "Amount", "StageName"], 1, 0),
            "cs": (f"{SF}.case", ["Customer_Ref__c", "Subject", "Status", "Priority"], 0, 1),
            "usage": (f"{USAGE}.monthly_usage", ["customer_ref", "month", "active_employees"], 2, 0),
            "due": (f"{BILLING}.overdue_balances", ["customer_ref", "balance", "oldest_days"], 2, 1),
        }, [("acc.Customer_Ref__c", "opp.Customer_Ref__c", "INNER"), ("acc.Customer_Ref__c", "cs.Customer_Ref__c", "LEFT"),
            ("acc.Customer_Ref__c", "usage.customer_ref", "INNER"), ("acc.Customer_Ref__c", "due.customer_ref", "LEFT")]),
        "HIGH")
    if new:
        ws.deliver("jakob.lindner", request, dataset, "Live query over the three systems. Customer e-mails show as a hash and the "
                   "discount floor is left out, so the list can go to Sales as it is.")


def meaning() -> None:
    ws.glossary("Revenue terms", {
        "At-risk renewal": "A renewal that closes within 90 days while use falls by more than 30 %, an invoice is overdue and "
                           "three or more cases are open. All three must be true.",
        "Net revenue retention": "Revenue from last year's customers this year, including upgrades and after losses, divided "
                                 "by their revenue last year.",
        "Active account": "A customer with at least one pay run in the last full month.",
        "Restricted customer identifier": "A value that could move money, such as a bank-change code. Only the owner and the "
                                          "stewards see it, even among people who read other columns in clear.",
        "Data steward": "The person who decides what a column holds and how it is shown to others.",
        "Certified dataset": "A shared dataset with an owner, a description and quality checks, that others may build on.",
    })


def activity() -> None:
    clara, nina, markus, david = (ws.as_(p) for p in ("clara.hofer", "nina.vogel", "markus.ebner", "david.okafor"))
    rows = clara.query("SELECT region, count(*) AS renewals, sum(amount) AS amount FROM "
                       "shared.revenue.renewal_risk_90_day_watchlist GROUP BY 1 ORDER BY 3 DESC")
    print("at risk by region:", rows)
    same = f'SELECT "Name", "Billing_Email__c", "Phone" FROM {SF}.account WHERE "Customer_Ref__c" = \'QM-1001\''
    for name, person in (("Nina, Sales West", nina), ("David, Customer Care", david)):
        print(name, person.query(same))
    print("Markus:", markus.query(f"SELECT status, count(*) AS invoices, sum(amount) AS amount FROM {BILLING}.invoices GROUP BY 1"))
    print("West only:", nina.query(f'SELECT "Region__c", count(*) AS n FROM {SF}.account GROUP BY 1'))


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "products", "meaning", "activity"])
