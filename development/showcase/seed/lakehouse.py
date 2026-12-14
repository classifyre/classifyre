"""9 · Open Lakehouse & Multi-Source: one set of shop customers, spread over
every table format and system the showcase can run.

``customer_id`` is the same everywhere, so any of these tables can be joined
with any other.
"""

from __future__ import annotations

import random
from pathlib import Path

from common import TEST_CARDS, People, Row, day, email, iban, phone

PAIMON = Path(__file__).parent / "fixtures" / "paimon"
PRODUCTS = ("Trail jacket", "Merino shirt", "Hiking boots", "Head torch", "Dry bag", "Camping stove")


def build() -> dict:
    rng, people = random.Random(909), People(909)
    customers: list[Row] = []
    for n in range(150):
        country = rng.choice(["AT", "DE", "UK"])
        first, last = people.next(country)
        customers.append({"customer_id": 1001 + n, "full_name": f"{first} {last}", "email": email(first, last),
                          "phone": phone(rng, country), "country": country, "created_on": day(rng.randint(30, 1800))})

    def pick() -> Row:
        return rng.choice(customers)

    orders = [{"order_id": 90001 + n, "customer_id": pick()["customer_id"], "ordered_on": day(rng.randint(0, 180)),
               "total_eur": round(rng.uniform(15, 620), 2), "status": rng.choice(["paid", "paid", "shipped", "refunded"])}
              for n in range(480)]
    items = [{"order_id": o["order_id"], "line": line, "product": rng.choice(PRODUCTS), "quantity": rng.randint(1, 3),
              "price_eur": round(rng.uniform(9, 240), 2)} for o in orders for line in range(1, rng.randint(2, 4))]
    cases = [{"case_id": f"SC-{400 + n}", "customer_id": (c := pick())["customer_id"], "opened_on": day(rng.randint(0, 120)),
              "message": rng.choice([f"Please call me on {c['phone']} about my refund.",
                                     f"Wrong size delivered. Write to {c['email']}.", "The zip broke after two weeks.",
                                     f"Refund to {iban(rng, c['country'])} please."]),
              "status": rng.choice(["open", "solved"])} for n in range(90)]
    sessions = [{"session_id": f"w{n:05d}", "customer_id": pick()["customer_id"], "day": day(rng.randint(0, 60)),
                 "pages": rng.randint(1, 30), "client_ip": f"203.0.113.{rng.randint(1, 254)}",
                 "bought": rng.random() < 0.14} for n in range(600)]
    visits = [{"visit_id": n + 1, "customer_id": pick()["customer_id"], "store": rng.choice(["Wien", "München", "Leeds"]),
               "day": day(rng.randint(0, 90)), "spend_eur": round(rng.uniform(0, 300), 2)} for n in range(300)]
    optins = [{"customer_id": c["customer_id"], "email": c["email"], "opted_in": rng.random() < 0.55,
               "changed_on": day(rng.randint(0, 400))} for c in customers[:90]]
    reviews = [{"review_id": n + 1, "customer_id": (c := pick())["customer_id"], "product": rng.choice(PRODUCTS),
                "stars": rng.randint(2, 5), "text": rng.choice(
                    ["Warm and light.", "Runs small, order one size up.", "Broke on the second trip.",
                     f"Great! Ask me anything: {c['email']}"])} for n in range(120)]
    cards = [{"authorisation": f"AU-{n:05d}", "customer_id": pick()["customer_id"], "card_number": rng.choice(TEST_CARDS),
              "amount_eur": round(rng.uniform(10, 400), 2), "approved": rng.random() < 0.96} for n in range(80)]
    scans = [{"scan_id": n + 1, "customer_id": pick()["customer_id"], "points": rng.randint(1, 90),
              "day": day(rng.randint(0, 90))} for n in range(200)]
    sensors = [{"store": s, "hour": h, "visitors": rng.randint(0, 80)} for s in ("Wien", "München", "Leeds")
               for h in range(9, 20)]
    vectors = [{"product": p, "support_contact": f"{p.lower().replace(' ', '.')}@example.com",
                "embedding": [round(rng.uniform(-1, 1), 4) for _ in range(8)]} for p in PRODUCTS]
    gifts = [{"gift_card": f"GC-{n:05d}", "bought_by": (c := pick())["customer_id"], "recipient_email": c["email"],
              "value_eur": rng.choice([25, 50, 100]), "left_eur": rng.choice([0, 10, 25])} for n in range(110)]
    costs = [{"store": s, "month": f"2026-{m:02d}", "rent_eur": rng.randrange(40, 90) * 100,
              "energy_eur": rng.randrange(5, 22) * 100} for s in ("Wien", "München", "Leeds") for m in range(6, 12)]
    consents = [{"customer_id": c["customer_id"], "email": c["email"], "purpose": p, "granted": rng.random() < 0.6,
                 "recorded_on": day(rng.randint(0, 500))} for c in customers[:80] for p in ("newsletter", "profiling")]
    clicks = [{"campaign": rng.choice(["Autumn", "Winter sale", "Referral"]), "customer_id": pick()["customer_id"],
               "day": day(rng.randint(0, 45)), "clicks": rng.randint(1, 6)} for _ in range(260)]
    stock = [{"sku": f"W-{n + 1:03d}", "product": p, "warehouse": w, "on_hand": rng.randint(0, 400),
              "reorder_at": 60} for n, (p, w) in enumerate((p, w) for p in PRODUCTS for w in ("Linz", "Passau"))]
    deliveries = [{"delivery_id": 5001 + n, "order_id": rng.choice(orders)["order_id"],
                   "driver_phone": phone(rng), "delivered_on": day(rng.randint(0, 60))} for n in range(120)]
    return {
        "postgres": {"shop": {"shop": {
            "customers": ("customer_id integer PRIMARY KEY, full_name text, email text, phone text, country text, "
                          "created_on date", customers),
            "orders": ("order_id integer PRIMARY KEY, customer_id integer REFERENCES shop.customers, ordered_on date, "
                       "total_eur numeric(10,2), status text", orders),
        }}},
        "iceberg": {"retail": {"order_items": items, "support_cases": cases}},
        "delta": {"open-lakehouse": {"delta/web_sessions": sessions}},
        "parquet": {"open-lakehouse": {"parquet/store_visits.parquet": visits}},
        "formats": {"open-lakehouse": {
            "csv/newsletter_optins.csv": optins, "json/product_reviews.jsonl": reviews,
            "avro/card_authorisations.avro": cards, "orc/loyalty_scans.orc": scans,
            "arrow/store_traffic.arrow": sensors, "lance/product_embeddings.lance": vectors}},
        # Written once with pypaimon, which the CLI image does not have.
        "files": {"open-lakehouse": {f"paimon/{f.relative_to(PAIMON)}": f.read_bytes()
                                     for f in PAIMON.rglob("*") if f.is_file()}},
        "azure": {"finance-exports": {"gift_cards.parquet": gifts, "store_costs.csv": costs}},
        "ducklake": {"marketing": {"consents": consents, "campaign_clicks": clicks}},
        "mssql": {"warehouse": {
            "stock_levels": ("sku varchar(8), product nvarchar(60), warehouse nvarchar(40), on_hand int, reorder_at int, "
                             "PRIMARY KEY (sku)", stock),
            "deliveries": ("delivery_id int PRIMARY KEY, order_id int, driver_phone varchar(30), delivered_on date",
                           deliveries)}},
    }
