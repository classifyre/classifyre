"""Small office files, the same bytes on every run where the format allows it."""

from __future__ import annotations

import csv
import io
from collections.abc import Sequence
from typing import Any


def pdf(title: str, paragraphs: Sequence[str]) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

    out, styles = io.BytesIO(), getSampleStyleSheet()
    flow: list[Any] = [Paragraph(title, styles["Title"]), Spacer(1, 10)]
    for text in paragraphs:
        heading = len(text) < 70 and text[:1].isdigit()
        flow += [Paragraph(text, styles["Heading3" if heading else "BodyText"]), Spacer(1, 5)]
    SimpleDocTemplate(out, pagesize=A4, title=title, invariant=1).build(flow)
    return out.getvalue()


def docx(title: str, paragraphs: Sequence[str]) -> bytes:
    from docx import Document

    document = Document()
    document.add_heading(title, 0)
    for text in paragraphs:
        if len(text) < 70 and text[:1].isdigit():
            document.add_heading(text, 2)
        else:
            document.add_paragraph(text)
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()


def xlsx(sheets: dict[str, Sequence[dict[str, Any]]]) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Font

    book = Workbook()
    book.remove(book.active)
    for name, rows in sheets.items():
        sheet = book.create_sheet(name)
        sheet.append(list(rows[0]))
        for cell in sheet[1]:
            cell.font = Font(bold=True)
        for row in rows:
            sheet.append(list(row.values()))
        for column in sheet.columns:
            sheet.column_dimensions[column[0].column_letter].width = min(
                40, 2 + max(len(str(c.value or "")) for c in column))
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def table(rows: Sequence[dict[str, Any]], separator: str = ",") -> bytes:
    out = io.StringIO()
    writer = csv.DictWriter(out, list(rows[0]), delimiter=separator, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue().encode()
