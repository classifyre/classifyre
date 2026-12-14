"""6 · Sensitive Data & Leak Triage: one customer export that spread over four
folders, keys in a config bucket and a wiki, and forty supplier contracts.

The export left the database on 12 October. Copies of it are in the shared
drive as CSV, as a spreadsheet, as a second CSV with two columns fewer, and as
a page in a board paper.
"""

from __future__ import annotations

import datetime as dt
import random

import documents
from common import People, Row, aws_key, aws_secret, day, email, iban, phone

LAWS = ("Austria", "Germany", "England and Wales")
SERVICES = ("cleaning services", "freight forwarding", "packaging material", "payroll processing", "data centre space",
            "temporary staff", "fleet maintenance", "print and mail", "call centre services", "office catering")
SUPPLIERS = [f"{a} {b}" for b in ("Services GmbH", "Solutions Ltd", "Partner GmbH", "Systems Ltd")
             for a in ("Ahornblick", "Bramblegate", "Cresthaven", "Dachsberg", "Eschental", "Foxhollow", "Grauwald",
                       "Hazelmoor", "Immenhof", "Juniperus")]


def contract(n: int, supplier: str, rng: random.Random, people: People) -> tuple[str, list[str], Row]:
    start = day(rng.randint(100, 1200))
    term = rng.choice([12, 24, 36])
    renewal = rng.choice(["auto", "auto", "fixed"])
    cap = rng.choice(["capped", "capped", "uncapped"])
    law = rng.choice(LAWS)
    first, last = people.next("UK" if supplier.endswith("Ltd") else "AT")
    service = SERVICES[n % len(SERVICES)]
    processes = service in ("payroll processing", "call centre services", "print and mail", "data centre space",
                            "temporary staff")
    dpa = processes and rng.random() < 0.6
    text = [
        f"Between the customer and {supplier} (the Supplier), signed on {start:%d %B %Y}.",
        "1. Services", f"The Supplier provides {service} as described in Annex A.",
        "2. Term and renewal",
        f"The agreement runs for {term} months. " + (
            "It renews automatically for twelve months unless one party gives notice ninety days before the end."
            if renewal == "auto" else "It ends without notice and is renewed only in writing."),
        "3. Liability",
        "Each party's liability is limited to the fees paid in the last twelve months." if cap == "capped"
        else "Each party's liability under this agreement is not limited.",
        "4. Data protection",
        "The parties sign a data processing agreement under Article 28 GDPR, attached as Annex B." if dpa else
        "The Supplier processes personal data of the customer's staff. No annex is attached." if processes else
        "The Supplier does not process personal data.",
        "5. Governing law", f"This agreement is governed by the laws of {law}.",
        "6. Contact", f"{first} {last}, {email(first, last)}, {phone(rng, 'UK' if law.startswith('E') else 'DE')}.",
    ]
    return f"Services agreement {supplier}", text, {
        "supplier": supplier, "service": service, "renewal": renewal, "liability": cap, "law": law,
        "personal_data": processes, "processing_agreement": dpa}


