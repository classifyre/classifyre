"""Tags in a scan, from the notebook to what the API is sent.

The notebooks run in their real child process. One test per row of the guard
table in docs/prd/tags/01-model-and-guard.md (§6): each wrong tag is skipped
with one sentence, and the scan goes on.
"""

from __future__ import annotations

from typing import Any

import pytest

from src.augmentation.session import AugmentationSession
from src.models.generated_single_asset_scan_results import SingleAssetScanResults
from src.pipeline.detector_pipeline import DetectorPipeline
from src.sources.custom import source as custom
from src.sources.custom.source import CustomSource

CHOICES = ["finance", "hr", "sales"]


def tag(
    key: str,
    *,
    value: dict[str, Any] | None = None,
    check: dict[str, Any] | None = None,
    expects: str = "",
    enabled: bool = True,
    **more: Any,
) -> dict[str, Any]:
    """A tag as the API puts it into the recipe of a scan."""
    schema: dict[str, Any] = {"type": "TAG", "label": key.title(), "severity": "medium", **more}
    if value is not None:
        schema["value"] = value
    schema["runtime_check"] = {
        "json_schema": check or {"type": "string", "minLength": 1, "maxLength": 1000},
        "expects": expects or "text",
        "free_text": value is None,
    }
    return {
        "type": "CUSTOM",
        "enabled": enabled,
        "config": {"custom_detector_key": key, "name": key, "pipeline_schema": schema},
    }


TAGS = [
    tag("note"),
    tag(
        "department",
        value={
            "kind": "choice",
            "options": [{"key": key, "label": key.title()} for key in CHOICES],
        },
        check={"enum": [*CHOICES, *(key.title() for key in CHOICES)]},
        expects="one of its choices (finance, hr, sales)",
        report_finding=False,
    ),
    tag(
        "regions",
        value={
            "kind": "choice",
            "multiple": True,
            "options": [{"key": "at", "label": "Austria"}, {"key": "de", "label": "Germany"}],
        },
        check={
            "anyOf": [
                {"enum": ["at", "de", "Austria", "Germany"]},
                {"type": "array", "items": {"enum": ["at", "de", "Austria", "Germany"]}},
            ]
        },
        report_finding=False,
    ),
    tag(
        "keep_for",
        value={"kind": "business", "type": "period"},
        check={"type": "string", "pattern": "^P[0-9]+[YMD]$"},
        expects="a period such as P10Y",
        report_finding=False,
    ),
    tag("reviewed", value={"kind": "label"}, check={"const": True}, report_finding=False),
    tag(
        "customer_data",
        value={"kind": "label"},
        check={"const": True},
        applies_to=["column"],
        report_finding=False,
    ),
    tag(
        "rule",
        value={"kind": "json"},
        check={"type": "object", "required": ["years"]},
        expects="a JSON object",
        report_finding=False,
    ),
    tag("legal_hold", value={"kind": "label"}, check={"const": True}, assignable_by="stewards"),
    tag("retired", enabled=False),
]


def recipe(connector: str, augmentation: str | None = None) -> dict[str, Any]:
    def notebook(code: str) -> dict[str, Any]:
        return {"revision": 1, "cells": [{"id": "nb", "type": "code", "source": code}]}

    return {
        "type": "CUSTOM",
        "required": {"notebook": notebook(connector)},
        "sampling": {"strategy": "ALL", "rows_per_page": 100},
        "detectors": TAGS,
        **(
            {"augmentation": {"enabled": True, "notebook": notebook(augmentation)}}
            if augmentation
            else {}
        ),
    }


def connector(assets: str, more: str = "") -> str:
    return (
        "from classifyre import Asset, Tag, ctx\nimport datetime\n\n"
        "def test_connection():\n    return True\n\n"
        f"def extract():\n    yield from {assets}\n{more}"
    )


async def scan(
    assets: str, *, augmentation: str | None = None, more: str = ""
) -> tuple[list[SingleAssetScanResults], list[str]]:
    """What the scan sends per asset, and the sentences it ends with."""
    source_recipe = recipe(connector(assets, more), augmentation)
    source = CustomSource(source_recipe, source_id="source", runner_id="run")
    try:
        pipeline = DetectorPipeline.from_recipe(source_recipe, source, "run")
        session = AugmentationSession.from_recipe(source_recipe, source)
        if session:
            source.attach_augmentation(session)
            await session.startup()
        results: list[SingleAssetScanResults] = []
        async for batch in source.extract_raw():
            for asset in batch:
                if session:
                    await session.augment(asset)
            results.extend(await pipeline.process(batch))
        if session:
            session.close()
        return results, source.tag_problems.texts()
    finally:
        source.cleanup()


def asserted(asset: SingleAssetScanResults) -> list[tuple[str | None, str, Any]]:
    return [(t.column, t.key, t.value) for t in asset.asserted_tags or []]


