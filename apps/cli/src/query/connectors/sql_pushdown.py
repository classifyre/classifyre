"""The conditions a connector sends to a SQL source, for every SQL dialect.

**What is sent may let extra rows through; it never drops a row the query
keeps.** Every row is filtered again locally (:mod:`.arrow`), so an extra row
costs time and a dropped one would be a wrong answer, or a row rule that shows
the wrong rows. Engines disagree with DuckDB in ways that matter here (checked
on SQL Server 2022, 2026-12-01):

* **Text.** A case-insensitive collation finds ``'eu'`` for ``= 'EU'`` (extra
  rows) but loses ``'EU'`` for ``<> 'eu'`` and orders text its own way. Only
  ``=`` and ``IN`` are sent, and only for columns the scan recorded as text:
  XML, JSON and VARIANT read as text but do not compare as text.
* **Times.** ``datetime2`` keeps 100 ns and DuckDB microseconds, so a row is
  not found by the very time DuckDB shows for it. Times are sent as a range a
  second wider on each side.
* **Floats.** Engines order and compare ``NaN`` differently: never sent.

Callers pass only predicates on columns the person reads in clear
(``TableLocation.withheld`` is already taken out).
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from decimal import Decimal
from typing import Any

from ...utils.duckdb_engine import quote_identifier
from ..predicate import Predicate

#: Longer ``IN`` lists stay local (Oracle refuses more than 1,000 values).
MAX_IN_VALUES = 500
#: Longer text stays local: sources cap the literals they compare whole.
MAX_TEXT_LENGTH = 1000
#: How far a time range is widened on each side.
TIME_MARGIN = dt.timedelta(seconds=1)

_COMPARE = {"=": "=", "!=": "<>", "<": "<", "<=": "<=", ">": ">", ">=": ">="}


def _question_mark(index: int, value: Any) -> str:
    del index, value
    return "?"


@dataclass(frozen=True)
class Dialect:
    """How one source writes names and values, and where it differs."""

    quote: Callable[[str], str] = quote_identifier
    #: What stands for the value at this index (from 0): a bound parameter's
    #: placeholder, or the value itself as a literal (``binds`` is False).
    placeholder: Callable[[int, Any], str] = _question_mark
    #: False when ``placeholder`` writes the values: none are left to bind.
    binds: bool = True
    #: Recorded type names (lower case, no length) that compare as text.
    text_types: frozenset[str] = frozenset()
    #: Which text may be sent. For a source that takes no bound values, whose
    #: statement holds them: only text that cannot end a literal.
    text_allowed: Callable[[str], bool] | None = None
    #: Oracle stores ``''`` as NULL: ``= ''`` finds nothing there.
    empty_text_is_null: bool = False
    #: Times with a zone compare as the moment they name.
    zoned_times: bool = False


@dataclass(frozen=True)
class Where:
    """What to send: None when every condition stays local."""

    sql: str | None
    params: tuple[Any, ...] = ()
    sent: tuple[Predicate, ...] = ()


def build_where(
    predicates: Iterable[Predicate],
    schema: Any,
    recorded: Mapping[str, str],
    dialect: Dialect,
) -> Where:
    """The predicates that are safe to send, as one ``WHERE`` condition.

    ``schema`` is the Arrow schema the table reads as; ``recorded`` the column
    types the scan recorded, in the source's own words.
    """
    parts: list[str] = []
    params: list[Any] = []
    sent: list[Predicate] = []
    for predicate in predicates:
        if predicate.column not in schema.names:
            continue
        kind = schema.field(predicate.column).type
        bounds = _bounds(predicate, kind, recorded.get(predicate.column, ""), dialect)
        if not bounds:
            continue
        column = dialect.quote(predicate.column)
        for operator, values in bounds:
            marks = []
            for value in values:
                marks.append(dialect.placeholder(len(params), value))
                params.append(value)
            right = f"({', '.join(marks)})" if operator == "IN" else marks[0]
            parts.append(f"{column} {operator} {right}")
        sent.append(predicate)
    bound = tuple(params) if dialect.binds else ()
    return Where(" AND ".join(parts) or None, bound, tuple(sent))


#: ``(operator, values)``: a condition on the column; several are ANDed.
_Bound = tuple[str, tuple[Any, ...]]


def _bounds(predicate: Predicate, kind: Any, recorded: str, dialect: Dialect) -> list[_Bound]:
    """A predicate as conditions no matching row fails; none to keep it local."""
    import pyarrow.types as t

    op, value = predicate.op, predicate.value
    if t.is_timestamp(kind):
        return _time_range(op, value, kind, dialect)
    values = tuple(value) if op == "in" else (value,)
    if not 0 < len(values) <= MAX_IN_VALUES:
        return []
    if t.is_integer(kind):
        allowed = all(type(v) is int for v in values)
    elif t.is_decimal(kind):
        allowed = all(isinstance(v, Decimal) and v.is_finite() for v in values)
    elif t.is_date(kind):
        allowed = all(type(v) is dt.date for v in values)
    elif t.is_boolean(kind):
        allowed = op in ("=", "!=") and type(value) is bool
    elif t.is_string(kind) or t.is_large_string(kind):
        allowed = (
            op in ("=", "in")
            and _type_name(recorded) in dialect.text_types
            and all(_sendable_text(v, dialect) for v in values)
        )
    else:
        allowed = False
    if not allowed:
        return []
    return [("IN" if op == "in" else _COMPARE[op], values)]


def _time_range(op: str, value: Any, kind: Any, dialect: Dialect) -> list[_Bound]:
    if not isinstance(value, dt.datetime) or (value.tzinfo is None) != (kind.tz is None):
        return []
    if kind.tz is not None and not dialect.zoned_times:
        return []
    try:
        low, high = value - TIME_MARGIN, value + TIME_MARGIN
    except OverflowError:
        return []
    at_least: _Bound = (">=", (low,))
    at_most: _Bound = ("<=", (high,))
    ranges: dict[str, list[_Bound]] = {
        "=": [at_least, at_most],
        ">": [at_least],
        ">=": [at_least],
        "<": [at_most],
        "<=": [at_most],
    }
    return ranges.get(op, [])


def _sendable_text(value: Any, dialect: Dialect) -> bool:
    return (
        isinstance(value, str)
        and len(value) <= MAX_TEXT_LENGTH
        and "\x00" not in value
        and (dialect.text_allowed is None or dialect.text_allowed(value))
        and not (dialect.empty_text_is_null and value == "")
    )


def _type_name(recorded: str) -> str:
    """``NVARCHAR(10)`` → ``nvarchar``."""
    return recorded.partition("(")[0].strip().lower()
