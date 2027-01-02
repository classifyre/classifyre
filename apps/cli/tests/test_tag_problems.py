"""The words for tag problems, the same as in the API (``tag-problems.spec.ts``)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from src.tags.problems import (
    KEPT,
    TagProblems,
    problem_text,
    shown_value,
    suggestion,
)

CASES: dict[str, Any] = json.loads(
    (Path(__file__).parents[3] / "packages/schemas/src/tag_problem_cases.json").read_text()
)


@pytest.mark.parametrize("case", CASES["texts"], ids=lambda case: case["text"][:60])
def test_wording(case: dict[str, Any]) -> None:
    assert problem_text(case["problem"]) == case["text"]


@pytest.mark.parametrize("case", CASES["hints"], ids=lambda case: case["key"])
def test_suggested_key(case: dict[str, Any]) -> None:
    assert suggestion(case["key"], case["keys"]) == case["hint"]


def test_ten_thousand_wrong_values_are_one_line() -> None:
    problems = TagProblems()
    for index in range(10_000):
        problems.add("value", "department", name=f"t{index}", needs="text", got=[f'"{index}"'])
    [problem] = problems.items()
    assert problem["count"] == 10_000
    assert problem["names"] == ["t0", "t1", "t2"]
    assert problem["got"] == ['"0"', '"1"', '"2"']


def test_a_key_per_asset_does_not_fill_the_run() -> None:
    problems = TagProblems()
    for index in range(1_000):
        problems.add("unknown", f"key_{index}", name="orders")
    assert len(problems.items()) == KEPT + 1
    assert problems.texts()[-1] == "And 950 more problems with tags."


def test_long_and_nested_values_are_not_printed() -> None:
    assert shown_value("x" * 100) == f'"{"x" * 39}…"'
    assert shown_value({"secret": "x"}) == "an object"
    assert shown_value(["a"]) == "a list"
    assert shown_value(True) == "True"


def test_the_run_gets_what_only_the_scan_noticed() -> None:
    """The sink sends its own list at the end, also if the API had nothing to add."""
    from types import SimpleNamespace

    from src.main import _report_tag_problems

    source = SimpleNamespace(tag_problems=TagProblems())
    source.tag_problems.add("unknown", "departmnt", name="orders")
    sink = SimpleNamespace(tag_problems=TagProblems())
    _report_tag_problems(source, sink, None)
    assert [problem["tag"] for problem in sink.tag_problems.items()] == ["departmnt"]
