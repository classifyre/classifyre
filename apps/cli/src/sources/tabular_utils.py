from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

from ..graph.edges import Method
from ..models.generated_single_asset_scan_results import Location


@dataclass(frozen=True)
class TableRef:
    """Universal table reference supporting 2-level and 3-level hierarchies.

    * 3-level: PostgreSQL (db.schema.table), MSSQL, Oracle, Snowflake, Databricks (catalog.schema.table)
    * 2-level: MySQL (db.table), Hive (db.table) — ``schema`` is ``None``
    """

    database: str
    schema: str | None
    table: str
    object_type: str = "TABLE"

    @property
    def fqn_parts(self) -> tuple[str, ...]:
        """Return the name components in order (database[, schema], table)."""
        if self.schema is not None:
            return (self.database, self.schema, self.table)
        return (self.database, self.table)

    @property
    def raw_id(self) -> str:
        """``_#_``-separated identity string used for hashing."""
        return "_#_".join(self.fqn_parts)

    @property
    def display_name(self) -> str:
        """Dot-separated display name."""
        return ".".join(self.fqn_parts)

    @property
    def table_key(self) -> tuple[str, ...]:
        """Key for FK link maps and caches."""
        return self.fqn_parts


@dataclass(frozen=True)
class ViewLineage:
    """One derived object and the objects it reads from.

    Emitted by dialects that can answer "what does this view select from?" —
    ``pg_depend``/``pg_rewrite``, ``sys.sql_expression_dependencies``,
    ``ALL_DEPENDENCIES``, ``OBJECT_DEPENDENCIES``. ``sql`` is the view's own
    definition, kept so column-level mappings can be recovered from it where the
    catalog does not provide them.

    ``method`` says how the *upstreams* were found, for a dialect that has more
    than one way of finding them. Left unset, the edge is credited to the
    catalog unless its column detail had to be parsed.
    """

    view: tuple[str, ...]
    upstreams: tuple[tuple[str, ...], ...]
    sql: str | None = None
    method: Method | None = None


@dataclass(frozen=True)
class ForeignKeyDetail:
    """One column-level foreign key mapping between two scanned tables."""

    source_key: tuple[str, ...]
    target_key: tuple[str, ...]
    source_column: str
    target_column: str
    constraint_name: str | None = None


@dataclass(frozen=True)
class TabularCellMatch:
    row_index: int
    column_name: str
    row: dict[str, str]


def format_tabular_sample_content(
    *,
    scope_label: str,
    scope_value: str,
    strategy: Any,
    rows: list[tuple[Any, ...]],
    column_names: list[str],
    serialize_cell: Any,
    include_column_names: bool,
    object_type: str | None = None,
    raw_metadata: dict[str, Any] | None = None,
    row_offset: int = 0,
) -> tuple[str, str]:
    lines = [
        f"{scope_label}={scope_value}",
    ]
    if object_type:
        lines.append(f"object_type={object_type}")
    lines.extend(
        [
            f"sampling_strategy={strategy}",
            f"sampled_rows={len(rows)}",
            "",
        ]
    )

    serialized_rows: list[dict[str, str]] = []
    for index, row in enumerate(rows, start=1 + row_offset):
        serialized_row: dict[str, str] = {}
        lines.append(f"row_{index}:")
        for column_name, cell in zip(column_names, row, strict=False):
            serialized = str(serialize_cell(cell))
            serialized_row[column_name] = serialized
            if include_column_names:
                rendered_lines = serialized.splitlines() or [""]
                first_line, *continuation_lines = rendered_lines
                lines.append(f"  {column_name}: {first_line}")
                for continuation_line in continuation_lines:
                    lines.append(f"    {continuation_line}")
            else:
                lines.append(f"  {serialized}")
        lines.append("")
        serialized_rows.append(serialized_row)

    raw_payload = dict(raw_metadata or {})
    raw_payload["strategy"] = str(strategy)
    raw_payload["rows"] = serialized_rows
    raw_payload["row_offset"] = row_offset
    if object_type:
        raw_payload["object_type"] = object_type

    text_content = "\n".join(lines).rstrip()
    return json.dumps(raw_payload, ensure_ascii=False), text_content


