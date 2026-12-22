"""An Excel workbook (``.xlsx``) as the one table SQL reads.

All sheets together: a first column ``sheet`` with the sheet's name, then the
columns of every sheet, those with the same header as one. Sheets, headers and
column names come from the reader the scan uses (``table_files.iter_sheets``),
not from DuckDB's ``read_xlsx``: that takes the first row as the header and the
first sheet as the file. Lines above a header are left out.

A column has a type (whole numbers, decimals, booleans, dates, times) only when
every value of it fits; otherwise it is text, written as the scan reads it.
Formulas give the value Excel last saved, NULL if it saved none.

The whole workbook is read before the first row is given: only its last row
says what type a column has. :class:`WorkbookLimits` bound what that costs,
counted while it is read (``xlsx_rows.Budget``).
"""

from __future__ import annotations

import datetime as dt
import io
import itertools
import zipfile
from dataclasses import dataclass, field
from typing import Any

from .table_files import cell_text, iter_sheets
from .xlsx_rows import Budget, Excess, OverBudgetError, open_workbook

SHEET_COLUMN = "sheet"
_BATCH_ROWS = 10_000
#: The table may have this many times the cells the sheets fill: those of a row
#: on one sheet are empty in the columns of the others.
_EMPTY_CELLS = 5
_MB = 1024 * 1024
#: Excel keeps 15 digits; a longer number another program wrote stays exact as text.
_EXACT = 2**53


class WorkbookError(ValueError):
    """A message fit to show: it holds nothing from the file."""

    #: The code a query fails with (docs/prd/QC-query-connectors.md).
    code = "source_unavailable"


class WorkbookLimitError(WorkbookError):
    code = "connector_limit"


class WorkbookTimeoutError(WorkbookError):
    code = "timeout"


@dataclass(frozen=True)
class WorkbookLimits:
    file_bytes: int = 32 * _MB
    unpacked_bytes: int = 512 * _MB
    #: Read into memory whole, every distinct text of the workbook.
    shared_text_bytes: int = 64 * _MB
    rows: int = 1_000_000
    cells: int = 5_000_000
    #: Characters in all cells together.
    text: int = 256 * _MB
    #: ``time.monotonic()`` by which it must be read.
    deadline: float | None = None


@dataclass
class Workbook:
    #: ``pyarrow.Table``.
    table: Any
    #: ``<sheet>.<header>``, as findings name a cell, → the table's column.
    #: None: two different columns are named that way.
    column_of_label: dict[str, str | None] = field(default_factory=dict)


def check_size(size: int, limits: WorkbookLimits) -> None:
    if size > limits.file_bytes:
        raise WorkbookLimitError(
            f"This workbook is larger than {limits.file_bytes // _MB} MB, the most SQL reads: "
            "save it as CSV or Parquet to query it."
        )


def _over(what: Excess, limits: WorkbookLimits) -> WorkbookLimitError:
    cells = f"has more than {limits.rows:,} rows or {limits.cells:,} cells"
    most: dict[Excess, str] = {
        "rows": cells,
        "cells": cells,
        "text": f"has more than {limits.text // _MB} million characters of text",
        "row text": "has more than 64 million characters in one row",
        "content": (
            f"unpacks to more than {limits.unpacked_bytes // _MB} MB, "
            f"or {limits.shared_text_bytes // _MB} MB of different texts"
        ),
    }
    return WorkbookLimitError(
        f"This workbook {most[what]}, the most SQL reads: save it as CSV or Parquet to query it."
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
            values = [cell_text(value) for value in values]
            chunk = pa.string()
        self.chunks.append(pa.array(values, type=chunk))
        self.length += len(values)

    def finish(self) -> Any:
        import pyarrow as pa
        import pyarrow.compute as pc

        kind = _typed(self.kinds)
        text = kind is None or not self.kinds
        if text:
            kind = pa.string()
        # What was read goes as it is converted: never both of all of it.
        self.chunks.reverse()
        chunks = []
        while self.chunks:
            chunk = self.chunks.pop()
            chunks.append(_as_text(chunk) if text else chunk.cast(kind))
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
    return pa.array([cell_text(value) for value in chunk.to_pylist()], type=pa.string())


def read_workbook(content: bytes, limits: WorkbookLimits | None = None) -> Workbook:
    """The workbook's table; raises :class:`WorkbookError` over a limit."""
    limits = limits or WorkbookLimits()
    check_size(len(content), limits)
    try:
        return _read(content, limits)
    except WorkbookError:
        raise
    except OverBudgetError as exc:
        raise _over(exc.what, limits) from None
    except TimeoutError:
        raise WorkbookTimeoutError("The query ran out of time reading this workbook.") from None
    except zipfile.BadZipFile:
        raise WorkbookError(
            "This file is not a readable .xlsx workbook (it may be password-protected)."
        ) from None
    except Exception:
        raise WorkbookError(
            "This file is not a readable .xlsx workbook, or it is damaged."
        ) from None


def _read(content: bytes, limits: WorkbookLimits) -> Workbook:
    import pyarrow as pa

    budget = Budget(
        unpacked_bytes=limits.unpacked_bytes,
        shared_text_bytes=limits.shared_text_bytes,
        cells=limits.cells,
        text=limits.text,
        deadline=limits.deadline,
    )
    # The workbook and its texts are gone from here on: only the columns remain.
    every, labels, rows = _columns(content, budget, limits)
    finished = []
    for column in every:
        budget.check_time()
        column.pad(rows)
        finished.append(column.finish())
    table = pa.table(finished, names=[c.name for c in every])
    return Workbook(table=table, column_of_label=labels)


def _columns(
    content: bytes, budget: Budget, limits: WorkbookLimits
) -> tuple[list[_Column], dict[str, str | None], int]:
    """The columns as read, what findings call them, and how many rows."""
    titles = _Column(SHEET_COLUMN)
    columns: dict[str, _Column] = {}
    labels: dict[str, str | None] = {}
    rows = 0
    book = open_workbook(io.BytesIO(content), budget)
    try:
        for sheet in iter_sheets(book):
            own: list[_Column] = []
            batch: list[tuple[Any, ...]] = []
            while True:
                # The columns the rows so far have reached, whatever range the
                # sheet declares.
                for name in sheet.names_for(max(map(len, batch), default=0))[len(own) :]:
                    column = columns.setdefault(name.lower(), _Column(name))
                    own.append(column)
                    label = f"{sheet.title}.{name}"
                    known = labels.get(label, column.name)
                    labels[label] = column.name if known == column.name else None
                # A table has a cell for every row in every column of every sheet.
                if rows + len(batch) > limits.rows:
                    raise OverBudgetError("rows")
                if (rows + len(batch)) * len(columns) > limits.cells * _EMPTY_CELLS:
                    raise OverBudgetError("cells")
                for index, column in enumerate(own):
                    budget.check_time()
                    column.pad(rows)
                    column.add([row[index] if index < len(row) else None for row in batch])
                titles.add([sheet.title] * len(batch))
                rows += len(batch)
                batch = list(itertools.islice(sheet.rows, _BATCH_ROWS))
                if not batch:
                    break
    finally:
        book.close()
    if not columns:
        raise WorkbookError("This workbook has no rows.")
    # A header called "sheet" keeps its name; ours steps aside.
    while titles.name in columns:
        titles.name = f"_{titles.name}"
    return [titles, *columns.values()], labels, rows
