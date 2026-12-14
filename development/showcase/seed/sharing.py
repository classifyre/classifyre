"""4 · Zero-Copy Partner Data Sharing: shipments in Delta, claims in Iceberg,
members in PostgreSQL, and one logistics partner that may see its own parcels.

NordicFreight carries about a third of the parcels. Its deliveries are later than
the other carriers', which is why it asked for a delivery-delay column.
"""

from __future__ import annotations

import datetime as dt
import random

from common import TODAY, People, Row, day, email, phone

CARRIERS = ("NordicFreight", "AlpenParcel", "CityRunner")
STREETS = ("Lindengasse", "Bahnhofstraße", "Mühlweg", "Kirchplatz", "Am Anger", "Seestraße")
TOWNS = {"AT": [("1070", "Wien"), ("8010", "Graz"), ("4020", "Linz")],
         "DE": [("80331", "München"), ("70173", "Stuttgart"), ("90402", "Nürnberg")],
         "SE": [("111 20", "Stockholm"), ("411 03", "Göteborg")]}
REASONS = {"Late delivery": "Promised for {promised:%d %B}, not here yet. Please call me on {phone}.",
           "Damaged parcel": "The box was crushed and two items are broken. I sent photos from {email}.",
           "Missing item": "One of three items was not in the parcel. Order {order}.",
           "Wrong address": "The driver left it at the old address. I moved to {street} in October."}


def build() -> dict:
    rng, people = random.Random(404), People(404)
    members, tiers = [], []
    for n in range(140):
        first, last = people.next("AT")
        country = rng.choice(["AT", "AT", "DE", "DE", "SE"])
        members.append({"member_id": f"M-{4001 + n}", "full_name": f"{first} {last}", "email": email(first, last),
                        "phone": phone(rng), "country": country, "joined_on": day(rng.randint(40, 1400))})
        tiers.append({"member_id": f"M-{4001 + n}", "tier": rng.choice(["Base", "Base", "Silver", "Gold"]),
                      "points": rng.randint(0, 9000), "valid_until": dt.date(2027, 6, 30)})

    orders: list[Row] = []
    shipments: list[Row] = []
    returns: list[Row] = []
    claims: list[Row] = []
    damaged: list[Row] = []
    for n in range(420):
        member = rng.choice(members)
        ordered = day(rng.randint(3, 120))
        amount = round(rng.uniform(25, 480), 2)
        orders.append({"order_id": f"FO-{30001 + n}", "member_id": member["member_id"], "ordered_on": ordered,
                       "net_amount": amount, "warehouse": rng.choice(["Linz", "Passau"]), "lines": rng.randint(1, 6)})
        carrier = rng.choice(CARRIERS)
        shipped = ordered + dt.timedelta(days=rng.randint(0, 2))
        promised = shipped + dt.timedelta(days=3)
        delay = rng.choice([0, 0, 1, 2, 4, 6]) if carrier == "NordicFreight" else rng.choice([0, 0, 0, 0, 1])
        delivered = promised + dt.timedelta(days=delay)
        postcode, town = rng.choice(TOWNS[member["country"]])
        street = f"{rng.choice(STREETS)} {rng.randint(1, 90)}"
        shipment = f"SH-{60001 + n}"
        shipments.append({
            "shipment_id": shipment, "order_id": f"FO-{30001 + n}", "carrier": carrier, "shipped_on": shipped,
            "promised_on": promised, "delivered_on": delivered if delivered <= TODAY else None,
            "status": "delivered" if delivered <= TODAY else "in transit", "country": member["country"],
            "postcode": postcode, "recipient_name": member["full_name"],
            "recipient_address": f"{street}, {postcode} {town}", "recipient_phone": member["phone"],
            "recipient_email": member["email"], "weight_kg": round(rng.uniform(0.3, 18), 1),
        })
        if rng.random() < (0.45 if delay >= 2 else 0.08):
            reason = "Late delivery" if delay >= 2 and rng.random() < 0.7 else rng.choice(list(REASONS))
            claim = f"CL-{800 + len(claims)}"
            claims.append({
                "claim_id": claim, "shipment_id": shipment, "opened_on": promised + dt.timedelta(days=2),
                "reason": reason, "amount_claimed": round(amount * rng.uniform(0.1, 1), 2),
                "status": rng.choice(["open", "open", "paid", "refused"]),
                "message": REASONS[reason].format(promised=promised, phone=member["phone"], email=member["email"],
                                                  order=f"FO-{30001 + n}", street=street),
            })
            if reason == "Damaged parcel":
                damaged.append({"claim_id": claim, "shipment_id": shipment, "carrier": carrier,
                                "damage": rng.choice(["crushed", "wet", "torn"]), "photos": rng.randint(1, 5)})
        if rng.random() < 0.09:
            returns.append({"return_id": f"RT-{len(returns) + 1:04d}", "order_id": f"FO-{30001 + n}",
                            "returned_on": promised + dt.timedelta(days=9), "refund": round(amount * 0.9, 2),
                            "reason": rng.choice(["too small", "not as described", "arrived late"])})
    return {
        "delta": {"sales-lakehouse": {"shipments": shipments, "fulfillment_orders": orders, "returns": returns}},
        "iceberg": {"support_claims": {"delivery_claims": claims, "damaged_parcels": damaged}},
        "postgres": {"loyalty": {"loyalty": {
            "members": ("member_id text PRIMARY KEY, full_name text, email text, phone text, country text, "
                        "joined_on date", members),
            "tier_status": ("member_id text PRIMARY KEY REFERENCES loyalty.members, tier text, points integer, "
                            "valid_until date", tiers),
        }}},
    }