async def test_right_tags_arrive_with_their_types() -> None:
    [asset], problems = await scan(
        """[Asset(
            id="orders", name="orders", content="",
            metadata={"columns": ["id", {"name": "email"}]},
            tags={"department": "Finance", "regions": ("at", "Germany"), "keep_for": "P10Y",
                  "reviewed": True, "rule": {"years": 10, "until": None},
                  "note": datetime.date(2027, 1, 2)},
            column_tags={"email": {"customer_data": True}},
        )]"""
    )
    assert problems == []
    assert asserted(asset) == [
        (None, "department", "finance"),
        (None, "regions", ["at", "de"]),
        (None, "keep_for", "P10Y"),
        (None, "reviewed", True),
        (None, "rule", {"years": 10, "until": None}),
        (None, "note", "2027-01-02"),
        ("email", "customer_data", True),
    ]
    assert asset.asserted_tags_complete is True
    # Only the tag from before this setting reports a finding.
    assert [finding.custom_detector_key for finding in asset.findings or []] == ["note"]


GUARD = {
    "a key that does not exist": (
        'tags={"departmnt": "finance"}',
        'Tag "departmnt" does not exist, skipped on 1 asset (orders). Did you mean "department"?',
    ),
    "a tag that is switched off": (
        'tags={"retired": "x"}',
        'Tag "retired" is switched off, skipped on 1 asset (orders).',
    ),
    "a value that is no choice": (
        'tags={"department": "Finanz"}',
        'Tag "department" needs one of its choices (finance, hr, sales), got "Finanz", '
        "skipped on 1 asset (orders).",
    ),
    "a value of the wrong type": (
        'tags={"keep_for": 10}',
        'Tag "keep_for" needs a period such as P10Y, got 10, skipped on 1 asset (orders).',
    ),
    "free text that is too long, never repeated": (
        'tags={"note": "x" * 1001}',
        'Tag "note" needs text, skipped on 1 asset (orders).',
    ),
    "a huge object": (
        'tags={"rule": {"years": "x" * 70_000}}',
        'Tag "rule": the value is over 64 KB, skipped on 1 asset (orders).',
    ),
    "a tag for columns on an asset": (
        'tags={"customer_data": True}',
        'Tag "customer_data" can only be set on columns, skipped on 1 asset (orders).',
    ),
    "a column that does not exist": (
        'column_tags={"e_mail": {"customer_data": True}}',
        'Tag "customer_data" names a column that does not exist ("e_mail"), '
        "skipped on 1 asset (orders).",
    ),
    "a tag for stewards": (
        'tags={"legal_hold": True}',
        'Tag "legal_hold" is set by owners and stewards only, skipped on 1 asset (orders).',
    ),
    "several values for a tag with one": (
        'tags=[("keep_for", "P10Y"), ("keep_for", "P1Y")]',
        'Tag "keep_for" takes one value and got several on 1 asset (orders). The first one counts.',
    ),
    "text instead of a dictionary": (
        'tags="finance"',
        "Tags must be a dictionary of key and value, got text, skipped on 1 asset (orders).",
    ),
}


@pytest.mark.parametrize("case", GUARD, ids=list(GUARD))
async def test_a_wrong_tag_is_skipped_with_one_sentence(case: str) -> None:
    said, sentence = GUARD[case]
    assets, problems = await scan(
        f"""[
            Asset(id="orders", name="orders", content="", metadata={{"columns": ["email"]}}, {said}),
            Asset(id="next", name="next", content="", tags={{"department": "hr"}}),
        ]"""
    )
    assert problems == [sentence]
    first, second = assets
    kept = [(None, "keep_for", "P10Y")] if "several" in case else []
    assert asserted(first) == kept
    # The assets after it are scanned as if nothing had happened.
    assert asserted(second) == [(None, "department", "hr")]
    # A value that was skipped was still not said again: nothing old stays.
    assert first.asserted_tags_complete is True


async def test_saying_no_to_a_label_is_no_mistake() -> None:
    [asset], problems = await scan(
        '[Asset(id="a", name="a", content="", tags={"reviewed": False, "note": "", "regions": None})]'
    )
    assert (asserted(asset), problems) == ([], [])


async def test_values_under_one_key_are_collected() -> None:
    [asset], _ = await scan(
        '[Asset(id="a", name="a", content="", tags=['
        '("regions", "at"), ("regions", "de"), ("note", "one"), ("note", Tag("two", "LOW"))])]'
    )
    assert asserted(asset) == [(None, "regions", ["at", "de"]), (None, "note", "one, two")]
    [finding] = asset.findings or []
    assert (finding.matched_content, finding.severity.value) == ("one, two", "low")


AUGMENT = """
def augment(asset):
    if asset.name == "broken":
        raise ValueError("no idea")
    asset.tag("department", "sales")
    asset.tag("customer_data", True, column="email")
    asset.tag("departmnt", "sales")
"""


