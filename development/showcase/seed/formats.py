"""11 · File Formats: one company's everyday files, in every format Classifyre reads.

Kranichfeld Trading keeps its files in one share, sorted by kind: documents,
spreadsheets, e-mails, data files, images, recordings, archives, code, maps and
lakehouse tables. Each file holds what such a file really holds: staff and
customer details, bank and card numbers, keys and passwords.

To add a format: write a function that returns the file's bytes and add a line
to ``FILES`` (folder/name: function). Tables that need the loader (Delta, Lance)
go into ``build()``'s ``delta`` and ``formats``. Audio, video and legacy Word
files are made on a Mac by ``tools/media.py`` and kept in ``fixtures/formats``.
"""

from __future__ import annotations

import datetime as dt
import gzip
import io
import json
import random
import sqlite3
import tarfile
import tempfile
import zipfile
from collections.abc import Callable
from email.message import EmailMessage
from email.utils import format_datetime
from pathlib import Path
from typing import Any

import documents
from common import TEST_CARDS, TODAY, People, Row, aws_key, aws_secret, day, email, iban, iban_spaced, phone, steuer_id, svnr

COMPANY = "Kranichfeld Trading GmbH"
FOLDER = "file-formats"
FIXTURES = Path(__file__).parent / "fixtures"

rng, people = random.Random(1111), People(1111)


def _person(country: str = "AT") -> Row:
    first, last = people.next(country)
    born = dt.date(rng.randint(1964, 2001), rng.randint(1, 12), rng.randint(1, 28))
    return {"first": first, "last": last, "name": f"{first} {last}", "email": email(first, last),
            "phone": phone(rng, "UK" if country == "UK" else "DE"), "iban": iban(rng, "DE" if country == "DE" else country),
            "born": born, "svnr": svnr(rng, born), "tax_id": steuer_id(rng)}


STAFF = [{**_person(), "staff_no": f"KT-{101 + n}", "department": dept, "gross_eur": rng.randrange(3200, 7400, 50)}
         for n, dept in enumerate(["Sales", "Sales", "Finance", "Finance", "Warehouse", "Warehouse", "IT", "HR",
                                   "Purchasing", "Customer service", "Customer service", "Management"])]
CITIES = {"AT": ("Wien", "Graz", "Linz", "Salzburg"), "DE": ("München", "Passau", "Regensburg"), "UK": ("Leeds", "York")}
CUSTOMERS = [{**_person(country), "customer_id": 50001 + n, "card": rng.choice(TEST_CARDS),
              "since": day(rng.randint(30, 1500)), "city": rng.choice(CITIES[country])}
             for n, country in enumerate(rng.choice(["AT", "AT", "DE", "UK"]) for _ in range(40))]
ORDERS = [{"order_id": 700001 + n, "customer_id": (c := rng.choice(CUSTOMERS))["customer_id"],
           "ordered_on": day(rng.randint(0, 200)), "total_eur": round(rng.uniform(19, 2400), 2),
           "status": rng.choice(["paid", "paid", "paid", "open", "refunded"])} for n in range(240)]
SUPPLIERS = [{"supplier": name, "contact": (p := _person("DE"))["name"], "email": p["email"], "phone": p["phone"],
              "iban": p["iban"]} for name in ("Elbtal Verpackung GmbH", "Moosgrund Logistik GmbH", "Hartwald Holz KG",
                                               "Brightmoor Supplies Ltd", "Seewinkel Druck GmbH")]
MANAGER, HR, IT = STAFF[11], STAFF[7], STAFF[6]

# What the recordings and the legacy memo say (``tools/media.py`` reads these).
_CALLER = CUSTOMERS[3]
VOICEMAIL = (f"Hello, this is {_CALLER['name']} calling about my last order. The parcel arrived damaged. "
             f"Please call me back on {_CALLER['phone'].replace('+', 'plus ')}, or write to "
             f"{_CALLER['email'].replace('@', ' at ').replace('.', ' dot ')}. My customer number is "
             f"{_CALLER['customer_id']}. Thank you.")
