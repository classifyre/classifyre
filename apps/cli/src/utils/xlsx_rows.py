"""The rows of an ``.xlsx`` worksheet, fast enough to answer a query with.

openpyxl's read-only mode builds an XML object for every cell, about ten times
the work of reading it: 300,000 rows of five columns took over a minute in a
query worker. This reads the same XML as a stream of events instead. openpyxl
still opens the workbook (its sheets, styles, dates), and a cell gives the value
it would give, which ``tests/utils/test_xlsx_rows.py`` checks against it. The
differences are deliberate:

* the range a sheet declares for itself is not trusted. Some programs write
  ``A1`` there, and openpyxl then reads that one cell and drops the rest;
* a row out of order is read, not skipped;
* a file with a DTD is refused: no program writes one, and it is how XML is made
  to unpack without end.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any
from xml.parsers import expat

_CHUNK = 256 * 1024
#: Rows left out of the file, up to here, are given as empty ones: the search
#: for a header looks at no more. Everything after skips empty rows anyway.
_MAX_GAP = 200


def open_workbook(source: Any) -> Any:
    """The workbook with its worksheets, as ``openpyxl.load_workbook(source,
    read_only=True, data_only=True)`` opens it, without the parts no value
    needs (theme, properties, names): a damaged one there costs nothing."""
    from openpyxl.reader.excel import ExcelReader  # type: ignore[import-untyped]
    from openpyxl.styles.stylesheet import apply_stylesheet  # type: ignore[import-untyped]
    from openpyxl.worksheet._read_only import ReadOnlyWorksheet  # type: ignore[import-untyped]
    from openpyxl.xml.constants import SHARED_STRINGS  # type: ignore[import-untyped]

    class Worksheet(ReadOnlyWorksheet):  # type: ignore[misc]
        def _get_size(self) -> None:
            # openpyxl's own builds the whole sheet first when it has no range.
            with self._get_source() as stream:
                self._max_column = _declared_width(stream)

    reader = ExcelReader(source, read_only=True, data_only=True, keep_links=False)
    reader.read_manifest()
    if (part := reader.package.find(SHARED_STRINGS)) is not None:
        with reader.archive.open(part.PartName[1:]) as stream:
            reader.shared_strings = list(_events(stream, _Strings()))
    reader.read_workbook()
    apply_stylesheet(reader.archive, reader.wb)
    for sheet, rel in reader.parser.find_sheets():
        if rel.target in reader.valid_files and "chartsheet" not in rel.Type:
            opened = Worksheet(reader.wb, sheet.name, rel.target, reader.shared_strings)
            reader.wb._sheets.append(opened)
    return reader.wb


def sheet_rows(sheet: Any) -> Iterator[tuple[Any, ...]]:
    """The sheet's rows as tuples of values, each as long as its last cell."""
    cells = _Cells(sheet)
    with sheet._get_source() as stream:
        yield from _events(stream, cells)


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


def _events(stream: Any, handler: _Handler) -> Iterator[Any]:
    parser = handler.parser
    while chunk := stream.read(_CHUNK):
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
        parser, text = self.parser, self.text
        columns: dict[str, int] = {}
        row: list[Any] = []
        number = 0
        kind = style = ""
        column = 0
        has_value = inline = phonetic = False

        def collect(data: str) -> None:
            text.append(data)

        def start(tag: str, attrs: dict[str, str]) -> None:
            nonlocal row, number, kind, style, column, has_value, inline, phonetic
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
            elif tag == value_tag:
                if kind != "inlineStr":
                    has_value = True
                    parser.CharacterDataHandler = collect
            elif tag == row_tag:
                before = number
                number = int(float(attrs["r"])) if "r" in attrs else number + 1
                self.out.extend([()] * min(number - before - 1, _MAX_GAP))
                row = []
                column = 0
            elif tag == text_tag:
                if inline and not phonetic:
                    parser.CharacterDataHandler = collect
            elif tag == inline_tag:
                inline = kind == "inlineStr"
            elif tag == phonetic_tag:
                phonetic = True

        def end(tag: str) -> None:
            nonlocal inline, phonetic
            if tag in (value_tag, text_tag):
                parser.CharacterDataHandler = None
            elif tag == cell_tag:
                if text:
                    raw = text[0] if len(text) == 1 else "".join(text)
                    value = raw if not has_value else convert(raw)
                    missing = column - len(row) - 1
                    if missing == 0:
                        row.append(value)
                    elif missing > 0:
                        row.extend([None] * missing)
                        row.append(value)
                    else:
                        row[column - 1] = value
            elif tag == row_tag:
                self.out.append(tuple(row))
            elif tag == inline_tag:
                inline = False
            elif tag == phonetic_tag:
                phonetic = False

        def convert(raw: str) -> Any:
            if kind == "s":
                return strings[int(raw)]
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
            return raw

        parser.StartElementHandler = start
        parser.EndElementHandler = end


def _number(raw: str) -> int | float:
    if "." in raw or "E" in raw or "e" in raw:
        return float(raw)
    return int(raw)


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
                self.out.append("".join(text).replace("x005F_", ""))
                text.clear()
            elif tag == phonetic_tag:
                phonetic = False

        parser.StartElementHandler = start
        parser.EndElementHandler = end


class _Width(_Handler):
    """The last column of the range a sheet declares, which comes first."""

    done = False

    def begin(self, prefix: str) -> None:
        def start(tag: str, attrs: dict[str, str]) -> None:
            if tag == prefix + "dimension":
                self.out.append(attrs.get("ref", ""))
            elif tag == prefix + "sheetData":
                self.done = True

        self.parser.StartElementHandler = start


def _declared_width(stream: Any) -> int | None:
    from openpyxl.utils import range_boundaries  # type: ignore[import-untyped]

    handler = _Width()
    while not handler.done and (chunk := stream.read(8 * 1024)):
        handler.parser.Parse(chunk, False)
    try:
        width = range_boundaries(handler.out[0])[2] if handler.out else None
    except ValueError:
        return None
    return int(width) if width else None
