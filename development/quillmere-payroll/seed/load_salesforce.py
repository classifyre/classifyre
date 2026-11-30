"""Write Quillmere's records to Salesforce, as the ``writer`` login.

    python load_salesforce.py            # say what would be written
    python load_salesforce.py --apply    # upsert by Classifyre_Demo_Id__c

Safe to rerun: a record is matched by its own demo id, so nothing doubles and
no other record is ever touched. The org's duplicate rules stay in force.
"""

from __future__ import annotations

import sys
from typing import Any

import company
from schema import EXTERNAL_ID
from sf import API, Salesforce, SalesforceError

#: Parents first: the rest refer to them by demo id.
ORDER = ("Account", "Contact", "Lead", "Opportunity", "Case")
PARENTS = ("Account", "Contact")
BATCH = 200


def body(obj: str, row: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {"attributes": {"type": obj}}
    for field, value in row.items():
        if field in PARENTS:
            out[field] = {"attributes": {"type": field}, EXTERNAL_ID: value}
        else:
            out[field] = value
    return out


def upsert(sf: Salesforce, obj: str, rows: list[dict[str, Any]]) -> tuple[int, int]:
    created = updated = 0
    for at in range(0, len(rows), BATCH):
        batch = rows[at : at + BATCH]
        if not all(str(r[EXTERNAL_ID]).startswith(company.PREFIX) for r in batch):
            sys.exit(f"{obj}: a record without the kit's id prefix; nothing written")
        response = sf.http.patch(
            f"{sf.instance}/services/data/{API}/composite/sobjects/{obj}/{EXTERNAL_ID}",
            json={"allOrNone": True, "records": [body(obj, r) for r in batch]},
            headers={"Sforce-Auto-Assign": "FALSE"},
        )
        if response.status_code >= 400:
            raise SalesforceError(response.status_code, response.text, f"upsert {obj}")
        for row, result in zip(batch, response.json(), strict=True):
            if not result["success"]:
                errors = [(e["statusCode"], e["message"]) for e in result["errors"]]
                # Every other record of the batch only says it was rolled back.
                if all(code == "ALL_OR_NONE_OPERATION_ROLLED_BACK" for code, _ in errors):
                    continue
                sys.exit(f"{obj} {row[EXTERNAL_ID]}: {errors}")
            created += bool(result.get("created"))
            updated += not result.get("created")
    return created, updated


if __name__ == "__main__":
    data = company.everything()["salesforce"]
    if "--apply" not in sys.argv:
        print("would upsert:", {obj: len(data[obj]) for obj in ORDER})
        sys.exit()
    sf = Salesforce("writer")
    for obj in ORDER:
        print(f"{obj}: created %d, updated %d" % upsert(sf, obj, data[obj]))
