"""Which table cell each line of a tabular sample belongs to.

Tabular sources hand detectors their sampled rows as text
(``sources/tabular_utils.format_tabular_sample_content``)::

    row_1:
      email: ana@example.com
      notes: first line
        continued line

A detector that reads line by line can tag a finding with the row and the
column it came from (``tabular_row_index``, ``tabular_column_name``), which is
what column classification and masking go by (docs/prd/DQ-data-query.md §5.8).
"""

from __future__ import annotations

import re
from bisect import bisect_right
from dataclasses import dataclass

_ROW_RE = re.compile(r"^row_(\d+):$")
# Two spaces then a name that does not start with a space: a deeper line
# (``    password: x``) is a continuation of the cell above, not a column. The
# name ends at the first colon followed by a space or nothing, so a column
# called ``aws:token`` keeps its whole name.
_CELL_RE = re.compile(r"^  ([^\s:].*?):(?: (.*))?$")
_CONTINUATION_RE = re.compile(r"^    ")


@dataclass(frozen=True)
class LineCell:
    row_index: int
    column_name: str


def is_plain_column(name: str) -> bool:
    """Whether a line ``  <name>: value`` is read back as that column's cell."""
    if name.splitlines() != [name]:
        return False
    match = _CELL_RE.match(f"  {name}: x")
    return match is not None and match.group(1) == name.strip() == name


def cells_of_lines(lines: list[str]) -> list[LineCell | None]:
    """For each line, the cell it is part of; None outside any cell.

    Text that is not a tabular sample (no ``row_<n>:`` line) has no cells.
    A page of a sweep starts at its own row (``row_2:``, ``row_41:``), so
    any row header counts, not only the first.
    """
    out: list[LineCell | None] = [None] * len(lines)
    if not any(_ROW_RE.match(line) for line in lines):
        return out
    row: int | None = None
    column: str | None = None
    for index, line in enumerate(lines):
        row_match = _ROW_RE.match(line)
        if row_match:
            row, column = int(row_match.group(1)), None
            continue
        if row is None:
            continue
        cell_match = _CELL_RE.match(line)
        if cell_match:
            column = cell_match.group(1).strip()
        elif not line:
            column = None
            continue
        elif not _CONTINUATION_RE.match(line) and column is None:
            continue
        if column is not None:
            out[index] = LineCell(row, column)
    return out


class CellIndex:
    """Which table cell a span of a tabular sample's text is in, by offsets."""

    def __init__(self, text: str) -> None:
        # Split on newlines only, as the sample is joined: splitlines() would
        # also split on characters a cell may hold, and shift every offset.
        lines = text.split("\n")
        self._cells = cells_of_lines(lines)
        self._starts: list[int] = []
        self._value_starts: list[int] = []
        at = 0
        for line, cell in zip(lines, self._cells, strict=True):
            self._starts.append(at)
            match = _CELL_RE.match(line) if cell is not None else None
            # Past "  name:", so a match on a column's name is not its value.
            self._value_starts.append(at + (match.end(1) + 1 if match else 0))
            at += len(line) + 1

    def cell_at(self, start: int, end: int) -> LineCell | None:
        """The one cell holding all of ``text[start:end]``, else None."""
        if start < 0 or end <= start:
            return None
        first = bisect_right(self._starts, start) - 1
        last = bisect_right(self._starts, end - 1) - 1
        cell = self._cells[first]
        if cell is None or start < self._value_starts[first]:
            return None
        if any(other != cell for other in self._cells[first : last + 1]):
            return None
        return cell
