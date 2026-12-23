"""The rows of an ``.xlsx`` worksheet, fast enough to answer a query with.

openpyxl's read-only mode builds an XML object for every cell, about ten times
the work of reading it: 300,000 rows of five columns took over a minute in a
query worker. This reads the same XML as a stream of events instead. openpyxl
still opens the workbook (its sheets, styles, dates), and a cell gives the value
it would give, which ``tests/utils/test_xlsx_rows.py`` checks against it. The
differences are deliberate:

* the range a sheet declares for itself is not read. Some programs write
  ``A1`` there, and openpyxl then reads that one cell and drops the rest; others
  the whole grid, which is 16,384 columns for three;
* a row out of order is read, not skipped;
* ``_x000D_`` in a text is the character it stands for, as Excel shows it.

A workbook comes from anyone who can write to the bucket, so nothing in it is
believed about its size (:class:`Budget`): 1 MB of zip can hold gigabytes, 40
bytes of XML a row of 16,384 cells, and one long text can be in every cell. A
part with a DTD is refused: no program writes one, and it is how XML is made to
unpack without end.
"""

from __future__ import annotations

import re
import time
import zipfile
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any, Literal
from xml.parsers import expat

_MB = 1024 * 1024
#: Small, because rows wait in memory for the rest of their chunk: at most some
#: 800 rows of the widest kind.
_CHUNK = 32 * 1024
#: The most columns an Excel sheet has.
MAX_COLUMNS = 16_384
#: Rows left out of the file are given as empty ones up to here, where the
#: search for a header ends. Everything after it skips empty rows anyway.
_GAPS_UP_TO = 200
#: The parts openpyxl reads whole, into objects many times their size: what the
#: zip holds and the list of sheets.
_WHOLE_PART_BYTES = 16 * _MB
_STYLES_BYTES = 64 * _MB
#: The text of one row; a cell holds 32,767 characters in Excel.
_ROW_TEXT = 64 * _MB
_COMPRESSIONS = frozenset({zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED})
_ENCRYPTED = 0x1


#: What a workbook can have too much of: ``content`` is bytes unpacked.
Excess = Literal["rows", "cells", "text", "row text", "content"]


class OverBudgetError(ValueError):
    """The workbook holds more than its reader takes. ``what``: of what."""

    def __init__(self, what: Excess) -> None:
        super().__init__(f"the workbook has too much {what}")
        self.what = what


@dataclass
class Budget:
    """What reading one workbook may cost, counted while it is read. The
    defaults are a scan's, which hands rows on as it reads them."""

    #: All parts together, unpacked.
    unpacked_bytes: int = 4096 * _MB
    #: Read into memory whole, every distinct text of the workbook.
    shared_text_bytes: int = 256 * _MB
    #: Cells up to the last one of each row, empty ones included.
    cells: int = 200_000_000
    #: Characters in all text cells; a shared text counts in every one.
    text: int | None = None
    #: ``time.monotonic()`` by which it must be read.
    deadline: float | None = None

    def check_time(self) -> None:
        if self.deadline is not None and time.monotonic() > self.deadline:
            raise TimeoutError("the workbook took too long to read")

    def unpack(self, size: int) -> None:
        self.unpacked_bytes -= size
        if self.unpacked_bytes < 0:
            raise OverBudgetError("content")

    def spend(self, cells: int, text: int) -> None:
        self.cells -= cells
        if self.cells < 0:
            raise OverBudgetError("cells")
        if self.text is not None:
            self.text -= text
            if self.text < 0:
                raise OverBudgetError("text")


class _Part:
    """One part of the zip, unpacked in small steps and counted.

    ``ZipExtFile.read()`` unpacks everything there is and only then cuts it to
    the size the directory names: 200 KB that claim to hold ten bytes took
    200 MB. Reading a given number of bytes never unpacks more than that.
    """

    def __init__(self, stream: Any, limit: int, budget: Budget) -> None:
        self._stream, self._left, self._budget = stream, limit, budget

    def read(self, size: int | None = -1) -> bytes:
        if size is None or size < 0:
            return b"".join(iter(lambda: self.read(_CHUNK), b""))
        data: bytes = self._stream.read(min(size, _CHUNK))
        self._left -= len(data)
        if self._left < 0:
            raise OverBudgetError("content")
        self._budget.unpack(len(data))
        return data

    def close(self) -> None:
        self._stream.close()

    def __enter__(self) -> _Part:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()


