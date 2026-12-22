"""An Excel workbook as one SQL table (``src/utils/workbook.py``)."""

from __future__ import annotations

import datetime as dt
import io
import time
import zipfile
from typing import Any

import pytest

pytest.importorskip("pyarrow")
openpyxl = pytest.importorskip("openpyxl")

from src.utils.sql_files import describe_workbook  # noqa: E402
from src.utils.workbook import WorkbookError, WorkbookLimits, read_workbook  # noqa: E402


def _book(**sheets: list[list[Any]]) -> bytes:
    book = openpyxl.Workbook()
    book.remove(book.active)
    for title, rows in sheets.items():
        sheet = book.create_sheet(title)
        for row in rows:
            sheet.append(row)
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def test_sheets_are_one_table_with_shared_columns() -> None:
    book = read_workbook(
        _book(
            Vienna=[["Staff, printed today"], [], ["name", "E-mail"], ["Pip", "pip@example.com"]],
            Graz=[["e-mail", "team"], ["lark@example.com", "blue"], [None, None]],
            Empty=[],
        )
    )
    assert book.table.to_pylist() == [
        {"sheet": "Vienna", "name": "Pip", "E-mail": "pip@example.com", "team": None},
        {"sheet": "Graz", "name": None, "E-mail": "lark@example.com", "team": "blue"},
    ]
    assert book.columns == {
        "Vienna.name": "name",
        "Vienna.E-mail": "E-mail",
        "Graz.e-mail": "E-mail",
        "Graz.team": "team",
    }


def test_a_column_is_typed_only_when_every_value_fits() -> None:
    day, moment = dt.datetime(2026, 1, 2), dt.datetime(2026, 1, 2, 3, 4, 5)
    book = read_workbook(
        _book(
            A=[
                ["whole", "number", "yes", "day", "moment", "mixed", "id"],
                [1, 1, True, day, day, 1, "007"],
                [2, 2.5, False, day, moment, "n/a", "008"],
                [None, None, None, None, None, day, None],
            ]
        )
    )
    assert dict(describe_workbook(book)) == {
        "sheet": "VARCHAR",
        "whole": "BIGINT",
        "number": "DOUBLE",
        "yes": "BOOLEAN",
        "day": "DATE",
        "moment": "TIMESTAMP",
        "mixed": "VARCHAR",
        "id": "VARCHAR",
    }
    # Text as the scan writes it.
    assert book.table["mixed"].to_pylist() == ["1", "n/a", "2026-01-02"]


def test_types_hold_across_sheets_and_batches(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("src.utils.workbook._BATCH_ROWS", 2)
    rows = [["n"], *[[i] for i in range(5)]]
    book = read_workbook(_book(A=rows, B=[["n", "x"], [0.5, "y"]]))
    assert book.table["n"].to_pylist() == [0.0, 1.0, 2.0, 3.0, 4.0, 0.5]
    book = read_workbook(_book(A=rows, B=[["n", "x"], ["five", "y"]]))
    assert book.table["n"].to_pylist() == ["0", "1", "2", "3", "4", "five"]


def test_doubled_and_awkward_headers_stay_apart() -> None:
    book = read_workbook(_book(A=[["Email", "email", "Note: old", "sheet"], ["a", "b", "c", "d"]]))
    assert book.table.column_names == ["_sheet", "Email", "email_2", "Note:old", "sheet"]


def test_a_name_two_columns_share_maps_to_neither() -> None:
    # "A.b" + "c" and "A" + "b.c" are both scanned as "A.b.c".
    book = read_workbook(
        _book(**{"A.b": [["c", "x"], ["1x", "2x"]], "A": [["b.c", "y"], ["3x", "4x"]]})
    )
    assert book.columns["A.b.c"] is None


def _refused(content: bytes, limits: WorkbookLimits | None = None) -> str:
    with pytest.raises(WorkbookError) as error:
        read_workbook(content, limits)
    return str(error.value)


def test_limits_are_named() -> None:
    content = _book(A=[["n"], *[[i] for i in range(50)]])
    assert "larger than 0 MB" in _refused(content, WorkbookLimits(file_bytes=10))
    assert "unpacks to more" in _refused(content, WorkbookLimits(unpacked_bytes=100))
    assert "more than 10 rows" in _refused(content, WorkbookLimits(rows=10))
    assert "20 cells" in _refused(content, WorkbookLimits(cells=20))
    assert "ran out of time" in _refused(content, WorkbookLimits(deadline=time.monotonic() - 1))


def test_a_zip_bomb_is_refused_before_it_is_unpacked() -> None:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("xl/sharedStrings.xml", b"a" * (65 * 1024 * 1024))
    assert len(buffer.getvalue()) < 1024 * 1024
    assert "unpacks to more" in _refused(buffer.getvalue())


@pytest.mark.parametrize("content", [b"", b"not a zip", b"PK\x05\x06" + bytes(18)])
def test_what_is_no_workbook_says_so(content: bytes) -> None:
    assert "not a readable .xlsx" in _refused(content)


def test_a_damaged_sheet_says_so() -> None:
    source = zipfile.ZipFile(io.BytesIO(_book(A=[["n"], ["secret-value"]])))
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for item in source.infolist():
            data = source.read(item)
            if item.filename.endswith("sheet1.xml"):
                data = data[: len(data) // 2]
            archive.writestr(item.filename, data)
    message = _refused(buffer.getvalue())
    assert "damaged" in message and "secret" not in message


def test_a_workbook_without_rows_says_so() -> None:
    assert "no rows" in _refused(_book(A=[]))
