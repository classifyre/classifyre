"""Seeds the lab's MongoDB for the QC6 checks: database ``shop`` with

* ``customers``: 600 documents with every type a query can meet;
* ``orders``: 300,000 small documents, indexed on ``customer_id``;
* ``drift``: a text field that is sometimes a number, an ObjectId, a UUID;
* ``open_orders``: a view;

and the login ``lab_reader``, which may only read ``shop``.

    uv run --no-project --with pymongo python seed_mongodb.py [host] [port]
"""

from __future__ import annotations

import datetime as dt
import sys
import uuid

from bson import Binary, Decimal128, Int64, ObjectId, Regex, Timestamp
from bson.datetime_ms import DatetimeMS
from pymongo import MongoClient

ADMIN = {"username": "root", "password": "Lab-mongo-Admin-1"}
READER = ("lab_reader", "Lab-mongo-Reader-1")
START = dt.datetime(2026, 1, 1, tzinfo=dt.UTC)
ORDERS = 300_000


def customer(n: int) -> dict[str, object]:
    return {
        "_id": ObjectId(f"{n:024x}"),
        "email": f"customer{n}@example.com",
        "name": f"Customer {n}" if n % 7 else None,
        "region": ("EU", "eu", "US")[n % 3],
        "age": 20 + n % 50,
        "score": n / 3 if n % 2 else n,
        "balance": Decimal128(f"{n}.10"),
        "visits": Int64(n * 10_000_000_000),
        "active": n % 2 == 0,
        "created": START + dt.timedelta(minutes=n, milliseconds=n),
        "contact": {"mail": f"office{n}@example.com", "since": START, "tags": ["a", n]},
        "tags": ["new", f"t{n % 5}"],
        "device": Binary.from_uuid(uuid.UUID(int=n)),
        "photo": Binary(b"\x00\xff\x10" * 5),
        "price.net": n,
        "$cost": n + 0.5,
    }


def drift(n: int) -> dict[str, object]:
    odd = {
        1: 5,
        2: 5.5,
        3: True,
        4: ObjectId("66f0c0ffee00000000000004"),
        5: Binary.from_uuid(uuid.UUID(int=5)),
        6: ["5"],
        7: {"a": 5},
        8: DatetimeMS(300_000_000_000_000),
        9: b"5",
        10: Regex("^5$"),
        11: None,
    }
    return {
        "_id": n,
        "value": odd.get(n, "5" if n % 2 else "x"),
        "at": Timestamp(1_767_225_600 + n, 1) if n < 5 else START + dt.timedelta(seconds=n),
    }


def main() -> None:
    host = sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1"
    port = int(sys.argv[2]) if len(sys.argv) > 2 else 27018
    client: MongoClient = MongoClient(host, port, **ADMIN)
    client.drop_database("shop")
    shop = client["shop"]
    shop["customers"].insert_many(customer(n) for n in range(1, 601))
    shop["drift"].insert_many(drift(n) for n in range(1, 201))
    for start in range(0, ORDERS, 20_000):
        shop["orders"].insert_many(
            {"_id": n, "customer_id": n % 600 + 1, "amount": n % 100 + 0.25, "open": n % 9 == 0}
            for n in range(start + 1, start + 20_001)
        )
    shop["orders"].create_index("customer_id")
    shop.command("create", "open_orders", viewOn="orders", pipeline=[{"$match": {"open": True}}])
    name, password = READER
    if client.admin.command("usersInfo", name)["users"]:
        client.admin.command("dropUser", name)
    client.admin.command(
        "createUser", name, pwd=password, roles=[{"role": "read", "db": "shop"}]
    )
    # Every statement is logged, so the smoke can show what was sent.
    shop.command("profile", 2)
    print({c: shop[c].estimated_document_count() for c in ("customers", "orders", "drift")})


if __name__ == "__main__":
    main()
