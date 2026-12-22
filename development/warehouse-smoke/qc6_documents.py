"""Personal data in a document or graph store is masked for a reader (QC6).

    uv run --no-project --with httpx --with pyarrow --with neo4j python qc6_documents.py
"""

from __future__ import annotations

import sys
import time

import httpx
from neo4j import GraphDatabase
from qc6_common import PII, Api, check, finish, scan, tables_of, workspace

MEILI, KEY = "http://localhost:17700", "lab-meili-master-key-0123456789"
PEOPLE = [
    {
        "id": i,
        "city": ["Graz", "Bern", "Lyon"][i % 3],
        "email": f"maria.keller{i}@example.com",
        "contact": {"mail": f"office{i}@example.com", "floor": i},
    }
    for i in range(1, 31)
]


def seed() -> None:
    with httpx.Client(base_url=MEILI, headers={"Authorization": f"Bearer {KEY}"}) as http:
        http.delete("/indexes/qc6_people")
        task = http.post("/indexes/qc6_people/documents?primaryKey=id", json=PEOPLE).json()["taskUid"]
        for _ in range(100):
            if http.get(f"/tasks/{task}").json()["status"] in ("succeeded", "failed"):
                break
            time.sleep(0.2)
    for _ in range(30):
        try:
            with GraphDatabase.driver("bolt://localhost:17687", auth=("neo4j", "lab-neo4j-pass")) as db:
                db.execute_query("MATCH (n:Qc6Person) DETACH DELETE n")
                db.execute_query(
                    "UNWIND $rows AS r CREATE (n:Qc6Person {id: r.id, city: r.city, email: r.email})",
                    rows=[{k: p[k] for k in ("id", "city", "email")} for p in PEOPLE],
                )
            return
        except Exception as error:  # still starting
            print("  (neo4j:", str(error)[:60], ")")
            time.sleep(2)


SOURCES = {
    "QC6 Meilisearch": ("qc6_people", {
        "type": "MEILISEARCH",
        "required": {"auth_mode": "API_KEY", "url": "http://lab-meilisearch.classifyre-dev.svc:7700"},
        "masked": {"api_key": KEY},
        "optional": {"scope": {"include_indices": ["qc6_people"]}},
    }),
    "QC6 Neo4j": ("qc6person", {
        "type": "NEO4J",
        "required": {"uri": "bolt://lab-neo4j.classifyre-dev.svc:7687", "database": "neo4j"},
        "masked": {"username": "neo4j", "password": "lab-neo4j-pass"},
        "optional": {"scope": {"include_labels": ["Qc6Person"], "include_relationships": False}},
    }),
}


def main() -> None:
    admin, reader = Api("qc5.admin"), Api("qc5.reader")
    if "--check" not in sys.argv:
        workspace(admin)
        seed()
    for name, (table, config) in SOURCES.items():
        body = {"type": config["type"], "name": name, "config": {
            **config, "sampling": {"strategy": "ALL", "rows_per_page": 50}, "detectors": PII}}
        if "--check" not in sys.argv:
            scan(admin, body)
        found = tables_of(reader, name).get(table)
        if not check(f"{name}: the reader may query it", bool(found and found["canQuery"]), found):
            continue
        columns = {c["name"]: c for c in found["columns"]}
        check(f"{name}: email is masked in the catalog", columns["email"].get("access") == "mask", columns["email"])
        nested = ", contact" if "contact" in columns else ""
        _, rows, _ = reader.query(f"SELECT city, email{nested} FROM {found['sqlName']} WHERE id = 1")
        check(f"{name}: no e-mail reaches the reader", "@example.com" not in str(rows), rows)
        check(f"{name}: other fields do", rows and rows[0]["city"] == "Bern", rows)
    finish()


if __name__ == "__main__":
    main()
