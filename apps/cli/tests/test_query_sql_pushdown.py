"""Conditions sent to a SQL source (docs/prd/QC-query-connectors.md, QC5).

The one rule: what is sent may let extra rows through, never drop a row the
query keeps. Every row is filtered again locally, so extra rows cost time and
a dropped row would be a wrong answer.
"""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Any

import pytest

pa = pytest.importorskip("pyarrow")

from src.query.connectors.sql_pushdown import (  # noqa: E402
    MAX_IN_VALUES,
    Dialect,
    build_where,
)
from src.query.predicate import Predicate  # noqa: E402

SCHEMA = pa.schema(
    [
        ("n", pa.int64()),
        ("amount", pa.decimal128(18, 4)),
        ("ok", pa.bool_()),
        ("day", pa.date32()),
        ("ts", pa.timestamp("us")),
        ("tz", pa.timestamp("us", tz="UTC")),
        ("ns", pa.timestamp("ns")),
        ("f", pa.float64()),
        ("region", pa.string()),
        ("doc", pa.string()),
        ('we"ird', pa.int64()),
    ]
)
RECORDED = {"region": "nvarchar(10)", "doc": "xml"}
PLAIN = Dialect(text_types=frozenset({"nvarchar"}))


def where(*predicates: Predicate, dialect: Dialect = PLAIN) -> Any:
    return build_where(predicates, SCHEMA, RECORDED, dialect)


@pytest.mark.parametrize("op", ["=", "!=", "<", "<=", ">", ">="])
@pytest.mark.parametrize(("column", "value"), [("n", 5), ("amount", Decimal("1.5000"))])
def test_exact_numbers_are_sent_with_every_comparison(op: Any, column: str, value: Any) -> None:
    predicate = Predicate(column, op, value)
    built = where(predicate)
    assert built.sql == f'"{column}" {"<>" if op == "!=" else op} ?'
    assert built.params == (value,)
    assert built.sent == (predicate,)


def test_conditions_are_joined_and_values_are_never_in_the_text() -> None:
    evil = "x' OR 1=1 --"
    built = where(Predicate("n", ">", 5), Predicate("region", "=", evil))
    assert built.sql == '"n" > ? AND "region" = ?'
    assert built.params == (5, evil)


def test_column_names_are_quoted_and_unknown_ones_are_not_sent() -> None:
    assert where(Predicate('we"ird', "=", 1)).sql == '"we""ird" = ?'
    assert where(Predicate("gone", "=", 1)).sql is None


@pytest.mark.parametrize("op", ["!=", "<", "<=", ">", ">="])
def test_text_is_only_compared_for_equality(op: Any) -> None:
    # A case-insensitive collation drops 'EU' from <> 'eu', and orders text
    # differently from DuckDB.
    built = where(Predicate("region", op, "eu"))
    assert built.sql is None
    assert built.sent == ()


def test_text_is_sent_only_for_columns_recorded_as_text() -> None:
    # XML, JSON and VARIANT read as text but do not compare as text.
    assert where(Predicate("region", "in", ("EU", "US"))).sql == '"region" IN (?, ?)'
    assert where(Predicate("doc", "=", "x")).sql is None


@pytest.mark.parametrize("value", ["a\x00b", "x" * 5000])
def test_text_a_source_may_not_compare_whole_stays_local(value: str) -> None:
    assert where(Predicate("region", "=", value)).sql is None
    assert where(Predicate("region", "in", ("EU", value))).sql is None


def test_an_empty_string_is_not_sent_where_it_means_null() -> None:
    oracle = Dialect(text_types=frozenset({"nvarchar"}), empty_text_is_null=True)
    assert where(Predicate("region", "=", "")).sql == '"region" = ?'
    assert where(Predicate("region", "=", ""), dialect=oracle).sql is None
    assert where(Predicate("region", "in", ("EU", "")), dialect=oracle).sql is None


@pytest.mark.parametrize("op", ["=", "!=", "<", "<=", ">", ">="])
@pytest.mark.parametrize("value", [1.5, float("nan"), float("inf")])
def test_floats_are_never_sent(op: Any, value: float) -> None:
    assert where(Predicate("f", op, value)).sql is None


def test_booleans_are_sent_for_equality_only() -> None:
    assert where(Predicate("ok", "=", True)).params == (True,)
    assert where(Predicate("ok", "!=", False)).sql == '"ok" <> ?'
    assert where(Predicate("ok", "<", True)).sql is None