def build() -> dict:
    rng, people = random.Random(606), People(606)
    customers = []
    for n in range(140):
        country = rng.choice(["AT", "DE", "UK"])
        first, last = people.next(country)
        customers.append({"customer_id": f"K-{8001 + n}", "full_name": f"{first} {last}", "email": email(first, last),
                          "phone": phone(rng, country), "iban": iban(rng, country), "country": country,
                          "customer_since": day(rng.randint(90, 2000))})
    suppliers = [{"supplier_id": f"L-{101 + n}", "supplier_name": name, "country": "UK" if name.endswith("Ltd") else "AT",
                  "contact_email": email(*people.next("UK" if name.endswith("Ltd") else "AT")),
                  "iban": iban(rng, "UK" if name.endswith("Ltd") else "AT")} for n, name in enumerate(SUPPLIERS)]

    export = [{k: v for k, v in c.items() if k != "customer_since"} for c in customers[:60]]
    smaller = [{k: r[k] for k in ("customer_id", "full_name", "email", "country")} for r in export]
    board = [f"{r['full_name']}, {r['email']}, {r['phone']}, {r['iban']}" for r in export[:12]]
    key_a, key_b = aws_key("N5G8XW2KT9PZ4QVM"), aws_key("R3H6YB7JC8DL2MSA")
    db_password = "Wint3r-" + "Harbour-" + "4471"

    files: dict[str, bytes] = {
        "sales/campaign-2026/customers_q3_final.csv": documents.table(export),
        "finance/board/backup/customers_q3_final (1).csv": documents.table(export),
        "marketing/agency-handover/customers_backup_v2.xlsx": documents.xlsx({"customers": export}),
        "marketing/agency-handover/mailing_list.csv": documents.table(smaller),
        "finance/board/board_paper_october.pdf": documents.pdf("Board paper, October 2026", [
            "1. Results", "Revenue grew by six percent against the third quarter of 2025. Late deliveries fell for the "
            "second month.", "2. Largest customers", "The list below was pasted from the customer export and should not be "
            "in this paper.", *board, "3. Decisions", "The board approves the budget for the new warehouse."]),
        "finance/budget_2027.xlsx": documents.xlsx({"budget": [
            {"department": d, "budget_eur": rng.randrange(80, 600) * 1000} for d in
            ("Sales", "Finance", "Operations", "IT", "People")]}),
        "operations/warehouse-rules.docx": documents.docx("Warehouse rules", [
            "1. Safety", "Boots and vests are worn at all times. Forklifts have right of way.",
            "2. Visitors", "Visitors sign in at the gate and are accompanied."]),
        "sales/meeting-notes-2026-11.docx": documents.docx("Sales meeting, November 2026", [
            "Project Nightjar stays confidential until the contract is signed in January.",
            "The mailing for the spring catalogue goes out in February."]),
    }
    register = []
    for n, supplier in enumerate(SUPPLIERS):
        title, text, facts = contract(n, supplier, rng, people)
        kind = "pdf" if n % 2 else "docx"
        key = f"legal/contracts/{supplier.lower().replace(' ', '-')}.{kind}"
        files[key] = (documents.pdf if kind == "pdf" else documents.docx)(title, text)
        register.append({"file": key, **facts})

    wiki = {
        "README.md": "# Engineering wiki\n\nRunbooks and notes of the platform team.\n",
        "runbooks/deploy.md": "# Deploy\n\nMerge, wait for the green build, promote to production. Roll back with the "
                              "previous tag.\n",
        "runbooks/customer-export.md": f"# Export customers for a campaign\n\nRun the script on the reporting host:\n\n```\n"
                                       f"export AWS_ACCESS_KEY_ID={key_a}\n"
                                       f"export AWS_SECRET_ACCESS_KEY={aws_secret('mK8wQ3zR6vT1xB9nL4cY7pH2dF5sJ0gEaU3iO6q')}\n"
                                       "python export_customers.py --target s3://shared-files/sales/campaign-2026/\n```\n",
        "runbooks/database-access.md": "# Database access\n\nThe reporting database, until single sign-on is ready:\n\n```\n"
                                       f"postgresql://reporting:{db_password}@db.internal.example.com:5432/crm\n```\n",
        "notes/test-customers.md": "# Customers for the test system\n\nCopied from production, to be replaced:\n\n" + "".join(
            f"* {r['full_name']}, {r['email']}, {r['iban']}\n" for r in export[20:26]),
        "notes/retrospective-2026-11.md": "# Retrospective, November\n\nDeploys are faster. We still copy data by hand.\n",
    }
    configs = {
        "reporting/.env": f"AWS_ACCESS_KEY_ID={key_a}\nAWS_REGION=eu-central-1\nDB_HOST=db.internal.example.com\n"
                          f"DB_PASSWORD={db_password}\n",
        "archive/docker-compose.yml": "services:\n  archive:\n    image: archive:1.4\n    environment:\n"
                                      f"      AWS_ACCESS_KEY_ID: {key_b}\n      LOG_LEVEL: info\n",
        "reporting/export_customers.py": (
            "import os\nimport subprocess\nimport sys\n\nimport psycopg2\n\n\ndef export(target, country):\n"
            "    conn = psycopg2.connect(host=os.environ[\"DB_HOST\"], password=os.environ[\"DB_PASSWORD\"])\n"
            "    cur = conn.cursor()\n"
            "    cur.execute(\"SELECT * FROM customers WHERE country = '%s'\" % country)\n"
            "    with open(\"/tmp/customers.csv\", \"w\") as out:\n        for row in cur:\n"
            "            out.write(\",\".join(map(str, row)) + \"\\n\")\n"
            "    subprocess.call(\"aws s3 cp /tmp/customers.csv \" + target, shell=True)\n\n\n"
            "export(sys.argv[1], sys.argv[2])\n"),
        "web/nginx.conf": "server {\n  listen 443 ssl;\n  server_name shop.example.com;\n  root /srv/shop;\n}\n",
    }
    return {
        "postgres": {"customer_operations": {"crm": {
            "customers": ("customer_id text PRIMARY KEY, full_name text, email text, phone text, iban text, "
                          "country text, customer_since date", customers),
            "suppliers": ("supplier_id text PRIMARY KEY, supplier_name text, country text, contact_email text, "
                          "iban text", suppliers),
        }}},
        "files": {"shared-files": files, "engineering-wiki": {k: v.encode() for k, v in wiki.items()},
                  "config-exports": {k: v.encode() for k, v in configs.items()}},
        "facts": {"contracts": register},
    }
