"""Apache Ossie's own compliance cases, run on the copy we ship.

The cases, their runner and the compiler come from one commit
(``scripts/update-ossie.sh``). A case that does not pass here stands in
:data:`KNOWN_DIFFERENCES` with its reason; nothing is skipped silently.
"""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

import pytest

pytest.importorskip("duckdb")
pytest.importorskip("sqlglot")
pytest.importorskip("yaml")

from src.query.semantic import _ossie

from .ossie_compliance import runner

SUITE = Path(__file__).parent / "ossie_compliance"
CASES = sorted((SUITE / "wide_table").glob("*.ost"))

#: Case name → why its output differs from upstream's.
KNOWN_DIFFERENCES: dict[str, str] = {}


def test_the_suite_is_here() -> None:
    assert len(CASES) > 60
    assert set(KNOWN_DIFFERENCES) <= {case.stem for case in CASES}


@pytest.mark.parametrize("case", CASES, ids=lambda case: case.stem)
def test_case(case: Path) -> None:
    result = runner.run(
        case.read_text(encoding="utf-8"), str(case), root=SUITE, script_dir=case.parent
    )
    if case.stem in KNOWN_DIFFERENCES:
        assert not result.passed, "passes now: take it off the list of known differences"
        return
    assert not result.fatal_errors
    assert result.output == result.input


def test_nobody_edited_the_copies() -> None:
    folder = Path(_ossie.__file__).parent
    listed = re.findall(
        r"^  ([0-9a-f]{64})  (\S+)$", (folder / "UPSTREAM").read_text(encoding="utf-8"), re.M
    )
    assert {name for _, name in listed} >= {"lowering.py", "expander.py", "models.py"}
    for digest, name in listed:
        assert hashlib.sha256((folder / name).read_bytes()).hexdigest() == digest, name
