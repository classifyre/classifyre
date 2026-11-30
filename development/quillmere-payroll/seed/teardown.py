"""Take the kit's records, and only those, out of Salesforce again.

    python teardown.py                     # list what would go; changes nothing
    python teardown.py --records           # delete the kit's records
    python teardown.py --records --schema  # then its fields and permission sets

A record belongs to the kit when its Classifyre_Demo_Id__c starts with the
kit's prefix; every id is checked again before it is sent. Schema is removed
only from ``schema.MANIFEST``. Runs as the ``writer`` login. Classifyre's
workspace and the lab's tables are not touched.
"""

from __future__ import annotations

import io
import sys
import zipfile
from typing import Any

import company
from load_salesforce import ORDER
from schema import EXTERNAL_ID, MANIFEST, NS, VERSION, deploy
from sf import API, Salesforce, SalesforceError

BATCH = 200


def kit_records(sf: Salesforce, obj: str) -> list[dict[str, Any]]:
    rows = sf.query(f"SELECT Id, {EXTERNAL_ID} FROM {obj} WHERE {EXTERNAL_ID} LIKE '{company.PREFIX}%'")
    # LIKE reads some characters as wildcards: compare the prefix exactly too.
    return [r for r in rows if str(r.get(EXTERNAL_ID) or "").startswith(company.PREFIX)]


def delete(sf: Salesforce, obj: str, rows: list[dict[str, Any]]) -> int:
    done = 0
    for at in range(0, len(rows), BATCH):
        ids = ",".join(r["Id"] for r in rows[at : at + BATCH])
        response = sf.http.delete(f"{sf.instance}/services/data/{API}/composite/sobjects",
                                  params={"ids": ids, "allOrNone": "true"})
        if response.status_code >= 400:
            raise SalesforceError(response.status_code, response.text, f"delete {obj}")
        failed = [r for r in response.json() if not r["success"]]
        if failed:
            sys.exit(f"{obj}: {failed[0]['errors']}; this batch was rolled back")
        done += len(response.json())
    return done


def remove_schema(sf: Salesforce) -> bool:
    def types(name: str, members: list[str]) -> str:
        return "<types>" + "".join(f"<members>{m}</members>" for m in members) + f"<name>{name}</name></types>"

    def package(body: str) -> str:
        return (f'<?xml version="1.0" encoding="UTF-8"?><Package xmlns="{NS}">{body}'
                f"<version>{VERSION}</version></Package>")

    # An assigned permission set cannot be deleted: end its assignments first.
    names = ", ".join(f"'{n}'" for n in MANIFEST["permission_sets"])
    for row in sf.query(f"SELECT Id FROM PermissionSetAssignment WHERE PermissionSet.Name IN ({names})"):
        response = sf.http.delete(f"{sf.instance}/services/data/{API}/sobjects/PermissionSetAssignment/{row['Id']}")
        if response.status_code >= 400:
            raise SalesforceError(response.status_code, response.text, "end assignment")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as z:
        z.writestr("package.xml", package(""))
        z.writestr("destructiveChanges.xml", package(
            types("PermissionSet", MANIFEST["permission_sets"]) + types("CustomField", MANIFEST["fields"])))
    return deploy(sf, buffer.getvalue(), check_only=False)


if __name__ == "__main__":
    sf = Salesforce("writer")
    found = {obj: kit_records(sf, obj) for obj in ORDER}
    print("kit records:", {obj: len(rows) for obj, rows in found.items()})
    print("kit schema: ", MANIFEST)
    if "--records" not in sys.argv:
        if "--schema" in sys.argv:
            sys.exit("--schema needs --records: the records are found by one of its fields")
        print("nothing changed")
        sys.exit()
    for obj in reversed(ORDER):  # children first
        print(f"{obj}: deleted {delete(sf, obj, found[obj])}")
    if "--schema" in sys.argv and not remove_schema(sf):
        sys.exit(1)
