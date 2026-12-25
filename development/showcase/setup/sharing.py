"""4 · Zero-Copy Partner Data Sharing: live shipments for one logistics partner,
from Delta, Iceberg and PostgreSQL, with only its own rows and no personal data.
"""

from __future__ import annotations

from sc import HASH, INTERNAL, LAST_FOUR, PERSONAL, PUBLIC, SCRUB, Workspace, iceberg, postgres, s3, source, steps

ws = Workspace(
    "zero-copy-data-sharing", "Data Sharing with Partners",
    "Give a logistics partner and an auditor live data instead of files. Each sees only the rows meant for them, with names masked.",
    ["Reporting & Sharing"],
    [("Case study: Live tables instead of e-mailed CSV files", "https://www.classifyre.com/blog/cases/zero-copy-data-sharing/"),
     ("Guide: Classifyre vs. Delta Sharing", "https://www.classifyre.com/delta-sharing-alternative"),
     ("Comparison: Classifyre vs. Unity Catalog", "https://www.classifyre.com/unity-catalog-alternative"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

LAKE, CLAIMS, LOYALTY = "sales_lakehouse.sales_lakehouse", "support_claims.support_claims", "loyalty.loyalty"
SOURCES = ("sales_lakehouse", "support_claims", "loyalty")


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def sources() -> None:
    ws.sources([
        s3("Sales lakehouse", "sales-lakehouse"),
        iceberg("Support claims", "support_claims"),
        postgres("Loyalty", "loyalty"),
    ])


def govern() -> None:
    ws.grants([(g, "viewer") for g in ("/partner-operations", "/customer-care", "/bi-analysts", "/finance")])
    ws.grants([("/external-audit", "data-consumer"), ("/partner-nordicfreight", "data-consumer"),
               ("/partner-operations", "dataset-publisher"), ("/finance/group-controlling", "dataset-publisher")])
    ws.roles([(s, role, who) for s in SOURCES
              for role, who in (("STEWARD", "/privacy-office"), ("CUSTODIAN", "/data-platform"))])
    ws.roles([("sales_lakehouse", "OWNER", "jakob.lindner"), ("support_claims", "OWNER", "david.okafor"),
              ("loyalty", "OWNER", "david.okafor")])
    ws.describe({
        f"{LAKE}.shipments": {"description": "Every parcel of the last four months, with its recipient. One row per parcel.",
                              "legalBasis": "CONTRACT", "retention": "Three years after delivery"},
        f"{LAKE}.fulfillment_orders": {"description": "The order behind each parcel."},
        f"{CLAIMS}.delivery_claims": {"description": "What customers report about late, damaged or missing parcels.",
                                      "legalBasis": "CONTRACT"},
        f"{LOYALTY}.members": {"description": "Members of the loyalty programme.", "legalBasis": "CONSENT"},
    })
    ws.columns({
        f"{LAKE}.shipments": {"recipient_name": PERSONAL, "recipient_address": PERSONAL, "recipient_phone": LAST_FOUR,
                              "recipient_email": HASH, "carrier": PUBLIC, "postcode": INTERNAL},
        f"{CLAIMS}.delivery_claims": {"message": SCRUB},
        f"{LOYALTY}.members": {"full_name": PERSONAL, "email": HASH, "phone": LAST_FOUR},
    })
    ws.grants([(g, "data-reader", "source", s) for g in ("/partner-operations", "/privacy-office") for s in SOURCES]
              + [("/finance/group-controlling", "data-reader", "source", "sales_lakehouse")]
              + [("/customer-care", "data-reader-unmasked", "source", s) for s in ("support_claims", "loyalty")]
              + [("/customer-care", "data-reader-unmasked", "asset", f"{LAKE}.shipments")])
    ws.certify(
        f"{LAKE}.shipments",
        f"{LAKE}.fulfillment_orders",
        f"{LAKE}.returns",
        "loyalty.loyalty.members",
    )


PARTNER_SQL = f"""
SELECT
  s.shipment_id,
  s.carrier,
  s.shipped_on,
  s.promised_on,
  s.delivered_on,
  date_diff('day', s.promised_on, coalesce(s.delivered_on, DATE '2026-12-11')) AS delay_days,
  s.status,
  s.country,
  s.postcode,
  s.weight_kg,
  s.recipient_name,
  s.recipient_email,
  CASE WHEN t.tier = 'Gold' THEN 'express' ELSE 'standard' END AS service_level,
  c.reason AS claim_reason,
  c.status AS claim_status,
  CAST(c.amount_claimed AS DECIMAL(10, 2)) AS amount_claimed
FROM {LAKE}.shipments s
JOIN {LAKE}.fulfillment_orders o ON o.order_id = s.order_id
JOIN {LOYALTY}.tier_status t ON t.member_id = o.member_id
LEFT JOIN {CLAIMS}.delivery_claims c ON c.shipment_id = s.shipment_id
WHERE s.carrier = 'NordicFreight'
"""
AUDIT_SQL = f"""
SELECT
  date_trunc('month', o.ordered_on) AS month,
  s.country,
  count(*) AS orders,
  SUM(o.net_amount) AS revenue,
  SUM(CASE WHEN r.return_id IS NULL THEN 0 ELSE r.refund END) AS refunds
FROM {LAKE}.fulfillment_orders o
JOIN {LAKE}.shipments s ON s.order_id = o.order_id
LEFT JOIN {LAKE}.returns r ON r.order_id = o.order_id
GROUP BY 1, 2
"""


def products() -> None:
    partner = ws.dataset(
        "isabel.moreno", "partner_logistics_shipments_live", "partners",
        "The partner's own parcels with delay, service level and claims. A live query over Delta, Iceberg and PostgreSQL: "
        "nothing is copied, and the recipient's name and e-mail stay masked for every reader, whatever this query says.",
        PARTNER_SQL, "/partner-operations", [("/partner-nordicfreight", "data-reader"), ("/bi-analysts", "data-reader")])
    audit = ws.dataset(
        "markus.ebner", "external_auditor_revenue_extract", "finance",
        "Orders, revenue and refunds per month and country, for the external auditor. No customer is in it.",
        AUDIT_SQL, "/finance/group-controlling", [("/external-audit", "data-reader")])
    ws.quality(partner, [
        {"name": "Each parcel appears once", "dimension": "uniqueness", "type": "library", "metric": "duplicateValues",
         "columnName": "shipment_id", "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "HIGH",
         "businessImpact": "The partner would count a late parcel twice."},
        {"name": "Every parcel has a promised date", "dimension": "completeness", "type": "library", "metric": "nullValues",
         "columnName": "promised_on", "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "MEDIUM",
         "businessImpact": "Without it the delay cannot be calculated."},
        {"name": "Only this partner's parcels", "dimension": "conformity", "type": "library", "metric": "invalidValues",
         "columnName": "carrier", "arguments": {"validValues": ["NordicFreight"]}, "operator": "mustBe", "threshold": 0,
         "schedule": "daily", "severity": "CRITICAL", "businessImpact": "Another carrier's data would reach this partner."}])
    ws.quality(audit, [
        {"name": "All four months are there", "dimension": "completeness", "type": "library", "metric": "rowCount",
         "operator": "mustBeGreaterOrEqualTo", "threshold": 12, "schedule": "daily", "severity": "HIGH",
         "businessImpact": "The auditor compares whole months."},
        {"name": "No month without revenue", "dimension": "completeness", "type": "library", "metric": "nullValues",
         "columnName": "revenue", "operator": "mustBe", "threshold": 0, "schedule": "daily", "severity": "HIGH"}])
    request, new = ws.request(
        "isabel.moreno", "Add delivery delay for our logistics partner",
        "NordicFreight wants to see how late its own parcels are, so both sides look at the same number in the monthly call. "
        "They must not see other carriers or who received a parcel.",
        "/data-platform", "/partner-nordicfreight",
        ws.canvas({
            "s": (f"{LAKE}.shipments", ["shipment_id", "carrier", "promised_on", "delivered_on", "status", "postcode"], 0, 0),
            "o": (f"{LAKE}.fulfillment_orders", ["order_id", "ordered_on"], 1, 0),
            "t": (f"{LOYALTY}.tier_status", ["tier"], 2, 0),
            "c": (f"{CLAIMS}.delivery_claims", ["reason", "status", "amount_claimed"], 1, 1),
        }, [("s.order_id", "o.order_id", "INNER"), ("o.member_id", "t.member_id", "INNER"),
            ("s.shipment_id", "c.shipment_id", "LEFT")]))
    if new:
        ws.deliver("jakob.lindner", request, partner,
                   "Delay in days is the new column. The filter on the carrier is part of the dataset, and names and "
                   "e-mails stay masked.")


def meaning() -> None:
    ws.glossary("Sharing terms", {
        "Zero-copy sharing": "Others query a saved question that runs on the live tables. No file leaves, so there is no old "
                             "copy to correct or delete.",
        "Strict floor": "A shared dataset shows a column at most as openly as the tables it reads. Nobody can unmask there what "
                        "is masked below.",
        "Delivery delay": "Days between the promised and the actual delivery. Parcels on the way count up to the report date.",
        "Service level": "Express for Gold members, standard for everybody else.",
        "Table owner's block": "The owner of a table is told when a new dataset reads it, and can stop that dataset.",
    })


def activity() -> None:
    erik, ruth, david = ws.as_("erik.solberg"), ws.as_("ruth.keller"), ws.as_("david.okafor")
    print("partner:", erik.query("SELECT carrier, count(*) AS parcels, avg(delay_days) AS delay FROM "
                                 "shared.partners.partner_logistics_shipments_live GROUP BY 1"))
    print("partner sees:", erik.query("SELECT shipment_id, recipient_name, recipient_email, delay_days FROM "
                                      "shared.partners.partner_logistics_shipments_live LIMIT 2"))
    print("auditor:", ruth.query("SELECT * FROM shared.finance.external_auditor_revenue_extract ORDER BY 1, 2 LIMIT 3"))
    print("customer care:", david.query(f"SELECT claim_id, message FROM {CLAIMS}.delivery_claims LIMIT 2"))


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "products", "meaning", "activity"])
