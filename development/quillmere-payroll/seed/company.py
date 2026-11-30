"""Quillmere Payroll's customers, the same in every system, every run.

Quillmere sells payroll software to US and UK employers. Salesforce holds the
relationship and the support cases, PostgreSQL how much each customer uses the
product, and Iceberg what each one has been invoiced. ``Customer_Ref__c`` /
``customer_ref`` joins them.

Nothing here can belong to anyone: e-mails are under example.com; phone numbers
are the ranges set aside for fiction (555-01xx, 020 7946 0xxx); SSNs start with
9 and have a group below 50, which neither SSNs nor ITINs use; routing numbers
start with 99, which no bank has; the key was made up.
"""

from __future__ import annotations

import datetime as dt
import random
from collections import Counter
from typing import Any

TODAY = dt.date(2026, 11, 30)
PREFIX = "QMP-"  # every Salesforce record's Classifyre_Demo_Id__c starts with it
REGIONS = ("West", "Central", "East", "UK")
#: The customer the demo follows through all three systems.
FOLLOWED = "QM-1001"

FIRST = ("Jordan Priya Mateo Hannah Dev Lucia Owen Amara Felix Nadia Grant Imogen Tariq Elise Cole "
         "Marisol Theo Keiko Ruben Sadie").split()
LAST = ("Ellery Nandakumar Quiroga Whitlock Barlow Santangelo Pryce Okonjo Lindgren Haddad Mercer "
        "Fairbairn Rahmani Duchamp Ansley Villanueva Pemberton Morita Castellan Thackeray").split()
NAME_A = ("Alder Bramble Cinder Dovetail Ember Foxglove Granite Hollow Juniper Kettle Lantern Marlow "
          "Nettle Orchard Pebble").split()
NAME_B = (("Point Clinics", "Healthcare"), ("Vale Foods", "Food & Beverage"),
          ("Ridge Builders", "Construction"), ("Lane Schools", "Education"))
#: Leads share no surname with contacts, and no two share a name or company:
#: the org's duplicate rules refuse look-alikes, and they stay switched on.
LEAD_LAST = ("Abernathy Bosworth Cavendish Delacroix Eastwood Featherstone Goldwater Hathaway Inverness "
             "Jankowski Kirkbride Lockridge Montoya Norwood Oduya Prendergast Quesada Rosenthal "
             "Stavros Underhill").split()
LEAD_COMPANY = ("Dental", "Logistics", "Hotels", "Studios", "Nurseries", "Printworks")
COMPETITORS = ("Brindlecore", "Zelmora")

Row = dict[str, Any]


