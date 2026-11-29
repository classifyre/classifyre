"""Type coercion helpers for live CRM Arrow query connectors.

CRM REST APIs serialize values as JSON — often returning numbers, booleans,
dates, and timestamps as strings (e.g. HubSpot returns every property as a
string; Salesforce and Dataverse return ISO-8601 date/datetime strings).
:func:`coerce_rows` converts each JSON cell to the exact Python type
:func:`~src.query.connectors.arrow.to_batch` expects for its recorded SQL type.
"""

from __future__ import annotations

import datetime as dt
import re
from typing import Any

_INT_TYPES = frozenset({"TINYINT", "SMALLINT", "INTEGER", "INT", "BIGINT", "HUGEINT", "UBIGINT", "UINTEGER"})
_FLOAT_TYPES = frozenset({"DOUBLE", "FLOAT", "REAL"})

# Matches Salesforce's "+0000" / "-0500" offset without colon
_COMPACT_TZ_RE = re.compile(r"([+-]\d{2})(\d{2})$")


def parse_timestamp_utc(value: Any) -> dt.datetime | None:
    if value is None or value == "":
        return None
    if isinstance(value, dt.datetime):
        return value.astimezone(dt.UTC) if value.tzinfo is not None else value.replace(tzinfo=dt.UTC)
    if isinstance(value, dt.date):
        return dt.datetime(value.year, value.month, value.day, tzinfo=dt.UTC)
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        ts = float(value)
        if abs(ts) > 1e11:  # epoch milliseconds (HubSpot)
            ts /= 1000.0
        return dt.datetime.fromtimestamp(ts, tz=dt.UTC)
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        if text.isdigit() and len(text) >= 10:
            ts = float(text)
            if len(text) >= 13:
                ts /= 1000.0
            return dt.datetime.fromtimestamp(ts, tz=dt.UTC)
        if text.endswith("Z"):
            text = text[:-1] + "+00:00"
        else:
            text = _COMPACT_TZ_RE.sub(r"\1:\2", text)
        try:
            parsed = dt.datetime.fromisoformat(text)
        except ValueError:
            try:
                d = dt.date.fromisoformat(text[:10])
                return dt.datetime(d.year, d.month, d.day, tzinfo=dt.UTC)
            except ValueError:
                return None
        return parsed.astimezone(dt.UTC) if parsed.tzinfo is not None else parsed.replace(tzinfo=dt.UTC)
    return None


def parse_date(value: Any) -> dt.date | None:
    if value is None or value == "":
        return None
    if isinstance(value, dt.datetime):
        return value.date()
    if isinstance(value, dt.date):
        return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        try:
            return dt.date.fromisoformat(text[:10])
        except ValueError:
            ts = parse_timestamp_utc(text)
            return ts.date() if ts is not None else None
    ts = parse_timestamp_utc(value)
    return ts.date() if ts is not None else None


def coerce_value(value: Any, sql_type: str) -> Any:
    """Coerce one JSON value to the Python type expected by Arrow for ``sql_type``."""
    if value is None:
        return None
    upper = sql_type.strip().upper()

    if upper.endswith("[]"):
        inner = upper[:-2]
        if isinstance(value, (list, tuple)):
            return [coerce_value(v, inner) for v in value]
        coerced = coerce_value(value, inner)
        return [] if coerced is None else [coerced]

    if upper in _INT_TYPES:
        if isinstance(value, bool):
            return None
        if isinstance(value, int):
            return value
        if isinstance(value, float):
            return int(value) if value.is_integer() else None
        if isinstance(value, str):
            text = value.strip()
            if not text:
                return None
            try:
                return int(text)
            except ValueError:
                try:
                    f = float(text)
                    return int(f) if f.is_integer() else None
                except ValueError:
                    return None
        return None

    if upper in _FLOAT_TYPES:
        if isinstance(value, bool):
            return None
        if isinstance(value, (int, float)):
            return float(value)
        if isinstance(value, str):
            text = value.strip()
            if not text:
                return None
            try:
                return float(text)
            except ValueError:
                return None
        return None

    if upper == "BOOLEAN":
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            low = value.strip().lower()
            if low in ("true", "1", "yes"):
                return True
            if low in ("false", "0", "no"):
                return False
            return None
        if isinstance(value, (int, float)):
            return bool(value)
        return None

    if upper == "DATE":
        return parse_date(value)

    if upper in ("TIMESTAMP WITH TIME ZONE", "TIMESTAMPTZ"):
        return parse_timestamp_utc(value)

    if upper == "TIMESTAMP":
        ts = parse_timestamp_utc(value)
        return ts.replace(tzinfo=None) if ts is not None else None

    # VARCHAR / JSON / fallback — ArrowConnector._as_text handles dicts/lists/scalars
    return value


def coerce_rows(
    rows: list[dict[str, Any]],
    columns: tuple[tuple[str, str], ...],
) -> list[dict[str, Any]]:
    """Coerce every row's values according to the table's recorded ``(name, sql_type)`` schema."""
    if not rows:
        return []
    col_types = dict(columns)
    out: list[dict[str, Any]] = []
    for row in rows:
        coerced: dict[str, Any] = {}
        for name, sql_type in col_types.items():
            if name in row:
                coerced[name] = coerce_value(row[name], sql_type)
        out.append(coerced)
    return out
