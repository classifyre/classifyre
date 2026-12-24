"""6 · Sensitive Data & Leak Triage: one customer export in five places, keys in
a wiki and a config bucket, and what forty contracts say.
"""

from __future__ import annotations

from sc import HASH, INTERNAL, LAST_FOUR, PERSONAL, Workspace, pii, postgres, s3, steps

ws = Workspace(
    "sensitive-data-leak-triage", "Personal Data & Secrets Discovery",
    "Find customer lists, passwords and keys left in shared folders and wikis, then collect the evidence in a case and follow up.",
    ["Risk & Compliance"],
    [("Case study: Stray exports, leaked keys and contracts", "https://www.classifyre.com/blog/cases/sensitive-data-leak-triage/"),
     ("Use case: Data Leak & Incident Response", "https://www.classifyre.com/use-cases/incident-response"),
     ("Comparison: DataHub vs. OpenMetadata vs. Classifyre", "https://www.classifyre.com/datahub-openmetadata-comparison"),
     ("Talk about your own sources", "https://www.classifyre.com/support")])

CRM = "customer_operations.crm"
DETECTORS = [
    {"key": "contract_terms", "name": "Contract terms",
     "description": "Renewal, liability, governing law and data protection clauses in signed contracts.",
     "pipelineSchema": {"type": "REGEX", "patterns": {
         "auto_renewal": {"pattern": r"renews automatically for [a-z]+ months", "description": "Renews by itself",
                          "severity": "medium"},
         "uncapped_liability": {"pattern": r"liability under this agreement is not limited",
                                "description": "Liability without a limit", "severity": "high"},
         "governing_law": {"pattern": r"governed by the laws of [A-Z][a-z]+(?: and Wales)?",
                           "description": "Which law applies", "severity": "info"},
         "missing_processing_agreement": {"pattern": r"processes personal data of the customer's staff\. No annex is attached",
                                          "description": "Personal data without an Article 28 agreement",
                                          "severity": "critical"}}}},
    {"key": "project_names", "name": "Confidential project names",
     "description": "Names of projects that must not leave the management team.",
     "pipelineSchema": {"type": "REGEX", "patterns": {"project_nightjar": {
         "pattern": r"\bProject Nightjar\b", "description": "Confidential until January", "severity": "high"}}}},
]


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def sources(only: str | None = None) -> None:
    ids = ws.detectors(DETECTORS)
    found = pii("IBAN_CODE")
    code = [*found, {"type": "CODE_SECURITY", "enabled": True}, {"type": "YARA", "enabled": True, "config": {"rules": [
        {"name": "AWS_Access_Key", "description": "AWS access key id", "severity": "critical", "category": "secrets",
         "strings": ["/AKIA[0-9A-Z]{16}/ ascii"], "condition": "any of them"}]}}]
    ws.sources([
        postgres("Customer operations", "customer_operations", detectors=found),
        s3("Shared files", "shared-files", detectors=found, custom_detectors=[ids["contract_terms"], ids["project_names"]]),
        s3("Engineering wiki", "engineering-wiki", detectors=found),
        s3("Config exports", "config-exports", detectors=code),
    ], only=only)


def contracts_again() -> None:
    sources("Shared files")


def govern() -> None:
    ws.grants([("/security", "investigator"), ("/external-audit", "viewer"), ("/procurement", "viewer"),
               ("/customer-care", "viewer")])
    ws.roles([(s, role, who) for s in ("customer_operations", "shared_files", "engineering_wiki", "config_exports")
              for role, who in (("OWNER", "jakob.lindner"), ("STEWARD", "/privacy-office"))])
    ws.describe({
        f"{CRM}.customers": {"description": "The customer master. Every copy in a file started here.", "legalBasis": "CONTRACT",
                             "retention": "Seven years after the last invoice"},
        f"{CRM}.suppliers": {"description": "Suppliers with their bank details."}})
    ws.columns({f"{CRM}.customers": {"full_name": PERSONAL, "email": HASH, "phone": LAST_FOUR, "iban": LAST_FOUR},
                f"{CRM}.suppliers": {"supplier_name": INTERNAL, "contact_email": HASH, "iban": LAST_FOUR}})
    ws.wrong("This is a company or a heading, not a person.", lambda f: f["findingType"] == "PERSON" and any(
        word in str(f["matchedContent"]) for word in ("GmbH", "Ltd", "Annex", "Supplier", "Runbook", "Agreement")))
    ws.grants([("/security", "data-reader", "source", "customer_operations"),
               ("/customer-care", "data-reader", "source", "customer_operations")])


def questions() -> None:
    have = {i["title"] for i in ws._items(ws.admin.get("inquiries"))}
    for title, text, body in (
            ("Where do access keys and passwords lie around?", "Every secret in a file, a wiki page or a config.",
             {"detectorTypes": ["SECRETS", "YARA"]}),
            ("Which contracts process personal data without an agreement?", "GDPR Article 28 asks for one.",
             {"customDetectorKeys": ["contract_terms"], "findingTypeRegex": ["missing_processing_agreement"]}),
            ("Where are customers' bank accounts outside the database?", "IBANs in files and pages.",
             {"detectorTypes": ["PII"], "findingTypes": ["IBAN_CODE"]})):
        if title not in have:
            ws.as_("stefan.reiter").post("inquiries", {"title": title, "description": text, "matchAllSources": True, **body})
            print("inquiry:", title)


