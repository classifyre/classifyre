"""1 · CRM & Revenue Governance: the product database and billing that belong to
the live Salesforce records (``development/quillmere-payroll/seed`` writes those).

``customer_ref`` is ``Customer_Ref__c`` in Salesforce. Feature use and the list
of overdue balances are derived from the same generator, so all systems agree.
"""

from __future__ import annotations

import random

import company

FEATURES = ("Payslip portal", "Time tracking", "Pension export", "API")


def build() -> dict:
    data, rng = company.everything(), random.Random(101)
    customers, usage, invoices = (data["postgres"]["customers"], data["postgres"]["usage_monthly"],
                                  data["iceberg"]["invoices"])
    adoption = [{"customer_ref": c["customer_ref"], "feature": feature, "active": rng.random() < share}
                for c in customers for feature, share in zip(FEATURES, (0.9, 0.5, 0.6, 0.3), strict=True)]
    overdue: dict[str, dict] = {}
    for row in invoices:
        if row["status"] == "overdue":
            entry = overdue.setdefault(row["customer_ref"], {
                "customer_ref": row["customer_ref"], "region": row["region"], "open_invoices": 0, "balance": 0.0,
                "oldest_days": 0, "billing_email": row["billing_email"]})
            entry["open_invoices"] += 1
            entry["balance"] = round(entry["balance"] + row["amount"], 2)
            entry["oldest_days"] = max(entry["oldest_days"], row["days_overdue"])
    return {
        "postgres": {"product_usage": {"product": {
            "customers": ("customer_ref text PRIMARY KEY, customer_name text NOT NULL, region text NOT NULL, "
                          "plan text NOT NULL", customers),
            "monthly_usage": ("customer_ref text NOT NULL REFERENCES product.customers, month date NOT NULL, "
                              "active_employees integer NOT NULL, pay_runs integer NOT NULL, "
                              "PRIMARY KEY (customer_ref, month)", usage),
            "feature_adoption": ("customer_ref text NOT NULL REFERENCES product.customers, feature text NOT NULL, "
                                 "active boolean NOT NULL, PRIMARY KEY (customer_ref, feature)", adoption),
        }}},
        "iceberg": {"billing": {"invoices": invoices, "overdue_balances": list(overdue.values())}},
    }