async def test_an_augmentation_tags_any_source() -> None:
    assets, problems = await scan(
        """[
            Asset(id="a", name="a", content="", tags={"department": "hr"},
                  metadata={"columns": ["email"]}),
            Asset(id="b", name="broken", content="", tags={"keep_for": "P1Y"}),
        ]""",
        augmentation=AUGMENT,
    )
    fine, broken = assets
    # The connector knows its own asset best.
    assert asserted(fine) == [(None, "department", "hr"), ("email", "customer_data", True)]
    assert fine.asserted_tags_complete is True
    # Where the notebook failed, its silence says nothing.
    assert asserted(broken) == [(None, "keep_for", "P1Y")]
    assert broken.asserted_tags_complete is False
    assert len(problems) == 1


async def test_plain_text_tags_leave_the_checksum_as_it_was() -> None:
    def assets(tags: str) -> str:
        return f'[Asset(id="a", name="a", content="same", tags={tags})]'

    checksums = {}
    for tags in ('{"note": "x"}', '{"note": "True"}', '{"note": True}', '{"note": "y"}'):
        [asset], _ = await scan(assets(tags))
        checksums[tags] = asset.checksum
    assert len(set(checksums.values())) == 4
    # As computed by v1.3.8, before typed tags: no asset is read again for it.
    assert checksums['{"note": "x"}'] == (
        "a3fd412e004aa7e2a85dca56e62d5162edb59decef6a149b95842ad44feb8405"
    )


# ── ctx.tag(): other sources' assets, through the API ───────────────────────

OTHER = "0b0e6d3a-4a57-4d3c-9a55-3f1f5b0b9d01"
TAG_OTHERS = f"""
def augment_sources():
    ctx.tag("{OTHER}", "keep_for", "P10Y")
    ctx.tag("{OTHER}", "customer_data", True, column="email")
    ctx.tag("{OTHER}", "note", 1)
    ctx.tag("{OTHER}", "note", "two")
"""


@pytest.fixture(autouse=True)
def no_uploaded_files(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(custom, "download_source_files", lambda *_, **__: [])


class Answer:
    def __init__(self, status_code: int, body: dict[str, Any]) -> None:
        self.status_code, self._body, self.text = status_code, body, str(body)

    def json(self) -> dict[str, Any]:
        return self._body

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise custom.requests.HTTPError(self.text, response=self)


@pytest.fixture
def calls(monkeypatch: pytest.MonkeyPatch) -> dict[str, list[Any]]:
    """Calls to the API by route, and ``answers`` to give for the tags."""
    seen: dict[str, list[Any]] = {"tags": [], "finish": [], "answers": []}

    def post(url: str, json: Any, **_: Any) -> Answer:
        route = url.rsplit("/", 1)[-1]
        seen[route].append(json)
        if route == "tags" and seen["answers"]:
            return seen["answers"].pop(0)
        return Answer(200, {"written": 3, "retiredTags": 0, "retiredEdges": 0})

    monkeypatch.setattr(custom.requests, "post", post)
    monkeypatch.setattr(custom, "TAG_RETRY_SECONDS", (0, 0, 0))
    return seen


async def test_ctx_tag_sends_values_as_they_are(calls: dict[str, list[Any]]) -> None:
    calls["answers"] = [
        Answer(200, {"written": 2, "problems": [{"reason": "missing_asset", "count": 1}]})
    ]
    _, problems = await scan("[]", more=TAG_OTHERS)
    assert calls["tags"] == [
        {
            "tags": [
                {"assetId": OTHER, "key": "keep_for", "value": "P10Y"},
                {
                    "assetId": OTHER,
                    "key": "customer_data",
                    "column": "email",
                    "value": True,
                    "text": "True",
                },
                {
                    "assetId": OTHER,
                    "key": "note",
                    "value": [1, "two"],
                    "several": True,
                    "text": "1, two",
                },
            ]
        }
    ]
    assert len(calls["finish"]) == 1
    assert problems == ["ctx.tag(): 1 asset does not exist in this workspace, skipped."]


async def test_an_api_that_is_away_for_a_moment_costs_nothing(calls: dict[str, list[Any]]) -> None:
    calls["answers"] = [Answer(503, {}), Answer(502, {})]
    _, problems = await scan("[]", more=TAG_OTHERS)
    assert (len(calls["tags"]), len(calls["finish"]), problems) == (3, 1, [])


async def test_tags_that_cannot_be_saved_take_nothing_back(calls: dict[str, list[Any]]) -> None:
    calls["answers"] = [Answer(503, {})] * 4
    _, problems = await scan("[]", more=TAG_OTHERS)
    assert problems == [
        "ctx.tag(): 3 tags could not be saved. Tags from earlier scans were left as they are."
    ]
    # finish() would remove what this scan did not say again.
    assert calls["finish"] == []
