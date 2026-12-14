"""8 · Supplier Insolvency & NIS2 Risk: open orders and advance payments, a
company register read over an API, and the signed contracts.

The register has the shape of the Austrian Firmenbuch (company number, filings,
officers), but its companies are not in the real one: their numbers start with
999. A public page must not call a real company a risk.

Five suppliers are in trouble. Two of them received an advance payment, and one
also sent a letter with a new bank account.
"""

from __future__ import annotations

import datetime as dt
import random

import documents
from common import People, Row, day, email, iban, iban_spaced, phone

NAMES = ("Traunfels Antriebstechnik", "Rotmoos Steuerungsbau", "Kaltwasser Hydraulik", "Steinach Gusswerk",
         "Weidling Netzwerktechnik", "Almboden Rechenzentrum", "Perlbach Verpackung", "Hohenau Spedition",
         "Dornfeld Elektronik", "Lichtental Software", "Moosgrund Metallbau", "Auwald Lagertechnik",
         "Finkenberg Kunststoff", "Brunnfeld Messtechnik", "Silberau Werkzeugbau", "Tannberg Energieservice",
         "Grünau Kabelwerk", "Feldkamm IT-Betrieb", "Sonnleiten Druckguss", "Rabenstein Wartung",
         "Wiesmath Pumpen", "Oberthal Fernwartung", "Kreuzjoch Transport", "Lindach Oberflächen")
CRITICAL = {"Weidling Netzwerktechnik": "essential", "Almboden Rechenzentrum": "essential",
            "Feldkamm IT-Betrieb": "essential", "Oberthal Fernwartung": "essential",
            "Lichtental Software": "important", "Rotmoos Steuerungsbau": "important",
            "Tannberg Energieservice": "important", "Hohenau Spedition": "important"}
#: Supplier → what its filings show.
TROUBLE = {
    "Kaltwasser Hydraulik": "insolvency", "Dornfeld Elektronik": "late_accounts", "Hohenau Spedition": "negative_equity",
    "Feldkamm IT-Betrieb": "directors", "Finkenberg Kunststoff": "late_accounts",
}
ADVANCES = {"Kaltwasser Hydraulik": 118000, "Feldkamm IT-Betrieb": 64000, "Moosgrund Metallbau": 22000}
NO_ADDENDUM = ("Feldkamm IT-Betrieb", "Oberthal Fernwartung", "Hohenau Spedition")
NEW_IBAN = "Kaltwasser Hydraulik"
CITIES = ("Linz", "Wels", "Steyr", "Graz", "Leoben", "St. Pölten", "Salzburg", "Villach")


