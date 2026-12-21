"""12 · Data Products: an outdoor-gear retailer (nine shops in four countries and a
web shop) that serves its numbers as governed Data Products instead of tables.

Five systems, each with its own owner:

* ``dp_commerce`` (PostgreSQL): the shop system — customers, orders, order lines,
  products, stores. dbt (``dbt/``) builds ``staging`` views and ``marts`` in the
  same database, as a data team would: materialized views where lineage is wanted,
  plain tables where it is not known.
* ``dp_support`` (PostgreSQL): support tickets, with free text that holds contacts.
* ``dp_payments`` (Iceberg): payments with card numbers and IBANs, refunds.
* ``dp_supply`` (Iceberg): stock per warehouse and purchase orders. A few stock
  counts are negative (a booking error in the Linz warehouse), so a quality rule
  on the inventory product fails and the product is Degraded.
* ``dp-marketing`` (Parquet and CSV in the B2 bucket): web sessions, campaigns, ad spend.

Everything is generated the same way on every run (``common.py`` says how nothing
can belong to anyone).
"""

from __future__ import annotations

import datetime as dt
import random

from common import FIRST_DE, FIRST_EN, LAST_DE, LAST_EN, TEST_CARDS, TODAY, People, Row, day, email, iban, phone

COUNTRIES = {"AT": 0.38, "DE": 0.34, "CH": 0.12, "UK": 0.16}
STORES = [
    ("ST-01", "Bergfeld Wien Mariahilf", "AT", "Wien", "East", dt.date(2014, 3, 1)),
    ("ST-02", "Bergfeld Innsbruck", "AT", "Innsbruck", "Alps", dt.date(2016, 9, 15)),
    ("ST-03", "Bergfeld Salzburg", "AT", "Salzburg", "Alps", dt.date(2019, 4, 1)),
    ("ST-04", "Bergfeld München", "DE", "München", "South", dt.date(2015, 5, 20)),
    ("ST-05", "Bergfeld Hamburg", "DE", "Hamburg", "North", dt.date(2021, 2, 1)),
    ("ST-06", "Bergfeld Berlin", "DE", "Berlin", "North", dt.date(2022, 10, 1)),
    ("ST-07", "Bergfeld Zürich", "CH", "Zürich", "Alps", dt.date(2020, 6, 1)),
    ("ST-08", "Bergfeld Manchester", "UK", "Manchester", "UK", dt.date(2023, 3, 1)),
    ("ST-09", "Bergfeld London Covent Garden", "UK", "London", "UK", dt.date(2024, 4, 12)),
    ("WEB", "Bergfeld Online Shop", "AT", "Wien", "Online", dt.date(2013, 1, 1)),
]
CATEGORIES = {
    "Tents": [("Alpenzelt 2", 389), ("Alpenzelt 3", 459), ("Gipfelbiwak UL", 529), ("Familienzelt 6", 699)],
    "Backpacks": [("Kammweg 28", 129), ("Kammweg 38", 159), ("Hüttentour 45+10", 219), ("Daypack 20", 79)],
    "Footwear": [("Grat Mid GTX", 229), ("Talweg Low", 139), ("Firn Pro", 349), ("Trailrunner Föhn", 159)],
    "Clothing": [("Hardshell Sturm", 299), ("Daunenjacke Kar", 249), ("Fleece Moräne", 89), ("Merino Shirt", 59),
                 ("Softshell Hose", 119)],
    "Sleeping": [("Schlafsack -5", 189), ("Schlafsack -15", 289), ("Isomatte Luft", 99)],
    "Climbing": [("Kletterhelm", 69), ("Klettergurt", 79), ("Seil 60 m", 189), ("Expressset 6", 99)],
    "Accessories": [("Stirnlampe 400", 49), ("Trinkflasche 1 l", 25), ("Wanderstöcke Carbon", 119), ("Erste Hilfe Set", 35)],
}
BRANDS = ("Bergfeld", "Bergfeld", "Kammlinie", "Firnwerk", "Talgrund")
SUPPLIERS = ("Kammlinie GmbH", "Firnwerk AG", "Talgrund Textil", "Nordhang Gear Ltd", "Bergfeld Eigenmarke")
CHANNELS = ("store", "store", "store", "web", "web", "app")
CAMPAIGNS = [
    ("CMP-101", "Winter sale 2026", "email", 18000, day(70), day(40)),
    ("CMP-102", "Alpine trail ambassadors", "social", 26000, day(160), day(20)),
    ("CMP-103", "Search: hiking boots", "search", 32000, day(180), day(0)),
    ("CMP-104", "Search: tents", "search", 21000, day(150), day(10)),
    ("CMP-105", "Black Friday 2026", "email", 15000, day(25), day(17)),
    ("CMP-106", "Christmas gifts", "social", 24000, day(30), day(0)),
    ("CMP-107", "Newsletter weekly", "email", 6000, day(180), day(0)),
    ("CMP-108", "Partner: Alpenverein", "affiliate", 12000, day(120), day(0)),
]
SOURCES = ("google", "google", "instagram", "newsletter", "direct", "direct", "alpenverein", "tiktok")
CAMPAIGN_OF = {"google": ("CMP-103", "CMP-104"), "instagram": ("CMP-102", "CMP-106"), "tiktok": ("CMP-102", "CMP-106"),
               "newsletter": ("CMP-101", "CMP-105", "CMP-107"), "alpenverein": ("CMP-108",), "direct": (None,)}
