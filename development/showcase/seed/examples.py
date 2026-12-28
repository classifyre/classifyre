"""13 · Data Product Examples: more systems of the outdoor retailer of ``dataproducts.py``.

The shop, support desk, payments, stock and web sessions are that data set; customers,
articles, orders and shops here are the same ones, so every table joins with every other:

* ``dp_finance`` (PostgreSQL): the ledger — accounts as a tree, cost centers, suppliers,
  invoices, budgets, journal entries, exchange rates. dbt (``dbt/bergfeld_finance``) builds
  ``marts``; the database team keeps a view in ``reporting``.
* ``dp_planning`` (Iceberg): the demand plan and what moving goods between warehouses costs.
* ``dp-lake`` (S3): a click stream (Delta), courier scans (Avro), reviews (JSON), a supplier
  register nobody cleaned (CSV), a partner's settlements (Parquet).
* ``dp_loyalty`` (DuckLake): points and tiers.
* ``dp-facilities`` (Azure): energy meters (CSV) and rents (Parquet).
* ``weather.json`` (the API): the weather in the shops' cities, for a Python connector.

What is worth finding was put there on purpose: invoices paid twice, somebody booking
round amounts at night, a warehouse that runs dry, a courier that is slower than the others.
What is not there is worth a look too: rain does not sell more jackets.
"""

from __future__ import annotations

import datetime as dt
import math
import random
from functools import cache
from typing import Any

import dataproducts
from common import Row, day, iban

ACCOUNTS = [  # id, parent, name, level
    ("PL", None, "Profit and loss"), ("REV", "PL", "Revenue"), ("COS", "PL", "Cost of goods"), ("OPEX", "PL", "Operating costs"),
    ("4000", "REV", "Shop sales"), ("4010", "REV", "Web sales"), ("4090", "REV", "Returns"),
    ("5000", "COS", "Goods purchased"), ("5010", "COS", "Inbound freight"),
    ("PEOPLE", "OPEX", "People"), ("6000", "PEOPLE", "Wages"), ("6010", "PEOPLE", "Social insurance"),
    ("PREMISES", "OPEX", "Premises"), ("6100", "PREMISES", "Rent"), ("6110", "PREMISES", "Energy"), ("6120", "PREMISES", "Cleaning"),
    ("MARKETING", "OPEX", "Marketing"), ("6200", "MARKETING", "Online ads"), ("6210", "MARKETING", "Print and events"),
    ("LOGISTICS", "OPEX", "Logistics"), ("6300", "LOGISTICS", "Parcels"), ("6310", "LOGISTICS", "Packaging"),
    ("IT", "OPEX", "IT"), ("6400", "IT", "Licences"), ("6410", "IT", "Hosting"),
    ("ADMIN", "OPEX", "Administration"), ("6500", "ADMIN", "Audit and legal"), ("6510", "ADMIN", "Insurance"),
]
HEAD_OFFICE = [("CC-FIN", "Finance"), ("CC-MKT", "Marketing"), ("CC-IT", "IT"), ("CC-LOG", "Logistics")]
#: account → (typical amount, who books on it)
SPEND = {"5000": (5200, "all"), "5010": (740, "CC-LOG"), "6100": (7800, "shops"), "6110": (920, "shops"), "6120": (310, "shops"),
         "6200": (3100, "CC-MKT"), "6210": (1250, "CC-MKT"), "6300": (1450, "CC-LOG"), "6310": (430, "CC-LOG"),
         "6400": (1900, "CC-IT"), "6410": (880, "CC-IT"), "6500": (4100, "CC-FIN"), "6510": (2300, "CC-FIN")}
