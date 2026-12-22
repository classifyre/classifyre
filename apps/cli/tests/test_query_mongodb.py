"""MongoDB collections in SQL (``src/query/connectors/mongodb.py``).

The client is a stand-in that records what it was asked and can refuse; the
session, views, masks and local filter are the real ones. That MongoDB itself
keeps every row a sent condition must keep is checked against a real server by
development/warehouse-smoke/qc6_mongodb.py.
"""

from __future__ import annotations

import datetime as dt
import uuid
from decimal import Decimal
from typing import Any

import pytest

pytest.importorskip("duckdb")
pa = pytest.importorskip("pyarrow")
pytest.importorskip("sqlglot")
pytest.importorskip("pymongo")

from bson import Binary, Decimal128, Int64, ObjectId, Timestamp  # noqa: E402
from pymongo.errors import OperationFailure, ServerSelectionTimeoutError  # noqa: E402

from src.query.connectors.mongodb import _projection, mongodb_filter  # noqa: E402
from src.query.predicate import Predicate  # noqa: E402
from src.query.runner import run_query  # noqa: E402
from src.sources.mongodb.source import CollectionRef, MongoDBSource  # noqa: E402
from src.utils.bson_values import bson_document  # noqa: E402
from src.utils.document_columns import DECIMAL, record_columns  # noqa: E402

UTC = dt.UTC
OID = "66f0c0ffee00000000000001"
KINDS = {
    "_id": "VARCHAR",
    "name": "VARCHAR",
    "age": "BIGINT",
    "score": "DOUBLE",
    "balance": DECIMAL,
    "active": "BOOLEAN",
    "at": "TIMESTAMP WITH TIME ZONE",
    "contact": "JSON",
    "a.b": "BIGINT",
    "$cost": "BIGINT",
}


def one(column: str, op: Any, value: Any) -> dict[str, Any]:
    return mongodb_filter((Predicate(column, op, value),), KINDS)[0]


# ── values ─────────────────────────────────────────────────────────────


def test_a_document_reads_the_same_for_scan_and_sql() -> None:
    document = {
        "_id": ObjectId(OID),
        "device": Binary.from_uuid(uuid.UUID(int=7)),
        "photo": Binary(b"\x00\xff\x10"),
        "balance": Decimal128("12.50"),
        "visits": Int64(5),
        "created": dt.datetime(2026, 1, 2, 3, 4, 5),
        "internal": Timestamp(1_767_225_600, 1),
        "contact": {"id": ObjectId(OID), "sum": Decimal128("1.10"), "at": dt.datetime(2026, 1, 1)},
        "ids": [ObjectId(OID)],
        "gone": None,
    }
    read = bson_document(document)
    assert read == {
        "_id": OID,
        "device": "00000000-0000-0000-0000-000000000007",
        "photo": "<3 bytes>",
        "balance": Decimal("12.50"),
        "visits": 5,
        "created": dt.datetime(2026, 1, 2, 3, 4, 5, tzinfo=UTC),
        "internal": dt.datetime(2026, 1, 1, tzinfo=UTC),
        "contact": {"id": OID, "sum": "1.10", "at": "2026-01-01T00:00:00+00:00"},
        "ids": [OID],
        "gone": None,
    }
    assert {c["name"]: c["type"] for c in record_columns([read])} == {
        "_id": "VARCHAR",
        "device": "VARCHAR",
        "photo": "VARCHAR",
        "balance": DECIMAL,
        "visits": "BIGINT",
        "created": "TIMESTAMP WITH TIME ZONE",
        "internal": "TIMESTAMP WITH TIME ZONE",
        "contact": "JSON",
        "ids": "VARCHAR[]",
        "gone": "VARCHAR",
    }


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        ([Decimal("1.5"), 3], DECIMAL),
        ([Decimal("1e27")], DECIMAL),
        ([Decimal("1e28")], "VARCHAR"),
        ([Decimal("0.00000000001")], "VARCHAR"),
        ([Decimal("NaN")], "VARCHAR"),
        ([Decimal("1.5"), 0.1], "JSON"),
    ],
)
def test_decimals_are_exact_or_text(values: list[Any], expected: str) -> None:
    assert record_columns({"v": v} for v in values)[0]["type"] == expected


# ── conditions ─────────────────────────────────────────────────────────


def test_values_are_operands_never_operators() -> None:
    assert one("age", "=", 5) == {"age": {"$eq": 5}}
    assert one("active", "!=", True) == {"active": {"$ne": True}}
    assert one("balance", "<", Decimal("1.50")) == {"balance": {"$lt": Decimal128("1.5")}}
    assert one("name", ">", "$where")["$or"][0] == {"name": {"$gt": "$where"}}


def test_text_also_lets_through_what_reads_as_text() -> None:
    branches = one("name", "=", "5")["$or"]
    assert branches[0] == {"name": {"$in": ["5"]}}
    assert "number" in branches[1]["name"]["$type"]
    # ObjectIds and UUIDs are left out only where they are compared themselves.
    assert "objectId" not in branches[1]["name"]["$type"]
    assert {"$lt", "$gt"} == {op for b in branches[2:] for op in b["name"]}
    assert {"objectId", "binData"} <= set(one("name", ">", "a")["$or"][-1]["name"]["$type"])


