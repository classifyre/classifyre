"""MongoDB's values as Python's own, the same for the scan and for SQL.

A field is masked by the name its findings carry, and a query is filtered by
the values it shows: both hold only while scan and query read a document the
same way. The driver is optional (group ``mongodb``), so its types are told
apart by name and never imported here.
"""

from __future__ import annotations

import datetime as dt
import uuid
from typing import Any

from .file_parser import render_bytes_cell

#: Already Python's own; most values, so they are told first.
_PLAIN = frozenset({str, int, float, bool, type(None)})


def bson_document(document: Any) -> dict[str, Any]:
    """A document with every field as :func:`bson_value` reads it."""
    return {
        name: value if type(value) in _PLAIN else bson_value(value)
        for name, value in document.items()
    }


def bson_value(value: Any, nested: bool = False) -> Any:
    """One value: ObjectId and UUID as their text, Decimal128 as ``Decimal``,
    dates (always UTC in MongoDB) with their time zone, bytes as the scan
    renders them. ``nested``: inside an object, which SQL reads as JSON text.
    """
    if type(value) in _PLAIN:
        return value
    if isinstance(value, dict):
        return {str(name): bson_value(v, nested=True) for name, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [bson_value(v, nested or isinstance(v, (list, tuple))) for v in value]
    if isinstance(value, dt.datetime):
        aware = value if value.tzinfo is not None else value.replace(tzinfo=dt.UTC)
        return aware.isoformat() if nested else aware
    kind = type(value).__name__ if type(value).__module__.partition(".")[0] == "bson" else ""
    if kind == "Binary" and value.subtype == 4 and len(value) == 16:
        return str(uuid.UUID(bytes=bytes(value)))
    if isinstance(value, (bytes, bytearray, memoryview)):
        return render_bytes_cell(bytes(value))
    if kind == "Decimal128":
        return str(value) if nested else value.to_decimal()
    if kind == "Int64":
        return int(value)
    if kind == "Timestamp":
        return bson_value(value.as_datetime(), nested)
    if kind == "Regex":
        return str(value.pattern)
    if kind == "DBRef":
        return bson_value(dict(value.as_doc()), nested)
    if kind == "DatetimeMS":
        # Outside the years 1 to 9999: milliseconds since 1970.
        return str(int(value))
    return str(value) if kind else value
