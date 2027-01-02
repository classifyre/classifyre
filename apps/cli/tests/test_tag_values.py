"""The values a tag may hold mean the same here as in the API.

The cases and the compiled schemas are shared with
``apps/api/src/tags/tag-values.spec.ts``.
"""

from __future__ import annotations

import json
import time
from importlib.util import find_spec
from pathlib import Path
from typing import Any

import pytest

from src.detectors.custom.tag_values import TagCheck, fits_size

_FILE = Path(__file__).parents[3] / "packages/schemas/src/tag_value_cases.json"
_CASES: list[dict[str, Any]] = json.loads(_FILE.read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize("case", _CASES, ids=[case["name"] for case in _CASES])
def test_good_and_bad_values(case: dict[str, Any]) -> None:
    check = TagCheck(case["compiled"], case["expects"])
    assert [value for value in case["good"] if not check.allows(value)] == []
    wrongly_allowed = [value for value in case["bad"] if check.allows(value)]
    if case.get("leftToTheApiWithoutRe2") and find_spec("re2") is None:
        # The API has a time limit for a pattern like this, Python has none.
        assert wrongly_allowed == case["bad"]
    else:
        assert wrongly_allowed == []


@pytest.mark.parametrize("case", _CASES, ids=[case["name"] for case in _CASES])
def test_what_a_notebook_may_write(case: dict[str, Any]) -> None:
    check = TagCheck(case.get("compiledForNotebook", case["compiled"]), case["expects"])
    good = case.get("notebookGood", case["good"])
    assert [value for value in good if not check.allows(value)] == []
    assert [value for value in case.get("notebookBad", []) if check.allows(value)] == []


@pytest.mark.parametrize("pattern", ["(a+)+", "(a|a)*", "((ab)*c*)*", "(.*)*x"])
def test_a_slow_pattern_is_left_to_the_api(pattern: str) -> None:
    started = time.monotonic()
    TagCheck({"type": "string", "pattern": f"^(?:{pattern})$"}, "text").allows("a" * 60 + "!")
    assert time.monotonic() - started < 1


def test_size() -> None:
    assert fits_size({"a": "x" * 1000})
    assert not fits_size({"a": "x" * 70_000})
    assert not fits_size({"a": float("nan")})
    assert not fits_size({"a": object()})
