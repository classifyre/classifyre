"""Metrics against hand-written SQL (docs/prd/semantic_layer/02 §4 and §7)."""

from __future__ import annotations

import base64
import json
import zlib
from pathlib import Path
from typing import Any

import pytest

pytest.importorskip("duckdb")
pytest.importorskip("yaml")

from src.query.gate import TableName, validate
from src.query.runner import _meta_header, run_query

from . import metric_shop as shop

pa = pytest.importorskip("pyarrow")


@pytest.fixture(scope="module")
def folder(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return shop.build(tmp_path_factory.mktemp("shop"))


def ask(folder: Path, question: dict[str, Any], **changes: Any) -> tuple[Any, Any]:
    payload, result = run_query(shop.request(folder, question, **changes))
    assert payload["status"] == "success", payload
    table = pa.ipc.open_stream(result.arrow).read_all()
    return payload, [tuple(row.values()) for row in table.to_pylist()]


def refused(folder: Path, question: dict[str, Any], **changes: Any) -> dict[str, Any]:
    payload, _ = run_query(shop.request(folder, question, **changes))
    assert payload["status"] == "error", payload
    return payload["error"]


def same(got: list[tuple[Any, ...]], expected: list[tuple[Any, ...]]) -> None:
    """Equal in any order; numbers to nine digits (a division is a double)."""

    def key(row: tuple[Any, ...]) -> list[str]:
        return [f"{float(v):.9g}" if isinstance(v, (int, float)) else str(v) for v in plain(row)]

    def plain(row: tuple[Any, ...]) -> tuple[Any, ...]:
        import decimal

        return tuple(float(v) if isinstance(v, decimal.Decimal) else v for v in row)

    assert sorted(map(key, got)) == sorted(map(key, expected))


CASES: list[tuple[str, dict[str, Any], str]] = [
    (
        "one number",
        {"metrics": ["order_lines.net_revenue"]},
        "SELECT sum(net_amount) FROM order_lines",
    ),
    (
        "simple with a condition",
        {"metrics": ["order_lines.paid_revenue"]},
        "SELECT sum(net_amount) FROM order_lines WHERE status = 'paid'",
    ),
    (
        "formula on one table",
        {"metrics": ["order_lines.basket"]},
        "SELECT sum(net_amount) / count(DISTINCT order_id) FROM order_lines",
    ),
    (
        "by a column of a linked table",
        {"metrics": ["order_lines.net_revenue"], "groupBy": [{"column": "customers.region"}]},
        "SELECT region, sum(net_amount) FROM order_lines "
        "LEFT JOIN customers USING (customer_id) GROUP BY ALL",
    ),
    (
        "by month",
        {
            "metrics": ["order_lines.net_revenue", "order_lines.orders"],
            "groupBy": [{"column": "order_lines.order_date", "grain": "month"}],
        },
        "SELECT date_trunc('month', order_date), sum(net_amount), count(DISTINCT order_id) "
        "FROM order_lines GROUP BY 1",
    ),
    (
        "by week and region",
        {
            "metrics": ["order_lines.lines"],
            "groupBy": [
                {"column": "order_lines.order_date", "grain": "week"},
                {"column": "customers.region"},
            ],
        },
        "SELECT date_trunc('week', order_date), region, count(*) FROM order_lines "
        "LEFT JOIN customers USING (customer_id) GROUP BY ALL",
    ),
    (
        "two fact tables",
        {
            "metrics": ["order_lines.net_revenue", "returns.returned_amount", "return_rate"],
            "groupBy": [{"column": "customers.region"}],
        },
        "WITH l AS (SELECT region, sum(net_amount) a FROM order_lines LEFT JOIN customers "
        "USING (customer_id) GROUP BY 1), r AS (SELECT region, sum(amount) b FROM returns "
        "LEFT JOIN customers USING (customer_id) GROUP BY 1) "
        "SELECT coalesce(l.region, r.region), a, b, b / nullif(a, 0) FROM l "
        "FULL JOIN r ON l.region IS NOT DISTINCT FROM r.region",
    ),
    (
        "three tables metrics start from",
        {
            "metrics": [
                "order_lines.net_revenue",
                "returns.returned_amount",
                "customers.customers",
            ],
            "groupBy": [{"column": "customers.region"}],
        },
        "WITH k AS (SELECT DISTINCT region FROM customers UNION SELECT NULL) SELECT k.region, "
        "(SELECT sum(net_amount) FROM order_lines LEFT JOIN customers c USING (customer_id) "
        " WHERE c.region IS NOT DISTINCT FROM k.region), "
        "(SELECT sum(amount) FROM returns LEFT JOIN customers c USING (customer_id) "
        " WHERE c.region IS NOT DISTINCT FROM k.region), "
        "(SELECT count(*) FROM customers c WHERE c.region IS NOT DISTINCT FROM k.region) FROM k",
    ),
    (
        "filters on two tables",
        {
            "metrics": ["order_lines.net_revenue"],
            "filters": [
                {"column": "customers.region", "op": "in", "values": ["Berlin"]},
                {"column": "order_lines.order_date", "op": "gte", "values": ["2026-01-01"]},
            ],
        },
        "SELECT sum(net_amount) FROM order_lines JOIN customers USING (customer_id) "
        "WHERE region = 'Berlin' AND order_date >= DATE '2026-01-01'",
    ),
    (
        "one filter reaches two fact tables",
        {
            "metrics": ["order_lines.net_revenue", "returns.returned_amount"],
            "filters": [{"column": "customers.region", "op": "in", "values": ["Berlin", "Graz"]}],
        },
        "SELECT (SELECT sum(net_amount) FROM order_lines JOIN customers USING (customer_id) "
        "WHERE region IN ('Berlin', 'Graz')), (SELECT sum(amount) FROM returns "
        "JOIN customers USING (customer_id) WHERE region IN ('Berlin', 'Graz'))",
    ),
    (
        "a filter on what has no match",
        {
            "metrics": ["order_lines.lines"],
            "filters": [{"column": "customers.region", "op": "is_null"}],
        },
        "SELECT count(*) FROM order_lines LEFT JOIN customers USING (customer_id) "
        "WHERE region IS NULL",
    ),
    (
        "a filter and the same table as a metric's own",
        {
            "metrics": ["order_lines.net_revenue", "customers.customers"],
            "groupBy": [{"column": "customers.region"}],
            "filters": [{"column": "customers.region", "op": "not_in", "values": ["Bremen"]}],
        },
        "SELECT region, (SELECT sum(net_amount) FROM order_lines JOIN customers c "
        "USING (customer_id) WHERE c.region = k.region), count(*) FROM customers k "
        "WHERE region <> 'Bremen' GROUP BY region",
    ),
    (
        "between two dates",
        {
            "metrics": ["order_lines.net_revenue"],
            "filters": [
                {"column": "order_lines.order_date", "op": "gte", "values": ["2026-01-01"]},
                {"column": "order_lines.order_date", "op": "lt", "values": ["2026-02-01"]},
            ],
        },
        "SELECT sum(net_amount) FROM order_lines "
        "WHERE order_date >= DATE '2026-01-01' AND order_date < DATE '2026-02-01'",
    ),
]


@pytest.mark.parametrize(("question", "sql"), [c[1:] for c in CASES], ids=[c[0] for c in CASES])
def test_same_as_by_hand(folder: Path, question: dict[str, Any], sql: str) -> None:
    payload, rows = ask(folder, question)
    same(rows, shop.hand(folder, sql))
    # The SQL that ran is an ordinary query over the ports.
    allowed = {TableName.of("products", "shop", name) for name in shop.KEYS}
    assert validate(payload["metric"]["sql"], allowed).tables


def test_columns_of_the_answer(folder: Path) -> None:
    payload, _ = ask(
        folder,
        {
            "metrics": ["order_lines.net_revenue"],
            "groupBy": [
                {"column": "customers.region"},
                {"column": "order_lines.order_date", "grain": "month"},
            ],
        },
    )
    assert payload["metric"]["columns"] == [
        {"name": "region", "kind": "group", "of": "customers.region"},
        {
            "name": "order_date_month",
            "kind": "group",
            "of": "order_lines.order_date",
            "grain": "month",
        },
        {"name": "net_revenue", "kind": "metric", "of": "order_lines.net_revenue"},
    ]
    assert [c["name"] for c in payload["columns"]] == ["region", "order_date_month", "net_revenue"]
    assert payload["metric"]["notes"] == []


def test_order_and_limit(folder: Path) -> None:
    _, rows = ask(
        folder,
        {
            "metrics": ["order_lines.net_revenue"],
            "groupBy": [{"column": "customers.region"}],
            "orderBy": [{"name": "net_revenue", "direction": "desc"}],
            "limit": 2,
        },
    )
    assert rows == shop.hand(
        folder,
        "SELECT region, sum(net_amount) FROM order_lines LEFT JOIN customers USING (customer_id) "
        "GROUP BY 1 ORDER BY 2 DESC LIMIT 2",
    )


def test_two_metrics_of_one_name_get_their_table(folder: Path) -> None:
    metrics = [
        shop.simple("total", "order_lines", "sum", "net_amount"),
        shop.simple("total", "returns", "sum", "amount"),
    ]
    payload, _ = ask(folder, {"metrics": ["order_lines.total", "returns.total"]}, metrics=metrics)
    assert [c["name"] for c in payload["columns"]] == ["order_lines_total", "returns_total"]


def test_names_sql_could_read_another_way(tmp_path: Path) -> None:
    shop.build(
        tmp_path,
        'CREATE TABLE "order" AS SELECT i AS "Order No", CAST(i AS DECIMAL(9,2)) AS "sum", '
        'i % 2 AS "group", DATE \'2026-01-01\' + CAST(i AS INTEGER) AS "date", '
        "'x' AS \"select\", 1 + i % 4 AS customer_id FROM range(20) r(i);",
    )
    keys = {**shop.KEYS, "order": ["Order No"]}
    links = [{**shop.LINKS[0], "from": "order"}]
    metrics = [
        shop.simple("sum", "order", "sum", "sum"),
        shop.formula("count", "order", 'COUNT(DISTINCT "Order No")'),
        shop.formula("select", None, 'AGG("order"."sum") / COUNT(DISTINCT "order"."Order No")'),
    ]
    _, rows = ask(
        tmp_path,
        {
            "metrics": ["order.sum", "order.count", "select"],
            "groupBy": [
                {"column": "order.group"},
                {"column": "customers.region"},
                {"column": "order.date", "grain": "month"},
            ],
            "filters": [
                {"column": "order.select", "op": "in", "values": ["x"]},
                {"column": "order.Order No", "op": "gt", "values": [3]},
            ],
        },
        keys=keys,
        links=links,
        metrics=metrics,
    )
    same(
        rows,
        shop.hand(
            tmp_path,
            'SELECT "group", region, date_trunc(\'month\', "date"), sum("sum"), count(*), '
            'sum("sum") / count(*) FROM "order" JOIN customers USING (customer_id) '
            'WHERE "Order No" > 3 GROUP BY ALL',
        ),
    )


def test_a_made_up_name_is_never_the_name_of_a_column(tmp_path: Path) -> None:
    """``Order No`` is called ``n<k>_Order_No`` inside: such a column can exist."""
    others = [f"n{k}_Order_No" for k in range(1, 9)]
    shop.build(
        tmp_path,
        'CREATE TABLE tickets AS SELECT i AS "Order No", '
        + ", ".join(f'i % {k + 1} AS "{name}"' for k, name in enumerate(others, 1))
        + " FROM range(20) r(i);",
    )
    _, rows = ask(
        tmp_path,
        {
            "metrics": ["tickets.count"],
            "groupBy": [{"column": f"tickets.{name}"} for name in others],
        },
        keys={"tickets": ["Order No"]},
        links=[],
        metrics=[shop.formula("count", "tickets", 'COUNT(DISTINCT "Order No")')],
    )
    listed = ", ".join(others)
    by_hand = f'SELECT {listed}, count(DISTINCT "Order No") FROM tickets GROUP BY ALL'
    same(rows, shop.hand(tmp_path, by_hand))


def test_metrics_built_from_metrics(folder: Path) -> None:
    metrics = [
        *shop.METRICS,
        shop.formula("double_basket", "order_lines", "2 * AGG(net_revenue) / AGG(orders)"),
    ]
    _, rows = ask(folder, {"metrics": ["order_lines.double_basket"]}, metrics=metrics)
    same(
        rows,
        shop.hand(folder, "SELECT 2 * sum(net_amount) / count(DISTINCT order_id) FROM order_lines"),
    )


def test_one_to_one_links_go_both_ways(tmp_path: Path) -> None:
    shop.build(
        tmp_path,
        "CREATE TABLE cards AS SELECT customer_id, 'card ' || customer_id AS card "
        "FROM customers WHERE customer_id < 4;",
    )
    link = {
        **shop.LINKS[0],
        "from": "cards",
        "to": "customers",
        "cardinality": "one_to_one",
    }
    changes = {
        "keys": {**shop.KEYS, "cards": ["customer_id"]},
        "links": [link],
    }
    _, rows = ask(
        tmp_path,
        {"metrics": ["customers.customers"], "groupBy": [{"column": "cards.card"}]},
        **changes,
    )
    same(rows, [("card 1", 1), ("card 2", 1), ("card 3", 1), (None, 1)])


REFUSED: list[tuple[str, dict[str, Any], dict[str, Any], str]] = [
    ("no metric", {"metrics": []}, {}, "metric_invalid"),
    ("unknown metric", {"metrics": ["order_lines.nope"]}, {}, "metric_not_found"),
    (
        "unknown column",
        {"metrics": ["order_lines.lines"], "groupBy": [{"column": "customers.nope"}]},
        {},
        "metric_not_found",
    ),
    (
        "no way there",
        {"metrics": ["returns.returned_amount"], "groupBy": [{"column": "order_lines.status"}]},
        {},
        "metric_not_connected",
    ),
    (
        "a filter that reaches one half",
        {
            "metrics": ["return_rate"],
            "filters": [
                {"column": "order_lines.order_date", "op": "gte", "values": ["2026-01-01"]}
            ],
        },
        {},
        "metric_filter_not_connected",
    ),
    (
        "two ways",
        {"metrics": ["order_lines.lines"], "groupBy": [{"column": "customers.region"}]},
        {"links": [*shop.LINKS, {**shop.LINKS[0], "name": "again"}]},
        "metric_ambiguous",
    ),
    (
        "a link that is not to the key",
        {"metrics": ["order_lines.lines"]},
        {
            "links": [
                {**shop.LINKS[0], "fromColumns": ["customer_no"], "toColumns": ["customer_no"]}
            ]
        },
        "metric_link_not_key",
    ),
    (
        "month of a text",
        {
            "metrics": ["order_lines.lines"],
            "groupBy": [{"column": "customers.region", "grain": "month"}],
        },
        {},
        "metric_no_date",
    ),
    (
        "a value that is no date",
        {
            "metrics": ["order_lines.lines"],
            "filters": [{"column": "order_lines.order_date", "op": "gte", "values": ["soon"]}],
        },
        {},
        "metric_invalid_value",
    ),
    (
        "an order by nothing",
        {"metrics": ["order_lines.lines"], "orderBy": [{"name": "nope"}]},
        {},
        "metric_invalid",
    ),
    (
        "a table without a key",
        {"metrics": ["order_lines.lines"]},
        {"keys": {**shop.KEYS, "order_lines": []}},
        "metric_no_key",
    ),
]


@pytest.mark.parametrize(
    ("question", "changes", "code"), [c[1:] for c in REFUSED], ids=[c[0] for c in REFUSED]
)
def test_refused(
    folder: Path, question: dict[str, Any], changes: dict[str, Any], code: str
) -> None:
    assert refused(folder, question, **changes)["code"] == code


def test_describe_a_metric(folder: Path) -> None:
    """Columns and types without reading a row: what the owner's check uses."""
    request = shop.request(folder, {"metrics": ["order_lines.net_revenue"]})
    payload, _ = run_query({**request, "describe": True})
    assert payload["status"] == "success", payload
    assert [c["name"] for c in payload["columns"]] == ["net_revenue"]
    assert payload["metric"]["sql"]


def test_export_a_metric(folder: Path) -> None:
    request = shop.request(
        folder,
        {"metrics": ["order_lines.net_revenue"], "groupBy": [{"column": "customers.region"}]},
    )
    payload, result = run_query({**request, "exportFormat": "csv", "maxRows": 1000})
    assert payload["status"] == "success", payload
    assert result.arrow.decode().splitlines()[0] == "region,net_revenue"


def test_the_owner_is_told_what_a_metric_is_made_of(folder: Path) -> None:
    payload, _ = ask(folder, {"metrics": ["return_rate"]}, model={"explain": True})
    (told,) = payload["metric"]["explained"]
    assert told["metric"] == "return_rate"
    assert {(u["table"], u["column"], u["as"]) for u in told["uses"]} == {
        ("returns", "amount", "amount"),
        ("order_lines", "net_amount", "amount"),
        ("returns", "return_id", "key"),
        ("order_lines", "order_line_id", "key"),
    }


def test_a_reader_is_not(folder: Path) -> None:
    payload, _ = ask(folder, {"metrics": ["return_rate"]})
    assert "explained" not in payload["metric"]


def test_long_details_fit_into_a_header() -> None:
    short, long = {"sql": "SELECT 1"}, {"sql": "SELECT sum(net_amount) FROM t " * 1_000}
    assert json.loads(base64.b64decode(_meta_header(short))) == short
    header = _meta_header(long)
    assert header.startswith("z:")
    assert len(header) < 4_096
    assert json.loads(zlib.decompress(base64.b64decode(header[2:]))) == long
