"""Business objects from the glossary to a table that holds them.

    ./run.sh objects_check.py

Writes Customer and Order line with their value types, publishes that the
tables of shop_numbers hold them, and tries what must not work.
"""

from __future__ import annotations

import sys
from typing import Any

from api_check import Product, failed, model, ok
from lab import COLM, EDDA, NOOR, PETRA, SIGNE, SLUG, TILO
from sc import Api, ApiError

admin, owner = Api(SIGNE, SLUG), Api(TILO, SLUG)


def refused(name: str, words: str, method: str, path: str, body: Any = None, api: Api = admin) -> None:
    try:
        ok(name, False, api.call(method, path, body))
    except ApiError as error:
        ok(name, words in error.text, error)


def term(key: str) -> dict[str, Any] | None:
    found = admin.raw("GET", f"glossary/terms/{key}")
    return dict(found.json()) if found.status_code == 200 else None


def write(name: str, key: str, definition: str, **more: Any) -> dict[str, Any]:
    old = term(key)
    if old:
        more.pop("properties", None)
    return dict(admin.post("glossary", {"term": name, "key": key, "definition": definition, "kind": "CONCEPT",
                                        **({"id": old["id"]} if old else {}), **more}))


def drop(key: str) -> None:
    if old := term(key):
        admin.call("DELETE", f"glossary/{old['id']}")


def rules() -> None:
    drop("supplier"), drop("supplier-region")
    refused("an approved object needs an identity", "identifies it", "POST", "glossary",
            {"term": "Supplier", "key": "supplier", "modelKind": "OBJECT", "status": "APPROVED"})
    ok("and nothing was written", term("supplier") is None)
    draft = write("Supplier", "supplier", "Who sells to us.", modelKind="OBJECT")
    ok("without a status it waits as a draft", draft["status"] == "DRAFT", draft)
    refused("which cannot be approved", "identifies it", "POST", f"glossary/{draft['id']}/approve")
    refused("a wrong name is refused", "small letters", "POST", "glossary/terms/supplier/properties",
            {"label": "Tax", "name": "Tax No", "baseType": "TEXT"})
    refused("so is an unknown type", "baseType", "POST", "glossary/terms/supplier/properties",
            {"label": "Tax", "baseType": "MONEY"})
    for body in ({"label": "Number", "baseType": "TEXT", "identifies": True}, {"label": "Region", "baseType": "TEXT"}):
        admin.post("glossary/terms/supplier/properties", {**body, "status": "DRAFT"})
    queue = admin.get("glossary/proposals?take=200")["items"]
    seen = [(q["kind"], q.get("title")) for q in queue if "upplier" in str(q)]
    ok("the object and its properties are in the review queue",
       sorted(kind for kind, _ in seen) == ["PROPERTY", "PROPERTY", "TERM"], seen)
    print("    ", admin.get("glossary/proposals/counts"))
    first = next(q for q in queue if q["kind"] == "TERM" and "upplier" in str(q))
    admin.post("glossary/proposals/decide", {"kind": "TERM", "id": first["id"], "decision": "accept"})
    after = admin.get("glossary/terms/supplier/properties")
    ok("approving it approves what identifies it, and only that",
       after["identified"] and [(p["name"], p["status"]) for p in after["properties"]]
       == [("number", "APPROVED"), ("region", "DRAFT")], after)
    left = next(q for q in admin.get("glossary/proposals?kind=PROPERTY&take=200")["items"] if "upplier" in str(q))
    admin.post("glossary/proposals/decide", {"kind": "PROPERTY", "id": left["id"], "decision": "accept"})
    ok("the other one follows on its own",
       [p["status"] for p in admin.get("glossary/terms/supplier/properties")["properties"]] == ["APPROVED"] * 2)
    refused("a reader changes nothing", "403", "POST", "glossary/terms/supplier/properties",
            {"label": "X", "baseType": "TEXT"}, Api(PETRA, SLUG))
    drop("supplier")


def objects() -> None:
    """The glossary of the lab; the tables hold these."""
    write("Customer number", "customer-number", "The number the shop gives a customer.", modelKind="VALUE", valueBase="INTEGER")
    write("Sales region", "sales-region", "The part of the market a customer belongs to.", modelKind="VALUE", valueBase="TEXT")
    write("Net amount", "net-amount", "Money without tax, in euros.", modelKind="VALUE", valueBase="DECIMAL")
    write("Customer", "customer", "Somebody who has bought from us at least once.", modelKind="OBJECT", properties=[
        {"label": "Number", "valueTerm": "customer-number", "identifies": True},
        {"label": "Region", "valueTerm": "sales-region", "reading": "{object} belongs to {value}"}])
    write("Order line", "order-line", "One product in one order.", modelKind="OBJECT", properties=[
        {"label": "Number", "baseType": "INTEGER", "identifies": True},
        {"label": "Ordered by", "valueTerm": "customer", "reading": "{object} is ordered by {value}"},
        {"label": "Net amount", "valueTerm": "net-amount"}])
    seen = admin.get("glossary/model")
    ok("the model has both objects and their value types",
       {"customer", "order-line"} <= {o["key"] for o in seen["objects"]}
       and {"customer-number", "sales-region", "net-amount"} <= {v["key"] for v in seen["valueTypes"]}, seen)
    reads = [p["readsAs"] for p in admin.get("glossary/terms/order-line/properties")["properties"]]
    ok("properties read as sentences", "Order line is ordered by Customer" in reads, reads)
    ok("a value type says who uses it",
       [u["from"]["key"] for u in admin.get("glossary/terms/customer/properties")["usedBy"]] == ["order-line"])
    refused("a value type in use stays", "Customer › Number", "DELETE", f"glossary/{term('customer-number')['id']}")