NAMES = {"5000": ("Nordhang Gear", "Alpenfaden Textil", "Felswerk Schuhe", "Zeltbau Tauern", "Karstkamm Seile", "Moosgrund Outdoor"),
         "5010": ("Passweg Spedition", "Donaufracht"), "6100": ("Mariahilf Immobilien", "Isarhof Verwaltung", "Limmatquai Liegenschaften"),
         "6110": ("Bergstrom Energie", "Nordwind Stadtwerke"), "6120": ("Blitzblank Service", "Kehrwieder Reinigung"),
         "6200": ("Klickfeld Media", "Suchmeister Online"), "6210": ("Druckerei Seefeld", "Messebau Lindau"),
         "6300": ("Tagespost Parcels", "Blauer Kurier"), "6310": ("Kartonwerk Traun",), "6400": ("Lizenzhafen Software", "Kassenwerk Systems"),
         "6410": ("Serverhalle Linz",), "6500": ("Prüfstein Audit", "Kanzlei Rabenstein"), "6510": ("Firnschild Versicherung",)}
FORMS = {"AT": "GmbH", "DE": "GmbH", "CH": "AG", "UK": "Ltd"}
CITY = {"Wien": 12, "Innsbruck": 9, "Salzburg": 10, "München": 10, "Hamburg": 10, "Berlin": 11, "Zürich": 10, "Manchester": 10, "London": 11}
COURIERS = ("Tagespost Parcels", "Blauer Kurier", "Nordic Freight")
REVIEWS = {5: ("Kept me dry for a whole week in the Alps.", "Light, warm, worth the price.", "Best purchase of the season."),
           4: ("Good quality, runs a little small.", "Does what it should.", "Comfortable after a short break-in."),
           3: ("Fine for day trips, not for more.", "Average. The colour differs from the photo."),
           2: ("The zip jams after two weeks.", "Seams came loose on the second trip."), 1: ("Broke on the first day.", "Not waterproof at all.")}
TAGS = ("waterproof", "lightweight", "warm", "runs small", "durable", "good value", "noisy", "heavy")

#: The view the database team made long before anybody spoke of data products.
OPEN_PAYABLES = """CREATE VIEW reporting.open_payables AS
   SELECT i.invoice_id, s.supplier_name, i.cost_center_id, i.invoice_date, i.due_date, i.currency,
          i.net_amount + i.vat_amount AS gross_amount, i.status
   FROM ledger.invoices i JOIN ledger.suppliers s ON s.supplier_id = i.supplier_id
   WHERE i.paid_on IS NULL"""


@cache
def shop() -> dict[str, list[Row]]:
    """The tables of ``dataproducts.py``, which are generated the same way every time."""
    data = dataproducts.build()
    tables = {name: rows for name, (_, rows) in data["postgres"]["dp_commerce"]["shop"].items()}
    return tables | data["iceberg"]["dp_supply"]