class _Archive(zipfile.ZipFile):
    """A zip whose parts are read through :class:`_Part` alone, by openpyxl too.

    What the directory claims only refuses an honest file early; what counts is
    what is unpacked. LZMA and BZIP2 are refused, as no spreadsheet program
    writes them: ``zipfile`` unpacks those a whole read at a time.
    """

    def __init__(self, source: Any, budget: Budget) -> None:
        super().__init__(source, "r")
        self._limits: dict[str, int] = {}
        self._budget = budget
        members = self.infolist()
        if sum(m.file_size for m in members) > budget.unpacked_bytes:
            self.close()
            raise OverBudgetError("content")
        for member in members:
            if member.compress_type not in _COMPRESSIONS or member.flag_bits & _ENCRYPTED:
                self.close()
                raise ValueError("a part that is encrypted, or packed in an unusual way")

    def allow(self, part: str, size: int) -> None:
        """Let ``part`` be read up to ``size``; any other is a small one."""
        self._limits[part] = size

    def open(self, name: Any, mode: Any = "r", pwd: Any = None, **options: Any) -> Any:
        member = name if isinstance(name, zipfile.ZipInfo) else self.getinfo(name)
        limit = self._limits.get(member.filename, _WHOLE_PART_BYTES)
        if member.file_size > limit:
            raise OverBudgetError("content")
        return _Part(super().open(member, mode, pwd, **options), limit, self._budget)


def open_workbook(source: Any, budget: Budget | None = None) -> Any:
    """The workbook with its worksheets, as ``openpyxl.load_workbook(source,
    read_only=True, data_only=True)`` opens it, without the parts no value
    needs (theme, properties, names): a damaged one there costs nothing."""
    from openpyxl.reader.excel import ExcelReader  # type: ignore[import-untyped]
    from openpyxl.worksheet._read_only import ReadOnlyWorksheet  # type: ignore[import-untyped]
    from openpyxl.xml.constants import ARC_STYLE, SHARED_STRINGS  # type: ignore[import-untyped]

    budget = budget or Budget()

    class Worksheet(ReadOnlyWorksheet):  # type: ignore[misc]
        read_budget = budget

        def _get_size(self) -> None:
            """The declared range: not asked for (see the module docstring)."""

    # Ours in place of the one the reader opens, before it unpacks anything.
    archive = _Archive(source, budget)
    try:
        reader = ExcelReader(source, read_only=True, data_only=True, keep_links=False)
        reader.archive.close()
        reader.archive = archive
        reader.read_manifest()
        budget.check_time()
        if (part := reader.package.find(SHARED_STRINGS)) is not None:
            name = part.PartName[1:]
            archive.allow(name, budget.shared_text_bytes)
            with archive.open(name) as stream:
                reader.shared_strings = list(_events(stream, _Strings(), budget))
        reader.read_workbook()
        budget.check_time()
        styles = _Styles()
        if ARC_STYLE in reader.valid_files:
            archive.allow(ARC_STYLE, _STYLES_BYTES)
            with archive.open(ARC_STYLE) as stream:
                for _ in _events(stream, styles, budget):
                    pass
        reader.wb._date_formats, reader.wb._timedelta_formats = styles.dates()
        parts: set[str] = set()
        for sheet, rel in reader.parser.find_sheets():
            if rel.target not in reader.valid_files or "chartsheet" in rel.Type:
                continue
            if rel.target in parts:
                raise ValueError("two sheets in one part")
            parts.add(rel.target)
            archive.allow(rel.target, budget.unpacked_bytes)
            opened = Worksheet(reader.wb, sheet.name, rel.target, reader.shared_strings)
            reader.wb._sheets.append(opened)
    except BaseException:
        archive.close()
        raise
    return reader.wb


def sheet_rows(sheet: Any) -> Iterator[tuple[Any, ...]]:
    """The sheet's rows as tuples of values, each as long as its last cell."""
    with sheet._get_source() as stream:
        yield from _events(stream, _Cells(sheet), sheet.read_budget)