MEETING = {
    "slide": ["Team meeting, 9 December", f"Chair: {MANAGER['name']}", f"Payroll questions: {HR['name']}",
              f"New laptops: {IT['name']}, {IT['phone']}"],
    "speech": (f"Good morning everyone. Three things today. {HR['name']} has the payroll questions, so please send "
               f"them to {HR['email'].replace('@', ' at ').replace('.', ' dot ')}. New laptops arrive on Monday; "
               f"{IT['name']} hands them out. And Project Nightjar stays confidential until January."),
}
MEMO = [f"Memo from {MANAGER['name']}, {dt.date(2019, 3, 4):%d %B %Y}",
        "Salary review for the warehouse team. Do not forward.",
        *[f"{s['name']}, staff number {s['staff_no']}: {s['gross_eur']} EUR a month, social insurance number "
          f"{s['svnr']}." for s in STAFF if s["department"] == "Warehouse"]]


# ── documents ───────────────────────────────────────────────────────────────
def services_agreement() -> bytes:
    s = SUPPLIERS[0]
    return documents.pdf(f"Services agreement {s['supplier']}", [
        f"Between {COMPANY} and {s['supplier']} (the Supplier), signed on {day(320):%d %B %Y}.",
        "1. Services", "The Supplier provides packaging material and prints shipping labels with customer addresses.",
        "2. Data protection", "The Supplier processes personal data of our customers. No annex is attached.",
        "3. Payment", f"Invoices are paid to {iban_spaced(s['iban'])} within 30 days.",
        "4. Contact", f"{s['contact']}, {s['email']}, {s['phone']}."])


def text_image(lines: list[str], size: tuple[int, int] = (1240, 1754), font_size: int = 34) -> Any:
    from PIL import Image, ImageDraw, ImageFont
    image = Image.new("RGB", size, "white")
    draw, font = ImageDraw.Draw(image), ImageFont.load_default(size=font_size)
    for n, line in enumerate(lines):
        draw.text((70, 70 + n * int(font_size * 1.7)), line, fill="black", font=font)
    return image


def scanned_letter() -> bytes:
    c = CUSTOMERS[5]
    out = io.BytesIO()
    text_image([f"{c['name']}", f"{c['city']}", "", f"To {COMPANY}, accounts", "", "Dear Sir or Madam,",
                "please refund my order to my bank account:", f"IBAN {iban_spaced(c['iban'])}",
                f"Customer number {c['customer_id']}", "", "Kind regards,", c["name"]]).save(out, "PDF", resolution=150)
    return out.getvalue()


def job_offer() -> bytes:
    p = STAFF[9]
    return documents.docx("Offer of employment", [
        f"Dear {p['name']},", f"we are pleased to offer you the position in {p['department']} from 1 February 2027.",
        "1. Salary", f"Your gross salary is {p['gross_eur']} EUR a month, paid fourteen times a year.",
        "2. Your details", f"Date of birth {p['born']:%d.%m.%Y}, social insurance number {p['svnr']}, "
                           f"salary account {iban_spaced(p['iban'])}.",
        f"Yours sincerely, {HR['name']}, Human Resources"])


def odf_text(title: str, paragraphs: list[str]) -> bytes:
    from odf.opendocument import OpenDocumentText
    from odf.text import H, P
    doc = OpenDocumentText()
    doc.text.addElement(H(outlinelevel=1, text=title))
    for line in paragraphs:
        doc.text.addElement(P(text=line))
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


def board_minutes() -> bytes:
    sick = STAFF[4]
    return odf_text("Management meeting, 2 December", [
        f"Present: {MANAGER['name']}, {STAFF[2]['name']}, {HR['name']}.",
        "Project Nightjar: the launch moves to January. Confidential until then.",
        f"{sick['name']} is on sick leave after an operation until mid January; the warehouse plans without them.",
        f"The bank changes the salary account to {iban_spaced(STAFF[2]['iban'])} from January."])


def complaint_letter() -> bytes:
    c = CUSTOMERS[8]
    lines = [f"From {c['name']}, {c['email']}, {c['phone']}", "",
             "My card was charged twice for order 700118.", f"Card number {c['card']}, please refund one payment."]
    body = "\\par\n".join(lines)
    return ("{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Helvetica;}}\\f0\\fs24 " + body + "\\par\n}").encode()