def test_an_id_is_sent_as_text_and_as_what_it_reads_as() -> None:
    assert one("_id", "=", OID)["$or"][0] == {"_id": {"$in": [OID, ObjectId(OID)]}}
    assert one("_id", ">=", OID)["$or"][1] == {"_id": {"$gte": ObjectId(OID)}}
    # Upper case is not how an ObjectId reads.
    assert one("_id", "=", OID.upper())["$or"][0] == {"_id": {"$in": [OID.upper()]}}
    text = str(uuid.UUID(int=9))
    assert one("_id", "in", (text, "x"))["$or"][0] == {
        "_id": {"$in": [text, "x", Binary(uuid.UUID(text).bytes, 4)]}
    }


def test_times_finer_than_a_millisecond_only_widen_the_bound() -> None:
    fine = dt.datetime(2026, 1, 1, 0, 0, 0, 1500, tzinfo=UTC)
    floor, ceiling = fine.replace(microsecond=1000), fine.replace(microsecond=2000)
    assert one("at", "<", fine)["$or"][0] == {"at": {"$lt": ceiling}}
    assert one("at", ">=", fine)["$or"][0] == {"at": {"$gte": floor}}
    assert one("at", "=", fine) == {}
    assert one("at", "=", floor)["$or"][0] == {"at": {"$eq": floor}}
    assert one("at", "=", floor)["$or"][1] == {"at": {"$type": "timestamp"}}


@pytest.mark.parametrize(
    ("column", "op", "value"),
    [
        ("score", "=", 9007199254740993),  # rounded by SQL, exact in MongoDB
        ("score", "<", float("inf")),
        ("contact", "=", "{}"),
        ("a.b", "=", 1),
        ("$cost", "=", 1),
        ("unrecorded", "=", 1),
        ("age", "in", tuple(range(6000))),
    ],
)
def test_a_condition_mongodb_would_read_differently_stays_here(
    column: str, op: Any, value: Any
) -> None:
    assert mongodb_filter((Predicate(column, op, value),), KINDS) == ({}, [])


def test_a_projection_names_only_plain_fields() -> None:
    assert _projection(("age",)) == {"age": 1, "_id": 0}
    assert _projection(("age", "_id")) == {"age": 1, "_id": 1}
    for name in ("a.b", "$cost", ""):
        assert _projection(("age", name)) is None
    assert _projection(None) is None


# ── queries ────────────────────────────────────────────────────────────


class _Client:
    def __init__(self, documents: list[dict[str, Any]], refuse: Any = None) -> None:
        self.documents, self.refuse = documents, refuse
        self.finds: list[tuple[Any, Any, dict[str, Any]]] = []
        self.pings = 0
        self.admin = self

    def __getitem__(self, _name: str) -> _Client:
        return self

    def command(self, _name: str) -> None:
        self.pings += 1
        if isinstance(self.refuse, ServerSelectionTimeoutError):
            raise self.refuse

    def find(self, where: Any, projection: Any, **options: Any) -> Any:
        self.finds.append((where, projection, options))
        return self._cursor(where)

    def aggregate(self, _pipeline: Any, **_options: Any) -> list[dict[str, Any]]:
        return self.documents

    def _cursor(self, where: Any) -> Any:
        if self.refuse is not None and (where or self.refuse.code != 167):
            raise self.refuse
        yield from self.documents

    def close(self) -> None:
        """Nothing is open."""


DOCUMENTS = [
    {"_id": ObjectId(f"{n:024x}"), "email": f"user{n}@example.com", "age": n, "note": "x"}
    for n in range(2500)
]


@pytest.fixture()
def ask(monkeypatch: pytest.MonkeyPatch) -> Any:
    def _ask(sql: str, client: _Client, table: dict[str, Any] | None = None) -> Any:
        monkeypatch.setattr(MongoDBSource, "_client", lambda _self: client)
        recipe = {
            "type": "MONGODB",
            "required": {"deployment": "ON_PREM", "host": "db.example.com", "port": 27017},
            "masked": {"username": "reader", "password": "s3cret-pw"},
            "sampling": {"strategy": "RANDOM"},
        }
        columns = [
            {"name": "_id", "type": "VARCHAR"},
            {"name": "email", "type": "VARCHAR"},
            {"name": "age", "type": "BIGINT"},
        ]
        payload, result = run_query(
            {
                "runId": "r",
                "sql": sql,
                "maxRows": 10_000,
                "timeoutSeconds": 30,
                "sources": [{"alias": "crm", "sourceId": "s", "recipe": recipe}],
                "tables": [
                    {
                        "source": "crm",
                        "schema": "shop",
                        "table": "people",
                        "location": {
                            "kind": "connector",
                            "schema": "shop",
                            "table": "people",
                            "columns": columns,
                        },
                        **(table or {}),
                    }
                ],
            }
        )
        if payload["status"] != "success":
            return payload["error"], payload
        return pa.ipc.open_stream(result.arrow).read_all().to_pylist(), payload

    return _ask


