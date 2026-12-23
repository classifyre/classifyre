"""The fast sheet reader gives what openpyxl gives, except where it must not."""

from __future__ import annotations

import datetime as dt
import io
import random
import re
import zipfile
from pathlib import Path
from typing import Any

import pytest

openpyxl = pytest.importorskip("openpyxl")

from src.utils.xlsx_rows import open_workbook, sheet_rows  # noqa: E402

NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"


def _strip(rows: Any) -> list[tuple[Any, ...]]:
    """Without the empty cells and rows openpyxl fills a sheet's range up with."""
    out = []
    for row in rows:
        cells = list(row)
        while cells and cells[-1] is None:
            cells.pop()
        out.append(tuple(cells))
    while out and not out[-1]:
        out.pop()
    return out


def _ours(content: bytes) -> list[list[tuple[Any, ...]]]:
    book = open_workbook(io.BytesIO(content))
    return [_strip(sheet_rows(sheet)) for sheet in book.worksheets]


def _theirs(content: bytes) -> list[list[tuple[Any, ...]]]:
    book = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    return [_strip(sheet.iter_rows(values_only=True)) for sheet in book.worksheets]


def _saved(book: Any) -> bytes:
    buffer = io.BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def _with_part(content: bytes, name: str, xml: str) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(content)) as old, zipfile.ZipFile(buffer, "w") as new:
        for member in old.namelist():
            if member != name:
                new.writestr(member, old.read(member))
        new.writestr(name, xml)
    return buffer.getvalue()


_TEXTS = "application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"


def _shared(content: bytes) -> bytes:
    """With texts in a part of their own, as Excel saves them; openpyxl writes
    them into the cells."""
    texts: list[str] = []

    def number(match: re.Match[str]) -> str:
        texts.append(match[1])
        return f't="s"><v>{len(texts) - 1}</v></c>'

    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        sheets = {
            name: archive.read(name).decode()
            for name in archive.namelist()
            if name.startswith("xl/worksheets/sheet")
        }
    for name, xml in sheets.items():
        numbered = re.sub(r't="inlineStr"><is>(.*?)</is></c>', number, xml, flags=re.S)
        content = _with_part(content, name, numbered)
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        types = archive.read("[Content_Types].xml").decode()
    part = f'<Override PartName="/xl/sharedStrings.xml" ContentType="{_TEXTS}"/></Types>'
    content = _with_part(content, "[Content_Types].xml", types.replace("</Types>", part))
    items = "".join(f"<si>{text}</si>" for text in texts)
    return _with_part(content, "xl/sharedStrings.xml", f'<sst xmlns="{NS}">{items}</sst>')


def _sheet(body: str, dimension: str = "") -> bytes:
    book = openpyxl.Workbook()
    book.active["A1"] = "shared"
    xml = f'<worksheet xmlns="{NS}">{dimension}<sheetData>{body}</sheetData></worksheet>'
    return _with_part(_shared(_saved(book)), "xl/worksheets/sheet1.xml", xml)


def _value(rng: random.Random) -> Any:
    return rng.choice(
        [
            None,
            None,
            rng.randint(-(10**12), 10**12),
            rng.random() * 10 ** rng.randint(-8, 12),
            rng.random() < 0.5,
            "",
            " padded ",
            "Zoë & <b> \n line",
            "x" * rng.randint(1, 400),
            f"person{rng.randint(1, 50)}@example.com",
            "=1+1",
            "#N/A",
            dt.datetime(2026, 1, 1, 13, 45, 7),
            dt.date(1999, 12, 31),
            dt.time(6, 30),
            dt.timedelta(hours=30),
        ]
    )


@pytest.mark.parametrize("shared", [False, True], ids=["inline texts", "shared texts"])
@pytest.mark.parametrize("seed", range(6))
def test_random_workbooks_read_like_openpyxl(seed: int, shared: bool) -> None:
    rng = random.Random(seed)
    book = openpyxl.Workbook(write_only=seed % 3 == 0)
    if seed % 2:
        book.epoch = openpyxl.utils.datetime.CALENDAR_MAC_1904
    for number in range(3):
        sheet = book.create_sheet(f"S{number}")
        for _ in range(60):
            sheet.append([_value(rng) for _ in range(rng.randint(0, 30))])
    content = _shared(_saved(book)) if shared else _saved(book)
    assert _ours(content) == _theirs(content)


