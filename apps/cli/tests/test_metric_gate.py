"""Compiled SQL is trusted no more than SQL somebody typed (rule R3)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

pytest.importorskip("duckdb")
pytest.importorskip("pyarrow")
pytest.importorskip("yaml")

from src.query.runner import run_query

from . import metric_shop as shop


@pytest.fixture(scope="module")
def folder(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return shop.build(tmp_path_factory.mktemp("shop"))


#: What an owner could write to get out of the ports, or to break the compiler.
HOSTILE = [
    "SUM((SELECT net_amount FROM products.shop.returns))",
    "(SELECT count(*) FROM read_parquet('/etc/passwd'))",
    "SUM(length(getenv('HOME')))",
    "SUM(length(current_setting('secret_directory')))",
    "SUM(COLUMNS('.*'))",
    "SUM(COLUMNS(*))",
    "SUM(#1)",
    "SUM($1)",
    "SUM(?)",
    "MAX(order_lines)",
    "COUNT(order_lines.*)",
    "SUM(customers.customer_id)",
    "SUM(products.shop.order_lines.net_amount)",
    "SUM(net_amount) OVER ()",
    "SUM(SUM(net_amount))",
    "net_amount",
    "1",
    "SUM(net_amount) + status",
    "SUM(net_amount) AS x",
    "SUM(net_amount); SELECT 1",
    "SUM(net_amount) FROM products.shop.returns --",
    "SUM(net_amount) FROM order_lines",
    "AGG(nope)",
    "AGG(bad)",
    "AGG(net_revenue) FILTER (WHERE status = 'paid')",
    "METRIC(net_revenue)",
    "list_sum(list_transform([1], x -> x + net_amount))",
    "DROP TABLE x",
    "",
    " ",
    "SUM(" * 400 + "net_amount" + ")" * 400,
    "SUM(" + "+".join(["net_amount"] * 900) + ")",
]


@pytest.mark.parametrize("explain", [True, False])
@pytest.mark.parametrize("sql", HOSTILE, ids=[f"{i}" for i in range(len(HOSTILE))])
def test_hostile_formulas_are_refused(folder: Path, sql: str, explain: bool) -> None:
    metrics = [*shop.METRICS, shop.formula("bad", "order_lines", sql)]
    request = shop.request(
        folder,
        {"metrics": ["order_lines.bad"]},
        metrics=metrics,
        model={"explain": explain},
    )
    payload, _ = run_query(request)
    if sql.count("+") > 100:
        # Long, but harmless: it may run.
        assert payload["status"] == "success" or payload["error"]["code"].startswith("metric_")
        return
    assert payload["status"] == "error", payload
    code = payload["error"]["code"]
    assert code.startswith("metric_") or code == "function_not_allowed", payload


def test_comments_are_dropped(folder: Path) -> None:
    metrics = [shop.formula("m", "order_lines", "SUM(net_amount) /* */ -- secret plan")]
    payload, _ = run_query(shop.request(folder, {"metrics": ["order_lines.m"]}, metrics=metrics))
    assert payload["status"] == "success", payload
    assert "secret" not in payload["metric"]["sql"]


@pytest.mark.parametrize("value", ["'; DROP TABLE x; --", "x' OR '1'='1", 'a"b', "\\'", "/*", "$$"])
def test_filter_values_are_only_values(folder: Path, value: str) -> None:
    question: dict[str, Any] = {
        "metrics": ["order_lines.lines"],
        "filters": [{"column": "customers.region", "op": "in", "values": [value]}],
    }
    payload, result = run_query(shop.request(folder, question))
    assert payload["status"] == "success", payload
    assert payload["rowCount"] == 1
    assert result is not None


def test_a_reader_is_not_told_what_is_wrong(folder: Path) -> None:
    metrics = [shop.formula("m", "order_lines", "SUM(secret_margin)")]
    question = {"metrics": ["order_lines.m"]}
    payload, _ = run_query(shop.request(folder, question, metrics=metrics))
    assert payload["error"]["code"] == "metric_broken"
    assert "secret_margin" not in str(payload)
    payload, _ = run_query(shop.request(folder, question, metrics=metrics, model={"explain": True}))
    assert payload["error"]["code"] == "metric_formula"
    assert "secret_margin" in payload["error"]["message"]


def test_a_circle_is_refused(folder: Path) -> None:
    metrics = [
        shop.formula("a", "order_lines", "AGG(b) + 1"),
        shop.formula("b", "order_lines", "AGG(a) + 1"),
    ]
    payload, _ = run_query(shop.request(folder, {"metrics": ["order_lines.a"]}, metrics=metrics))
    assert payload["error"]["code"] == "metric_broken"


def test_a_model_table_outside_the_request_is_refused(folder: Path) -> None:
    """The model may name any table; only the request's tables can be read."""
    request = shop.request(folder, {"metrics": ["order_lines.net_revenue"]})
    request["metricQuery"]["model"]["tables"][0]["sqlName"] = ["crm", "public", "salaries"]
    payload, _ = run_query(request)
    assert payload["error"]["code"] == "metric_no_access"
