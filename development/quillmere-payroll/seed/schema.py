"""The kit's Salesforce fields and its two permission sets.

    python schema.py            # ask Salesforce to validate; changes nothing
    python schema.py --apply    # validate, then deploy
    python schema.py --assign   # give each permission set to its one user

Everything is one Metadata API package: it all deploys or none of it does.
``MANIFEST`` is the complete list of what the kit adds; teardown removes
nothing that is not in it. There is no custom object: small editions allow
none, and a request to change a client's bank account is a Case anyway.
"""

from __future__ import annotations

import io
import json
import sys
import time
import zipfile
from xml.sax.saxutils import escape

from sf import API, Salesforce, SalesforceError

NS = "http://soap.sforce.com/2006/04/metadata"
VERSION = API.removeprefix("v")
EXTERNAL_ID = "Classifyre_Demo_Id__c"
SEED_SET, READ_SET = "Quillmere_seed", "Quillmere_read"
REGIONS = ("West", "Central", "East", "UK")
STANDARD = ("Account", "Contact", "Lead", "Opportunity", "Case")


def text(name: str, label: str, length: int = 40, extra: str = "") -> tuple[str, str]:
    return name, f"<label>{label}</label><type>Text</type><length>{length}</length>{extra}"


def picklist(name: str, label: str, values: tuple[str, ...]) -> tuple[str, str]:
    items = "".join(
        f"<value><fullName>{escape(v)}</fullName><default>false</default><label>{escape(v)}</label></value>"
        for v in values
    )
    return name, (f"<label>{label}</label><type>Picklist</type><valueSet><restricted>true</restricted>"
                  f"<valueSetDefinition><sorted>false</sorted>{items}</valueSetDefinition></valueSet>")


DEMO_ID = text(EXTERNAL_ID, "Classifyre Demo Id", 40, "<externalId>true</externalId><unique>true</unique>"
               "<caseSensitive>false</caseSensitive>")
CUSTOMER = text("Customer_Ref__c", "Customer Ref", 20)
REGION = picklist("Region__c", "Region", REGIONS)

FIELDS: dict[str, list[tuple[str, str]]] = {
    "Account": [DEMO_ID, CUSTOMER, REGION, text("Bank_Change_Code__c", "Bank Change Code", 20),
                ("Billing_Email__c", "<label>Billing Email</label><type>Email</type>")],
    "Contact": [DEMO_ID, CUSTOMER, REGION],
    "Lead": [DEMO_ID, REGION],
    "Opportunity": [DEMO_ID, CUSTOMER, REGION,
                    ("Discount_Floor__c", "<label>Discount Floor</label><type>Percent</type>"
                                          "<precision>5</precision><scale>2</scale>")],
    # Requests to change the account a client's payroll is paid from.
    "Case": [DEMO_ID, CUSTOMER, REGION, text("Routing_Number__c", "Routing Number", 20),
             text("Account_Number__c", "Account Number", 40)],
}

#: Everything the kit adds to the org, and all teardown may remove.
MANIFEST = {
    "fields": [f"{o}.{name}" for o in STANDARD for name, _ in FIELDS[o]],
    "permission_sets": [SEED_SET, READ_SET],
}

#: Standard fields the demo reads. Kept only where Salesforce lets a
#: permission set grant them (required fields are always visible).
READS = {
    "Account": ["Type", "Industry", "Phone", "Website", "NumberOfEmployees", "BillingAddress", "Description"],
    "Contact": ["AccountId", "Email", "Phone", "MobilePhone", "Title", "MailingAddress"],
    "Lead": ["Email", "Phone", "Title", "LeadSource", "Address"],
    "Opportunity": ["AccountId", "Amount", "Probability", "Type", "NextStep", "Description", "LeadSource"],
    "Case": ["AccountId", "ContactId", "Subject", "Description", "Priority", "Origin", "Type", "Reason"],
}


def grantable(sf: Salesforce) -> list[str]:
    out = []
    for obj, wanted in READS.items():
        fields = {f["name"]: f for f in sf.get(f"sobjects/{obj}/describe")["fields"]}
        out += [f"{obj}.{n}" for n in wanted if n in fields and fields[n]["permissionable"]]
    return out


def object_xml(name: str) -> str:
    fields = "".join(f"<fields><fullName>{n}</fullName>{body}</fields>" for n, body in FIELDS[name])
    return f'<?xml version="1.0" encoding="UTF-8"?><CustomObject xmlns="{NS}">{fields}</CustomObject>'