@pytest.mark.parametrize(
    "body",
    [
        '<row r="1"><c r="B1"><v>1</v></c><c r="AB1"><v>2.50</v></c></row>',
        '<row r="3"><c r="A3"><v>1e3</v></c></row><row r="9"><c r="A9"><v>-4</v></c></row>',
        "<row><c><v>1</v></c><c/><c><v>3</v></c></row><row><c><v>4</v></c></row>",
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="str"><f>A1</f><v>saved</v></c></row>',
        '<row r="1"><c r="A1"><f>1+1</f></c><c r="B1" t="b"><v>0</v></c></row>',
        '<row r="1"><c r="A1" t="d"><v>2026-01-02T03:04:05</v></c><c r="B1" t="e"><v>#REF!</v></c></row>',
        '<row r="1"><c r="A1" t="inlineStr"><is><r><t>rich </t></r><r><rPr><b/></rPr><t>text</t></r>'
        '<rPh sb="0" eb="1"><t>reading</t></rPh></is></c><c r="B1"><v>7</v></c></row>',
        '<row r="1"><c r="A1"><v></v></c><c r="B1" t="str"><v>a&amp;b</v></c></row>',
    ],
)
def test_what_other_programs_write_reads_like_openpyxl(body: str) -> None:
    content = _sheet(body)
    assert _ours(content) == _theirs(content)


def test_texts_with_formatting_and_readings() -> None:
    book = openpyxl.Workbook()
    for i in range(3):
        book.active.append([f"t{i}"])
    content = _with_part(
        _shared(_saved(book)),
        "xl/sharedStrings.xml",
        f'<sst xmlns="{NS}"><si><r><t>two </t></r><r><rPr><b/></rPr><t>parts</t></r></si>'
        '<si><t>東京</t><rPh sb="0" eb="2"><t>トウキョウ</t></rPh></si><si/></sst>',
    )
    assert _ours(content)[0][:2] == [("two parts",), ("東京",)]
    assert [row or ("",) for row in _ours(content)[0]] == _theirs(content)[0]


def test_tags_with_a_prefix() -> None:
    content = _with_part(
        _sheet(""),
        "xl/worksheets/sheet1.xml",
        f'<x:worksheet xmlns:x="{NS}"><x:sheetData><x:row r="1"><x:c r="A1"><x:v>5</x:v></x:c>'
        "</x:row></x:sheetData></x:worksheet>",
    )
    assert _ours(content) == [[(5,)]] == _theirs(content)


def test_a_wrong_range_does_not_hide_cells() -> None:
    # openpyxl reads A1 only, and personal data in B2 would never be scanned.
    content = _sheet(
        '<row r="1"><c r="A1"><v>1</v></c><c r="B1"><v>2</v></c></row>'
        '<row r="2"><c r="B2"><v>3</v></c></row>',
        dimension='<dimension ref="A1"/>',
    )
    assert _theirs(content) == [[(1,)]]
    assert _ours(content) == [[(1, 2), (None, 3)]]


