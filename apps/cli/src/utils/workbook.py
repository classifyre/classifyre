"""An Excel workbook (``.xlsx``) as the one table SQL reads.

All sheets together: a first column ``sheet`` with the sheet's name, then the
columns of every sheet, those with the same header as one. Sheets, headers and
column names come from the reader the scan uses (``table_files.iter_sheets``),
not from DuckDB's ``read_xlsx``: that takes the first row as the header and the
first sheet as the file. Lines above a header are left out.

A column has a type (whole numbers, decimals, booleans, dates, times) only when
every value of it fits; otherwise it is text, written as the scan reads it.
Formulas give the value Excel last saved, NULL if it saved none.

A workbook is a zip: 1 MB of it can unpack to gigabytes. It is refused before
it is unpacked when its size, or what its own directory says it unpacks to
(``zipfile`` reads no more than that), is over :class:`WorkbookLimits`.
"""

from __future__ import annotations

import datetime as dt
import io
import time
import zipfile
from dataclasses import dataclass, field
from typing import Any

from .table_files import _cell_text, iter_sheets
from .xlsx_rows import open_workbook

SHEET_COLUMN = "sheet"
_BATCH_ROWS = 10_000
_MB = 1024 * 1024
#: Excel keeps 15 digits; a longer number another program wrote stays exact as text.
_EXACT = 2**53


class WorkbookError(ValueError):
    """A message fit to show: it holds nothing from the file."""


@dataclass(frozen=True)
class WorkbookLimits:
    file_bytes: int = 32 * _MB
    unpacked_bytes: int = 512 * _MB
    #: Read into memory whole, every distinct text of the workbook.
    shared_text_bytes: int = 64 * _MB
    rows: int = 1_000_000
    cells: int = 5_000_000
    #: ``time.monotonic()`` by which it must be read.
    deadline: float | None = None


@dataclass
class Workbook:
    #: ``pyarrow.Table``.
    table: Any
    #: ``<sheet>.<header>``, as findings name a cell, → the table's column.
    #: None: two different columns are named that way.
    columns: dict[str, str | None] = field(default_factory=dict)


def check_size(size: int, limits: WorkbookLimits) -> None:
    if size > limits.file_bytes:
        raise WorkbookError(
            f"This workbook is larger than {limits.file_bytes // _MB} MB, the most SQL reads: "
            "save it as CSV or Parquet to query it."
        )


def _check_zip(content: bytes, limits: WorkbookLimits) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            members = archive.infolist()
    except zipfile.BadZipFile:
        raise WorkbookError(
            "This file is not a readable .xlsx workbook (it may be password-protected)."
        ) from None
    text = sum(m.file_size for m in members if m.filename.lower().endswith("sharedstrings.xml"))
    if sum(m.file_size for m in members) > limits.unpacked_bytes or text > limits.shared_text_bytes:
        raise WorkbookError(
            "This workbook unpacks to more than SQL reads "
            f"({limits.unpacked_bytes // _MB} MB, {limits.shared_text_bytes // _MB} MB of text): "
            "save it as CSV or Parquet to query it."
        )


class _Column:
    """One column's values, a chunk per batch of rows, typed at the end."""

    def __init__(self, name: str) -> None:
        self.name = name
        self.chunks: list[Any] = []
        self.kinds: set[str] = set()
        self.length = 0

    def pad(self, rows: int) -> None:
        import pyarrow as pa

        if rows > self.length:
            self.chunks.append(pa.nulls(rows - self.length))
            self.length = rows

    def add(self, values: list[Any]) -> None:
        import pyarrow as pa

        kinds = _kinds(values)
        self.kinds |= kinds
        chunk = _typed(kinds)
        if chunk is None:
            values = [_cell_text(value) for value in values]
            chunk = pa.string()
        self.chunks.append(pa.array(values, type=chunk))
        self.length += len(values)

    def finish(self) -> Any:
        import pyarrow as pa
        import pyarrow.compute as pc

        kind = _typed(self.kinds)
        if kind is None or not self.kinds:
            kind = pa.string()
            chunks = [_as_text(chunk) for chunk in self.chunks]
        else:
            chunks = [chunk.cast(kind) for chunk in self.chunks]
        column = pa.chunked_array(chunks, type=kind)
        if pa.types.is_timestamp(kind):
            days = column.cast(pa.date32(), safe=False)
            if pc.all(pc.equal(days.cast(kind), column)).as_py():
                return days
        return column


