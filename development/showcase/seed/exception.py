"""2 · Approve-by-Exception Governance: an operations database, an analytics lake
and a landing zone where three things went wrong this week.

What the workspace shows, and what makes it true here:

* orders has 5 order numbers twice and 14 orders without a customer, all from the
  import of 9 December: the two quality rules on it fail;
* the sign-up feed always arrived with hashed e-mails. The file of 10 December
  holds them in clear, which is a jump in findings on one table;
* the partner feed renamed a column on 8 December (``net_amount`` → ``amount_net``).
"""

from __future__ import annotations

import datetime as dt
import hashlib
import random

from common import TODAY, People, Row, day, email, iban, phone

COUNTRIES = ("AT", "DE", "UK")
CHANNELS = ("Web shop", "Field sales", "Marketplace")


def build() -> dict:
    rng, people = random.Random(202), People(202)
    customers: list[Row] = []
    for n in range(120):
        country = COUNTRIES[n % 3]
        first, last = people.next(country)
        customers.append({
            "customer_id": f"C-{10001 + n}", "full_name": f"{first} {last}", "email": email(first, last),
            "phone": phone(rng, country), "country": country,
            "segment": rng.choice(["Consumer", "Small business", "Enterprise"]),
            "customer_since": day(rng.randint(60, 1500)),
        })

    orders: list[Row] = []
    for n in range(600):
        customer = rng.choice(customers)
        ordered = day(int(rng.triangular(0, 88, 20)))
        orders.append({
            "order_id": f"SO-{50001 + n}", "customer_id": customer["customer_id"], "ordered_on": ordered,
            "country": customer["country"], "channel": rng.choice(CHANNELS),
            "net_amount": round(rng.uniform(18, 1400), 2),
            "status": "open" if (TODAY - ordered).days < 4 else rng.choice(["shipped"] * 9 + ["returned"]),
            "imported_on": ordered,
        })
    imported = dt.date(2026, 12, 9)
    late = [o for o in orders if o["ordered_on"] >= imported - dt.timedelta(days=8)]
    for order in late[:14]:
        order["customer_id"], order["imported_on"] = None, imported
    orders += [{**order, "imported_on": imported} for order in late[14:19]]

    payments = []
    for n, order in enumerate(o for o in orders[:480] if o["customer_id"]):
        payments.append({
            "payment_id": f"P-{70001 + n}", "order_id": order["order_id"], "customer_id": order["customer_id"],
            "iban": iban(rng, order["country"]), "amount": order["net_amount"],
            "paid_on": order["ordered_on"] + dt.timedelta(days=rng.randint(0, 20)),
            "method": rng.choice(["SEPA transfer", "SEPA direct debit"]),
        })
    employees = []
    for n, team in enumerate(["Finance", "Customer care", "Logistics", "Marketing", "Data platform"] * 6):
        first, last = people.next("AT")
        employees.append({"employee_id": f"E-{301 + n}", "full_name": f"{first} {last}",
                          "email": email(first, last), "team": team, "iban": iban(rng, "AT")})

    daily: dict[tuple, Row] = {}
    for order in orders:
        key = (order["ordered_on"], order["country"], order["channel"])
        row = daily.setdefault(key, {"day": key[0], "country": key[1], "channel": key[2], "orders": 0,
                                     "net_revenue": 0.0})
        row["orders"] += 1
        row["net_revenue"] = round(row["net_revenue"] + order["net_amount"], 2)
    attribution = [{
        "campaign": campaign, "country": country, "month": dt.date(2026, m, 1),
        "visits": (visits := rng.randint(2000, 30000)), "orders": int(visits * rng.uniform(0.01, 0.04)),
        "spend_eur": round(rng.uniform(800, 9000), 2),
    } for campaign in ("Autumn newsletter", "Search", "Trade fair", "Partner referrals")
        for country in COUNTRIES for m in (9, 10, 11)]
    churn = [{"customer_id": c["customer_id"], "score": round(rng.betavariate(2, 5), 3),
              "main_reason": rng.choice(["fewer orders", "open complaint", "late delivery", "none"]),
              "scored_on": day(4)} for c in customers]

    def signups(on: dt.date, clear: bool) -> list[Row]:
        rows = []
        for n in range(40):
            first, last = people.next("AT")
            address = email(first, last)
            rows.append({"signup_id": f"SU-{on:%m%d}-{n:03d}",
                         "contact": address if clear else hashlib.sha256(address.encode()).hexdigest()[:16],
                         "country": rng.choice(COUNTRIES), "newsletter": rng.random() < 0.6, "signed_up_on": on})
        return rows

    def partner(on: dt.date, amount: str) -> str:
        lines = [f"partner_order,country,ordered_on,{amount}"]
        lines += [f"PO-{on:%m%d}-{n:03d},{rng.choice(COUNTRIES)},{on},{rng.uniform(40, 900):.2f}" for n in range(25)]
        return "\n".join(lines) + "\n"

    return {
        "postgres": {"operations": {"core": {
            "customers": ("customer_id text PRIMARY KEY, full_name text, email text, phone text, country text, "
                          "segment text, customer_since date", customers),
            "orders": ("order_id text NOT NULL, customer_id text, ordered_on date, country text, channel text, "
                       "net_amount numeric(10,2), status text, imported_on date", orders),
            "payments": ("payment_id text PRIMARY KEY, order_id text, customer_id text REFERENCES core.customers, "
                         "iban text, amount numeric(10,2), paid_on date, method text", payments),
            "employees": ("employee_id text PRIMARY KEY, full_name text, email text, team text, iban text", employees),
        }}},
        "delta": {"analytics-lake": {"daily_revenue": sorted(daily.values(), key=lambda r: (r["day"], r["country"], r["channel"]))}},
        "parquet": {
            "analytics-lake": {"marketing_attribution.parquet": attribution, "churn_scores.parquet": churn},
            "landing-zone": {f"web_signups/signups_{d:%Y-%m-%d}.parquet": signups(d, d.day == 10)
                             for d in (dt.date(2026, 12, 8), dt.date(2026, 12, 9), dt.date(2026, 12, 10))},
        },
        "files": {"landing-zone": {
            f"partner_orders/orders_{d:%Y-%m-%d}.csv": partner(d, "net_amount" if d.day < 8 else "amount_net").encode()
            for d in (dt.date(2026, 12, 4), dt.date(2026, 12, 7), dt.date(2026, 12, 8))}},
    }