def test_only_the_cells_own_styles_make_dates() -> None:
    content = _with_part(
        _sheet(
            '<row><c s="0"><v>1</v></c><c s="1"><v>1</v></c><c s="2"><v>1.5</v></c>'
            '<c s="3"><v>1</v></c><c s="4"><v>1</v></c></row>'
        ),
        "xl/styles.xml",
        f'<styleSheet xmlns="{NS}"><numFmts count="3"><numFmt numFmtId="170" formatCode="d mmm"/>'
        '<numFmt numFmtId="171" formatCode="[h]:mm"/><numFmt numFmtId="172" formatCode="0.0"/>'
        "</numFmts><fonts><font/></fonts><fills><fill><patternFill/></fill></fills><borders><border/></borders>"
        '<cellStyleXfs><xf numFmtId="14"/></cellStyleXfs>'
        '<cellXfs><xf/><xf numFmtId="170"/><xf numFmtId="171"/><xf numFmtId="172"/>'
        '<xf numFmtId="14"/></cellXfs><cellStyles><cellStyle name="Normal" xfId="0"/></cellStyles>'
        '<dxfs><dxf><numFmt numFmtId="172" formatCode="yyyy"/></dxf></dxfs></styleSheet>',
    )
    assert _ours(content) == _theirs(content)
    assert [type(value).__name__ for value in _ours(content)[0][0]] == [
        "int",
        "datetime",
        "timedelta",
        "int",
        "datetime",
    ]


def test_rows_left_out_do_not_make_a_million_empty_ones() -> None:
    far = "".join(f'<row r="{i * 10**6}"><c><v>1</v></c></row>' for i in range(1, 1001))
    book = open_workbook(io.BytesIO(_sheet(far)))
    assert len(list(sheet_rows(book.worksheets[0]))) < 1_300


@pytest.mark.parametrize(
    "cell",
    [
        '<c r="A1" t="s"><v>-1</v></c>',
        '<c r="A1" t="s"><v>7</v></c>',
        '<c r="XFE1"><v>1</v></c>',
    ],
)
def test_a_cell_that_points_nowhere_is_an_error(cell: str) -> None:
    book = open_workbook(io.BytesIO(_sheet(f"<row>{cell}</row>")))
    with pytest.raises((ValueError, IndexError)):
        list(sheet_rows(book.worksheets[0]))


def test_escaped_characters() -> None:
    texts = {
        "ana@example.com_x000D_": "ana@example.com\r",
        "_x005F_x000D_": "_x000D_",
        "max005F_1": "max005F_1",
        "_x0000_ _xD800_": "_x0000_ _xD800_",
    }
    for raw, shown in texts.items():
        cells = f'<c t="str"><v>{raw}</v></c><c t="inlineStr"><is><t>{raw}</t></is></c>'
        assert _ours(_sheet(f"<row>{cells}</row>")) == [[(shown, shown)]]
        content = _with_part(
            _sheet('<row><c t="s"><v>0</v></c></row>'),
            "xl/sharedStrings.xml",
            f'<sst xmlns="{NS}"><si><t>{raw}</t></si></sst>',
        )
        assert _ours(content) == [[(shown,)]]


def test_the_file_is_closed_when_it_cannot_be_opened(monkeypatch: pytest.MonkeyPatch) -> None:
    opened: list[zipfile.ZipFile] = []
    monkeypatch.setattr(
        "src.utils.xlsx_rows._Archive.allow", lambda self, *_: opened.append(self) or 1 / 0
    )
    with pytest.raises(ZeroDivisionError):
        open_workbook(io.BytesIO(_sheet("")))
    assert opened[0].fp is None


def test_a_dtd_is_refused() -> None:
    content = _with_part(
        _sheet(""),
        "xl/worksheets/sheet1.xml",
        '<!DOCTYPE worksheet [<!ENTITY a "aaaa">]>'
        f'<worksheet xmlns="{NS}"><sheetData><row><c t="str"><v>&a;</v></c></row></sheetData></worksheet>',
    )
    with pytest.raises(ValueError, match="DTD"):
        _ours(content)


def test_no_file_stays_open(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    book = openpyxl.Workbook()
    book.active.append(["a"])
    book.save(tmp_path / "a.xlsx")
    made: list[zipfile.ZipFile] = []
    original = zipfile.ZipFile.__init__

    def init(self: zipfile.ZipFile, *args: Any, **kwargs: Any) -> None:
        original(self, *args, **kwargs)
        made.append(self)

    monkeypatch.setattr(zipfile.ZipFile, "__init__", init)
    open_workbook(str(tmp_path / "a.xlsx")).close()
    assert made and all(archive.fp is None for archive in made)