def quarterly_update() -> bytes:
    from pptx import Presentation
    from pptx.util import Inches
    deck = Presentation()
    first = deck.slides.add_slide(deck.slide_layouts[1])
    first.shapes.title.text = "Quarterly update, Q4"
    first.placeholders[1].text = f"Revenue up 6 %. Project Nightjar on track for January.\nPresented by {MANAGER['name']}"
    second = deck.slides.add_slide(deck.slide_layouts[5])
    second.shapes.title.text = "Our five largest customers"
    biggest = CUSTOMERS[:5]
    table = second.shapes.add_table(len(biggest) + 1, 3, Inches(0.5), Inches(1.6), Inches(9), Inches(3)).table
    for col, head in enumerate(["Customer", "E-mail", "Phone"]):
        table.cell(0, col).text = head
    for row, c in enumerate(biggest, start=1):
        for col, value in enumerate([c["name"], c["email"], c["phone"]]):
            table.cell(row, col).text = value
    out = io.BytesIO()
    deck.save(out)
    return out.getvalue()


def staff_page() -> bytes:
    rows = "".join(f"<tr><td>{s['name']}</td><td>{s['department']}</td><td>{s['email']}</td><td>{s['phone']}</td></tr>"
                   for s in STAFF)
    return (f"<!doctype html><html><head><title>Who is who</title></head><body><h1>Who is who at {COMPANY}</h1>"
            f"<table><tr><th>Name</th><th>Department</th><th>E-mail</th><th>Phone</th></tr>{rows}</table>"
            "</body></html>").encode()


def onboarding_guide() -> bytes:
    return (f"# Your first day\n\n1. Collect your laptop from {IT['name']} ({IT['phone']}).\n"
            "2. Sign in to the HR portal. The first password for everyone is `Kranich-Start-2026`; change it at once.\n"
            f"3. Questions about your contract go to {HR['email']}.\n").encode()


def call_notes() -> bytes:
    c = CUSTOMERS[12]
    return (f"Call {day(3):%d.%m.%Y}, {c['name']}, customer {c['customer_id']}\n"
            f"Wants the refund on a new account: {c['iban']}. Called from {c['phone']}.\n"
            "Promised a callback by Friday.\n").encode()


# ── spreadsheets ────────────────────────────────────────────────────────────
def payroll() -> bytes:
    return documents.xlsx({"December": [{"Staff no": s["staff_no"], "Name": s["name"], "Department": s["department"],
                                         "Social insurance no": s["svnr"], "IBAN": s["iban"], "Gross EUR": s["gross_eur"]}
                                        for s in STAFF]})


def budget_2019() -> bytes:
    import xlwt
    book = xlwt.Workbook()
    sheet = book.add_sheet("Budget 2019")
    for col, head in enumerate(["Cost centre", "Owner", "E-mail", "Budget EUR"]):
        sheet.write(0, col, head)
    for row, (centre, owner) in enumerate(zip(["Sales", "Warehouse", "IT", "Marketing"], STAFF[::3]), start=1):
        for col, value in enumerate([centre, owner["name"], owner["email"], rng.randrange(40, 400) * 1000]):
            sheet.write(row, col, value)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def staff_list() -> bytes:
    from odf.opendocument import OpenDocumentSpreadsheet
    from odf.table import Table, TableCell, TableRow
    from odf.text import P
    doc = OpenDocumentSpreadsheet()
    table = Table(name="Staff")
    for values in [["Name", "Department", "E-mail", "Phone"],
                   *[[s["name"], s["department"], s["email"], s["phone"]] for s in STAFF]]:
        row = TableRow()
        for value in values:
            cell = TableCell(valuetype="string")
            cell.addElement(P(text=str(value)))
            row.addElement(cell)
        table.addElement(row)
    doc.spreadsheet.addElement(table)
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


def bank_export() -> bytes:
    lines = ["Buchungsdatum;Empfänger;IBAN;Betrag;Verwendungszweck"]
    for s in SUPPLIERS + [{"supplier": c["name"], "iban": c["iban"]} for c in CUSTOMERS[:6]]:
        amount = f"{rng.uniform(40, 9000):.2f}".replace(".", ",")
        lines.append(f"{day(rng.randint(0, 60)):%d.%m.%Y};{s['supplier']};{s['iban']};{amount};Rechnung / Rückerstattung")
    return ("\r\n".join(lines) + "\r\n").encode("latin-1")


def newsletter_contacts() -> bytes:
    lines = ["email\tname\tcity\tsubscribed_on"]
    lines += [f"{c['email']}\t{c['name']}\t{c['city']}\t{c['since']}" for c in CUSTOMERS[:25]]
    return ("\n".join(lines) + "\n").encode()