def finance(rng: random.Random) -> dict[str, tuple[str, list[Row]]]:
    parents = {a: p for a, p, _ in ACCOUNTS}

    def depth(account: str | None) -> int:
        return 0 if account is None else 1 + depth(parents[account])

    accounts = [{"account_id": a, "parent_id": p, "account_name": n, "level": depth(a), "is_leaf": a.isdigit()}
                for a, p, n in ACCOUNTS]
    centers = [{"cost_center_id": f"CC-{s['store_id']}", "cost_center_name": s["store_name"].removeprefix("Bergfeld "),
                "country": s["country"], "store_id": s["store_id"], "kind": "shop"} for s in shop()["stores"]]
    centers += [{"cost_center_id": c, "cost_center_name": n, "country": "AT", "store_id": None, "kind": "head office"}
                for c, n in HEAD_OFFICE]
    shops = [c["cost_center_id"] for c in centers if c["kind"] == "shop"]

    suppliers: list[Row] = []
    for account, names in NAMES.items():
        for name in names:
            country = rng.choice(["AT", "AT", "DE", "DE", "CH", "UK"])
            suppliers.append({
                "supplier_id": f"SU-{len(suppliers) + 201}", "supplier_name": f"{name} {FORMS[country]}", "country": country,
                "main_account_id": account, "iban": iban(rng, "DE" if country == "DE" else "AT"),
                "contact_email": f"rechnung@{name.split()[0].lower().replace('ü', 'ue')}.example.com",
                "payment_terms_days": rng.choice([14, 30, 30, 45, 60])})
    by_account: dict[str, list[Row]] = {}
    for s in suppliers:
        by_account.setdefault(s["main_account_id"], []).append(s)

    invoices: list[Row] = []
    for _ in range(4200):
        account = rng.choices(list(SPEND), [30, 8, 9, 9, 6, 9, 4, 11, 5, 4, 4, 2, 2])[0]
        usual, who = SPEND[account]
        supplier = rng.choice(by_account[account])
        center = rng.choice(shops) if who in ("all", "shops") else who
        issued = day(rng.randint(0, 540))
        due = issued + dt.timedelta(days=supplier["payment_terms_days"])
        net = round(usual * rng.lognormvariate(0, 0.45) * (1.25 if account == "6110" and issued.month in (1, 2, 11, 12) else 1), 2)
        paid = due + dt.timedelta(days=int(rng.gauss(-2, 7)))
        settled = paid < day(0) and rng.random() < 0.96
        invoices.append({
            "supplier_id": supplier["supplier_id"], "cost_center_id": center, "account_id": account, "invoice_date": issued,
            "due_date": due, "paid_on": max(paid, issued) if settled else None,
            "currency": {"CH": "CHF", "UK": "GBP"}.get(supplier["country"], "EUR"), "net_amount": net,
            "vat_amount": round(net * 0.2, 2), "status": "paid" if settled else rng.choices(["open", "disputed"], [92, 8])[0]})
    # Sent again a few days later, and paid again: what a self join finds.
    for old in rng.sample([i for i in invoices if i["paid_on"]], 26):
        shift = dt.timedelta(days=rng.randint(2, 9))
        invoices.append({**old, "invoice_date": old["invoice_date"] + shift, "paid_on": old["paid_on"] + shift})
    invoices.sort(key=lambda i: (i["invoice_date"], i["supplier_id"]))
    invoices = [{"invoice_id": f"IN-{70001 + n}", **i} for n, i in enumerate(invoices)]

    # Planned the way companies do it: last year's level plus a guess. Most cost centers land near their plan, some do not.
    year: dict[tuple[str, str], float] = {}
    for i in invoices:
        if i["invoice_date"].year == 2026:
            year[i["cost_center_id"], i["account_id"]] = year.get((i["cost_center_id"], i["account_id"]), 0) + i["net_amount"]
    guess = random.Random("budget 2026")
    budgets = []
    for center in centers:
        for account, (usual, who) in SPEND.items():
            if not (who == center["cost_center_id"] or (who in ("all", "shops") and center["kind"] == "shop")):
                continue
            share = year.get((center["cost_center_id"], account), usual * 6) / 11.3 * guess.uniform(0.86, 1.22)
            for month in range(1, 13):
                budgets.append({"cost_center_id": center["cost_center_id"], "account_id": account, "month": dt.date(2026, month, 1),
                                "budget_eur": round(share * rng.uniform(0.85, 1.2), -1)})

    entries: list[Row] = []
    for n in range(18000):
        account = rng.choice([a for a, _, _ in ACCOUNTS if a.isdigit()])
        booked = dt.datetime.combine(day(rng.randint(0, 364)), dt.time(min(max(int(rng.gauss(12, 2.6)), 6), 20), rng.randint(0, 59)))
        while booked.weekday() > 4:
            booked -= dt.timedelta(days=1)
        entries.append({"booked_at": booked, "account_id": account, "cost_center_id": rng.choice(centers)["cost_center_id"],
                        "amount_eur": round(math.exp(rng.gauss(5.8, 1.25)), 2), "posted_by": f"USR-{rng.randint(1, 12):02d}",
                        "document_type": rng.choice(["invoice", "invoice", "payroll", "accrual", "transfer"])})
    # One user books just under the limit of 10,000 that needs a second signature, at night.
    for _ in range(90):
        booked = dt.datetime.combine(day(rng.randint(10, 200)), dt.time(rng.randint(1, 4), rng.randint(0, 59)))
        entries.append({"booked_at": booked, "account_id": "6500", "cost_center_id": "CC-FIN",
                        "amount_eur": float(rng.choice([9900, 9950, 9800, 9990])), "posted_by": "USR-13", "document_type": "transfer"})
    entries.sort(key=lambda e: e["booked_at"])
    entries = [{"entry_id": 100001 + n, **e} for n, e in enumerate(entries)]

    rates = []
    level = {"GBP": 1.165, "CHF": 1.045}
    for week in range(80, -1, -1):
        for currency in level:
            level[currency] *= 1 + rng.gauss(0, 0.0035)
            rates.append({"valid_from": day(week * 7), "currency": currency, "eur_per_unit": round(level[currency], 5)})

    return {
        "accounts": ("account_id text PRIMARY KEY, parent_id text, account_name text, level integer, is_leaf boolean", accounts),
        "cost_centers": ("cost_center_id text PRIMARY KEY, cost_center_name text, country text, store_id text, kind text", centers),
        "suppliers": ("supplier_id text PRIMARY KEY, supplier_name text, country text, main_account_id text REFERENCES ledger.accounts, "
                      "iban text, contact_email text, payment_terms_days integer", suppliers),
        "invoices": ("invoice_id text PRIMARY KEY, supplier_id text REFERENCES ledger.suppliers, cost_center_id text REFERENCES "
                     "ledger.cost_centers, account_id text REFERENCES ledger.accounts, invoice_date date, due_date date, paid_on date, "
                     "currency text, net_amount numeric(12,2), vat_amount numeric(12,2), status text", invoices),
        "budgets": ("cost_center_id text REFERENCES ledger.cost_centers, account_id text REFERENCES ledger.accounts, month date, "
                    "budget_eur numeric(12,2), PRIMARY KEY (cost_center_id, account_id, month)", budgets),
        "journal_entries": ("entry_id integer PRIMARY KEY, booked_at timestamp, account_id text REFERENCES ledger.accounts, "
                            "cost_center_id text REFERENCES ledger.cost_centers, amount_eur numeric(12,2), posted_by text, "
                            "document_type text", entries),
        "exchange_rates": ("valid_from date, currency text, eur_per_unit numeric(10,5), PRIMARY KEY (valid_from, currency)", rates),
    }