def cases() -> None:
    found, files = ws.all_findings(), ws.files()

    def where(*parts: str) -> list[dict]:
        ids = {i for n, i in files.items() if any(p in n for p in parts)}
        return [f for f in found if f["assetId"] in ids]

    def asset(part: str) -> str:
        return next(i for n, i in files.items() if part in n)

    secrets = [f for f in found if f["detectorType"] in ("SECRETS", "YARA")]
    copies = [f for f in where("customers_q3_final", "customers_backup", "mailing_list", "board_paper", "test-customers")
              if f["findingType"] == "IBAN_CODE"]
    ws.case(
        ws.as_("stefan.reiter"), "Exposed customer export and access keys in shared folders", "CRITICAL", "IN_PROGRESS",
        "On 4 December a partner told us that a folder with a customer list could be opened without a password.\\n\\n"
        "**What we know.** One export of 60 customers, made on 12 October for a campaign, was copied three times. Twelve of the "
        "customers are also in a board paper and six on a wiki page. The script that made it ran with an access key that is "
        "in the wiki and in a config file. The same scan found a second key and a database password.\\n\\n"
        "**What is done.** Both keys and the password are replaced, and the folder is closed. **Open:** delete the copies, and decide on the report "
        "to the data protection authority.".replace("\\n", "\n"),
        [*secrets, *copies],
        [(asset("customers_q3_final.csv"), "The first export. Open to everybody until 4 December."),
         (asset("customers_q3_final (1).csv"), "Same file, byte for byte."),
         (asset("customers_backup_v2.xlsx"), "Same customers, saved as a spreadsheet for the agency."),
         (asset("mailing_list.csv"), "Same customers without phone and bank account."),
         (asset("board_paper_october.pdf"), "Twelve of the customers, pasted into a board paper."),
         (asset("test-customers.md"), "Six of the customers, copied for a test system."),
         (asset("customer-export.md"), "The instructions, with the key."),
         (ws.asset(f"{CRM}.customers"), "Where the data came from.")],
        [("2026-10-12", "Customer export for the autumn campaign", "Run by hand with the key from the wiki."),
         ("2026-10-20", "Copy for the board paper", "Twelve rows pasted into the appendix."),
         ("2026-11-02", "Spreadsheet handed to the agency", "Saved as customers_backup_v2.xlsx."),
         ("2026-12-04", "A partner reports the open folder", "The folder is closed within the hour."),
         ("2026-12-05", "Keys and password replaced", "No use from outside was found."),
         ("2026-12-07", "All copies found", "Four lists, a board paper and a wiki page.")],
        [("SUPPORTED", "All copies come from one export", "Same 60 customers in the same order, the oldest file is of 12 October."),
         ("REFUTED", "The key was used from outside", "Every call with it came from the reporting host."),
         ("PROPOSED", "The agency still has a copy", "Asked on 9 December, no answer yet.")])

    contracts = [f for f in found if "missing_processing_agreement" in f["findingType"] or "uncapped" in f["findingType"]]
    ws.case(
        ws.steward, "Q4 inventory: personal data in forty supplier contracts", "MEDIUM", "IN_PROGRESS",
        "Which suppliers handle personal data, and is there an agreement under Article 28 GDPR? All forty contracts were read "
        "in one scan.\n\n**Result.** Twenty suppliers handle personal data. Six of them have no agreement. Seventeen of the forty "
        "contracts do not limit liability. Each finding points to the sentence in the contract.",
        contracts, [],
        [("2026-12-02", "Forty contracts scanned", "PDF and Word files in legal/contracts."),
         ("2026-12-08", "First letters sent", "To Dachsberg Systems and Eschental Solutions.")],
        [("SUPPORTED", "Dachsberg Systems and Eschental Solutions come first",
          "Both handle personal data without an agreement, and their liability is not limited.")])


def checks() -> None:
    ws.quality(f"{CRM}.customers", [
        {"name": "Each customer appears once", "dimension": "uniqueness", "type": "library", "metric": "duplicateValues",
         "columnName": "customer_id", "operator": "mustBe", "threshold": 0, "severity": "HIGH"},
        {"name": "Every customer has an e-mail", "dimension": "completeness", "type": "library", "metric": "nullValues",
         "columnName": "email", "operator": "mustBe", "threshold": 0, "severity": "MEDIUM",
         "businessImpact": "We could not inform this customer about the leak."}])
    ws.certify(f"{CRM}.customers", f"{CRM}.suppliers")


def activity() -> None:
    stefan, david = ws.as_("stefan.reiter"), ws.as_("david.okafor")
    files = "shared_files.shared_files_sales_campaign_2026.customers_q3_final"
    print(stefan.query(f"SELECT country, count(*) AS customers FROM {CRM}.customers GROUP BY 1"))
    print(david.query(f"SELECT full_name, email, iban FROM {CRM}.customers LIMIT 2"))
    print("export and master:", ws.admin.query(f"SELECT count(*) AS n FROM {files} f JOIN {CRM}.customers c USING (customer_id)"))


def meaning() -> None:
    ws.glossary("Incident terms", {
        "Shadow copy": "A file with data from a system of record that nobody maintains or deletes.",
        "Containment": "Closing the way data gets out: revoke the key, close the folder. Comes before clean-up.",
        "Processing agreement": "The contract Article 28 GDPR asks for when a supplier handles personal data for us.",
        "Personal data breach": "Personal data lost, changed or seen by somebody who should not. The authority is told within "
                                "72 hours unless there is no risk.",
        "Evidence": "A file or table kept with the case, with a note on what it proves.",
    })


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "questions", "cases", "checks", "meaning", "activity"])