# ── e-mail ──────────────────────────────────────────────────────────────────
def _mail(sender: str, to: str, subject: str, text: str, when: dt.date) -> EmailMessage:
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = sender, to, subject
    message["Date"] = format_datetime(dt.datetime.combine(when, dt.time(9, 30), tzinfo=dt.UTC))
    message.set_content(text)
    return message


def payment_reminder() -> bytes:
    c = CUSTOMERS[15]
    message = _mail(f"accounts@{'example.com'}", c["email"], "Reminder: invoice 2026-0815",
                    f"Dear {c['name']},\n\nthe invoice attached is still open. Please pay it to our account.\n\n"
                    f"Kind regards,\n{STAFF[2]['name']}\n", day(9))
    invoice = documents.pdf("Invoice 2026-0815", [f"Customer {c['name']}, {c['city']}", f"Customer number {c['customer_id']}",
                                                  f"Amount 1.240,00 EUR, card on file {c['card']}"])
    message.add_attachment(invoice, maintype="application", subtype="pdf", filename="invoice-2026-0815.pdf")
    return message.as_bytes()


def address_change() -> bytes:
    c = CUSTOMERS[18]
    return _mail(c["email"], "service@example.com", "New address and phone",
                 f"Hello,\n\nI moved. Please use {c['phone']} from now on, and refund to {c['iban']}.\n\n{c['name']}\n",
                 day(2)).as_bytes()


# ── data files ──────────────────────────────────────────────────────────────
CUSTOMER_ROWS = [{"customer_id": c["customer_id"], "full_name": c["name"], "email": c["email"], "phone": c["phone"],
                  "city": c["city"], "iban": c["iban"], "customer_since": str(c["since"])} for c in CUSTOMERS]
ORDER_ROWS = [{**o, "ordered_on": str(o["ordered_on"])} for o in ORDERS]


def table_bytes(kind: str, rows: list[Row]) -> bytes:
    import pyarrow as pa
    content, out = pa.Table.from_pylist(rows), io.BytesIO()
    if kind == "parquet":
        import pyarrow.parquet as pq
        pq.write_table(content, out, compression="zstd")
    elif kind == "orc":
        from pyarrow import orc
        orc.write_table(content, out)
    elif kind == "arrow":
        with pa.ipc.new_file(out, content.schema) as writer:
            writer.write_table(content)
    elif kind == "avro":
        import fastavro
        kinds = {str: "string", int: "long", float: "double", bool: "boolean"}
        fastavro.writer(out, {"type": "record", "name": "row", "fields": [
            {"name": k, "type": kinds[type(v)]} for k, v in rows[0].items()]}, rows)
    return out.getvalue()


def web_events() -> bytes:
    events = [{"at": f"{day(rng.randint(0, 20))}T{rng.randint(8, 22):02d}:{rng.randint(0, 59):02d}:00Z",
               "customer_id": (c := rng.choice(CUSTOMERS))["customer_id"], "email": c["email"],
               "ip": f"203.0.113.{rng.randint(1, 254)}", "page": rng.choice(["/cart", "/checkout", "/account", "/returns"])}
              for _ in range(300)]
    return "".join(json.dumps(e) + "\n" for e in events).encode()


def loyalty_accounts() -> bytes:
    return json.dumps([{"member": c["customer_id"], "name": c["name"], "email": c["email"], "points": rng.randint(0, 9000)}
                       for c in CUSTOMERS[:30]], indent=1).encode()


def suppliers_xml() -> bytes:
    items = "".join(f"<supplier><name>{s['supplier']}</name><contact>{s['contact']}</contact><email>{s['email']}</email>"
                    f"<iban>{s['iban']}</iban></supplier>" for s in SUPPLIERS)
    return f'<?xml version="1.0" encoding="UTF-8"?><suppliers>{items}</suppliers>'.encode()


def _database_file(suffix: str, write: Callable[[str], None]) -> bytes:
    with tempfile.TemporaryDirectory() as tmp:
        path = f"{tmp}/file{suffix}"
        write(path)
        return Path(path).read_bytes()


def crm_backup() -> bytes:
    def write(path: str) -> None:
        with sqlite3.connect(path) as db:
            db.execute("CREATE TABLE contacts (customer_id INTEGER, name TEXT, email TEXT, phone TEXT, notes TEXT)")
            db.executemany("INSERT INTO contacts VALUES (?, ?, ?, ?, ?)",
                           [(c["customer_id"], c["name"], c["email"], c["phone"], f"Pays by card {c['card']}")
                            for c in CUSTOMERS[:20]])
    return _database_file(".sqlite", write)


