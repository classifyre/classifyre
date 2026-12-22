"""Columns of schemaless records (search documents, graph nodes), as a scan records them.

A connector table (docs/prd/QC-query-connectors.md §5.7) is only as useful as
the columns its scan recorded: masks hide every column that was not, and the
query reads each recorded type as the Arrow type it names. The columns are
the top-level fields of a sample, in the order they first appear, typed with
DuckDB's names:

* text, whole numbers, decimals, booleans: ``VARCHAR``, ``BIGINT``,
  ``DOUBLE``, ``BOOLEAN`` (whole numbers mixed with decimals: ``DOUBLE``);
* exact decimals: ``DECIMAL(38,10)`` when they fit it, else ``VARCHAR``
  (whole numbers mixed with them: ``DECIMAL(38,10)``);
* a list of one scalar type: that type with ``[]`` (``VARCHAR[]``);
* objects, mixed lists, and fields of more than one type: ``JSON``, read as
  their JSON text;
* a field that is only ever null: ``VARCHAR``.
"""

from __future__ import annotations

import datetime
import json
from collections.abc import Iterable, Sequence
from decimal import Decimal
from typing import Any

from .file_metadata import build_columns

#: DuckDB's widest decimal, with room for 28 digits before the point.
DECIMAL = "DECIMAL(38,10)"


def _fits_decimal(value: Decimal) -> bool:
    if not value.is_finite():
        return False
    if value.is_zero():
        return True
    exponent = value.normalize().as_tuple().exponent
    return isinstance(exponent, int) and exponent >= -10 and value.adjusted() < 28


def native(value: Any) -> Any:
    """A driver's value as Python's own: Neo4j's dates and times have
    ``to_native()``; lists are converted item by item."""
    if isinstance(value, (list, tuple)):
        return [native(v) for v in value]
    to_native = getattr(value, "to_native", None)
    if callable(to_native):
        try:
            return to_native()
        except Exception:
            return str(value)
    return value


def value_type(value: Any) -> str | None:
    """DuckDB's name for one value's type; None for null."""
    value = native(value)
    if value is None:
        return None
    if isinstance(value, bool):
        return "BOOLEAN"
    if isinstance(value, int):
        return "BIGINT"
    if isinstance(value, float):
        return "DOUBLE"
    if isinstance(value, Decimal):
        return DECIMAL if _fits_decimal(value) else "VARCHAR"
    if isinstance(value, str):
        return "VARCHAR"
    if isinstance(value, datetime.datetime):
        return "TIMESTAMP WITH TIME ZONE" if value.tzinfo is not None else "TIMESTAMP"
    if isinstance(value, datetime.date):
        return "DATE"
    if isinstance(value, (list, tuple)):
        inner = _merge(value_type(v) for v in value)
        if inner is None or inner == "JSON" or inner.endswith("[]"):
            return "JSON"
        return f"{inner}[]"
    return "JSON"


def _merge(types: Iterable[str | None]) -> str | None:
    seen = {t for t in types if t is not None}
    if not seen:
        return None
    if len(seen) == 1:
        return seen.pop()
    if seen == {"BIGINT", "DOUBLE"}:
        return "DOUBLE"
    if seen == {"BIGINT", DECIMAL}:
        return DECIMAL
    if seen == {"BIGINT[]", "DOUBLE[]"}:
        return "DOUBLE[]"
    return "JSON"


def record_columns(records: Iterable[dict[str, Any]]) -> list[dict[str, str]]:
    """``[{name, type}]`` over the records' top-level fields."""
    order: list[str] = []
    types: dict[str, list[str | None]] = {}
    for record in records:
        for name, value in record.items():
            if name not in types:
                order.append(name)
                types[name] = []
            types[name].append(value_type(value))
    merged = {name: _merge(types[name]) or "VARCHAR" for name in order}
    return build_columns(order, merged)


def record_text(records: Sequence[dict[str, Any]], offset: int = 0) -> str:
    """Records as detectors read table rows (``detectors/tabular_lines.py``)::

        row_1:
          email: ana@example.com
          contact: {"mail": "office@example.com"}

    A finding is then tagged with the field it is in, which is the only thing
    column masks go by: scanned as one JSON text, a record's personal data
    classifies no column, and SQL would show it in clear.

    A field whose name cannot be read back from its line (it holds a line
    break, or starts with a space) comes first, on a line that is no cell. A
    finding in it names no field, so the API closes the table instead of
    masking some other column.
    """
    from ..detectors.tabular_lines import is_plain_column

    lines: list[str] = []
    for index, record in enumerate(records, start=1 + offset):
        lines.append(f"row_{index}:")
        plain = {name: is_plain_column(name) for name in record}
        for name in sorted(record, key=lambda n: plain[n]):
            label = name if plain[name] else f": {json.dumps(name, ensure_ascii=False)}"
            first, *rest = field_text(record[name]).splitlines() or [""]
            lines.append(f"  {label}: {first}")
            lines.extend(f"    {line}" for line in rest)
        lines.append("")
    return "\n".join(lines).rstrip()


def field_text(value: Any) -> str:
    """One field as detectors read it: text as it is, objects and lists as JSON."""
    from .file_parser import json_safe_default

    value = native(value)
    if value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, (bool, dict, list, tuple)):
        return json.dumps(value, ensure_ascii=False, default=json_safe_default)
    if isinstance(value, (bytes, bytearray, memoryview)):
        return str(json_safe_default(value))
    return str(value)