class _Handler:
    """What both kinds of file need: a parser, and the prefix of its tags."""

    def __init__(self) -> None:
        self.out: list[Any] = []
        self.text: list[str] = []
        self.parser = parser = expat.ParserCreate()
        parser.buffer_text = True
        parser.StartElementHandler = self._root
        parser.StartDoctypeDeclHandler = self._doctype

    def _root(self, tag: str, attrs: dict[str, str]) -> None:
        prefix, colon, _ = tag.rpartition(":")
        self.begin(prefix + colon)

    def begin(self, prefix: str) -> None:
        raise NotImplementedError

    def _doctype(self, *_: Any) -> None:
        raise ValueError("an .xlsx part with a DTD")


def _events(stream: Any, handler: _Handler, budget: Budget) -> Iterator[Any]:
    parser = handler.parser
    while chunk := stream.read(_CHUNK):
        budget.check_time()
        parser.Parse(chunk, False)
        if handler.out:
            ready, handler.out = handler.out, []
            yield from ready
    parser.Parse(b"", True)
    yield from handler.out


class _Cells(_Handler):
    def __init__(self, sheet: Any) -> None:
        super().__init__()
        book = sheet.parent
        self.strings = sheet._shared_strings
        self.dates = book._date_formats
        self.durations = book._timedelta_formats
        self.epoch = book.epoch
        self.budget: Budget = sheet.read_budget

    def begin(self, prefix: str) -> None:
        from openpyxl.utils import column_index_from_string  # type: ignore[import-untyped]
        from openpyxl.utils.datetime import (  # type: ignore[import-untyped]
            from_excel,
            from_ISO8601,
        )

        # Closures, not attributes: this runs several times for every cell.
        row_tag, cell_tag, value_tag = prefix + "row", prefix + "c", prefix + "v"
        text_tag, inline_tag, phonetic_tag = prefix + "t", prefix + "is", prefix + "rPh"
        strings, dates, durations, epoch = self.strings, self.dates, self.durations, self.epoch
        parser, text, spend = self.parser, self.text, self.budget.spend
        columns: dict[str, int] = {}
        row: list[Any] = []
        number = given = row_text = 0
        kind = style = ""
        column = 0
        has_value = inline = phonetic = False

        def collect(data: str) -> None:
            text.append(data)

        def start(tag: str, attrs: dict[str, str]) -> None:
            nonlocal row, number, given, row_text, kind, style, column
            nonlocal has_value, inline, phonetic
            if tag == cell_tag:
                kind = attrs.get("t", "n")
                style = attrs.get("s", "")
                has_value = False
                text.clear()
                if ref := attrs.get("r"):
                    letters = ref.rstrip("0123456789")
                    known = columns.get(letters)
                    if known is None:
                        known = columns[letters] = column_index_from_string(letters)
                    column = known
                else:
                    column += 1
                if column > MAX_COLUMNS:
                    raise ValueError("a cell outside the sheet")
            elif tag == value_tag:
                if kind != "inlineStr":
                    has_value = True
                    parser.CharacterDataHandler = collect
            elif tag == row_tag:
                before = number
                number = int(float(attrs["r"])) if "r" in attrs else number + 1
                if given < _GAPS_UP_TO:
                    gap = max(0, min(number - before - 1, _GAPS_UP_TO - given))
                    self.out.extend([()] * gap)
                    given += gap + 1
                row = []
                column = row_text = 0
            elif tag == text_tag:
                if inline and not phonetic:
                    parser.CharacterDataHandler = collect
            elif tag == inline_tag:
                inline = kind == "inlineStr"
            elif tag == phonetic_tag:
                phonetic = True

        def end(tag: str) -> None:
            nonlocal inline, phonetic, row_text
            if tag in (value_tag, text_tag):
                parser.CharacterDataHandler = None
            elif tag == cell_tag:
                if text:
                    raw = text[0] if len(text) == 1 else "".join(text)
                    value = convert(raw) if has_value else _unescaped(raw)
                    if type(value) is str:
                        row_text += len(value)
                        if row_text > _ROW_TEXT:
                            raise OverBudgetError("row text")
                    missing = column - len(row) - 1
                    if missing == 0:
                        row.append(value)
                    elif missing > 0:
                        row.extend([None] * missing)
                        row.append(value)
                    else:
                        row[column - 1] = value
            elif tag == row_tag:
                spend(len(row), row_text)
                self.out.append(tuple(row))
            elif tag == inline_tag:
                inline = False
            elif tag == phonetic_tag:
                phonetic = False

        def convert(raw: str) -> Any:
            if kind == "s":
                index = int(raw)
                if index < 0:
                    raise ValueError("a text number below 0")
                return strings[index]
            if kind == "n":
                value = _number(raw)
                if style and (style_id := int(style)) in dates:
                    try:
                        return from_excel(value, epoch, timedelta=style_id in durations)
                    except (OverflowError, ValueError):
                        return "#VALUE!"
                return value
            if kind == "b":
                return bool(int(raw))
            if kind == "d":
                return from_ISO8601(raw)
            return _unescaped(raw)

        parser.StartElementHandler = start
        parser.EndElementHandler = end


