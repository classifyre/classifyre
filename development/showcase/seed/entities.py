"""3 · Multi-Entity Group Reporting: three acquired companies and what each one runs.

* Austria (AT): the group's ERP on SQL Server, plus a regional ledger that only
  has a JSON API (Graz branch);
* Germany (DE): a customer portal and invoices on PostgreSQL;
* United Kingdom (UK): an old CRM that was exported to Parquet at the takeover;
* the group: a loyalty programme in an Iceberg catalog.

Eighteen companies are customers of two entities. They have the same VAT id, the same
contact e-mail and slightly different names, as after any takeover.
"""

from __future__ import annotations

import random

from common import People, Row, ascii_name, day, email, iban, month, phone

KIND = ("Bau", "Metalltechnik", "Holzwerk", "Elektro", "Logistik", "Feinkost", "Gartenbau", "Möbel", "Sanitär")
UK_KIND = ("Builders", "Joinery", "Electrical", "Foods", "Nurseries", "Interiors", "Plumbing", "Haulage")
PLACE = ("Donautal", "Semmering", "Wachau", "Inntal", "Isarwinkel", "Chiemgau", "Allgäu", "Rheinau", "Hochkar",
         "Lechfeld", "Murtal", "Neckartal")
UK_PLACE = ("Fenwick", "Ashcombe", "Harrowdale", "Millbrook", "Stonebridge", "Wexcombe")
SKUS = [(f"SKU-{100 + n}", name, price, cost) for n, (name, price, cost) in enumerate([
    ("Workbench 180 cm", 420, 265), ("Tool trolley", 310, 190), ("Cordless drill set", 189, 118),
    ("Dust extractor", 540, 372), ("Safety boots S3", 96, 51), ("LED site light", 74, 39),
    ("Shelving bay", 158, 97), ("Pallet truck", 365, 248)])]