TICKET_TEXT = {
    "Delivery": "Order {order} has not arrived. Please call me back on {phone}.",
    "Return": "I would like to return the {item} from order {order}. Refund to {iban} please.",
    "Product question": "Is the {item} waterproof enough for a week in the Alps? You can reach me at {email}.",
    "Complaint": "The {item} broke after two hikes. I am {name}, customer since years.",
    "Warranty": "Warranty claim for {item}, bought in {store}. Receipt attached, my number is {phone}.",
}
WAREHOUSES = ("Linz", "Passau", "Manchester DC")


def build() -> dict:
    rng, people = random.Random(1212), People(1212)
    products: list[Row] = []
    for category, items in CATEGORIES.items():
        for n, (name, price) in enumerate(items):
            sku = f"{category[:3].upper()}-{100 + n}"
            products.append({
                "sku": sku, "product_name": name, "category": category, "brand": rng.choice(BRANDS),
                "supplier": rng.choice(SUPPLIERS), "list_price": float(price),
                "cost_price": round(price * rng.uniform(0.38, 0.55), 2),
                "launched_on": day(rng.randint(60, 1500)), "is_active": rng.random() > 0.08})
    stores = []
    for store_id, name, country, city, region, opened in STORES:
        first, last = people.next("UK" if country == "UK" else "AT")
        stores.append({"store_id": store_id, "store_name": name, "country": country, "city": city, "region": region,
                       "opened_on": opened, "manager_name": f"{first} {last}",
                       "manager_email": email(first, last),
                       "manager_phone": phone(rng, country), "floor_space_m2": rng.choice([420, 610, 880, 1150, 1400])})
    stores[-1]["floor_space_m2"] = None  # the web shop has none

    customers: list[Row] = []
    for n in range(900):
        country = rng.choices(list(COUNTRIES), list(COUNTRIES.values()))[0]
        # 900 customers are more than the name pool holds: names repeat, e-mails do not.
        first, last = (rng.choice(FIRST_EN), rng.choice(LAST_EN)) if country == "UK" else (rng.choice(FIRST_DE), rng.choice(LAST_DE))
        born = dt.date(rng.randint(1950, 2005), rng.randint(1, 12), rng.randint(1, 28))
        customers.append({
            "customer_id": f"CU-{100001 + n}", "full_name": f"{first} {last}", "email": email(first, last, n=n),
            "phone": phone(rng, country), "birth_date": born, "country": country,
            "postcode": str(rng.randint(1010, 9999)) if country != "UK" else f"M{rng.randint(1, 40)} {rng.randint(1, 9)}AB",
            "segment": rng.choices(["Outdoor pro", "Weekend hiker", "Family", "Gift buyer"], [15, 45, 25, 15])[0],
            "loyalty_member": rng.random() < 0.55, "marketing_consent": rng.random() < 0.62,
            "created_at": dt.datetime.combine(day(rng.randint(30, 2000)), dt.time(rng.randint(8, 21), rng.randint(0, 59)))})

    orders: list[Row] = []
    lines: list[Row] = []
    payments: list[Row] = []
    refunds: list[Row] = []
    for n in range(7200):
        customer = rng.choice(customers)
        channel = rng.choice(CHANNELS)
        local = [s for s in stores if s["country"] == customer["country"] and s["store_id"] != "WEB"]
        store = rng.choice(local) if channel == "store" else stores[-1]
        # More orders towards Black Friday and Christmas.
        offset = int(rng.triangular(0, 365, 20))
        ordered = dt.datetime.combine(day(offset), dt.time(rng.randint(8, 21), rng.randint(0, 59)))
        order_id = f"OR-{500001 + n}"
        total = 0.0
        for line_no in range(1, rng.choice([1, 1, 1, 2, 2, 3, 4]) + 1):
            product = rng.choice(products)
            qty = rng.choice([1, 1, 1, 2])
            price = product["list_price"] * (0.8 if offset in range(17, 25) else 1.0)
            lines.append({"order_id": order_id, "line_no": line_no, "sku": product["sku"], "quantity": qty,
                          "unit_price": round(price, 2)})
            total += qty * price
        status = rng.choices(["completed", "returned", "cancelled"], [90, 7, 3])[0]
        currency = {"UK": "GBP", "CH": "CHF"}.get(customer["country"], "EUR")
        discount = round(total * rng.choice([0, 0, 0, 0.1, 0.15]), 2)
        orders.append({"order_id": order_id, "customer_id": customer["customer_id"], "store_id": store["store_id"],
                       "channel": channel, "ordered_at": ordered, "status": status, "currency": currency,
                       "gross_amount": round(total, 2), "discount_amount": discount,
                       "net_amount": round(total - discount, 2)})
        if status != "cancelled":
            method = rng.choices(["card", "sepa", "paypal", "klarna"], [50, 20, 20, 10])[0]
            payments.append({
                "payment_id": f"PA-{900001 + n}", "order_id": order_id, "method": method,
                "card_number": rng.choice(TEST_CARDS) if method == "card" else None,
                "iban": iban(rng, "DE" if customer["country"] == "DE" else "AT") if method == "sepa" else None,
                "amount": round(total - discount, 2), "currency": currency,
                "paid_at": ordered + dt.timedelta(minutes=rng.randint(0, 90)),
                "status": rng.choices(["captured", "captured", "captured", "disputed"], [90, 5, 3, 2])[0]})
        if status == "returned":
            refunds.append({"refund_id": f"RF-{len(refunds) + 70001}", "order_id": order_id,
                            "amount": round((total - discount) * rng.choice([1, 1, 0.5]), 2),
                            "reason": rng.choice(["wrong size", "defect", "changed mind", "late delivery"]),
                            "refunded_at": ordered + dt.timedelta(days=rng.randint(5, 30))})

    tickets: list[Row] = []
    for n in range(1300):
        order = rng.choice(orders)
        customer = next(c for c in customers if c["customer_id"] == order["customer_id"]) if n % 9 else rng.choice(customers)
        category = rng.choices(list(TICKET_TEXT), [30, 25, 20, 15, 10])[0]
        item = rng.choice(products)["product_name"]
        opened = order["ordered_at"] + dt.timedelta(days=rng.randint(1, 20))
        tickets.append({
            "ticket_id": f"TK-{30001 + n}", "customer_id": customer["customer_id"], "order_id": order["order_id"],
            "opened_at": opened, "closed_at": opened + dt.timedelta(hours=rng.randint(2, 120)) if rng.random() < 0.9 else None,
            "category": category, "channel": rng.choice(["email", "phone", "chat"]),
            "satisfaction": rng.choice([None, 2, 3, 4, 4, 5, 5]),
            "message": TICKET_TEXT[category].format(order=order["order_id"], phone=customer["phone"], item=item,
                                                    iban=iban(rng), email=customer["email"], name=customer["full_name"],
                                                    store=rng.choice(stores)["store_name"])})

    stock: list[Row] = []
    for warehouse in WAREHOUSES:
        for product in products:
            on_hand = rng.randint(0, 400)
            if warehouse == "Linz" and product["category"] == "Footwear" and rng.random() < 0.5:
                on_hand = -rng.randint(1, 12)  # a booking error: returns booked out twice
            stock.append({"sku": product["sku"], "warehouse": warehouse, "on_hand": on_hand,
                          "reserved": rng.randint(0, 30), "reorder_point": rng.choice([20, 40, 60]),
                          "snapshot_date": day(1)})
    purchase_orders: list[Row] = []
    for n in range(260):
        product = rng.choice(products)
        ordered = day(rng.randint(5, 200))
        promised = ordered + dt.timedelta(days=rng.randint(14, 45))
        late = rng.choice([0, 0, 0, 2, 5, 12]) if product["supplier"] == "Nordhang Gear Ltd" else rng.choice([0, 0, 0, 0, 3])
        delivered = promised + dt.timedelta(days=late)
        purchase_orders.append({
            "po_id": f"PO-{8001 + n}", "supplier": product["supplier"], "sku": product["sku"],
            "warehouse": rng.choice(WAREHOUSES), "quantity": rng.choice([50, 100, 150, 200, 300]),
            "unit_cost": product["cost_price"], "ordered_on": ordered, "promised_on": promised,
            "delivered_on": delivered if delivered <= TODAY else None})

    sessions: list[Row] = []
    for n in range(9000):
        customer = rng.choice(customers) if rng.random() < 0.6 else None
        source = rng.choice(SOURCES)
        started = dt.datetime.combine(day(int(rng.triangular(0, 180, 15))), dt.time(rng.randint(6, 23), rng.randint(0, 59)))
        converted = rng.random() < (0.09 if source != "direct" else 0.05)
        sessions.append({
            "session_id": f"WS-{2000001 + n}", "customer_id": customer["customer_id"] if customer else None,
            "email": customer["email"] if customer and rng.random() < 0.3 else None,
            "ip_address": f"198.51.100.{rng.randint(1, 254)}",
            "utm_source": source, "utm_campaign": rng.choice(CAMPAIGN_OF[source]),
            "landing_page": rng.choice(["/", "/zelte", "/schuhe", "/rucksaecke", "/sale", "/geschenke"]),
            "device": rng.choice(["mobile", "mobile", "desktop", "tablet"]), "country": rng.choice(list(COUNTRIES)),
            "started_at": started, "pages_viewed": rng.randint(1, 18),
            "converted_order_id": rng.choice(orders)["order_id"] if converted else None})
    spend: list[Row] = []
    for campaign_id, _name, _channel, budget, start, end in CAMPAIGNS:
        days = max((end - start).days, 1)
        for n in range(days + 1):
            spend.append({"spend_date": start + dt.timedelta(days=n), "campaign_id": campaign_id,
                          "spend_eur": round(budget / (days + 1) * rng.uniform(0.7, 1.3), 2),
                          "impressions": rng.randint(4000, 60000), "clicks": rng.randint(80, 2400)})
    campaigns = [{"campaign_id": c, "campaign_name": n, "channel": ch, "budget_eur": float(b), "starts_on": s.isoformat(),
                  "ends_on": e.isoformat()} for c, n, ch, b, s, e in CAMPAIGNS]

    return {
        "postgres": {
            "dp_commerce": {"shop": {
                "products": ("sku text PRIMARY KEY, product_name text, category text, brand text, supplier text, "
                             "list_price numeric(10,2), cost_price numeric(10,2), launched_on date, is_active boolean",
                             products),
                "stores": ("store_id text PRIMARY KEY, store_name text, country text, city text, region text, opened_on date, "
                           "manager_name text, manager_email text, manager_phone text, floor_space_m2 integer", stores),
                "customers": ("customer_id text PRIMARY KEY, full_name text, email text, phone text, birth_date date, "
                              "country text, postcode text, segment text, loyalty_member boolean, marketing_consent boolean, "
                              "created_at timestamp", customers),
                "orders": ("order_id text PRIMARY KEY, customer_id text REFERENCES shop.customers, "
                           "store_id text REFERENCES shop.stores, channel text, ordered_at timestamp, status text, "
                           "currency text, gross_amount numeric(12,2), discount_amount numeric(12,2), "
                           "net_amount numeric(12,2)", orders),
                "order_lines": ("order_id text REFERENCES shop.orders, line_no integer, sku text REFERENCES shop.products, "
                                "quantity integer, unit_price numeric(10,2), PRIMARY KEY (order_id, line_no)", lines),
            }},
            "dp_support": {"support": {
                "tickets": ("ticket_id text PRIMARY KEY, customer_id text, order_id text, opened_at timestamp, "
                            "closed_at timestamp, category text, channel text, satisfaction integer, message text", tickets),
            }},
        },
        "iceberg": {
            "dp_payments": {"payments": payments, "refunds": refunds},
            "dp_supply": {"stock_levels": stock, "purchase_orders": purchase_orders},
        },
        "parquet": {"dp-marketing": {"web_sessions.parquet": sessions, "ad_spend.parquet": spend}},
        "formats": {"dp-marketing": {"campaigns.csv": campaigns}},
        # dbt builds staging views and marts in dp_commerce after the tables are loaded (load.py).
        "dbt": {"project": "dbt/bergfeld", "database": "dp_commerce"},
    }