def clicks(rng: random.Random) -> list[Row]:
    """About 110,000 events of 30,000 visits; phones convert worse than desktops."""
    customers, products = shop()["customers"], shop()["products"]
    events: list[Row] = []
    for n in range(30000):
        device = rng.choices(["mobile", "desktop", "tablet"], [62, 30, 8])[0]
        customer = rng.choice(customers)
        at = dt.datetime.combine(day(int(rng.triangular(0, 120, 12))), dt.time(rng.choices(range(24), [
            2, 1, 1, 1, 1, 2, 5, 9, 11, 12, 13, 14, 16, 14, 13, 13, 14, 17, 21, 26, 28, 24, 14, 6])[0], rng.randint(0, 59), rng.randint(0, 59)))
        base = {"session_id": f"S-{n + 1:06d}", "customer_id": customer["customer_id"] if rng.random() < 0.45 else None,
                "device": device, "country": customer["country"]}

        def event(kind: str, sku: str | None) -> None:
            nonlocal at
            at += dt.timedelta(seconds=int(rng.expovariate(1 / 55)) + 3)
            events.append({"event_id": len(events) + 1, **base, "event_type": kind, "sku": sku, "event_at": at})

        sku = None
        for _ in range(min(int(rng.expovariate(1 / 2.2)) + 1, 14)):
            sku = rng.choice(products)["sku"]
            event("view", sku)
        ease = {"mobile": 0.8, "desktop": 1.25, "tablet": 1.0}[device]
        if rng.random() < 0.24 * ease:
            event("add_to_cart", sku)
            if rng.random() < 0.55 * ease:
                event("checkout", None)
                if rng.random() < 0.68:
                    event("purchase", sku)
    return events


def hourly(events: list[Row]) -> list[Row]:
    """What the web team's own streaming job leaves in the lake."""
    counted: dict[tuple[dt.datetime, str], dict[str, Any]] = {}
    for e in events:
        key = (e["event_at"].replace(minute=0, second=0), e["device"])
        row = counted.setdefault(key, {"sessions": set(), "view": 0, "add_to_cart": 0, "checkout": 0, "purchase": 0})
        row["sessions"].add(e["session_id"])
        row[e["event_type"]] += 1
    return [{"hour": hour, "device": device, "sessions": len(r["sessions"]), "views": r["view"], "carts": r["add_to_cart"],
             "checkouts": r["checkout"], "purchases": r["purchase"]} for (hour, device), r in sorted(counted.items())]