def holds() -> None:
    p = Product("shop_numbers")
    found = {h["term"]: h for h in owner.get(f"data-products/{p.id}/semantics/suggestions")["holds"]}
    ok("both tables are recognized, and returns are no customers", set(found) == {"Customer", "Order line"}
       and found["Customer"]["table"] == p.port["customers"], found)
    named = {q["id"]: q["name"] for key in ("customer", "order-line")
             for q in admin.get(f"glossary/terms/{key}/properties")["properties"]}
    print("    ", {t: {named[i]: c for i, c in h["properties"].items()} for t, h in found.items()})

    semantics = model(p.port)
    lines, customers = p.port["order_lines"], p.port["customers"]
    ids = {(k, q["name"]): q["id"] for k in ("customer", "order-line")
           for q in admin.get(f"glossary/terms/{k}/properties")["properties"]}
    semantics["tables"][customers]["holds"] = {"termKey": "customer", "properties": {ids["customer", "region"]: "region"}}
    ok("a table without the identity has a problem",
       [x["code"] for x in p.save(semantics)["problems"]] == ["object_column_missing"])
    semantics["tables"][customers]["holds"] = {"termKey": "churn", "properties": {}}
    ok("an unknown object, too", [x["code"] for x in p.save(semantics)["problems"]] == ["object_unknown"])
    semantics["tables"][customers]["holds"] = {"termKey": "customer", "properties": {
        ids["customer", "number"]: "customer_id", ids["customer", "region"]: "region"}}
    semantics["tables"][lines]["holds"] = {"termKey": "order-line", "properties": {
        ids["order-line", "number"]: "order_line_id", ids["order-line", "ordered_by"]: "customer_id",
        ids["order-line", "net_amount"]: "net_amount"}}
    draft = p.save(semantics)
    if draft["next"]:
        ok("saying what tables hold is a patch", draft["next"]["bump"] == "patch", draft["next"])
        checked = p.check()
        ok("the check passes", checked["check"]["status"] == "passed", checked["check"]["problems"])
        p.publish()
    seen = owner.get(f"data-products/{p.id}/metrics")
    table = next(t for t in seen["tables"] if t["id"] == customers)
    ok("readers see what the table holds", table["holds"]["term"] == "Customer"
       and next(c for c in table["columns"] if c["name"] == "region")["label"] == "Region", table)


def readers() -> None:
    for who in (TILO, PETRA, COLM, NOOR):
        held = Api(who, SLUG).get("data-products/held-objects?term=customer")
        ok(f"{who} finds the table that holds customers",
           [(h["product"]["slug"], h["table"]["name"]) for h in held] == [("shop_numbers", "customers")], held)
    try:
        ok("edda.ruiter sees nothing", Api(EDDA, SLUG).get("data-products/held-objects") == [])
    except ApiError as error:
        ok("edda.ruiter sees nothing", error.status in (403, 404), error)
    customer = term("customer")
    assert customer
    refused("an object that a table holds stays an object", "Shop numbers", "POST", "glossary",
            {"id": customer["id"], "term": "Customer", "modelKind": None})
    refused("and in the glossary", "Shop numbers", "DELETE", f"glossary/{customer['id']}")


def rename() -> None:
    customer = term("customer")
    assert customer
    p = Product("shop_numbers")
    admin.post("glossary", {"id": customer["id"], "term": "Client", "key": "client"})
    try:
        held = owner.get("data-products/held-objects?term=client")
        ok("a renamed object is still held", [h["term"] for h in held] == ["Client"], held)
        ok("without a problem in the product", p.draft()["problems"] == [])
        reads = [x["readsAs"] for x in admin.get("glossary/terms/order-line/properties")["properties"]]
        ok("and the sentences follow", "Order line is ordered by Client" in reads, reads)
        ok("the old key still leads to it", len(owner.get("data-products/held-objects?term=customer")) == 1)
    finally:
        admin.post("glossary", {"id": customer["id"], "term": "Customer", "key": "customer"})


if __name__ == "__main__":
    for step in (rules, objects, holds, readers, rename):
        print(f"── {step.__name__}")
        step()
    print("all fine" if not failed else f"{len(failed)} failed: {failed}")
    sys.exit(bool(failed))