def permission_set_xml(label: str, *, edit: bool, standard_fields: list[str]) -> str:
    def flag(value: bool) -> str:
        return "true" if value else "false"

    custom = [f"{o}.{n}" for o, fields in FIELDS.items() for n, _ in fields]
    fields = sorted(custom if edit else custom + standard_fields)
    field_xml = "".join(
        f"<fieldPermissions><editable>{flag(edit)}</editable><field>{f}</field>"
        "<readable>true</readable></fieldPermissions>" for f in fields)
    # The seed user is an administrator: it already has the objects, and needs
    # only the new fields.
    objects = [] if edit else STANDARD
    object_perms = "".join(
        "<objectPermissions><allowCreate>false</allowCreate><allowDelete>false</allowDelete>"
        "<allowEdit>false</allowEdit><allowRead>true</allowRead>"
        f"<modifyAllRecords>false</modifyAllRecords><object>{o}</object>"
        "<viewAllRecords>true</viewAllRecords></objectPermissions>" for o in sorted(objects))
    users = "" if edit else "".join(
        f"<userPermissions><enabled>true</enabled><name>{n}</name></userPermissions>"
        for n in ("ApiEnabled", "RunReports"))
    return (f'<?xml version="1.0" encoding="UTF-8"?><PermissionSet xmlns="{NS}">{field_xml}'
            f"<hasActivationRequired>false</hasActivationRequired><label>{label}</label>"
            f"{object_perms}{users}</PermissionSet>")


def package(sf: Salesforce) -> bytes:
    def types(name: str, members: list[str]) -> str:
        return "<types>" + "".join(f"<members>{m}</members>" for m in members) + f"<name>{name}</name></types>"

    manifest = (f'<?xml version="1.0" encoding="UTF-8"?><Package xmlns="{NS}">'
                + types("CustomField", MANIFEST["fields"])
                + types("PermissionSet", MANIFEST["permission_sets"])
                + f"<version>{VERSION}</version></Package>")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        z.writestr("package.xml", manifest)
        for obj in FIELDS:
            z.writestr(f"objects/{obj}.object", object_xml(obj))
        z.writestr(f"permissionsets/{SEED_SET}.permissionset",
                   permission_set_xml("Quillmere seed", edit=True, standard_fields=[]))
        z.writestr(f"permissionsets/{READ_SET}.permissionset",
                   permission_set_xml("Quillmere read", edit=False, standard_fields=grantable(sf)))
    return buffer.getvalue()


def deploy(sf: Salesforce, data: bytes, *, check_only: bool) -> bool:
    # No testLevel: a production org decides itself which tests a deploy runs.
    options = {"deployOptions": {"checkOnly": check_only, "rollbackOnError": True, "singlePackage": True}}
    base = f"{sf.instance}/services/data/{API}/metadata/deployRequest"
    response = sf.http.post(base, files={
        "json": (None, json.dumps(options), "application/json"),
        "file": ("deploy.zip", data, "application/zip"),
    })
    if response.status_code >= 400:
        raise SalesforceError(response.status_code, response.text, "deploy")
    request = response.json()["id"]
    while True:
        result = sf.get(f"{base}/{request}", includeDetails="true")["deployResult"]
        if result["done"]:
            break
        time.sleep(3)
    mode = "validate" if check_only else "deploy"
    print(f"{mode}: {result['status']} ({result['numberComponentsDeployed']}/"
          f"{result['numberComponentsTotal']} components, {result['numberComponentErrors']} errors)")
    failures = (result.get("details") or {}).get("componentFailures") or []
    for failure in failures if isinstance(failures, list) else [failures]:
        print(f"  {failure['fullName']}: {failure['problem']}")
    return bool(result["success"])


def assign(writer: Salesforce) -> None:
    """Seed set to the writer's user, read set to the reader's, never the other way round."""
    reader = Salesforce("reader")
    users = {name: sf.identity_url.rstrip("/").rsplit("/", 1)[-1]
             for name, sf in (("writer", writer), ("reader", reader))}
    if users["writer"] == users["reader"]:
        sys.exit("The two apps run as one user; nothing assigned.")
    sets = {r["Name"]: r["Id"] for r in writer.query(
        f"SELECT Id, Name FROM PermissionSet WHERE Name IN ('{SEED_SET}', '{READ_SET}')")}
    for name, user in ((SEED_SET, users["writer"]), (READ_SET, users["reader"])):
        have = writer.query("SELECT Id FROM PermissionSetAssignment WHERE "
                            f"AssigneeId = '{user}' AND PermissionSetId = '{sets[name]}'")
        if have:
            print(f"{name}: already assigned")
            continue
        response = writer.http.post(
            f"{writer.instance}/services/data/{API}/sobjects/PermissionSetAssignment",
            json={"AssigneeId": user, "PermissionSetId": sets[name]})
        if response.status_code >= 400:
            raise SalesforceError(response.status_code, response.text, f"assign {name}")
        print(f"{name}: assigned to {user}")


if __name__ == "__main__":
    sf = Salesforce("writer")
    if "--assign" in sys.argv:
        assign(sf)
        sys.exit()
    data = package(sf)
    if not deploy(sf, data, check_only=True):
        sys.exit(1)
    if "--apply" in sys.argv and not deploy(sf, data, check_only=False):
        sys.exit(1)