def month(offset: int) -> dt.date:
    """The first day of the month ``offset`` months before TODAY's."""
    index = TODAY.year * 12 + TODAY.month - 1 - offset
    return dt.date(index // 12, index % 12 + 1, 1)


def everything() -> dict[str, dict[str, list[Row]]]:
    rng = random.Random(20261130)
    code = lambda: "BCA-" + "-".join(  # noqa: E731
        "".join(rng.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(4)) for _ in range(2))
    ssn = lambda: f"9{rng.randint(10, 99)}-{rng.randint(10, 49)}-{rng.randint(1000, 9999)}"  # noqa: E731
    account_no = lambda: "".join(str(rng.randint(0, 9)) for _ in range(11))  # noqa: E731
    routing = lambda: f"99{rng.randint(1000000, 9999999)}"  # noqa: E731

    accounts: list[Row] = []
    contacts: list[Row] = []
    leads: list[Row] = []
    opportunities: list[Row] = []
    cases: list[Row] = []
    customers: list[Row] = []
    usage: list[Row] = []
    invoices: list[Row] = []

    def phone(region: str) -> str:
        if region == "UK":
            return f"+44 20 7946 0{rng.randint(100, 999)}"
        area = {"West": "415", "Central": "312", "East": "617"}[region]
        return f"({area}) 555-01{rng.randint(0, 99):02d}"

    def person() -> tuple[str, str]:
        return rng.choice(FIRST), rng.choice(LAST)

    names = [(f"{a} {b}", industry) for b, industry in NAME_B for a in NAME_A]
    case_no = 0
    for n, (name, industry) in enumerate(names):
        ref = f"QM-{1001 + n}"
        region = REGIONS[n % 4]
        domain = f"{name.lower().replace(' ', '')}.example.com"
        # Three separate signs of a renewal at risk. Every fifth customer shows
        # all three (and renews soon); many others show one or two, so none of
        # the systems can answer the question alone.
        at_risk = n % 5 == 0
        usage_drops = at_risk or n % 7 == 1
        overdue = at_risk or n % 6 == 2
        many_cases = at_risk or n % 8 == 3
        renews_in = 20 + n if at_risk else rng.choice([30, 55, 80, 150, 210, 280])
        bank_code = code()

        # ── Salesforce ──
        first, last = person()
        billing_email = f"{first}.{last}@{domain}".lower()
        key = f"{PREFIX}ACC-{n:03d}"
        accounts.append({
            "Classifyre_Demo_Id__c": key, "Name": name, "Type": "Customer", "Industry": industry,
            "Phone": phone(region), "Website": f"https://{domain}",
            "NumberOfEmployees": rng.randint(40, 900),
            "BillingCountry": "United Kingdom" if region == "UK" else "United States",
            "Customer_Ref__c": ref, "Region__c": region,
            "Bank_Change_Code__c": bank_code, "Billing_Email__c": billing_email,
        })
        people = [(first, last, billing_email)]
        while len(people) < 2:
            f, l = person()
            if (f, l) != (first, last):
                people.append((f, l, f"{f}.{l}@{domain}".lower()))
        for k, (f, l, mail) in enumerate(people):
            number = phone(region)
            contacts.append({
                "Classifyre_Demo_Id__c": f"{PREFIX}CON-{n:03d}-{k}", "Account": key,
                "FirstName": f, "LastName": l, "Email": mail, "Phone": number,
                # As in many CRMs, some people's two numbers are the same.
                "MobilePhone": number if n % 3 == 0 else phone(region),
                "Title": ("Payroll Manager", "Finance Director")[k],
                "Customer_Ref__c": ref, "Region__c": region,
            })
        arr = rng.randrange(12, 140) * 1000
        rival = rng.choice(COMPETITORS)
        floor = rng.choice([8, 10, 12, 15, 18])
        opportunities.append({
            "Classifyre_Demo_Id__c": f"{PREFIX}REN-{n:03d}", "Account": key,
            "Name": f"{name} renewal", "Type": "Existing Business",
            "StageName": "Negotiate" if at_risk else rng.choice(["Qualify", "Propose", "Negotiate"]),
            "CloseDate": (TODAY + dt.timedelta(days=renews_in)).isoformat(), "Amount": arr,
            "NextStep": f"Reply to the {rival} quote" if at_risk else "Book the renewal review",
            "Description": (f"{first} has a written offer from {rival}. We offered {floor - 3}% off a "
                            f"two-year term; they asked for {floor + 5}%." if at_risk
                            else "Happy with the product. No competitor mentioned."),
            "Discount_Floor__c": floor, "Customer_Ref__c": ref, "Region__c": region,
        })
        if n % 2 == 0:
            opportunities.append({
                "Classifyre_Demo_Id__c": f"{PREFIX}NEW-{n:03d}", "Account": key,
                "Name": f"{name} time tracking", "Type": "New Business",
                "StageName": rng.choice(["Qualify", "Meet & Present", "Closed Won", "Closed Lost"]),
                "CloseDate": (TODAY + dt.timedelta(days=rng.randint(-120, 90))).isoformat(),
                "Amount": rng.randrange(4, 30) * 1000, "NextStep": "Product demo",
                "Description": "Interested in the time tracking add-on.",
                "Discount_Floor__c": floor, "Customer_Ref__c": ref, "Region__c": region,
            })

        bodies: list[tuple[str, str, Row]] = []
        if n % 3 == 0:
            bodies.append(("Wrong SSN on a W-2" if region != "UK" else "Wrong details on a year-end form",
                           f"One employee's record is wrong. Their SSN is {ssn()}. Please correct it "
                           f"before we file. Call me on {phone(region)}.", {}))
        if n % 4 == 0:
            number, route = account_no(), routing()
            bodies.append(("Change the account our payroll is paid from",
                           f"Please move payroll to account {number}, routing {route}. "
                           f"Our bank-change code is {bank_code}.",
                           {"Account_Number__c": number, "Routing_Number__c": route}))
        if n in (5, 22):
            bodies.append(("Export job stopped working",
                           "The nightly export fails. Our script signs in with "
                           + "AKIA" + ("Q7M3ZP4X8RT2VN6K" if n == 5 else "H2W9KC5T7YB3LD4S")
                           + ", is that still valid?", {}))
        fillers = [("Pay run finished late", "Friday's pay run finished four hours late."),
                   ("Cannot export the pay summary", "The pay summary export stops at page two."),
                   ("New starters missing", "Two new starters are missing from this month's run."),
                   ("Pension file rejected", "The pension provider rejected this month's file.")]
        wanted = 5 if many_cases else 3
        while len(bodies) < wanted:
            bodies.append((*fillers[len(bodies) % len(fillers)], {}))
        for k, (subject, body, extra) in enumerate(bodies[:wanted]):
            case_no += 1
            is_open = many_cases or k == 0
            cases.append({
                "Classifyre_Demo_Id__c": f"{PREFIX}CAS-{case_no:04d}", "Account": key,
                "Contact": f"{PREFIX}CON-{n:03d}-0", "Subject": subject, "Description": body,
                "Status": ("Escalated" if k == 0 else "Working") if many_cases else
                          ("New" if is_open else "Closed"),
                "Priority": "High" if many_cases else rng.choice(["Medium", "Low"]),
                "Origin": rng.choice(["Email", "Phone", "Web"]), "Type": "Problem",
                "Customer_Ref__c": ref, "Region__c": region, **extra,
            })

        # ── PostgreSQL: how much they use the product ──
        customers.append({"customer_ref": ref, "customer_name": name, "region": region,
                          "plan": rng.choice(["Core", "Plus", "Enterprise"])})
        base = rng.randint(60, 600)
        for back in range(5, -1, -1):
            drop = 0.45 if usage_drops and back <= 2 else 1.0
            usage.append({"customer_ref": ref, "month": month(back),
                          "active_employees": int(base * drop * rng.uniform(0.97, 1.03)),
                          "pay_runs": rng.randint(2, 4)})

        # ── Iceberg: what they were invoiced ──
        bank = account_no()
        for back in range(5, -1, -1):
            issued = month(back)
            due = issued + dt.timedelta(days=30)
            late = overdue and back in (2, 3)
            unpaid = late or due > TODAY
            invoices.append({
                "invoice_no": f"INV-{ref[3:]}-{issued:%Y%m}", "customer_ref": ref, "region": region,
                "issued_on": issued, "due_on": due, "amount": round(arr / 12, 2),
                "status": "overdue" if late else "open" if unpaid else "paid",
                "days_overdue": max(0, (TODAY - due).days) if late else 0,
                "billing_email": billing_email, "bank_account": bank,
            })

    for n in range(80):
        f, l = FIRST[n % 20], LEAD_LAST[(n + n // 20 * 7) % 20]
        region = REGIONS[n % 4]
        leads.append({
            "Classifyre_Demo_Id__c": f"{PREFIX}LEA-{n:03d}", "FirstName": f, "LastName": l,
            "Company": f"{NAME_A[n % 15]} {LEAD_COMPANY[n // 15]}",
            "Email": f"{f}.{l}.{n}@example.com".lower(), "Phone": phone(region),
            "Title": rng.choice(["HR Manager", "Owner", "Controller"]),
            "Status": rng.choice(["New", "Contacted", "Nurturing", "Qualified"]),
            "LeadSource": rng.choice(["Web", "Trade Show", "Partner"]), "Region__c": region,
        })
    return {
        "salesforce": {"Account": accounts, "Contact": contacts, "Lead": leads,
                       "Opportunity": opportunities, "Case": cases},
        "postgres": {"customers": customers, "usage_monthly": usage},
        "iceberg": {"invoices": invoices},
    }


def renewals_at_risk(data: dict[str, dict[str, list[Row]]] | None = None) -> list[Row]:
    """The answer the demo's SQL must give, worked out here without any SQL.

    A renewal closing within 90 days, where the last three months' average use
    is under 70% of the three before, an invoice is overdue, and at least three
    cases are open.
    """
    data = data or everything()
    sf = data["salesforce"]
    uses: dict[str, list[tuple[dt.date, int]]] = {}
    for row in data["postgres"]["usage_monthly"]:
        uses.setdefault(row["customer_ref"], []).append((row["month"], row["active_employees"]))
    late = {r["customer_ref"] for r in data["iceberg"]["invoices"] if r["status"] == "overdue"}
    open_cases = Counter(c["Customer_Ref__c"] for c in sf["Case"] if c["Status"] != "Closed")
    out = []
    for opp in sf["Opportunity"]:
        ref = opp["Customer_Ref__c"]
        close = dt.date.fromisoformat(opp["CloseDate"])
        months = [value for _, value in sorted(uses[ref])]
        falls = sum(months[3:]) < 0.7 * sum(months[:3])
        if (opp["Type"] == "Existing Business" and not opp["StageName"].startswith("Closed")
                and TODAY <= close <= TODAY + dt.timedelta(days=90)
                and falls and ref in late and open_cases[ref] >= 3):
            out.append({"customer_ref": ref, "region": opp["Region__c"], "amount": opp["Amount"],
                        "open_cases": open_cases[ref]})
    return sorted(out, key=lambda r: r["customer_ref"])


if __name__ == "__main__":
    built = everything()
    for system, tables in built.items():
        print(system, {name: len(rows) for name, rows in tables.items()})
    text = [c["Description"] for c in built["salesforce"]["Case"]]
    print("cases with SSN / BCA code / key:", *(sum(s in t for t in text) for s in ("SSN is", "BCA-", "AKIA")))
    answer = renewals_at_risk(built)
    print("at risk:", len(answer), dict(Counter(r["region"] for r in answer)), sum(r["amount"] for r in answer))
    print("followed:", next((r for r in answer if r["customer_ref"] == FOLLOWED), "NOT IN ANSWER"))
    assert everything() == built, "the data must be the same every run"