def build() -> dict:
    rng, people = random.Random(303), People(303)

    def company(country: str) -> Row:
        first, last = people.next(country)
        if country == "UK":
            name, legal = f"{rng.choice(UK_PLACE)} {rng.choice(UK_KIND)}", "Ltd"
        else:
            name, legal = f"{rng.choice(PLACE)} {rng.choice(KIND)}", "GmbH"
        # The shape of a VAT id; no company's starts with these zeros.
        vat = {"AT": f"ATU0000{rng.randint(1000, 9999)}", "DE": f"DE000{rng.randint(100000, 999999)}",
               "UK": f"GB000{rng.randint(100000, 999999)}"}[country]
        return {"name": name, "legal": legal, "vat": vat, "contact": f"{first} {last}",
                "email": email(first, last, f"{ascii_name(name).replace(' ', '-')}.example.com"),
                "phone": phone(rng, country), "iban": iban(rng, country)}

    def distinct(count: int, country: str, taken: set[str]) -> list[Row]:
        out: list[Row] = []
        for _ in range(5000):
            if len(out) == count:
                return out
            made = company(country)
            if made["name"] not in taken:
                taken.add(made["name"])
                out.append(made)
        raise RuntimeError("not enough company names")

    taken: set[str] = set()
    austria, germany, britain = distinct(60, "AT", taken), distinct(30, "DE", taken), distinct(34, "UK", taken)
    shared_de, shared_uk = austria[:12], germany[:6]

    erp_customers = [{
        "customer_no": f"AT-{1001 + n}", "company_name": f"{c['name']} {c['legal']}", "vat_id": c["vat"],
        "contact_name": c["contact"], "email": c["email"], "phone": c["phone"], "iban": c["iban"],
        "entity_code": "AT", "city": rng.choice(["Wien", "Linz", "Salzburg", "Innsbruck"]),
        "customer_since": day(rng.randint(200, 3000)),
    } for n, c in enumerate(austria)]
    erp_orders = []
    for n in range(520):
        sku, _, price, cost = rng.choice(SKUS)
        quantity = rng.randint(1, 24)
        erp_orders.append({
            "order_no": f"ERP-{20001 + n}", "customer_no": rng.choice(erp_customers)["customer_no"],
            "entity_code": "AT", "order_date": day(rng.randint(0, 330)), "sku": sku, "quantity": quantity,
            "net_amount_eur": round(price * quantity * rng.uniform(0.9, 1), 2), "cost_eur": float(cost * quantity),
        })
    cost_centers = [{"cost_center": cc, "name": name, "entity_code": "AT", "budget_eur": float(budget)}
                    for cc, name, budget in (("1000", "Sales Austria", 420000), ("1100", "Warehouse Wien", 310000),
                                             ("1200", "Customer service", 180000), ("1300", "IT", 260000))]

    accounts, invoices = [], []
    for n, c in enumerate([*germany, *shared_de]):
        # The same company, typed in by somebody else.
        name = f"{c['name']} {c['legal']}" if n < 30 else rng.choice(
            [f"{c['name'].upper()} {c['legal']}", f"Fa. {c['name']}", f"{c['name']} Ges.m.b.H."])
        accounts.append({
            "account_id": f"DE-{5001 + n}", "account_name": name, "vat_id": c["vat"], "contact_person": c["contact"],
            "contact_email": c["email"], "contact_phone": c["phone"], "entity_code": "DE",
            "city": rng.choice(["München", "Stuttgart", "Nürnberg", "Augsburg"]), "active": rng.random() < 0.92,
        })
    for n in range(380):
        account = rng.choice(accounts)
        net = round(rng.uniform(150, 6200), 2)
        invoices.append({
            "invoice_no": f"RE-{2026000 + n}", "account_id": account["account_id"], "entity_code": "DE",
            "invoice_date": day(rng.randint(0, 330)), "net_amount_eur": net,
            "cost_eur": round(net * rng.uniform(0.55, 0.72), 2), "paid": rng.random() < 0.86,
            "payer_iban": iban(rng, "DE"),
        })

    legacy, contracts = [], []
    for n, c in enumerate([*britain, *shared_uk]):
        legacy.append({
            "legacy_id": f"UK-{300 + n}", "account_name": f"{c['name']} {c['legal']}" if n < 34 else c["name"],
            "vat_id": c["vat"], "main_contact": c["contact"], "email": c["email"], "telephone": c["phone"],
            "entity_code": "UK", "town": rng.choice(["Bristol", "Leeds", "Norwich", "Exeter"]),
        })
        for k in range(rng.randint(1, 4)):
            value = rng.randrange(40, 900) * 100
            contracts.append({
                "contract_no": f"LC-{300 + n}-{k + 1}", "legacy_id": f"UK-{300 + n}", "entity_code": "UK",
                "signed_on": day(rng.randint(10, 330)), "net_value_gbp": float(value),
                "net_amount_eur": round(value * 1.15, 2), "cost_eur": round(value * 1.15 * rng.uniform(0.6, 0.78), 2),
            })

    members, redemptions = [], []
    owners = [*[(r["customer_no"], r["contact_name"], r["email"], "AT") for r in erp_customers[:40]],
              *[(r["account_id"], r["contact_person"], r["contact_email"], "DE") for r in accounts[:26]],
              *[(r["legacy_id"], r["main_contact"], r["email"], "UK") for r in legacy[:24]]]
    for n, (ref, name, address, entity) in enumerate(owners):
        members.append({"member_no": f"GL-{9001 + n}", "customer_ref": ref, "member_name": name, "email": address,
                        "entity_code": entity, "tier": rng.choice(["Base", "Silver", "Gold"]),
                        "joined_on": day(rng.randint(30, 900))})
        for _ in range(rng.randint(0, 3)):
            redemptions.append({"redemption_id": f"RD-{len(redemptions) + 1:05d}", "member_no": f"GL-{9001 + n}",
                                "earned_in": entity, "redeemed_in": rng.choice(["AT", "DE", "UK"]),
                                "value_eur": round(rng.uniform(5, 120), 2), "redeemed_on": day(rng.randint(0, 200))})

    ledger = [{
        "doc": f"G{26000 + n}", "account": (c := rng.choice(erp_customers[40:]))["customer_no"],
        "contact": c["contact_name"], "entity": "AT", "branch": "Graz", "posted": str(day(rng.randint(0, 330))),
        "net": round(rng.uniform(90, 3800), 2), "cost": 0.0, "text": rng.choice(
            ["Counter sale", "Repair", "Spare parts", "Rental"]),
    } for n in range(160)]
    for row in ledger:
        row["cost"] = round(row["net"] * rng.uniform(0.5, 0.7), 2)

    return {
        "mssql": {"erp": {
            "erp_customers": ("customer_no varchar(12) PRIMARY KEY, company_name nvarchar(120), vat_id varchar(20), "
                              "contact_name nvarchar(80), email varchar(120), phone varchar(30), iban varchar(34), "
                              "entity_code char(2), city nvarchar(40), customer_since date", erp_customers),
            "erp_orders": ("order_no varchar(12) PRIMARY KEY, customer_no varchar(12) REFERENCES dbo.erp_customers, "
                           "entity_code char(2), order_date date, sku varchar(10), quantity int, "
                           "net_amount_eur decimal(12,2), cost_eur decimal(12,2)", erp_orders),
            "gl_cost_centers": ("cost_center varchar(6) PRIMARY KEY, name nvarchar(60), entity_code char(2), "
                                "budget_eur decimal(12,2)", cost_centers),
        }},
        "postgres": {"germany_portal": {"portal": {
            "portal_accounts": ("account_id text PRIMARY KEY, account_name text, vat_id text, contact_person text, "
                                "contact_email text, contact_phone text, entity_code text, city text, active boolean",
                                accounts),
            "subsidiary_invoices": ("invoice_no text PRIMARY KEY, account_id text REFERENCES portal.portal_accounts, "
                                    "entity_code text, invoice_date date, net_amount_eur numeric(12,2), "
                                    "cost_eur numeric(12,2), paid boolean, payer_iban text", invoices),
        }}},
        "parquet": {"uk-legacy-crm": {"legacy_accounts.parquet": legacy, "legacy_contracts.parquet": contracts}},
        "iceberg": {"group_loyalty": {"group_members": members, "cross_brand_redemptions": redemptions}},
        "api": {"ledger.json": {"branch": "Graz", "currency": "EUR", "months": [str(month(n)) for n in range(11, -1, -1)],
                                "entries": ledger}},
    }
