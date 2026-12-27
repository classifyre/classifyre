"""The mask check (docs/prd/semantic_layer/02 §3): right, or refused.

Every cell of that table, once as a rule and, for the cells that let a number
through, against the clear number. The last tests show that the refused cells
would have been wrong: the totals of the PRD's spike.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

pytest.importorskip("duckdb")
pytest.importorskip("yaml")

import duckdb

from src.query.masks import mask_expression
from src.query.runner import run_query
from src.query.semantic.guard import Access, _allowed, _same_type, is_text
from src.query.semantic.model import Column, Table

from . import metric_shop as shop

pa = pytest.importorskip("pyarrow")

NUMBER = Column("n", "INTEGER")
TEXT = Column("t", "VARCHAR")
TABLE = Table("t", ("products", "shop", "t"), (NUMBER, TEXT), ("n",), False)
SAFE = Table("t", ("products", "shop", "t"), (NUMBER, TEXT), ("t",), True)

ROLES = ("key", "amount", "counted", "distinct", "condition", "filter", "group")
#: role → (hashed number, hashed text, hashed text that is a hash-safe key)
HASHED = {
    "key": (True, False, True),
    "amount": (False, False, False),
    "counted": (True, True, True),
    "distinct": (True, False, True),
    "condition": (False, False, False),
    "filter": (False, False, False),
    "group": (True, False, True),
}


@pytest.mark.parametrize("role", ROLES)
def test_every_cell(role: Any) -> None:
    assert _allowed(role, "clear", TABLE, NUMBER)
    assert _allowed(role, "clear", TABLE, TEXT)
    for state in ("partial", "redact", "scrub", "null", "hidden", "a kind nobody knows"):
        for table, column in ((TABLE, NUMBER), (TABLE, TEXT), (SAFE, TEXT)):
            assert not _allowed(role, state, table, column), (role, state)
    assert (
        _allowed(role, "hash", TABLE, NUMBER),
        _allowed(role, "hash", TABLE, TEXT),
        _allowed(role, "hash", SAFE, TEXT),
    ) == HASHED[role]


@pytest.mark.parametrize(
    "type_name", ["", "VARCHAR", "DOUBLE", "STRUCT(a INT)", "INTEGER[]", "JSON", "DECIMAL(9,2)[]"]
)
def test_a_type_that_may_fold_counts_as_text(type_name: str) -> None:
    assert not _allowed("group", "hash", TABLE, Column("x", type_name))


def test_the_table_the_api_uses_too() -> None:
    """The API answers "can I use this metric?" without the worker."""
    cases = json.loads((Path(__file__).parent / "fixtures" / "metric_masks.json").read_text())
    for case in cases["cases"]:
        column = Column("c", case["type"])
        key = ("c",) if case["onlyKey"] else ("c", "d")
        table = Table("t", ("products", "shop", "t"), (column,), key, case["keyHashSafe"])
        assert _allowed(case["role"], case["state"], table, column) == case["allowed"], case

    for one in cases["types"]:
        assert is_text(Column("c", one["type"])) == one["textLike"], one


def test_the_length_of_a_text_does_not_keep_two_columns_apart() -> None:
    def same(a: str, b: str) -> bool:
        return _same_type(Column("a", a), Column("b", b))

    assert same("VARCHAR(50)", "varchar(100)")
    assert same("VARCHAR", "TEXT")
    assert not same("VARCHAR", "INTEGER")
    assert not same("VARCHAR", "VARCHAR[]")
    assert not same("", "")


@pytest.mark.parametrize(
    ("arrives", "applied", "state"),
    [
        ("partial", None, "partial"),
        ("hash", None, "hash"),
        ("hash", "redact", "redact"),
        ("redact", "hash", "redact"),
        ("hash", "hide", "hidden"),
    ],
)
def test_what_arrives_masked_is_masked(arrives: str, applied: str | None, state: str) -> None:
    """A port's inputs can be masked before the port's own masks apply."""
    entry = {
        "arrivesMasked": [shop.mask("id", arrives)],
        "columns": [shop.mask("ID", applied)] if applied else [],
    }
    assert Access.of(entry).of_column("Id") == state


@pytest.fixture(scope="module")
def folder(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return shop.build(tmp_path_factory.mktemp("shop"))


REVENUE = {"metrics": ["order_lines.net_revenue"]}
BY_REGION = {**REVENUE, "groupBy": [{"column": "customers.region"}]}
BERLIN = {
    **REVENUE,
    "filters": [{"column": "customers.region", "op": "in", "values": ["Berlin"]}],
}

BOTH_HASHED = {
    "order_lines": [shop.mask("customer_id", "hash")],
    "customers": [shop.mask("customer_id", "hash")],
}

#: name, question, masks, code (None: the same number as in clear)
CASES: list[tuple[str, dict[str, Any], dict[str, Any], str | None]] = [
    (
        "a mask on a column nobody uses",
        BY_REGION,
        {"customers": [shop.mask("email", "redact")]},
        None,
    ),
    ("a hidden column nobody uses", BY_REGION, {"customers": [shop.mask("email", "hide")]}, None),
    (
        "amount redacted",
        REVENUE,
        {"order_lines": [shop.mask("net_amount", "redact")]},
        "metric_masked",
    ),
    ("amount hashed", REVENUE, {"order_lines": [shop.mask("net_amount", "hash")]}, "metric_masked"),
    (
        "amount hidden",
        REVENUE,
        {"order_lines": [shop.mask("net_amount", "hide")]},
        "metric_hidden_column",
    ),
    (
        "key redacted",
        REVENUE,
        {"order_lines": [shop.mask("order_line_id", "redact")]},
        "metric_key_masked",
    ),
    ("key hashed", BY_REGION, {"order_lines": [shop.mask("order_line_id", "hash")]}, None),
    (
        "key hidden",
        REVENUE,
        {"order_lines": [shop.mask("order_line_id", "hide")]},
        "metric_key_masked",
    ),
    ("link hashed on both sides", BY_REGION, BOTH_HASHED, None),
    (
        "link hashed on one side",
        BY_REGION,
        {"order_lines": [shop.mask("customer_id", "hash")]},
        "metric_link_masked",
    ),
    (
        "link redacted",
        BY_REGION,
        {"order_lines": [shop.mask("customer_id", "redact")]},
        "metric_link_masked",
    ),
    (
        "target key redacted",
        BY_REGION,
        {"customers": [shop.mask("customer_id", "redact")]},
        "metric_key_masked",
    ),
    (
        "group redacted",
        BY_REGION,
        {"customers": [shop.mask("region", "redact")]},
        "metric_group_masked",
    ),
    (
        "group hashed text",
        BY_REGION,
        {"customers": [shop.mask("region", "hash")]},
        "metric_group_masked",
    ),
    ("group hidden", BY_REGION, {"customers": [shop.mask("region", "hide")]}, "metric_not_found"),
    ("filter hashed", BERLIN, {"customers": [shop.mask("region", "hash")]}, "metric_filter_masked"),
    (
        "filter partial",
        BERLIN,
        {"customers": [shop.mask("region", "partial")]},
        "metric_filter_masked",
    ),
    (
        "filter behind a redacted link",
        BERLIN,
        {"order_lines": [shop.mask("customer_id", "redact")]},
        "metric_link_masked",
    ),
    (
        "a count of different hashed numbers",
        {"metrics": ["order_lines.orders"]},
        {"order_lines": [shop.mask("order_id", "hash")]},
        None,
    ),
    (
        "a count of different redacted numbers",
        {"metrics": ["order_lines.orders"]},
        {"order_lines": [shop.mask("order_id", "redact")]},
        "metric_masked",
    ),
    (
        "a masked condition",
        {"metrics": ["order_lines.paid_revenue"]},
        {"order_lines": [shop.mask("status", "hash")]},
        "metric_masked",
    ),
    (
        "a formula over a masked amount",
        {"metrics": ["order_lines.basket"]},
        {"order_lines": [shop.mask("net_amount", "partial")]},
        "metric_masked",
    ),
    (
        "one half of a formula masked",
        {"metrics": ["return_rate"]},
        {"returns": [shop.mask("amount", "null")]},
        "metric_masked",
    ),
    (
        "one half of a formula hidden",
        {"metrics": ["return_rate"]},
        {"returns": [shop.mask("amount", "hide")]},
        "metric_hidden_column",
    ),
]


def run(folder: Path, question: dict[str, Any], **changes: Any) -> tuple[dict[str, Any], Any]:
    payload, result = run_query(shop.request(folder, question, **changes))
    if payload["status"] != "success":
        return payload, None
    rows = pa.ipc.open_stream(result.arrow).read_all().to_pylist()
    return payload, sorted(map(str, rows))


@pytest.mark.parametrize(
    ("question", "masks", "code"), [c[1:] for c in CASES], ids=[c[0] for c in CASES]
)
def test_right_or_refused(
    folder: Path, question: dict[str, Any], masks: dict[str, Any], code: str | None
) -> None:
    payload, rows = run(folder, question, masks=masks)
    if code is None:
        assert payload["status"] == "success", payload
        assert rows == run(folder, question)[1]
    else:
        assert payload["status"] == "error", payload
        assert payload["error"]["code"] == code


def test_a_hidden_column_is_never_named(folder: Path) -> None:
    for masks in (
        {"order_lines": [shop.mask("net_amount", "hide")]},
        {"order_lines": [shop.mask("order_line_id", "hide")]},
    ):
        payload, _ = run(folder, REVENUE, masks=masks)
        said = str(payload["error"])
        assert "net_amount" not in said
        assert "order_line_id" not in said


def test_a_column_the_scan_did_not_record_is_hidden(folder: Path) -> None:
    request = shop.request(folder, REVENUE)
    request["tables"][0]["knownColumns"] = ["order_line_id"]
    payload, _ = run_query(request)
    assert payload["error"]["code"] == "metric_hidden_column"


def test_a_port_the_person_cannot_read(folder: Path) -> None:
    request = shop.request(folder, BY_REGION)
    request["tables"] = [t for t in request["tables"] if t["table"] != "customers"]
    payload, _ = run_query(request)
    assert payload["error"]["code"] == "metric_no_access"
    # A metric that needs only the port they read still works.
    request["metricQuery"].pop("groupBy")
    payload, _ = run_query(request)
    assert payload["status"] == "success", payload


def test_hashed_groups_are_said_to_be(folder: Path) -> None:
    question = {
        "metrics": ["order_lines.net_revenue"],
        "groupBy": [{"column": "order_lines.order_id"}],
    }
    masks = {"order_lines": [shop.mask("order_id", "hash")]}
    payload, rows = run(folder, question, masks=masks)
    assert payload["metric"]["notes"] == [
        {"code": "hashed_groups", "columns": ["order_lines.order_id"]}
    ]
    assert len(rows) == len(run(folder, question)[1])


def test_a_row_filter_narrows_and_says_so(folder: Path) -> None:
    only = {"anyOf": [[{"column": "status", "op": "in", "values": ["paid"]}]]}
    payload, rows = run(folder, REVENUE, rows={"order_lines": only})
    paid = shop.hand(folder, "SELECT sum(net_amount) FROM order_lines WHERE status = 'paid'")
    assert rows == [str({"net_revenue": paid[0][0]})]
    assert payload["metric"]["notes"] == [
        {"code": "row_filtered", "tables": ["order_lines"], "linkedOnly": False}
    ]


def test_a_filtered_linked_table_moves_rows_to_no_value(folder: Path) -> None:
    only = {"anyOf": [[{"column": "region", "op": "in", "values": ["Berlin"]}]]}
    payload, rows = run(folder, BY_REGION, rows={"customers": only})
    assert payload["metric"]["notes"][0]["linkedOnly"] is True
    assert {r.split(",")[0] for r in rows} == {"{'region': 'Berlin'", "{'region': None"}


# ── text keys: what hashing folds ──────────────────────────────────────

TEXT_KEYS = {**shop.KEYS, "customers": ["customer_no"]}
TEXT_LINK = {
    **shop.LINKS[0],
    "fromColumns": ["customer_no"],
    "toColumns": ["customer_no"],
}
TEXT_HASHED = {
    "order_lines": [shop.mask("customer_no", "hash")],
    "customers": [shop.mask("customer_no", "hash")],
}


@pytest.mark.parametrize(
    ("hash_safe", "link_safe", "code"),
    [
        (("customers",), True, None),
        ((), True, "metric_key_masked"),
        (("customers",), False, "metric_link_masked"),
    ],
)
def test_hashed_text_links_only_when_checked(
    folder: Path, hash_safe: Any, link_safe: bool, code: str | None
) -> None:
    payload, rows = run(
        folder,
        BY_REGION,
        masks=TEXT_HASHED,
        keys=TEXT_KEYS,
        links=[{**TEXT_LINK, "hashSafe": link_safe}],
        hash_safe=hash_safe,
    )
    if code:
        assert payload["error"]["code"] == code
    else:
        assert rows == run(folder, BY_REGION)[1]


# ── why: the wrong totals of the spike ─────────────────────────────────


@pytest.mark.parametrize("kind", ["hash", "partial", "redact", "null"])
def test_what_a_masked_key_would_have_shown(kind: str) -> None:
    """The compiler counts one row per key. 9,700 rows of 100 with masked keys:
    only ``hash`` leaves the total at 970,000, which is why the others are
    refused rather than calculated."""
    conn = duckdb.connect()
    conn.execute(
        "CREATE TABLE t AS SELECT 'KEY-' || lpad(CAST(i * 2 AS VARCHAR), 9, '0') AS id, "
        "100 AS amount FROM range(9700) r(i)"
    )
    masked = mask_expression("id", "VARCHAR", kind, "salt")
    shown = conn.execute(
        f"SELECT coalesce(sum(a), 0) FROM (SELECT any_value(amount) AS a FROM "
        f"(SELECT {masked}, amount FROM t) WHERE id IS NOT NULL GROUP BY id)"
    ).fetchone()[0]
    assert (shown == 970_000) == (kind == "hash")