def build_tabular_location(
    *,
    raw_content: str | None,
    matched_content: str,
    base_path: str,
    primary_key_columns: list[str] | None = None,
    row_index: int | None = None,
    column_name: str | None = None,
) -> Location:
    match = _find_tabular_cell_match(
        raw_content,
        matched_content,
        row_index=row_index,
        column_name=column_name,
    )
    if match is None:
        return Location(path=base_path)

    path = base_path
    pk_columns = primary_key_columns or []
    pk_parts = [f"{column}={match.row[column]}" for column in pk_columns if column in match.row]
    if pk_parts:
        path += f", {', '.join(pk_parts)}"
    else:
        path += f", row {match.row_index}"

    return Location(path=path, description=f"column {match.column_name}")


def _find_tabular_cell_match(
    raw_content: str | None,
    matched_content: str,
    *,
    row_index: int | None = None,
    column_name: str | None = None,
) -> TabularCellMatch | None:
    if not raw_content or not matched_content:
        return None

    try:
        payload = json.loads(raw_content)
    except (TypeError, json.JSONDecodeError):
        return None

    rows = payload.get("rows")
    if not isinstance(rows, list):
        return None

    row_offset = payload.get("row_offset", 0)
    normalized_match = _normalize_for_match(matched_content)
    substring_match: TabularCellMatch | None = None
    normalized_substring_match: TabularCellMatch | None = None
    for current_row_index, raw_row in enumerate(rows, start=1 + row_offset):
        if row_index is not None and current_row_index != row_index:
            continue
        if not isinstance(raw_row, dict):
            continue

        row = {str(key): "" if value is None else str(value) for key, value in raw_row.items()}
        for current_column_name, value in row.items():
            if column_name is not None and current_column_name != column_name:
                continue
            if value == matched_content:
                return TabularCellMatch(
                    row_index=current_row_index,
                    column_name=current_column_name,
                    row=row,
                )
            if substring_match is None and matched_content in value:
                substring_match = TabularCellMatch(
                    row_index=current_row_index,
                    column_name=current_column_name,
                    row=row,
                )
            normalized_value = _normalize_for_match(value)
            if normalized_value == normalized_match:
                return TabularCellMatch(
                    row_index=current_row_index,
                    column_name=current_column_name,
                    row=row,
                )
            if normalized_substring_match is None and normalized_match in normalized_value:
                normalized_substring_match = TabularCellMatch(
                    row_index=current_row_index,
                    column_name=current_column_name,
                    row=row,
                )

    return substring_match or normalized_substring_match


def _normalize_for_match(value: str) -> str:
    return re.sub(r"\s+", " ", value).strip()


def table_format_from(declared: str | None, *, is_view: bool = False) -> str:
    """Map an engine's word for a table's storage onto the shared vocabulary.

    The vocabulary is the ``table_format`` asset metadata key: ``iceberg``,
    ``delta``, ``hudi``, ``paimon``, ``view``, ``external`` and ``native`` (the
    engine's own storage). Engines say it differently — Databricks
    ``data_source_format`` DELTA, Snowflake ``IS_ICEBERG``, a Hive table's
    provider, Dremio's dataset format — so each passes what it has.
    """
    if is_view:
        return "view"
    text = (declared or "").strip().lower()
    for name, known in (
        ("iceberg", "iceberg"),
        ("delta", "delta"),
        ("hudi", "hudi"),
        ("hoodie", "hudi"),
        ("paimon", "paimon"),
    ):
        if name in text:
            return known
    if text in ("external", "external table", "external_table"):
        return "external"
    return "native"


def record_location(path: str, noun: str, metadata: dict[str, Any] | None) -> Location:
    """Where in a sampled record a finding is: ``crm.people, document 3``,
    with the field it is in (``utils/document_columns.record_text``)."""
    found = metadata or {}
    row, column = found.get("tabular_row_index"), found.get("tabular_column_name")
    return Location(
        path=f"{path}, {noun} {row}" if row is not None else path,
        description=f"column {column}" if column else None,
    )
