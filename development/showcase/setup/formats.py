"""11 · File Formats: one company's file share in over forty formats, read the same
way: documents, scans, e-mails, recordings, archives, code, maps and tables.

Made to grow. A new format is one function in ``seed/formats.py`` and one line in
its ``FILES``; ``./seed.sh formats`` uploads it and ``./run.sh formats.py sources
govern`` scans it and masks its columns by name (``MASKS``). Formats SQL can read
become tables by themselves, named after their folder.
"""

from __future__ import annotations

import re

from sc import EUROPE, HASH, LAST_FOUR, PERSONAL, SECURITY, STEWARD, Workspace, s3, steps

ws = Workspace(
    "file-formats", "Personal Data in Every File Type",
    "A company file share in over forty formats: documents, scans, e-mails, recordings, archives, code, maps and tables.",
    ["Risk & Compliance", "Lakehouses & Sources"],
    [("Case study: One scan across 40+ formats", "https://www.classifyre.com/blog/cases/file-formats/"),
     ("All Supported Sources & Connectors", "https://www.classifyre.com/sources"),
     ("Use case: Data Leak & Incident Response", "https://www.classifyre.com/use-cases/incident-response"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

SOURCE = "file_share"
DATA, SHEETS, MAPS, DELTA = (f"{SOURCE}.file_formats_{folder}" for folder in ("data", "spreadsheets", "maps", "lakehouse_delta"))
DETECTORS = [{"key": "project_names", "name": "Confidential project names",
              "description": "Names of projects that must not leave the management team.",
              "pipelineSchema": {"type": "REGEX", "patterns": {"project_nightjar": {
                  "pattern": r"\bProject Nightjar\b", "description": "Confidential until January", "severity": "high"}}}}]
# A column whose name matches gets the mask, in every table of the share, also in files added later.
MASKS = [(r"e_?mail", HASH), (r"iban", LAST_FOUR), (r"phone|telefon", LAST_FOUR), (r"card", LAST_FOUR),
         (r"(^|_)(full_)?name$|^contact$|^customer$|recipient|empf", PERSONAL)]


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def sources() -> None:
    ids = ws.detectors(DETECTORS)
    found = [*EUROPE, {"type": "SECRETS", "enabled": True}, {"type": "YARA", "enabled": True, "config": {"rules": [
        {"name": "AWS_Access_Key", "description": "AWS access key id", "severity": "critical", "category": "secrets",
         "strings": ["/AKIA[0-9A-Z]{16}/ ascii"], "condition": "any of them"}]}}]
    # Recordings are transcribed and scans read with OCR in the scan job: it gets more memory than a database scan.
    ws.sources([s3("File share", "file-formats", detectors=found, custom_detectors=[ids["project_names"]],
                   resources={"requests": {"memory": "3Gi"}, "limits": {"memory": "4Gi"}, "timeout_seconds": 5400})])


def govern() -> None:
    ws.grants([("/privacy-office", "viewer"), ("/security", "investigator"), ("/data-platform", "viewer"),
               ("/bi-analysts", "viewer"), ("/bi-analysts", "dataset-publisher")])
    ws.roles([(SOURCE, "OWNER", "jakob.lindner"), (SOURCE, "STEWARD", "/privacy-office"), (SOURCE, "CUSTODIAN", "/data-platform")])
    tables = {name: t for name, t in ws.admin.tables().items() if name.startswith(f"{SOURCE}.")}
    masks: dict[str, dict] = {}
    for name, table in tables.items():
        for column in table.get("columns", []):
            rule = next((body for pattern, body in MASKS if re.search(pattern, column["name"].lower())), None)
            if rule:
                masks.setdefault(name, {})[column["name"]] = rule
    ws.columns(masks)
    ws.describe({
        f"{DATA}.customers": {"description": "The customer master, exported to Parquet. `customer_id` is the same in every file.",
                              "legalBasis": "CONTRACT"},
        f"{DATA}.orders": {"description": "Orders of the last half year, as the shop writes them: Avro."},
        f"{DATA}.web_events": {"description": "Page views of signed-in customers, one JSON object per line."},
        f"{DATA}.loyalty_accounts": {"description": "Loyalty points per member, one JSON document. `member` is the customer id."},
        f"{DELTA}.customer_changes": {"description": "Every change of a customer's e-mail, phone or bank account: a Delta table."}})
    ws.wrong("A company or a heading, not a person.", lambda f: f["findingType"] == "PERSON" and any(
        word in str(f["matchedContent"]) for word in ("GmbH", "Ltd", "KG", "Trading", "Budget", "Payroll")))
    ws.grants([(g, "data-reader", "source", SOURCE) for g in ("/bi-analysts", "/privacy-office", "/security")])
    print(f"tables: {', '.join(sorted(tables))}")


ONE_CUSTOMER = f"""
SELECT
  c.customer_id,
  c.full_name,
  c.email,
  c.city,
  o.orders,
  o.spent_eur,
  w.page_views,
  l.points,
  ch.changes
FROM {DATA}.customers c
LEFT JOIN (
  SELECT customer_id, count(*) AS orders, CAST(sum(total_eur) AS DECIMAL(12, 2)) AS spent_eur
  FROM {DATA}.orders WHERE status <> 'refunded' GROUP BY 1
) o ON o.customer_id = c.customer_id
LEFT JOIN (SELECT customer_id, count(*) AS page_views FROM {DATA}.web_events GROUP BY 1) w ON w.customer_id = c.customer_id
LEFT JOIN {DATA}.loyalty_accounts l ON l.member = c.customer_id
LEFT JOIN (SELECT customer_id, count(*) AS changes FROM {DELTA}.customer_changes GROUP BY 1) ch ON ch.customer_id = c.customer_id
"""


def products() -> None:
    one = ws.dataset(
        "ana.petrovic", "customer_across_file_formats", "files",
        "One row per customer from five files in five formats: Parquet, Avro, JSON Lines, JSON and a Delta table. Read where they "
        "lie, with the masks of the tables they come from.",
        ONE_CUSTOMER, "/bi-analysts", [("/bi-analysts", "data-reader"), ("/privacy-office", "data-reader")])
    ws.quality(one, [
        {"name": "Each customer appears once", "dimension": "uniqueness", "type": "library", "metric": "duplicateValues",
         "columnName": "customer_id", "operator": "mustBe", "threshold": 0, "schedule": "weekly", "severity": "HIGH",
         "businessImpact": "A join over five files multiplies rows easily."}])


def meaning() -> None:
    ws.glossary("File formats", {
        "Read as text": "Documents, e-mails, web pages, code and configuration: the words are read and checked, also in "
                        "attachments.",
        "Read with OCR": "Scans and photos: the text in the picture is recognised first, then checked like any other text.",
        "Transcribed": "Voicemails and recordings: the speech is written down first, then checked. Video is treated the same way.",
        "Unpacked": "Archives (zip, tar, gzip): every file inside becomes a file of its own, with its own findings.",
        "Table file": "Parquet, Avro, CSV, JSON, GeoJSON or a shapefile: scanned, and readable with SQL as a table named after its "
                      "folder.",
        "Open table format": "Delta, Lance and Paimon: a table kept as many files with a history. Found as one table, not as its "
                             "parts.",
    })


def questions() -> None:
    have = {i["title"] for i in ws._items(ws.admin.get("inquiries"))}
    for title, text, body in (
            ("Which keys and passwords are in files?", "Code, configuration and logs, also inside archives.",
             {"detectorTypes": ["SECRETS", "YARA"]}),
            ("Where are bank accounts outside the bank export?", "IBANs in scans, letters, e-mails and recordings.",
             {"detectorTypes": ["PII"], "findingTypes": ["IBAN_CODE"]}),
            ("Where is Project Nightjar mentioned?", "Confidential until January.", {"customDetectorKeys": ["project_names"]})):
        if title not in have:
            ws.as_(SECURITY).post("inquiries", {"title": title, "description": text, "matchAllSources": True, **body})
            print("inquiry:", title)


def cases() -> None:
    found, files = ws.all_findings(), ws.files()

    def asset(part: str) -> str:
        return next(i for n, i in files.items() if part in n)

    def of(*parts: str) -> list[dict]:
        ids = {i for n, i in files.items() if any(p in n for p in parts)}
        return [f for f in found if f["assetId"] in ids]

    ws.case(
        ws.as_(STEWARD), "Customer data outside the systems, by file type", "HIGH", "IN_PROGRESS",
        "The question from the audit: where are customers' bank accounts, cards and phone numbers outside the shop and the "
        "bank? The whole share was read, whatever the file type.\n\n**Result.** A scanned letter, a photo of a card slip, a "
        "voicemail, an e-mail with an invoice attached and a zip sent to the marketing agency. Nothing of it was in a database, "
        "so no database scan would have found it.",
        of("scanned_refund_letter", "card_slip", "voicemail", "payment_reminder", "customer_export"),
        [(asset("scanned_refund_letter.pdf"), "A scan: the IBAN was read with OCR."),
         (asset("card_slip.jpg"), "A photo of a card slip, with the full card number."),
         (asset("voicemail.wav"), "A customer leaves phone, e-mail and customer number on the voicemail."),
         (asset("payment_reminder.eml"), "The card number is in the PDF attached to the e-mail."),
         (asset("customer_export.zip"), "All customers, sent to the agency in a zip.")],
        [("2026-12-01", "Audit question", "Where is customer data outside the systems?"),
         ("2026-12-09", "Share scanned", "Every file type, archives unpacked, recordings transcribed.")],
        [("SUPPORTED", "Most copies come from customer service", "Letters, voicemails and slips are filed as they arrive."),
         ("PROPOSED", "The agency still has the zip", "Asked on 10 December.")])


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "products", "meaning", "questions", "cases"])
