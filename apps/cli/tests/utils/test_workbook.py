"""An Excel workbook as one SQL table (``src/utils/workbook.py``)."""

from __future__ import annotations

import datetime as dt
import io
import time
import tracemalloc
import zipfile
from typing import Any

import pytest

pytest.importorskip("pyarrow")
openpyxl = pytest.importorskip("openpyxl")

from src.utils import xlsx_rows  # noqa: E402
from src.utils.sql_files import describe_workbook  # noqa: E402
from src.utils.workbook import (  # noqa: E402
    WorkbookError,
    WorkbookLimits,
    _over,
    read_workbook,
)
from src.utils.xlsx_rows import Budget, OverBudgetError, _Part  # noqa: E402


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
    assert book.column_of_label == {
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
    assert book.column_of_label["A.b.c"] is None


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


def _rewritten(content: bytes, method: int = zipfile.ZIP_DEFLATED, **parts: Any) -> bytes:
    """The workbook with parts replaced (``sheet1=…``) or packed another way."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as old, zipfile.ZipFile(buffer, "w", method) as new:
        for name in old.namelist():
            stem = name.rpartition("/")[2].removesuffix(".xml")
            new.writestr(name, parts.pop(stem, None) or old.read(name))
        for stem, data in parts.items():
            new.writestr(f"xl/{stem}.xml", data)
    return buffer.getvalue()


NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"


def _sheet(body: str, dimension: str = "") -> bytes:
    xml = f'<worksheet xmlns="{NS}">{dimension}<sheetData>{body}</sheetData></worksheet>'
    return _rewritten(_book(A=[["x"]]), sheet1=xml)


@pytest.mark.parametrize("method", [zipfile.ZIP_LZMA, zipfile.ZIP_BZIP2])
def test_only_what_unpacks_in_steps_is_unpacked(
    method: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    # zipfile unpacks these a whole read at a time, whatever size they claim.
    content = _rewritten(_book(A=[["n"], [1]]), method)
    monkeypatch.setattr(zipfile, "_get_decompressor", lambda *_: pytest.fail("unpacked"))
    assert "not a readable .xlsx" in _refused(content)


def test_an_encrypted_part_is_refused() -> None:
    content = bytearray(_book(A=[["n"], [1]]))
    content[content.index(b"PK\x01\x02") + 8] |= 1
    assert "not a readable .xlsx" in _refused(bytes(content))


def test_shared_texts_are_limited_wherever_they_are() -> None:
    book = _book(A=[["n"], ["x"]])
    with zipfile.ZipFile(io.BytesIO(book)) as archive:
        types = archive.read("[Content_Types].xml").decode()
    kind = "application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"
    part = f'<Override PartName="/xl/elsewhere.xml" ContentType="{kind}"/></Types>'
    content = _rewritten(
        book,
        **{"[Content_Types]": types.replace("</Types>", part)},
        elsewhere=f'<sst xmlns="{NS}"><si><t>{"a" * 2000}</t></si></sst>',
    )
    assert read_workbook(content).table.num_rows == 1
    assert "unpacks to more" in _refused(content, WorkbookLimits(shared_text_bytes=1000))


@pytest.mark.parametrize("part", ["workbook", "[Content_Types]"])
def test_parts_read_whole_are_small(part: str) -> None:
    content = _rewritten(_book(A=[["n"], [1]]), **{part: b" " * (17 * 1024 * 1024)})
    assert len(content) < 1024 * 1024
    assert "unpacks to more" in _refused(content)


def test_a_part_never_gives_more_than_it_claims() -> None:
    content = bytearray(_sheet("<row><c><v>1</v></c></row>" + " " * 5_000_000))
    at = content.index(b"xl/worksheets/sheet1.xml", content.index(b"PK\x01\x02")) - 46
    content[at + 24 : at + 28] = (200).to_bytes(4, "little")
    assert "not a readable .xlsx" in _refused(bytes(content))


def test_few_cells_cannot_make_a_wide_table() -> None:
    rows = "".join(f'<row r="{i}"><c r="XFD{i}"><v>1</v></c></row>' for i in range(1, 2000))
    assert "cells" in _refused(_sheet(rows))
    assert "cells" in _refused(
        # Each sheet is small; every row of one is empty in the columns of the rest.
        _book(**{f"S{i}": [[f"c{i}_{j}" for j in range(50)], *[["x"]] * 40] for i in range(20)}),
        WorkbookLimits(cells=20_000),
    )


def test_a_text_in_every_cell_counts_in_every_cell() -> None:
    content = _book(A=[["n"], *[["long" * 100]] * 50])
    assert "characters of text" in _refused(content, WorkbookLimits(text=10_000))


def test_a_declared_range_makes_no_columns() -> None:
    body = "".join(f'<row r="{i}"><c r="A{i}"><v>{i}</v></c></row>' for i in range(1, 501))
    book = read_workbook(_sheet(body, '<dimension ref="A1:XFD500"/>'))
    assert book.table.column_names == ["sheet", "A"]
    assert book.table.num_rows == 500


def test_a_column_that_starts_further_down_is_read() -> None:
    rows: list[list[Any]] = [["n", "B"], *[[i, i] for i in range(30)], [30, 30, "late", "later"]]
    book = read_workbook(_book(A=rows))
    assert book.table.column_names == ["sheet", "n", "B", "C", "D"]
    assert book.table["C"].to_pylist()[-2:] == [None, "late"]
    assert book.column_of_label["A.D"] == "D"


def test_errors_say_what_kind_they_are() -> None:
    content = _book(A=[["n"], [1], [2]])
    for limits, code in (
        (WorkbookLimits(rows=1), "connector_limit"),
        (WorkbookLimits(file_bytes=1), "connector_limit"),
        (WorkbookLimits(deadline=time.monotonic() - 1), "timeout"),
    ):
        with pytest.raises(WorkbookError) as error:
            read_workbook(content, limits)
        assert error.value.code == code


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


@pytest.mark.parametrize(
    "part", ["[Content_Types].xml", "xl/workbook.xml", "xl/_rels/workbook.xml.rels"]
)
def test_what_a_part_claims_never_decides_what_is_unpacked(part: str) -> None:
    # zipfile's own read() unpacks all of it, then cuts it to ten bytes.
    stem = part.rpartition("/")[2].removesuffix(".xml")
    book = _book(A=[["n"], [1]])
    with zipfile.ZipFile(io.BytesIO(book)) as archive:
        whole = archive.read(part) + b" " * (64 * 1024 * 1024)
    content = bytearray(_rewritten(book, **{stem: whole}))
    at = content.index(part.encode(), content.index(b"PK\x01\x02")) - 46
    content[at + 24 : at + 28] = (10).to_bytes(4, "little")
    read_workbook(book)  # what is imported once is not the workbook's
    tracemalloc.start()
    try:
        assert "not a readable .xlsx" in _refused(bytes(content))
        assert tracemalloc.get_traced_memory()[1] < 4 * 1024 * 1024
    finally:
        tracemalloc.stop()


def test_bytes_are_counted_as_they_are_unpacked() -> None:
    budget = Budget(unpacked_bytes=100_000)
    assert _Part(io.BytesIO(b"x" * 60_000), 60_000, budget).read() == b"x" * 60_000
    assert budget.unpacked_bytes == 40_000
    for size, limit in ((50_000, 60_000), (20_000, 10_000)):  # all parts, this part
        with pytest.raises(OverBudgetError) as error:
            _Part(io.BytesIO(b"x" * size), limit, Budget(unpacked_bytes=40_000)).read()
        assert error.value.what == "content"


def test_the_message_names_the_limit_on_text(monkeypatch: pytest.MonkeyPatch) -> None:
    content = _book(A=[["n", "m"], ["a" * 30_000, "b" * 30_000], ["c", "d"]])
    million = 1024 * 1024
    assert "more than 0 million characters of text" in _refused(
        content, WorkbookLimits(text=50_000)
    )
    assert "256 million characters of text" in str(_over("text", WorkbookLimits()))
    assert WorkbookLimits().text == 256 * million
    monkeypatch.setattr(xlsx_rows, "_ROW_TEXT", 50_000)
    assert "in one row" in _refused(content)
