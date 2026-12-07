"""Type coercion helpers for live CRM Arrow query connectors.

CRM REST APIs serialize typed values as JSON (e.g. HubSpot returns every
property as a string; Salesforce and Dataverse return ISO-8601 date/datetime
strings). :func:`coerce_rows` parses legitimate wire representations of each
recorded SQL type into the exact Python types :func:`arrow.to_batch` expects.

Schema drift is **never** silently masked to ``None``: any value that does not
fit the recorded type (for example a non-integer float in a ``BIGINT`` column,
a boolean in a numeric column, an integer in a ``BOOLEAN`` column, or an
unparseable string in a number/date/timestamp column) is returned **untouched**
so :func:`~src.query.connectors.arrow.to_batch` raises :class:`ConnectorError`
naming the drifted column (docs/prd/QC-query-connectors.md §5.2 & §8).
"""

from __future__ import annotations

import datetime as dt
import re
from typing import Any

_INT_TYPES = frozenset(
    {"TINYINT", "SMALLINT", "INTEGER", "INT", "BIGINT", "HUGEINT", "UBIGINT", "UINTEGER"}
)
_FLOAT_TYPES = frozenset({"DOUBLE", "FLOAT", "REAL"})

# Matches Salesforce's "+0000" / "-0500" offset without colon
_COMPACT_TZ_RE = re.compile(r"([+-]\d{2})(\d{2})$")
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_EPOCH_DIGITS_RE = re.compile(r"^-?\d{10,16}$")


def parse_timestamp_utc(value: Any) -> Any:
    """Parse a valid timestamp wire value to UTC ``datetime``, or return ``value`` untouched on drift."""
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, dt.datetime):
        # Naive datetime in a TIMESTAMPTZ column is preserved as-is so to_batch detects tz drift.
        if value.tzinfo is None:
            return value
        return value.astimezone(dt.UTC)
    if isinstance(value, dt.date):
        return value
    if isinstance(value, (int, float)):
        ts = float(value)
        if abs(ts) < 1e9:
            return value
        if abs(ts) >= 1e12:  # epoch milliseconds (HubSpot)
            ts /= 1000.0
        try:
            return dt.datetime.fromtimestamp(ts, tz=dt.UTC)
        except (OverflowError, OSError, ValueError):
            return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        if _EPOCH_DIGITS_RE.match(text):
            ts = float(text)
            if abs(ts) >= 1e12:
                ts /= 1000.0
            try:
                return dt.datetime.fromtimestamp(ts, tz=dt.UTC)
            except (OverflowError, OSError, ValueError):
                return value
        if text.endswith("Z"):
            iso = text[:-1] + "+00:00"
        else:
            iso = _COMPACT_TZ_RE.sub(r"\1:\2", text)
        if "T" not in iso and " " not in iso:
            return value
        try:
            parsed = dt.datetime.fromisoformat(iso)
        except ValueError:
            return value
        return (
            parsed.astimezone(dt.UTC)
            if parsed.tzinfo is not None
            else parsed.replace(tzinfo=dt.UTC)
        )
    return value


def parse_timestamp_naive(value: Any) -> Any:
    """Parse a valid naive timestamp wire value, or return ``value`` untouched on drift."""
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, dt.datetime):
        return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        if "T" not in text and " " not in text:
            return value
        try:
            parsed = dt.datetime.fromisoformat(text)
        except ValueError:
            return value
        return parsed if parsed.tzinfo is None else value
    return value


def parse_date(value: Any) -> Any:
    """Parse a valid ISO date wire value to ``datetime.date``, or return ``value`` untouched on drift."""
    if value is None:
        return None
    if isinstance(value, dt.datetime):
        return value  # datetime in a DATE column is drift — let to_batch reject it
    if isinstance(value, dt.date):
        return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return None
        if _ISO_DATE_RE.match(text):
            try:
                return dt.date.fromisoformat(text)
            except ValueError:
                return value
        return value
    return value


def coerce_value(value: Any, sql_type: str) -> Any:
    """Convert legitimate CRM wire encodings to Python types; leave drifted values untouched."""
    if value is None:
        return None
    upper = sql_type.strip().upper()

    if upper.endswith("[]"):
        inner = upper[:-2]
        if isinstance(value, (list, tuple)):
            return [coerce_value(v, inner) for v in value]
        return value  # scalar in a list column is drift

    if upper in _INT_TYPES:
        if isinstance(value, bool):
            return value
        if isinstance(value, int):
            return value
        if isinstance(value, float):
            return int(value) if value.is_integer() else value
        if isinstance(value, str):
            text = value.strip()
            if not text:
                return None
            try:
                return int(text)
            except ValueError:
                try:
                    f = float(text)
                    return int(f) if f.is_integer() else value
                except ValueError:
                    return value
        return value

    if upper in _FLOAT_TYPES:
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return float(value)
        if isinstance(value, str):
            text = value.strip()
            if not text:
                return None
            try:
                return float(text)
            except ValueError:
                return value
        return value

    if upper == "BOOLEAN":
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            low = value.strip().lower()
            if not low:
                return None
            if low == "true":
                return True
            if low == "false":
                return False
            return value
        return value  # ints/floats in a BOOLEAN column are drift

    if upper == "DATE":
        return parse_date(value)

    if upper in ("TIMESTAMP WITH TIME ZONE", "TIMESTAMPTZ"):
        return parse_timestamp_utc(value)

    if upper == "TIMESTAMP":
        return parse_timestamp_naive(value)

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