def warehouse_duckdb() -> bytes:
    import duckdb

    def write(path: str) -> None:
        db = duckdb.connect(path)
        db.execute("CREATE TABLE deliveries (order_id INTEGER, recipient VARCHAR, phone VARCHAR, delivered_on DATE)")
        db.executemany("INSERT INTO deliveries VALUES (?, ?, ?, ?)",
                       [(o["order_id"], (c := next(x for x in CUSTOMERS if x["customer_id"] == o["customer_id"]))["name"],
                         c["phone"], o["ordered_on"] + dt.timedelta(days=2)) for o in ORDERS[:80]])
        db.close()
    return _database_file(".duckdb", write)


# ── images ──────────────────────────────────────────────────────────────────
def image(lines: list[str], kind: str, size: tuple[int, int] = (900, 420)) -> bytes:
    out = io.BytesIO()
    picture = text_image(lines, size, 30)
    picture.save(out, {"jpg": "JPEG", "tiff": "TIFF", "gif": "GIF", "webp": "WEBP", "png": "PNG"}[kind],
                 **({"quality": 92} if kind in ("jpg", "webp") else {}))
    return out.getvalue()


def staff_badge() -> bytes:
    s = STAFF[0]
    return image([COMPANY, f"Staff badge {s['staff_no']}", s["name"], s["email"]], "png")


def card_slip() -> bytes:
    c = CUSTOMERS[21]
    return image(["Card payment, shop Graz", f"Card {c['card']}", f"Card holder {c['name']}", "Amount 89,90 EUR"], "jpg")


def whiteboard() -> bytes:
    return image(["Project Nightjar, launch plan", f"Owner: {MANAGER['name']}", f"Call {MANAGER['phone']}",
                  "Do not share before January"], "webp")


def signed_form() -> bytes:
    s = STAFF[5]
    return image(["Change of bank details", f"Name {s['name']}", f"Social insurance no {s['svnr']}",
                  f"New IBAN {iban_spaced(s['iban'])}", "Signed, 1 December"], "tiff", (1100, 520))


def parking_permit() -> bytes:
    s = STAFF[3]
    return image(["Parking permit, car park B", s["name"], "Plate W-473KT", f"Phone {s['phone']}"], "gif")


# ── archives ────────────────────────────────────────────────────────────────
STAMP = (2026, 12, 1, 8, 0, 0)


def customer_export_zip() -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, body in (("customers.csv", documents.table(CUSTOMER_ROWS)),
                           ("cover_letter.docx", documents.docx("Customer export", [
                               "As agreed, all customers with e-mail, phone and bank account.",
                               f"Sent by {STAFF[0]['name']} to the new marketing agency."]))):
            archive.writestr(zipfile.ZipInfo(name, STAMP), body)
    return out.getvalue()