def weather(rng: random.Random) -> dict[tuple[str, dt.date], tuple[float, float]]:
    found = {}
    for city, mean in CITY.items():
        for back in range(200):
            at = day(back)
            season = 9 * math.cos((at.timetuple().tm_yday - 200) / 365 * 2 * math.pi)
            wet = rng.random() < (0.5 if city in ("Manchester", "London", "Hamburg", "Salzburg") else 0.33)
            found[city, at] = (round(mean + season + rng.gauss(0, 2.8), 1), round(rng.expovariate(1 / 6), 1) if wet else 0.0)
    return found


def build() -> dict[str, Any]:
    rng = random.Random(1313)
    customers, products, orders, stores = (shop()[t] for t in ("customers", "products", "orders", "stores"))
    ledger = finance(rng)
    events = clicks(rng)

    scans: list[Row] = []
    for order in (o for o in orders if o["channel"] != "store" and o["status"] != "cancelled"):
        courier, at = rng.choice(COURIERS), order["ordered_at"] + dt.timedelta(hours=rng.randint(4, 30))
        slow = 1.8 if courier == "Nordic Freight" else 1.0
        for step in ("picked up", "sorted", "out for delivery", "delivered"):
            scans.append({"parcel_id": f"PX-{order['order_id'][3:]}", "order_id": order["order_id"], "courier": courier,
                          "step": step, "scanned_at": at.isoformat(sep=" ", timespec="minutes")})
            at += dt.timedelta(hours=rng.uniform(5, 26) * slow)

    reviews = []
    for n in range(2400):
        order, stars = rng.choice(orders), rng.choices([5, 4, 3, 2, 1], [40, 30, 14, 10, 6])[0]
        reviews.append({"review_id": n + 1, "sku": rng.choice(products)["sku"], "stars": stars, "text": rng.choice(REVIEWS[stars]),
                        "written_on": (order["ordered_at"].date() + dt.timedelta(days=rng.randint(5, 40))).isoformat(),
                        "tags": rng.sample(TAGS, rng.randint(1, 3)),
                        "reviewer": {"customer_id": order["customer_id"], "verified": rng.random() < 0.8}})

    # The register three teams typed into: one supplier, many spellings.
    register = []
    for s in ledger["suppliers"][1]:
        bare, form = s["supplier_name"].rsplit(" ", 1)
        forms = [s["supplier_name"], bare.upper() + f" {form.upper()}", f"{bare}, {form}.", bare, bare.replace("ü", "ue") + f" {form}",
                 f"  {bare}  {form}", bare[:-1] + f" {form}"]
        for team, spelled in zip(("purchasing", "finance", "shops", "legacy ERP"), rng.sample(forms, rng.randint(2, 4)), strict=False):
            register.append({"register_no": len(register) + 1, "entered_by": team, "supplier_name": spelled, "country": s["country"],
                             "iban": s["iban"] if rng.random() < 0.7 else "", "rating": rng.choice(["A", "B", "b", "C", "", "a"])})
    rng.shuffle(register)

    settlements = [{"month": dt.date(2026, m, 1), "partner": p, "orders": (n := rng.randint(40, 260)), "gross_eur": round(n * rng.uniform(70, 130), 2),
                    "commission_eur": round(n * rng.uniform(6, 12), 2), "settled": m < 11}
                   for m in range(1, 12) for p in ("Alpenverein", "Hüttenportal", "Trailmarkt", "Wanderkiosk")]

    warehouses = dataproducts.WAREHOUSES
    plan = [{"sku": p["sku"], "warehouse": w, "month": dt.date(2027, m, 1),
             "planned_units": int(rng.uniform(20, 140) * (2.4 if w == "Manchester DC" and p["category"] == "Footwear" else 1)),
             "plan_version": "2027-A"} for p in products for w in warehouses for m in (1, 2, 3)]
    lanes = [{"from_warehouse": a, "to_warehouse": b, "eur_per_unit": cost, "lead_days": days, "max_units_per_week": most} for a, b, cost, days, most in (
        ("Linz", "Passau", 0.35, 1, 4000), ("Passau", "Linz", 0.38, 1, 4000), ("Linz", "Manchester DC", 2.9, 5, 1500),
        ("Manchester DC", "Linz", 2.7, 5, 1500), ("Passau", "Manchester DC", 2.4, 4, 2200), ("Manchester DC", "Passau", 2.5, 4, 2200))]

    members = [c for c in customers if c["loyalty_member"]]
    points = [{"entry_id": n + 1, "customer_id": rng.choice(members)["customer_id"], "booked_on": day(rng.randint(0, 365)),
               "points": -rng.choice([200, 500, 1000]) if (spent := rng.random() < 0.14) else rng.randint(5, 420),
               "reason": "reward" if spent else rng.choice(["purchase", "purchase", "purchase", "review", "birthday"])} for n in range(14000)]
    tiers = [{"customer_id": c["customer_id"], "tier": rng.choices(["Valley", "Ridge", "Summit"], [60, 30, 10])[0],
              "member_since": day(rng.randint(30, 1500))} for c in members]
    moves = [{"month": dt.date(2026, m, 1), "from_tier": a, "to_tier": b, "members": rng.randint(1, 24)}
             for m in range(1, 12) for a, b in (("Valley", "Ridge"), ("Ridge", "Summit"), ("Ridge", "Valley"), ("Summit", "Ridge"))]

    sky = weather(rng)
    physical = [s for s in stores if s["store_id"] != "WEB"]
    meters = []
    for s in physical:
        for back in range(200):
            cold = max(0.0, 16 - sky[s["city"], day(back)][0])
            kwh = round(s["floor_space_m2"] * (0.11 + 0.014 * cold) * rng.uniform(0.92, 1.08), 1)
            meters.append({"store_id": s["store_id"], "day": day(back), "kwh": kwh, "cost_eur": round(kwh * 0.27, 2)})
    rents = [{"store_id": s["store_id"], "rent_month_eur": float(rng.randrange(52, 180) * 100), "lease_ends_on": day(-rng.randint(60, 2200)),
              "landlord": rng.choice(NAMES["6100"])} for s in physical]

    return {
        "postgres": {"dp_finance": {"ledger": ledger}},
        "after": {"dp_finance": [
            "DROP SCHEMA IF EXISTS reporting CASCADE", "CREATE SCHEMA reporting",
            OPEN_PAYABLES,
            "GRANT USAGE ON SCHEMA reporting TO classifyre_reader",
            "GRANT SELECT ON ALL TABLES IN SCHEMA reporting TO classifyre_reader"]},
        "iceberg": {"dp_planning": {"demand_plan": plan, "transport_lanes": lanes}},
        "delta": {"dp-lake": {"delta/clickstream": events, "delta/sessions_hourly": hourly(events)}},
        "parquet": {"dp-lake": {"parquet/partner_settlements.parquet": settlements}},
        "formats": {"dp-lake": {"avro/courier_scans.avro": scans, "json/product_reviews.jsonl": reviews,
                                "csv/supplier_register.csv": register}},
        "ducklake": {"dp_loyalty.loyalty": {"points_ledger": points, "member_tiers": tiers, "tier_movements": moves}},
        "azure": {"dp-facilities": {"energy_meters.csv": meters, "store_rents.parquet": rents}},
        "api": {"weather.json": [{"city": c, "day": d.isoformat(), "celsius": t, "rain_mm": r} for (c, d), (t, r) in sky.items()]},
        "dbt": {"project": "dbt/bergfeld_finance", "database": "dp_finance"},
    }


if __name__ == "__main__":  # what it makes, without writing anything
    for kind, groups in build().items():
        if kind in ("postgres", "iceberg", "delta", "parquet", "formats", "ducklake", "azure"):
            for place, tables in groups.items():
                inner = next(iter(tables.values())) if kind == "postgres" else tables
                for name, rows in inner.items():
                    print(kind, place, name, len(rows[1] if isinstance(rows, tuple) else rows))