def test_dates_are_sent_as_they_are() -> None:
    day = dt.date(2024, 2, 29)
    assert where(Predicate("day", "<=", day)).params == (day,)
    assert where(Predicate("day", "in", (day,))).sql == '"day" IN (?)'


@pytest.mark.parametrize("column", ["ts", "ns"])
def test_times_are_sent_as_a_second_wider_range(column: str) -> None:
    # SQL Server keeps 100 ns and DuckDB microseconds: sent as it is, "=" (or
    # "<=") drops the very row DuckDB shows with that time.
    at, second = dt.datetime(2024, 2, 29, 12), dt.timedelta(seconds=1)
    assert where(Predicate(column, "=", at)).sql == f'"{column}" >= ? AND "{column}" <= ?'
    assert where(Predicate(column, "=", at)).params == (at - second, at + second)
    for op in ("<", "<="):
        built = where(Predicate(column, op, at))
        assert (built.sql, built.params) == (f'"{column}" <= ?', (at + second,))
    for op in (">", ">="):
        built = where(Predicate(column, op, at))
        assert (built.sql, built.params) == (f'"{column}" >= ?', (at - second,))


def test_times_that_cannot_be_widened_stay_local() -> None:
    at = dt.datetime(2024, 1, 1)
    assert where(Predicate("ts", "!=", at)).sql is None
    assert where(Predicate("ts", "in", (at,))).sql is None
    assert where(Predicate("ts", "<", dt.datetime.max)).sql is None
    assert where(Predicate("ts", ">", dt.datetime.min)).sql is None
    # A time with a zone against one without: left to DuckDB.
    assert where(Predicate("ts", ">", at.replace(tzinfo=dt.UTC))).sql is None
    assert where(Predicate("tz", ">", at)).sql is None


def test_times_with_a_zone_are_sent_only_where_the_dialect_says_so() -> None:
    at = dt.datetime(2024, 1, 1, tzinfo=dt.UTC)
    assert where(Predicate("tz", ">", at)).sql is None
    zoned = Dialect(zoned_times=True)
    assert where(Predicate("tz", ">", at), dialect=zoned).sql == '"tz" >= ?'


def test_a_dialect_that_writes_its_values_leaves_none_to_bind() -> None:
    written = Dialect(placeholder=lambda index, value: f"<{index}:{value}>", binds=False)
    built = where(Predicate("n", ">", 5), Predicate("n", "in", (1, 2)), dialect=written)
    assert built.sql == '"n" > <0:5> AND "n" IN (<1:1>, <2:2>)'
    assert built.params == ()
    assert len(built.sent) == 2


def test_a_dialect_may_allow_only_some_text() -> None:
    # For a source whose values are part of the statement.
    picky = Dialect(text_types=frozenset({"nvarchar"}), text_allowed=str.isalnum)
    assert where(Predicate("region", "=", "EU"), dialect=picky).sql == '"region" = ?'
    assert where(Predicate("region", "=", "E'U"), dialect=picky).sql is None
    assert where(Predicate("region", "in", ("EU", "E'U")), dialect=picky).sql is None


def test_a_long_or_empty_list_stays_local() -> None:
    assert where(Predicate("n", "in", tuple(range(MAX_IN_VALUES)))).sql is not None
    assert where(Predicate("n", "in", tuple(range(MAX_IN_VALUES + 1)))).sql is None
    assert where(Predicate("n", "in", ())).sql is None


def test_a_value_of_another_type_than_its_column_stays_local() -> None:
    for predicate in (
        Predicate("n", "=", True),
        Predicate("n", "=", "5"),
        Predicate("n", "=", 5.0),
        Predicate("amount", "=", Decimal("NaN")),
        Predicate("day", "=", dt.datetime(2024, 1, 1)),
        Predicate("region", "=", 5),
        Predicate("n", "in", (1, "2")),
    ):
        assert where(predicate).sql is None, predicate


def test_a_dialect_decides_how_values_and_names_are_written() -> None:
    numbered = Dialect(
        quote=lambda name: f"`{name}`", placeholder=lambda index, _value: f"@p{index}"
    )
    built = build_where(
        [Predicate("n", ">", 1), Predicate("n", "in", (2, 3))], SCHEMA, RECORDED, numbered
    )
    assert built.sql == "`n` > @p0 AND `n` IN (@p1, @p2)"
    assert built.params == (1, 2, 3)


def test_only_what_is_sent_is_reported() -> None:
    sent = Predicate("n", "=", 1)
    built = where(Predicate("f", "=", 1.0), sent, Predicate("region", "<", "x"))
    assert built.sent == (sent,)
    assert where().sql is None