def test_only_needed_fields_are_read_page_by_page(ask: Any) -> None:
    client = _Client(DOCUMENTS)
    rows, payload = ask("SELECT sum(age) AS s FROM crm.shop.people WHERE age < 3", client)
    assert rows == [{"s": 3}]
    where, projection, options = client.finds[0]
    assert where == {"age": {"$lt": 3}}
    assert projection == {"age": 1, "_id": 0}
    assert options["collation"] == {"locale": "simple"}
    # The stand-in ignores the condition: every row was filtered again here.
    assert payload["scans"][0]["rows"] == 2500
    assert payload["scans"][0]["requests"] == 4  # signing in and three pages


def test_a_field_the_scan_did_not_record_does_not_exist(ask: Any) -> None:
    rows, _ = ask("SELECT * FROM crm.shop.people LIMIT 1", _Client(DOCUMENTS))
    assert list(rows[0]) == ["_id", "email", "age"]
    error, _ = ask("SELECT note FROM crm.shop.people", _Client(DOCUMENTS))
    assert error["code"] == "execution_error"


def test_a_masked_field_is_never_sent_as_a_condition(ask: Any) -> None:
    masked = {
        "columns": [{"column": "EMAIL", "action": "mask", "mask": "redact"}],
        "knownColumns": ["_id", "email", "age"],
    }
    client = _Client(DOCUMENTS)
    rows, _ = ask(
        "SELECT age FROM crm.shop.people WHERE email = 'user7@example.com'", client, masked
    )
    assert rows == []
    rows, _ = ask("SELECT email FROM crm.shop.people WHERE age = 7", client, masked)
    assert rows == [{"email": "****"}]
    assert all("user7" not in str(find[0]) for find in client.finds)


def test_a_server_that_refuses_the_condition_is_read_without_it(ask: Any) -> None:
    client = _Client(DOCUMENTS, OperationFailure("cannot override collation", 167))
    rows, payload = ask("SELECT age FROM crm.shop.people WHERE age = 7", client)
    assert rows == [{"age": 7}]
    assert [bool(find[0]) for find in client.finds] == [True, False]
    assert payload["scans"][0]["pushed"] == []


@pytest.mark.parametrize(
    ("raised", "says"),
    [
        (OperationFailure("auth failed for reader s3cret-pw", 18), "user name or password"),
        (OperationFailure("not authorized on shop s3cret-pw", 13), "does not let"),
        (OperationFailure("s3cret-pw", 50), "did not answer in time"),
        (ServerSelectionTimeoutError("db.example.com s3cret-pw"), "is unreachable"),
    ],
)
def test_errors_say_what_happened_and_no_secret(ask: Any, raised: Any, says: str) -> None:
    client = _Client(DOCUMENTS, raised)
    error, _ = ask("SELECT age FROM crm.shop.people WHERE age = 7", client)
    assert error["code"] == "source_unavailable"
    assert says in error["message"]
    assert "s3cret" not in error["message"]
    assert len(client.finds) <= 1  # not tried again without the condition


def test_a_value_of_another_type_names_the_column_not_the_value(ask: Any) -> None:
    error, _ = ask("SELECT age FROM crm.shop.people", _Client([{"_id": 1, "age": "old-value"}]))
    assert "age" in error["message"] and "old-value" not in error["message"]


def test_fields_that_differ_by_case_are_both_masked(ask: Any) -> None:
    documents = [{"_id": 1, "email": "a@example.com", "Email": "b@example.com"}]
    table = {
        "location": {
            "kind": "connector",
            "schema": "shop",
            "table": "people",
            "columns": [
                {"name": "email", "type": "VARCHAR"},
                {"name": "Email", "type": "VARCHAR"},
            ],
        },
        "columns": [{"column": "email", "action": "mask", "mask": "redact"}],
        "knownColumns": ["email", "Email"],
    }
    rows, _ = ask("SELECT * FROM crm.shop.people", _Client(documents), table)
    assert "example.com" not in str(rows)


def test_the_scan_records_columns_of_a_sample(monkeypatch: pytest.MonkeyPatch) -> None:
    source = MongoDBSource(
        {
            "type": "MONGODB",
            "required": {"deployment": "ON_PREM", "host": "h", "port": 27017},
            "masked": {},
            "sampling": {"strategy": "RANDOM"},
        }
    )
    monkeypatch.setattr(source, "_client", lambda: _Client(DOCUMENTS[:5]))
    assert source._sample_columns(CollectionRef("shop", "people")) == [
        {"name": "_id", "type": "VARCHAR"},
        {"name": "email", "type": "VARCHAR"},
        {"name": "age", "type": "BIGINT"},
        {"name": "note", "type": "VARCHAR"},
    ]