def _number(raw: str) -> int | float:
    if "." in raw or "E" in raw or "e" in raw:
        return float(raw)
    return int(raw)


_ESCAPE = re.compile("_x([0-9A-Fa-f]{4})_")


def _unescaped(text: str) -> str:
    """``_x000D_`` as the character it stands for; ``_x005F_`` is the ``_`` of a
    text that only looks like one. What no database text can hold stays."""
    return _ESCAPE.sub(_escaped, text) if "_x" in text else text


def _escaped(match: re.Match[str]) -> str:
    code = int(match[1], 16)
    if (code < 0x20 and code not in (0x09, 0x0A, 0x0D)) or 0xD800 <= code < 0xE000:
        return match[0]
    return chr(code)


class _Strings(_Handler):
    """The texts cells refer to by number, without formatting or readings."""

    def begin(self, prefix: str) -> None:
        item_tag, text_tag, phonetic_tag = prefix + "si", prefix + "t", prefix + "rPh"
        parser, text = self.parser, self.text
        phonetic = False

        def start(tag: str, _attrs: dict[str, str]) -> None:
            nonlocal phonetic
            if tag == text_tag:
                if not phonetic:
                    parser.CharacterDataHandler = text.append
            elif tag == phonetic_tag:
                phonetic = True

        def end(tag: str) -> None:
            nonlocal phonetic
            if tag == text_tag:
                parser.CharacterDataHandler = None
            elif tag == item_tag:
                self.out.append(_unescaped("".join(text)))
                text.clear()
            elif tag == phonetic_tag:
                phonetic = False

        parser.StartElementHandler = start
        parser.EndElementHandler = end


class _Styles(_Handler):
    """Which styles make a number a date: openpyxl's own reader builds every
    font and border too, hundreds of times the size of the part."""

    def __init__(self) -> None:
        super().__init__()
        self.formats: dict[int, str] = {}
        #: The number format of each cell style, in order.
        self.styles: list[int] = []

    def begin(self, prefix: str) -> None:
        format_tag, style_tag = prefix + "numFmt", prefix + "xf"
        lists = {prefix + "numFmts", prefix + "cellXfs"}
        inside = ""

        def start(tag: str, attrs: dict[str, str]) -> None:
            nonlocal inside
            if tag in lists:
                inside = tag
            elif tag == style_tag and inside == prefix + "cellXfs":
                self.styles.append(int(attrs.get("numFmtId", 0)))
            elif tag == format_tag and inside == prefix + "numFmts":
                self.formats[int(attrs["numFmtId"])] = attrs.get("formatCode", "")

        def end(tag: str) -> None:
            nonlocal inside
            if tag == inside:
                inside = ""

        self.parser.StartElementHandler = start
        self.parser.EndElementHandler = end

    def dates(self) -> tuple[set[int], set[int]]:
        """The styles of dates and times, and those of them that are durations."""
        from openpyxl.styles.numbers import (  # type: ignore[import-untyped]
            builtin_format_code,
            is_date_format,
            is_timedelta_format,
        )

        used = {n: self.formats.get(n) or builtin_format_code(n) for n in set(self.styles)}
        date = {n for n, code in used.items() if is_date_format(code)}
        duration = {n for n, code in used.items() if is_timedelta_format(code)}
        numbered = list(enumerate(self.styles))
        return {i for i, n in numbered if n in date}, {i for i, n in numbered if n in duration}