def build() -> dict:
    rng, people = random.Random(808), People(808)
    suppliers: list[Row] = []
    orders: list[Row] = []
    advances: list[Row] = []
    companies: list[Row] = []
    filings: list[Row] = []
    officers: list[Row] = []
    contracts: dict[str, bytes] = {}

    def officer(number: str, since: dt.date, until: dt.date | None = None) -> None:
        first, last = people.next("AT")
        officers.append({"fnr": number, "name": f"{first} {last}", "role": "Geschäftsführung",
                         "since": str(since), "until": str(until) if until else None})

    def filed(number: str, on: dt.date, kind: str, text: str) -> None:
        filings.append({"fnr": number, "filed_on": str(on), "kind": kind, "text": text})

    for n, name in enumerate(NAMES):
        number, trouble = f"999{201 + n * 3}{'abdfghikm'[n % 9]}", TROUBLE.get(name)
        first, last = people.next("AT")
        account = iban(rng, "AT")
        level = CRITICAL.get(name, "normal")
        suppliers.append({
            "supplier_id": f"S-{101 + n}", "supplier_name": f"{name} GmbH", "firmenbuchnummer": number,
            "uid_nummer": f"ATU0000{4100 + n}", "contact_name": f"{first} {last}", "contact_email": email(first, last),
            "contact_phone": phone(rng), "iban": account, "nis2_criticality": level,
            "approval_code": f"IBF-{rng.randint(1000, 9999)}-{rng.choice('ABCDEFGH')}{rng.randint(10, 99)}",
        })
        for _ in range(rng.randint(2, 6) + (3 if trouble else 0)):
            orders.append({"po_number": f"PO-{88001 + len(orders)}", "supplier_id": f"S-{101 + n}",
                           "ordered_on": day(rng.randint(3, 120)), "due_on": day(-rng.randint(5, 90)),
                           "open_amount_eur": round(rng.uniform(2500, 24000 if trouble else 15000), 2),
                           "material": rng.choice(["spare parts", "raw material", "service", "equipment"])})
        if name in ADVANCES:
            advances.append({"payment_id": f"AZ-{501 + len(advances)}", "supplier_id": f"S-{101 + n}",
                             "paid_on": day(rng.randint(6, 25)), "amount_eur": float(ADVANCES[name]),
                             "delivered": False, "approved_by": "Procurement"})

        founded = dt.date(rng.randint(1988, 2018), rng.randint(1, 12), rng.randint(1, 28))
        equity = rng.randrange(200, 4200) * 1000
        companies.append({"fnr": number, "name": f"{name} GmbH", "legal_form": "Gesellschaft mit beschränkter Haftung",
                          "seat": rng.choice(CITIES), "founded": str(founded),
                          "status": "insolvency proceedings" if trouble == "insolvency" else "active",
                          "equity_eur": -340000 if trouble in ("negative_equity", "insolvency") else equity,
                          "accounts_year": 2023 if trouble in ("late_accounts", "insolvency") else 2025})
        officer(number, founded if trouble != "directors" else dt.date(2026, 11, 3))
        for year in (2023, 2024, 2025):
            if trouble in ("late_accounts", "insolvency") and year > 2023:
                continue
            filed(number, dt.date(year + 1, 9, rng.randint(1, 28)), "annual accounts",
                  f"Jahresabschluss {year} eingereicht."
                  + (" Negatives Eigenkapital." if trouble == "negative_equity" and year == 2025 else ""))
        if trouble == "insolvency":
            filed(number, dt.date(2026, 12, 2), "insolvency",
                  "Eröffnung eines Sanierungsverfahrens ohne Eigenverwaltung. Forderungen bis 20. Jänner 2027 anmelden.")
        if trouble == "directors":
            for on, until in ((dt.date(2025, 2, 1), dt.date(2026, 4, 9)), (dt.date(2026, 4, 9), dt.date(2026, 8, 21)),
                              (dt.date(2026, 8, 21), dt.date(2026, 11, 3))):
                officer(number, on, until)
                filed(number, until, "officer change", "Geschäftsführung abberufen, neue Geschäftsführung bestellt.")
        if trouble in ("late_accounts", "insolvency"):
            filed(number, dt.date(2026, 10, 14), "penalty",
                  "Zwangsstrafe wegen nicht eingereichtem Jahresabschluss 2024.")

        slug = name.lower().replace(" ", "-").replace("ü", "ue").replace("ä", "ae")
        signed = day(rng.randint(150, 900))
        text = [f"Between the customer and {name} GmbH, company number FN {number}, signed on {signed:%d %B %Y}.",
                "1. Deliveries", "The supplier delivers on written orders. Delivery dates are binding."
                + (f" Supplier class under NIS2: {level}." if level != "normal" else ""),
                "2. Payment", f"Invoices are paid within 30 days to {iban_spaced(account)}.",
                "3. Change of bank account", "A new bank account is valid only after a call back to a known number and the "
                "approval code of the supplier master."]
        if level != "normal" and name not in NO_ADDENDUM:
            text += ["4. Security addendum (NIS2)", "The supplier reports security incidents within 24 hours, keeps "
                     "multi-factor sign-in for remote access and allows one audit a year."]
        text += ["5. Contact", f"{first} {last}, {email(first, last)}"]
        contracts[f"master-agreements/{slug}.pdf"] = documents.pdf(f"Master supply agreement {name} GmbH", text)

    troubled = next(s for s in suppliers if s["supplier_name"].startswith(NEW_IBAN))
    contracts["letters/2026-12-04-neue-bankverbindung.pdf"] = documents.pdf("Change of bank details", [
        f"{troubled['supplier_name']}, company number FN {troubled['firmenbuchnummer']}", "4 December 2026",
        "Dear Sir or Madam, our bank details have changed with immediate effect. Please pay all open and future invoices "
        f"to the new account {iban_spaced(iban(rng, 'DE'))}.",
        "Because of the holidays we cannot be reached by phone. Please confirm by e-mail to "
        "accounting@kaltwasser-hydraulik.example.com."])
    return {
        "postgres": {"erp_payables": {"ap": {
            "suppliers": ("supplier_id text PRIMARY KEY, supplier_name text, firmenbuchnummer text UNIQUE, "
                          "uid_nummer text, contact_name text, contact_email text, contact_phone text, iban text, "
                          "nis2_criticality text, approval_code text", suppliers),
            "open_purchase_orders": ("po_number text PRIMARY KEY, supplier_id text REFERENCES ap.suppliers, "
                                     "ordered_on date, due_on date, open_amount_eur numeric(12,2), material text", orders),
            "advance_payments": ("payment_id text PRIMARY KEY, supplier_id text REFERENCES ap.suppliers, paid_on date, "
                                 "amount_eur numeric(12,2), delivered boolean, approved_by text", advances),
        }}},
        "files": {"supplier-contracts": contracts},
        "api": {"register.json": {"companies": companies, "filings": sorted(filings, key=lambda f: f["filed_on"]),
                                  "officers": officers}},
    }
