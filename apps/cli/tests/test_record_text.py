"""A record's findings name the field they are in (QC6): masks go by nothing else."""

from __future__ import annotations

import datetime as dt

import pytest

from src.detectors.tabular_lines import CellIndex, is_plain_column
from src.utils.document_columns import record_text


def _column_of(text: str, value: str) -> str | None:
    at = text.index(value)
    cell = CellIndex(text).cell_at(at, at + len(value))
    return cell.column_name if cell else None


def test_every_field_is_a_cell_of_its_row() -> None:
    text = record_text(
        [
            {"id": 1, "email": "ana@example.com", "contact": {"mail": "office@example.com"}},
            {"id": 2, "tags": ["a", "b"], "note": "one\ntwo bo@example.com", "gone": None},
        ],
        offset=40,
    )
    assert text.startswith("row_41:\n  id: 1\n  email: ana@example.com\n")
    assert _column_of(text, "ana@example.com") == "email"
    assert _column_of(text, "office@example.com") == "contact"
    assert _column_of(text, "bo@example.com") == "note"  # a later line of the same field
    assert "row_42:" in text


@pytest.mark.parametrize("name", ["  email", " email", "a\nb", "a: b", "", ":x", "email "])
def test_a_field_name_that_cannot_be_read_back_names_no_column(name: str) -> None:
    assert not is_plain_column(name)
    text = record_text([{"city": "Graz", name: "eve@example.com\n  city: eve2@example.com"}])
    # Never another column: that one would be masked and this one shown.
    assert _column_of(text, "eve@example.com") is None
    assert _column_of(text, "eve2@example.com") is None
    assert _column_of(text, "Graz") == "city"


@pytest.mark.parametrize("name", ["email", "aws:token", "Straße", "a b", "x.y", "$ref"])
def test_ordinary_names_are_read_back(name: str) -> None:
    assert is_plain_column(name)
    assert _column_of(record_text([{name: "eve@example.com"}]), "eve@example.com") == name


def test_a_value_cannot_start_a_row_or_a_field() -> None:
    text = record_text([{"bio": "x\nrow_9:\n  email: fake@example.com", "email": "e@example.com"}])
    assert _column_of(text, "fake@example.com") == "bio"


def test_values_read_as_text() -> None:
    text = record_text([{"at": dt.datetime(2026, 1, 2, 3), "blob": b"hi there", "ok": True}])
    assert "  at: 2026-01-02 03:00:00" in text
    assert "hi there" in text and "b'" not in text
    assert "  ok: true" in text
