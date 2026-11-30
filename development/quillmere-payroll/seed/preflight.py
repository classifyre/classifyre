"""Check the Salesforce org before anything is written to it.

    uv run -q --with httpx python development/quillmere-payroll/seed/preflight.py

Each login gets a token; everything after that is a GET.
"""

from __future__ import annotations

from sf import Salesforce, SalesforceError

OBJECTS = ("Account", "Contact", "Lead", "Opportunity", "Case", "Report")
LIMITS = ("DataStorageMB", "FileStorageMB", "DailyApiRequests")
PERMISSIONS = (
    "PermissionsApiEnabled", "PermissionsCustomizeApplication", "PermissionsModifyMetadata",
    "PermissionsModifyAllData", "PermissionsViewAllData",
)


def attempt(label: str, work) -> None:  # type: ignore[no-untyped-def]
    try:
        work()
    except SalesforceError as error:
        print(f"  {label}: REFUSED {error}")


def check(login: str) -> None:
    print(f"\n== {login}")
    try:
        sf = Salesforce(login)  # type: ignore[arg-type]
    except SalesforceError as error:
        print(f"  sign-in: REFUSED {error}")
        return
    print(f"  signed in; scope: {sf.scope}")
    user_id = sf.identity_url.rstrip("/").rsplit("/", 1)[-1]

    def org() -> None:
        row = sf.query("SELECT Id, OrganizationType, IsSandbox FROM Organization")[0]
        print(f"  org: {row['Id']} {row['OrganizationType']} sandbox={row['IsSandbox']}")

    def who() -> None:
        row = sf.query(f"SELECT Id, Profile.Name, UserType FROM User WHERE Id = '{user_id}'")[0]
        print(f"  run-as user: {row['Id']} profile={(row.get('Profile') or {}).get('Name')} type={row['UserType']}")

    def permissions() -> None:
        # Effective system permissions: the profile's and every assigned permission set's.
        held: set[str] = set()
        for name in PERMISSIONS:
            rows = sf.query(
                "SELECT Id FROM PermissionSetAssignment "
                f"WHERE AssigneeId = '{user_id}' AND PermissionSet.{name} = true LIMIT 1"
            )
            if rows:
                held.add(name.removeprefix("Permissions"))
        print(f"  system permissions: {', '.join(sorted(held)) or 'none of those checked'}")

    def limits() -> None:
        data = sf.get("limits")
        for name in LIMITS:
            print(f"  {name}: {data.get(name)}")

    def objects() -> None:
        for name in OBJECTS:
            try:
                d = sf.get(f"sobjects/{name}/describe")
            except SalesforceError as error:
                print(f"  {name}: not visible ({error.status})")
                continue
            total = sf.get("query", q=f"SELECT COUNT() FROM {name}")["totalSize"]
            custom = [f["name"] for f in d["fields"] if f.get("custom")]
            print(f"  {name}: rows={total} create={d['createable']} update={d['updateable']} "
                  f"delete={d['deletable']} custom_fields={custom}")

    def verdict() -> None:
        # Object rights from describe, plus the system permissions that override them.
        writable = []
        for name in (s["name"] for s in sf.get("sobjects")["sobjects"]
                     if s["name"] in OBJECTS):
            d = sf.get(f"sobjects/{name}/describe")
            if d["createable"] or d["updateable"] or d["deletable"]:
                writable.append(name)
        print(f"  can write to: {writable or 'none of the demo objects'}")

    def custom_objects() -> None:
        names = [s["name"] for s in sf.get("sobjects")["sobjects"] if s.get("custom")]
        print(f"  custom objects: {names}")

    checks = [("objects", objects), ("custom objects", custom_objects), ("verdict", verdict)]
    if login == "writer":
        # A read-only user may see none of these.
        checks = [("org", org), ("user", who), ("permissions", permissions), ("limits", limits), *checks]
    for label, work in checks:
        attempt(label, work)

    if login == "writer":
        def automations() -> None:
            flows = sf.query(
                "SELECT ApiName, ProcessType, TriggerType FROM FlowDefinitionView "
                "WHERE IsActive = true AND NamespacePrefix = null"
            )
            print(f"  active flows: {[(f['ApiName'], f['TriggerType']) for f in flows]}")

        def triggers() -> None:
            rows = sf.query("SELECT Name, TableEnumOrId FROM ApexTrigger WHERE Status = 'Active'", tooling=True)
            print(f"  active Apex triggers: {[(r['Name'], r['TableEnumOrId']) for r in rows]}")

        def workflow() -> None:
            rows = sf.query("SELECT Name, TableEnumOrId FROM WorkflowRule", tooling=True)
            print(f"  workflow rules: {[(r['Name'], r['TableEnumOrId']) for r in rows]}")

        def assignment() -> None:
            rows = sf.query("SELECT Name, SobjectType, Active FROM AssignmentRule WHERE Active = true")
            print(f"  active assignment rules: {[(r['Name'], r['SobjectType']) for r in rows]}")

        for label, work in [("flows", automations), ("triggers", triggers),
                            ("workflow rules", workflow), ("assignment rules", assignment)]:
            attempt(label, work)


if __name__ == "__main__":
    check("writer")
    check("reader")
