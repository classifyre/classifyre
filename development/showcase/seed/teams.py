"""10 · MCP for every team: customers and orders in Delta, service contracts in
PostgreSQL. The French sales team may see French orders, and nobody's bank details.
"""

from __future__ import annotations

import datetime as dt
import random

from common import TODAY, People, Row, day, email, iban, phone

COUNTRIES = ["DE"] * 110 + ["FR"] * 80 + ["AT"] * 50
COMPANY = {"DE": (("Nordfels", "Haldenbruck", "Weserthal", "Kesselrode", "Brachwitz"), ("Werkzeugbau", "Montage", "Anlagen"), "GmbH"),
           "AT": (("Steinkogl", "Auental", "Grimmbach", "Hochlauf"), ("Metallbau", "Feinmechanik", "Technik"), "GmbH"),
           "FR": (("Valmorin", "Brévanne", "Clairfond", "Roquesauve", "Montberon"), ("Usinage", "Outillage", "Montage"), "SAS")}
FIRST_FR = "Antoine Chloé Julien Manon Nicolas Claire Matthieu Hugo Élodie Bastien".split()
LAST_FR = "Valcourt Brémontier Delorge Fauvel Marsan Rivoire Sauvageot Tessandier Ozanne Laverdure".split()
PRODUCTS = {"Torque wrenches": 640, "Laser levels": 890, "Measuring probes": 1450, "Battery packs": 320, "Safety kits": 210}
FEES = {"Platinum": 12000, "Gold": 5400, "Standard": 1800}


def iban_fr(rng: random.Random) -> str:
    """The right check sum, but bank 00000 and key 00, which no French account has."""
    body = f"00000{rng.randint(0, 99999):05d}{rng.randint(0, 99999999999):011d}00"
    digits = "".join(str(int(c, 36)) for c in body + "FR00")
    return f"FR{98 - int(digits) % 97:02d}{body}"


def build() -> dict:
    rng, people = random.Random(1010), People(1010)
    countries = COUNTRIES[:]
    rng.shuffle(countries)
    french = [(f, l) for f in FIRST_FR for l in LAST_FR]
    rng.shuffle(french)
    names = {c: [f"{a} {b} {c_}" for a in first for b in second for c_ in (legal,)] for c, (first, second, legal) in COMPANY.items()}
    customers: list[Row] = []
    contracts: list[Row] = []
    count = {"DE": 0, "FR": 0, "AT": 0}
    for n, country in enumerate(countries):
        first, last = french.pop() if country == "FR" else people.next("AT")
        pool = names[country]
        place, again = count[country] % len(pool), count[country] // len(pool)
        count[country] += 1
        company = pool[place] + (f" · site {again + 1}" if again else "")
        segment = rng.choices(["Enterprise", "Mid-market", "Small business"], [25, 45, 30])[0]
        tier = {"Enterprise": "Platinum", "Mid-market": "Gold", "Small business": "Standard"}[segment]
        customers.append({
            "customer_id": f"C-{1001 + n}", "company_name": company, "contact_name": f"{first} {last}",
            "email": email(first, last),
            # 06 39 98 is the range France keeps for films.
            "phone": f"+33 6 39 98 {rng.randint(10, 99)} {rng.randint(10, 99)}" if country == "FR" else phone(rng),
            "iban": iban_fr(rng) if country == "FR" else iban(rng, country), "country": country, "segment": segment})
        contracts.append({"customer_id": f"C-{1001 + n}", "contract_tier": tier, "annual_fee_eur": FEES[tier],
                          "renews_on": TODAY + dt.timedelta(days=rng.randint(10, 360)), "satisfaction": rng.randint(5, 10),
                          "country": country})
    orders: list[Row] = []
    for n in range(2400):
        customer = rng.choice(customers)
        product, price = rng.choice(list(PRODUCTS.items()))
        pieces = rng.randint(1, 6) * {"Enterprise": 4, "Mid-market": 2, "Small business": 1}[customer["segment"]]
        orders.append({"order_id": f"O-{20001 + n}", "customer_id": customer["customer_id"], "ordered_on": day(rng.randint(0, 344)),
                       "product": product, "pieces": pieces, "net_eur": round(price * pieces * rng.uniform(0.9, 1.05), 2),
                       "country": customer["country"], "status": rng.choices(["delivered", "invoiced", "open"], [72, 22, 6])[0]})
    return {
        "delta": {"commerce-lakehouse": {"customers": customers, "orders": orders}},
        "postgres": {"service_crm": {"crm": {"service_contracts": (
            "customer_id text PRIMARY KEY, contract_tier text, annual_fee_eur numeric(10,2), renews_on date, "
            "satisfaction integer, country text", contracts)}}},
    }