#: By exact type: a bool is an int, and a datetime a date, to ``isinstance``.
_KINDS = {bool: "bool", int: "int", float: "float", dt.date: "time", dt.datetime: "time"}


def _kinds(values: list[Any]) -> set[str]:
    types = set(map(type, values)) - {type(None)}
    kinds = {_KINDS.get(kind, "text") for kind in types}
    if int in types and any(type(v) is int and abs(v) > _EXACT for v in values):
        kinds.add("text")
    return kinds


def _typed(kinds: set[str]) -> Any:
    """The Arrow type that holds all of ``kinds``; None for text."""
    import pyarrow as pa

    if not kinds:
        return pa.null()
    if kinds == {"int"}:
        return pa.int64()
    if kinds <= {"int", "float"}:
        return pa.float64()
    if kinds == {"bool"}:
        return pa.bool_()
    if kinds == {"time"}:
        return pa.timestamp("us")
    return None


def _as_text(chunk: Any) -> Any:
    import pyarrow as pa

    if pa.types.is_string(chunk.type):
        return chunk
    return pa.array([_cell_text(value) for value in chunk.to_pylist()], type=pa.string())


def read_workbook(content: bytes, limits: WorkbookLimits | None = None) -> Workbook:
    """The workbook's table; raises :class:`WorkbookError` over a limit."""
    import pyarrow as pa

    limits = limits or WorkbookLimits()
    check_size(len(content), limits)
    _check_zip(content, limits)
    titles = _Column(SHEET_COLUMN)
    columns: dict[str, _Column] = {}
    names: dict[str, str | None] = {}
    rows = cells = 0
    try:
        book = open_workbook(io.BytesIO(content))
    except Exception:
        raise WorkbookError("This file is not a readable .xlsx workbook.") from None
    try:
        for sheet in iter_sheets(book):
            width = len(sheet.names)
            own = [columns.setdefault(n.lower(), _Column(n)) for n in sheet.names]
            for name, column in zip(sheet.names, own, strict=True):
                label = f"{sheet.title}.{name}"
                known = names.get(label, column.name)
                names[label] = column.name if known == column.name else None
            while True:
                batch = []
                for row in sheet.rows:
                    batch.append(row)
                    if len(batch) >= _BATCH_ROWS:
                        break
                if not batch:
                    break
                cells += len(batch) * width
                if rows + len(batch) > limits.rows or cells > limits.cells:
                    raise WorkbookError(
                        f"This workbook has more than {limits.rows:,} rows or "
                        f"{limits.cells:,} cells, the most SQL reads: save it as CSV or "
                        "Parquet to query it."
                    )
                if limits.deadline is not None and time.monotonic() > limits.deadline:
                    raise WorkbookError("The query ran out of time reading this workbook.")
                for index, column in enumerate(own):
                    column.pad(rows)
                    column.add([row[index] if index < len(row) else None for row in batch])
                titles.add([sheet.title] * len(batch))
                rows += len(batch)
    except WorkbookError:
        raise
    except Exception:
        raise WorkbookError("This workbook is damaged and could not be read.") from None
    finally:
        book.close()
    if not columns:
        raise WorkbookError("This workbook has no rows.")
    # A header called "sheet" keeps its name; ours steps aside.
    while titles.name in columns:
        titles.name = f"_{titles.name}"
    every = [titles, *columns.values()]
    for column in every:
        column.pad(rows)
    table = pa.table([c.finish() for c in every], names=[c.name for c in every])
    return Workbook(table=table, columns=names)
