"""Regex and GLiNER findings name the table columns their value is in.

Column classification and masking go by these names (docs/prd/DQ-data-query.md
§5.8): a finding without one can never mask anything, and one that names only
the first of two columns leaves the other in clear.
"""

from __future__ import annotations

from typing import Any

from src.detectors.custom.runners import RegexRunner
from src.detectors.custom.runners._gliner2 import GLiNER2Runner
from src.models.generated_detectors import (
    GLiNER2PipelineSchema,
    PipelineEntityDefinition,
    PipelineValidationConfig,
    RegexPatternDefinition,
    RegexPipelineSchema,
)

PAGE = """object=Account
sampled_rows=2

row_101:
  Name: Harbor Clinic
  Code__c: BCA-7F3K-92QD
  Notes__c: first line
    code BCA-1A2B-33CD again

row_102:
  Name: Mill & Co
  Code__c: BCA-5K5K-11ZZ"""


def _regex(pattern: str = r"BCA-[0-9A-Z]{4}-[0-9A-Z]{4}") -> RegexRunner:
    schema = RegexPipelineSchema(patterns={"code": RegexPatternDefinition(pattern=pattern)})
    return RegexRunner(schema, "cust_code", "Code")


def _cells(findings: list[Any]) -> list[tuple[str, int | None, str | None]]:
    return [
        (
            f.matched_content,
            f.metadata.get("tabular_row_index"),
            f.metadata.get("tabular_column_name"),
        )
        for f in findings
    ]


def test_regex_names_row_and_column_on_a_later_page_and_in_continued_cells() -> None:
    assert _cells(_regex().detect(PAGE, "text/plain")) == [
        ("BCA-7F3K-92QD", 101, "Code__c"),
        ("BCA-1A2B-33CD", 101, "Notes__c"),
        ("BCA-5K5K-11ZZ", 102, "Code__c"),
    ]


def test_leading_whitespace_does_not_shift_the_cell() -> None:
    findings = _regex().detect("\n\n  \n" + PAGE, "text/plain")
    assert _cells(findings)[0] == ("BCA-7F3K-92QD", 101, "Code__c")


def test_plain_text_names_no_column() -> None:
    findings = _regex().detect("  Code__c: BCA-7F3K-92QD", "text/plain")
    assert len(findings) == 1
    assert "tabular_column_name" not in findings[0].metadata


def test_a_match_across_cells_names_no_column() -> None:
    findings = _regex(r"Clinic\n  Code__c").detect(PAGE, "text/plain")
    assert len(findings) == 1
    assert "tabular_column_name" not in findings[0].metadata


def test_a_match_in_a_column_name_is_not_a_value_of_that_column() -> None:
    findings = _regex(r"Code__c").detect(PAGE, "text/plain")
    assert findings
    assert all("tabular_column_name" not in f.metadata for f in findings)


class _Model:
    """Answers with every place a value is, as gliner2's runtime does."""

    def __init__(self, value: str, confidences: list[float]) -> None:
        self.value = value
        self.confidences = confidences

    def extract_entities(self, text: str, types: Any, **_: Any) -> dict[str, Any]:
        spans, at = [], 0
        for confidence in self.confidences:
            start = text.index(self.value, at)
            at = start + len(self.value)
            spans.append({"text": self.value, "confidence": confidence, "start": start, "end": at})
        return {"entities": {"competitor": spans}}


def _gliner(model: _Model) -> GLiNER2Runner:
    schema = GLiNER2PipelineSchema(
        entities={"competitor": PipelineEntityDefinition(description="")},
        validation=PipelineValidationConfig(confidence_threshold=0.5),
    )
    runner = GLiNER2Runner(schema, "cust_comp", "Competitor")
    runner._model = model
    return runner


def test_gliner_names_every_column_a_merged_value_is_in() -> None:
    text = "row_1:\n  NextStep: call about Payvera\n  Description: they like Payvera"
    findings = _gliner(_Model("Payvera", [0.7, 0.9])).detect(text, "text/plain")
    assert len(findings) == 1
    meta = findings[0].metadata
    assert meta["occurrences"] == 2
    # The kept mention is the most confident one; every column is listed.
    assert meta["tabular_column_name"] == "Description"
    assert meta["tabular_column_names"] == ["Description", "NextStep"]


def test_gliner_long_text_path_keeps_the_column() -> None:
    padding = "\n".join(f"  Filler_{i}: {'x' * 60}" for i in range(80))
    text = f"row_1:\n{padding}\n  NextStep: versus Payvera"
    assert len(text) > 3000
    findings = _gliner(_Model("Payvera", [0.9])).detect(text, "text/plain")
    assert findings[0].metadata["tabular_column_name"] == "NextStep"


def test_mention_positions_stay_out_of_the_stored_extraction() -> None:
    text = "row_1:\n  NextStep: Payvera\n  Description: Payvera"
    findings = _gliner(_Model("Payvera", [0.9, 0.9])).detect(text, "text/plain")
    spans = findings[0].extracted_data["entities"]["competitor"]
    assert all("positions" not in span for span in spans)