def _log() -> bytes:
    token = "ghp" + "_" + "".join(rng.choice("abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(36))
    lines = [f"2026-12-0{n % 9 + 1}T0{n % 9}:12:00Z INFO login ok user={rng.choice(STAFF)['email']}" for n in range(30)]
    lines.insert(17, f"2026-12-04T03:12:09Z DEBUG deploy using token={token}")
    return ("\n".join(lines) + "\n").encode()


def server_logs_tar() -> bytes:
    out, body = io.BytesIO(), _log()
    with tarfile.open(fileobj=out, mode="w:gz") as archive:
        info = tarfile.TarInfo("logs/app.log")
        info.size, info.mtime = len(body), dt.datetime(*STAMP).timestamp()
        archive.addfile(info, io.BytesIO(body))
    return out.getvalue()


def app_log_gz() -> bytes:
    return gzip.compress(_log(), mtime=0)


# ── code and configuration ──────────────────────────────────────────────────
KEY_TAIL, SECRET_TAIL = "Q7RKWZ4M2TNC5HXA", "kT8fZrW2qLx9VbN4mJcYp7sHdG3eRuA6wE1oKiPn"


def backup_script() -> bytes:
    return (f'"""Nightly backup of the shop database to S3."""\n\nimport boto3\n\n'
            f'ACCESS_KEY = "{aws_key(KEY_TAIL)}"\nSECRET_KEY = "{aws_secret(SECRET_TAIL)}"\n\n'
            'client = boto3.client("s3", aws_access_key_id=ACCESS_KEY, aws_secret_access_key=SECRET_KEY)\n'
            'client.upload_file("/var/backups/shop.sql.gz", "kranichfeld-backups", "shop.sql.gz")\n').encode()


def config_yaml() -> bytes:
    return ("database:\n  host: db.internal\n  user: shop\n  password: Lindenblatt-42-Abend\n"
            f"smtp:\n  user: {STAFF[2]['email']}\n  password: Winterhafen-2026\n").encode()


def dotenv() -> bytes:
    slack = "xox" + "b-" + "-".join(str(rng.randint(10**11, 10**12)) for _ in range(2)) + "-" + "Nq7Rk2WzT4mC9bHx5sLp3vYd"
    return (f"SLACK_BOT_TOKEN={slack}\nPAYMENT_WEBHOOK_SECRET={"whsec" + "_" + "9fR2kLm7Qp4Tz8Wn3Xc6Vb1Ys5Hd"}\n"
            f"ADMIN_EMAIL={IT['email']}\n").encode()


def terraform_vars() -> bytes:
    return (f'region     = "eu-central-1"\naccess_key = "{aws_key("Z3PL8VQ2MKD7RTWA")}"\n'
            f'secret_key = "{aws_secret("aB4nT7qW2zR9xL5mP8cV3kJ6hF1sD0gY2uE7iO4w")}"\n').encode()


def deploy_key() -> bytes:
    body = "".join(rng.choice("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/") for _ in range(280))
    lines = [body[i:i + 70] for i in range(0, len(body), 70)]
    return ("-----BEGIN " + "OPENSSH PRIVATE KEY-----\n" + "\n".join(lines) + "\n-----END " + "OPENSSH PRIVATE KEY-----\n").encode()


# ── maps ────────────────────────────────────────────────────────────────────
BRANCHES = [("Wien", 16.37, 48.21), ("Graz", 15.44, 47.07), ("Linz", 14.29, 48.31), ("Passau", 13.43, 48.57)]


def branches_geojson() -> bytes:
    return json.dumps({"type": "FeatureCollection", "features": [{
        "type": "Feature", "geometry": {"type": "Point", "coordinates": [x, y]},
        "properties": {"branch": city, "manager": s["name"], "phone": s["phone"]}}
        for (city, x, y), s in zip(BRANCHES, STAFF)]}).encode()


def field_visits_kml() -> bytes:
    marks = "".join(f"<Placemark><name>Visit {c['name']}</name><description>{c['email']}, {c['phone']}</description>"
                    f"<Point><coordinates>{x + rng.uniform(-0.05, 0.05):.4f},{y + rng.uniform(-0.05, 0.05):.4f}</coordinates>"
                    f"</Point></Placemark>" for c, (_, x, y) in zip(CUSTOMERS[:8], BRANCHES * 2))
    return f'<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>{marks}</Document></kml>'.encode()


def delivery_route_gpx() -> bytes:
    driver = STAFF[4]
    points = "".join(f'<trkpt lat="{y:.4f}" lon="{x:.4f}"/>' for _, x, y in BRANCHES)
    return (f'<?xml version="1.0"?><gpx version="1.1" creator="{COMPANY}" xmlns="http://www.topografix.com/GPX/1/1">'
            f"<metadata><author><name>{driver['name']}</name></author></metadata>"
            f"<trk><name>Route of {driver['name']}, {driver['phone']}</name><trkseg>{points}</trkseg></trk></gpx>").encode()


def service_area_shapefile() -> dict[str, bytes]:
    import shapefile
    shp, shx, dbf = io.BytesIO(), io.BytesIO(), io.BytesIO()
    with shapefile.Writer(shp=shp, shx=shx, dbf=dbf, shapeType=shapefile.POINT) as writer:
        writer.field("customer", "C", 60)
        writer.field("email", "C", 80)
        for c, (_, x, y) in zip(CUSTOMERS[20:28], BRANCHES * 2):
            writer.point(x + rng.uniform(-0.1, 0.1), y + rng.uniform(-0.1, 0.1))
            writer.record(c["name"], c["email"])
    return {"maps/service_area.shp": shp.getvalue(), "maps/service_area.shx": shx.getvalue(),
            "maps/service_area.dbf": dbf.getvalue()}


# ── the share ───────────────────────────────────────────────────────────────
FILES: dict[str, Callable[[], bytes]] = {
    "documents/services_agreement.pdf": services_agreement,
    "documents/scanned_refund_letter.pdf": scanned_letter,
    "documents/job_offer.docx": job_offer,
    "documents/management_minutes.odt": board_minutes,
    "documents/complaint.rtf": complaint_letter,
    "documents/quarterly_update.pptx": quarterly_update,
    "documents/who_is_who.html": staff_page,
    "documents/onboarding.md": onboarding_guide,
    "documents/call_notes.txt": call_notes,
    "spreadsheets/payroll_december.xlsx": payroll,
    "spreadsheets/budget_2019.xls": budget_2019,
    "spreadsheets/staff_list.ods": staff_list,
    "spreadsheets/bank_export.csv": bank_export,
    "spreadsheets/newsletter_contacts.tsv": newsletter_contacts,
    "email/payment_reminder.eml": payment_reminder,
    "email/address_change.eml": address_change,
    "data/customers.parquet": lambda: table_bytes("parquet", CUSTOMER_ROWS),
    "data/orders.avro": lambda: table_bytes("avro", ORDER_ROWS),
    "data/loyalty_scans.orc": lambda: table_bytes("orc", ORDER_ROWS[:120]),
    "data/store_traffic.arrow": lambda: table_bytes("arrow", [{"store": city, "hour": h, "visitors": rng.randint(4, 90)}
                                                             for city, _, _ in BRANCHES for h in range(8, 20)]),
    "data/web_events.jsonl": web_events,
    "data/loyalty_accounts.json": loyalty_accounts,
    "data/suppliers.xml": suppliers_xml,
    "data/crm_backup.sqlite": crm_backup,
    "data/deliveries.duckdb": warehouse_duckdb,
    "images/staff_badge.png": staff_badge,
    "images/card_slip.jpg": card_slip,
    "images/whiteboard.webp": whiteboard,
    "images/bank_details_form.tiff": signed_form,
    "images/parking_permit.gif": parking_permit,
    "archives/customer_export.zip": customer_export_zip,
    "archives/server_logs.tar.gz": server_logs_tar,
    "archives/app.log.gz": app_log_gz,
    "code/backup.py": backup_script,
    "code/config.yaml": config_yaml,
    "code/.env": dotenv,
    "code/terraform.tfvars": terraform_vars,
    "code/deploy_key": deploy_key,
    "maps/branches.geojson": branches_geojson,
    "maps/field_visits.kml": field_visits_kml,
    "maps/delivery_route.gpx": delivery_route_gpx,
}
# Made on a Mac by tools/media.py.
RECORDINGS = {"recordings/voicemail.wav": "voicemail.wav", "recordings/voicemail.m4a": "voicemail.m4a",
              "recordings/team_meeting.mp4": "team_meeting.mp4", "documents/legacy_memo.doc": "legacy_memo.doc"}


def build() -> dict:
    files = {path: make() for path, make in FILES.items()}
    files |= service_area_shapefile()
    files |= {path: (FIXTURES / "formats" / name).read_bytes() for path, name in RECORDINGS.items()}
    paimon = FIXTURES / "paimon"
    files |= {f"lakehouse/paimon/{f.relative_to(paimon)}": f.read_bytes() for f in paimon.rglob("*") if f.is_file()}
    changes = [{"customer_id": c["customer_id"], "changed_on": str(day(rng.randint(0, 90))), "field": field,
                "new_value": c[field]} for c in CUSTOMERS[:30] for field in ("email", "phone", "iban")]
    vectors = [{"ticket": n, "customer_email": rng.choice(CUSTOMERS)["email"],
                "embedding": [round(rng.uniform(-1, 1), 4) for _ in range(8)]} for n in range(60)]
    return {
        "files": {FOLDER: files},
        "delta": {FOLDER: {"lakehouse/delta/customer_changes": changes}},
        "formats": {FOLDER: {"lakehouse/lance/support_tickets.lance": vectors}},
    }


if __name__ == "__main__":  # a local look at every file, without the cluster
    out = Path(tempfile.mkdtemp(prefix="formats-"))
    for path, body in build()["files"][FOLDER].items():
        (out / path).parent.mkdir(parents=True, exist_ok=True)
        (out / path).write_bytes(body)
    print(out)
    print(TODAY)
