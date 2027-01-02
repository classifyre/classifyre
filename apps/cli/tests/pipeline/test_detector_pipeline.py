from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import UTC, datetime
from typing import Any

import pytest

from src.detectors.base import BaseDetector
from src.models.generated_detectors import DetectorConfig, Severity
from src.models.generated_single_asset_scan_results import (
    AssetType,
    DetectionResult,
    DetectorType,
    Location,
    SingleAssetScanResults,
)
from src.pipeline.detector_pipeline import DetectorPipeline
from src.sources.base import BaseSource
from src.tags import SaidTag


class DummySource(BaseSource):
    def __init__(self, recipe: dict[str, Any], content: str) -> None:
        super().__init__(recipe)
        self._content = content

    def test_connection(self) -> dict[str, Any]:
        return {"status": "SUCCESS"}

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        yield []

    def generate_hash_id(self, asset_id: str) -> str:
        return asset_id

    def abort(self) -> None:
        self._aborted = True

    async def fetch_content(self, asset_id: str) -> tuple[str, str] | None:
        return ("<p>raw</p>", self._content)


class NoFetchSource(DummySource):
    async def fetch_content(self, asset_id: str) -> tuple[str, str] | None:
        raise AssertionError(f"fetch_content must not be called for asset {asset_id}")


class PagedSource(NoFetchSource):
    def __init__(self, recipe: dict[str, Any], pages: list[str]) -> None:
        super().__init__(recipe, content="")
        self.pages = pages

    async def fetch_content_pages(self, asset_id: str):
        for index, page in enumerate(self.pages, start=1):
            yield (f"<p>raw-{index}</p>", page)


class HashResolvingSource(DummySource):
    def __init__(
        self,
        recipe: dict[str, Any],
        content: str,
        mapping: dict[str, str],
    ) -> None:
        super().__init__(recipe, content)
        self.mapping = mapping

    def resolve_link_for_detection(self, link: str) -> str | None:
        return self.mapping.get(link)


class RecordingDetector(BaseDetector):
    detector_type = "secrets"
    detector_name = "recording"

    def __init__(self, supported: list[str], config: DetectorConfig | None = None) -> None:
        super().__init__(config)
        self.supported = supported
        self.seen: list[str | bytes] = []
        self.seen_content_types: list[str] = []

    async def detect(
        self, content: str | bytes, content_type: str = "text/plain"
    ) -> list[DetectionResult]:
        self.seen.append(content)
        self.seen_content_types.append(content_type)
        matched = content if isinstance(content, str) else content.decode("utf-8", errors="replace")
        return [
            DetectionResult(
                detector_type=DetectorType.SECRETS,
                finding_type="recording",
                category="SECRETS",
                severity=Severity.info,
                confidence=0.99,
                matched_content=matched,
                location=Location(start=0, end=len(content)).model_dump(exclude_none=True),
            )
        ]

    def get_supported_content_types(self) -> list[str]:
        return self.supported


class LinkRecordingDetector(BaseDetector):
    detector_type = "broken_links"
    detector_name = "link_recording"

    def __init__(self, config: DetectorConfig | None = None) -> None:
        super().__init__(config)
        self.seen: list[tuple[str, str]] = []

    async def detect(
        self, content: str | bytes, content_type: str = "application/x.asset-links"
    ) -> list[DetectionResult]:
        self.seen.append((content_type, content))
        return []

    def get_supported_content_types(self) -> list[str]:
        return ["application/x.asset-links"]


class NamedDetectorConfig(DetectorConfig):
    name: str | None = None


def make_asset(asset_id: str = "1") -> SingleAssetScanResults:
    now = datetime.now(UTC)
    return SingleAssetScanResults(
        hash=asset_id,
        checksum="checksum",
        name=f"asset-{asset_id}",
        external_url=f"urn:test/{asset_id}",
        links=[],
        asset_type=AssetType.TXT,
        created_at=now,
        updated_at=now,
    )


def make_url_asset(
    asset_id: str = "url-1",
    *,
    links: list[str] | None = None,
) -> SingleAssetScanResults:
    now = datetime.now(UTC)
    return SingleAssetScanResults(
        hash=asset_id,
        checksum="checksum",
        name=f"asset-{asset_id}",
        external_url=f"urn:test/{asset_id}",
        links=links or [],
        asset_type=AssetType.URL,
        created_at=now,
        updated_at=now,
    )


def make_table_asset(
    asset_id: str = "table-1",
    *,
    links: list[str] | None = None,
) -> SingleAssetScanResults:
    now = datetime.now(UTC)
    return SingleAssetScanResults(
        hash=asset_id,
        checksum="checksum",
        name=f"asset-{asset_id}",
        external_url=f"urn:test/{asset_id}",
        links=links or [],
        asset_type=AssetType.TABLE,
        created_at=now,
        updated_at=now,
    )


@pytest.mark.asyncio
async def test_pipeline_runs_text_detectors_only() -> None:
    source = DummySource({"type": "DUMMY"}, content="hello world")
    text_detector = RecordingDetector(["text/plain"])
    image_detector = RecordingDetector(["image/png"])

    pipeline = DetectorPipeline(
        detectors=[text_detector, image_detector],
        source=source,
        runner_id="runner-1",
    )

    results = await pipeline.process([make_asset()])
    assert len(results) == 1

    # Only text detector should run
    assert text_detector.seen == ["hello world"]
    assert image_detector.seen == []
    assert text_detector.seen_content_types == ["text/plain"]


@pytest.mark.asyncio
async def test_pipeline_logs_configured_detector_name(caplog: pytest.LogCaptureFixture) -> None:
    source = DummySource({"type": "DUMMY"}, content="hello world")
    detector = RecordingDetector(
        ["text/plain"], config=NamedDetectorConfig(name="Invoice Classifier")
    )

    pipeline = DetectorPipeline(
        detectors=[detector],
        source=source,
        runner_id="runner-log-name",
    )

    with caplog.at_level("INFO", logger="src.pipeline.detector_pipeline"):
        await pipeline.process([make_asset("log-name")])

    assert "Scanning asset-log-name [Invoice Classifier]" in caplog.text


@pytest.mark.asyncio
async def test_pipeline_passes_full_content_and_sets_scan_stats() -> None:
    content = "x" * 25
    source = DummySource({"type": "DUMMY"}, content=content)
    detector = RecordingDetector(["text/plain"])

    pipeline = DetectorPipeline(
        detectors=[detector],
        source=source,
        runner_id="runner-2",
    )

    [asset] = await pipeline.process([make_asset("2")])
    assert asset.findings is not None
    assert len(asset.findings) == 1

    # Full content should be passed to detectors
    assert asset.findings[0].matched_content == content

    # Scan stats should reflect original content size and detectors run
    assert asset.scan_stats is not None
    assert asset.scan_stats.content_size_bytes == len(content)
    assert asset.scan_stats.findings_count == 1
    assert DetectorType.SECRETS in asset.scan_stats.detectors_run


@pytest.mark.asyncio
async def test_pipeline_allows_text_plain_detectors_for_url_assets() -> None:
    source = DummySource({"type": "DUMMY"}, content="hello from html")
    detector = RecordingDetector(["text/plain"])

    pipeline = DetectorPipeline(
        detectors=[detector],
        source=source,
        runner_id="runner-3",
    )

    [asset] = await pipeline.process([make_url_asset()])
    assert asset.findings is not None
    assert len(asset.findings) == 1
    assert detector.seen == ["hello from html"]
    assert detector.seen_content_types == ["text/html"]


@pytest.mark.asyncio
async def test_pipeline_allows_text_plain_detectors_for_table_assets() -> None:
    source = DummySource({"type": "DUMMY"}, content="table payload")
    detector = RecordingDetector(["text/plain"])

    pipeline = DetectorPipeline(
        detectors=[detector],
        source=source,
        runner_id="runner-3a",
    )

    [asset] = await pipeline.process([make_table_asset()])
    assert asset.findings is not None
    assert len(asset.findings) == 1
    assert detector.seen == ["table payload"]
    assert detector.seen_content_types == ["text/plain"]


@pytest.mark.asyncio
async def test_pipeline_runs_broken_links_detector_on_asset_links() -> None:
    # Intrinsic embeddings fetch text even for a link-only detector recipe.
    source = DummySource({"type": "DUMMY"}, content="")
    link_detector = LinkRecordingDetector()
    pipeline = DetectorPipeline(
        detectors=[link_detector],
        source=source,
        runner_id="runner-link-only",
    )

    [asset] = await pipeline.process(
        [
            make_url_asset(
                links=[
                    "https://example.com/a",
                    "https://example.com/b",
                    "https://example.com/a",
                ]
            )
        ]
    )

    assert link_detector.seen == [
        ("application/x.asset-links", "https://example.com/a\nhttps://example.com/b")
    ]
    assert asset.scan_stats is not None
    assert asset.scan_stats.content_size_bytes == 0
    assert DetectorType.BROKEN_LINKS in asset.scan_stats.detectors_run


@pytest.mark.asyncio
async def test_pipeline_runs_text_and_link_detectors_together() -> None:
    source = DummySource({"type": "DUMMY"}, content="hello from html")
    text_detector = RecordingDetector(["text/plain"])
    link_detector = LinkRecordingDetector()
    pipeline = DetectorPipeline(
        detectors=[text_detector, link_detector],
        source=source,
        runner_id="runner-mixed",
    )

    [asset] = await pipeline.process(
        [make_url_asset(links=["https://example.com/ok", "https://example.com/broken"])]
    )

    assert text_detector.seen == ["hello from html"]
    assert text_detector.seen_content_types == ["text/html"]
    assert link_detector.seen == [
        (
            "application/x.asset-links",
            "https://example.com/ok\nhttps://example.com/broken",
        )
    ]
    assert asset.scan_stats is not None
    assert DetectorType.SECRETS in asset.scan_stats.detectors_run
    assert DetectorType.BROKEN_LINKS in asset.scan_stats.detectors_run


@pytest.mark.asyncio
async def test_pipeline_processes_text_content_page_by_page_and_links_once() -> None:
    source = PagedSource({"type": "DUMMY"}, pages=["page one", "page two"])
    text_detector = RecordingDetector(["text/plain"])
    link_detector = LinkRecordingDetector()
    pipeline = DetectorPipeline(
        detectors=[text_detector, link_detector],
        source=source,
        runner_id="runner-paged",
    )

    [asset] = await pipeline.process(
        [make_table_asset(links=["https://example.com/a", "https://example.com/b"])]
    )

    assert text_detector.seen == ["page one", "page two"]
    assert text_detector.seen_content_types == ["text/plain", "text/plain"]
    assert link_detector.seen == [
        (
            "application/x.asset-links",
            "https://example.com/a\nhttps://example.com/b",
        )
    ]
    assert asset.findings is not None
    assert len(asset.findings) == 2
    assert asset.scan_stats is not None
    assert asset.scan_stats.content_size_bytes == len("page one") + len("page two")
    assert DetectorType.SECRETS in asset.scan_stats.detectors_run
    assert DetectorType.BROKEN_LINKS in asset.scan_stats.detectors_run


@pytest.mark.asyncio
async def test_pipeline_fails_scan_when_content_fetch_raises() -> None:
    """A connection error during content fetch must propagate and fail the scan."""

    class FailingSource(NoFetchSource):
        async def fetch_content_pages(self, asset_id: str):
            raise ConnectionError("Can't connect to MySQL server (timed out)")
            yield  # make it an async generator

    source = FailingSource({"type": "DUMMY"}, content="")
    detector = RecordingDetector(["text/plain"])
    pipeline = DetectorPipeline(detectors=[detector], source=source, runner_id="runner-fail")

    with pytest.raises(ConnectionError, match="timed out"):
        await pipeline.process([make_asset()])

    assert detector.seen == []


@pytest.mark.asyncio
async def test_pipeline_resolves_hashed_links_before_link_detection() -> None:
    source = HashResolvingSource(
        {"type": "DUMMY"},
        content="",
        mapping={
            "hash-a": "https://example.com/a",
            "hash-b": "https://example.com/b",
        },
    )
    link_detector = LinkRecordingDetector()
    pipeline = DetectorPipeline(
        detectors=[link_detector],
        source=source,
        runner_id="runner-hash-links",
    )

    await pipeline.process([make_url_asset(links=["hash-a", "hash-b", "hash-a"])])

    assert link_detector.seen == [
        (
            "application/x.asset-links",
            "https://example.com/a\nhttps://example.com/b",
        )
    ]


class BinarySource(DummySource):
    """Source that provides raw bytes via fetch_content_bytes."""

    def __init__(
        self, recipe: dict[str, Any], content: str, binary_data: bytes, binary_mime: str
    ) -> None:
        super().__init__(recipe, content)
        self._binary_data = binary_data
        self._binary_mime = binary_mime

    async def fetch_content_bytes(self, asset_id: str) -> tuple[bytes, str] | None:
        return self._binary_data, self._binary_mime

    def iter_asset_pages(
        self,
        file_bytes: bytes,
        mime_type: str,
        batch_size: int = 100,
        include_column_names: bool = True,
        *,
        file_name: str = "",
        asset_id: str | None = None,
    ):
        _ = (file_bytes, mime_type, batch_size, include_column_names, file_name, asset_id)
        yield from ()


class OcrBinarySource(BinarySource):
    def __init__(
        self,
        recipe: dict[str, Any],
        content: str,
        binary_data: bytes,
        binary_mime: str,
        ocr_pages: list[str],
    ) -> None:
        super().__init__(recipe, content, binary_data, binary_mime)
        self._ocr_pages = ocr_pages

    def iter_asset_pages(
        self,
        file_bytes: bytes,
        mime_type: str,
        batch_size: int = 100,
        include_column_names: bool = True,
        *,
        file_name: str = "",
        asset_id: str | None = None,
    ):
        _ = (file_bytes, mime_type, batch_size, include_column_names, file_name, asset_id)
        yield from self._ocr_pages


def make_image_asset(asset_id: str = "img-1") -> SingleAssetScanResults:
    now = datetime.now(UTC)
    return SingleAssetScanResults(
        hash=asset_id,
        checksum="checksum",
        name=f"asset-{asset_id}",
        external_url=f"urn:test/{asset_id}",
        links=[],
        asset_type=AssetType.IMAGE,
        created_at=now,
        updated_at=now,
    )


@pytest.mark.asyncio
async def test_pipeline_routes_binary_content_to_image_detectors() -> None:
    image_bytes = b"\x89PNG\r\n\x1a\nfake-image-data"
    source = BinarySource(
        {"type": "DUMMY"}, content="", binary_data=image_bytes, binary_mime="image/png"
    )
    text_detector = RecordingDetector(["text/plain"])
    image_detector = RecordingDetector(["image/png", "image/jpeg"])

    pipeline = DetectorPipeline(
        detectors=[text_detector, image_detector],
        source=source,
        runner_id="runner-binary",
    )

    [asset] = await pipeline.process([make_image_asset()])

    # Text detector should NOT receive the image content
    assert text_detector.seen == []
    # Image detector should receive the raw bytes
    assert len(image_detector.seen) == 1
    assert image_detector.seen[0] == image_bytes
    assert image_detector.seen_content_types == ["image/png"]
    assert asset.findings is not None
    assert len(asset.findings) == 1


@pytest.mark.asyncio
async def test_pipeline_routes_ocr_text_to_text_detectors_for_image_assets() -> None:
    image_bytes = b"\x89PNG\r\n\x1a\nfake-image-data"
    source = OcrBinarySource(
        {"type": "DUMMY"},
        content="",
        binary_data=image_bytes,
        binary_mime="image/png",
        ocr_pages=["detected words"],
    )
    text_detector = RecordingDetector(["text/plain"])
    image_detector = RecordingDetector(["image/png"])

    pipeline = DetectorPipeline(
        detectors=[text_detector, image_detector],
        source=source,
        runner_id="runner-ocr-image",
    )

    [_asset] = await pipeline.process([make_image_asset("ocr-image")])

    assert text_detector.seen == ["detected words"]
    assert text_detector.seen_content_types == ["text/plain"]
    assert image_detector.seen == [image_bytes]
    assert image_detector.seen_content_types == ["image/png"]


@pytest.mark.asyncio
async def test_pipeline_runs_mixed_detector_on_ocr_text_and_binary_payloads() -> None:
    image_bytes = b"\x89PNG\r\n\x1a\nfake-image-data"
    source = OcrBinarySource(
        {"type": "DUMMY"},
        content="",
        binary_data=image_bytes,
        binary_mime="image/png",
        ocr_pages=["detected words"],
    )
    mixed_detector = RecordingDetector(["text/plain", "image/png"])

    pipeline = DetectorPipeline(
        detectors=[mixed_detector],
        source=source,
        runner_id="runner-ocr-mixed",
    )

    [_asset] = await pipeline.process([make_image_asset("ocr-mixed")])

    assert mixed_detector.seen == ["detected words", image_bytes]
    assert mixed_detector.seen_content_types == ["text/plain", "image/png"]


@pytest.mark.asyncio
async def test_pipeline_runs_mixed_detector_once_on_binary_typed_text_assets() -> None:
    # A detector supporting both text and binary types (e.g. a vision LLM
    # detector) must not run twice on BINARY-typed assets whose text is the
    # primary evidence — the raw-bytes pass would duplicate the text pass.
    file_bytes = b"plain text stored without an extension"
    source = OcrBinarySource(
        {"type": "DUMMY"},
        content="",
        binary_data=file_bytes,
        binary_mime="application/octet-stream",
        ocr_pages=["extracted text"],
    )
    mixed_detector = RecordingDetector(["text/plain", "image/png"])

    pipeline = DetectorPipeline(
        detectors=[mixed_detector],
        source=source,
        runner_id="runner-binary-mixed",
    )

    now = datetime.now(UTC)
    binary_asset = SingleAssetScanResults(
        hash="bin-1",
        checksum="checksum",
        name="asset-bin-1",
        external_url="urn:test/bin-1",
        links=[],
        asset_type=AssetType.BINARY,
        created_at=now,
        updated_at=now,
    )
    [_asset] = await pipeline.process([binary_asset])

    assert mixed_detector.seen == ["extracted text"]
    assert mixed_detector.seen_content_types == ["text/plain"]


@pytest.mark.asyncio
async def test_pipeline_resolves_effective_binary_mime_from_bytes_and_filename() -> None:
    image_bytes = b"\xff\xd8\xffjpeg-data"
    source = BinarySource(
        {"type": "DUMMY"},
        content="",
        binary_data=image_bytes,
        binary_mime="application/octet-stream",
    )
    image_detector = RecordingDetector(["image/jpeg"])

    pipeline = DetectorPipeline(
        detectors=[image_detector],
        source=source,
        runner_id="runner-binary-mime-fallback",
    )

    [asset] = await pipeline.process([make_image_asset("photo.jpg")])

    assert image_detector.seen == [image_bytes]
    assert image_detector.seen_content_types == ["image/jpeg"]
    assert asset.findings is not None
    assert len(asset.findings) == 1


@pytest.mark.asyncio
async def test_pipeline_skips_binary_detectors_when_no_bytes_available() -> None:
    source = DummySource({"type": "DUMMY"}, content="text content")
    image_detector = RecordingDetector(["image/png"])

    pipeline = DetectorPipeline(
        detectors=[image_detector],
        source=source,
        runner_id="runner-no-binary",
    )

    [_asset] = await pipeline.process([make_image_asset()])

    # No bytes from source → image detector should not be called
    assert image_detector.seen == []


@pytest.mark.asyncio
async def test_pipeline_runs_text_and_binary_detectors_together() -> None:
    image_bytes = b"\xff\xd8\xffjpeg-data"
    source = BinarySource(
        {"type": "DUMMY"}, content="some text", binary_data=image_bytes, binary_mime="image/jpeg"
    )
    text_detector = RecordingDetector(["text/plain"])
    image_detector = RecordingDetector(["image/jpeg"])

    pipeline = DetectorPipeline(
        detectors=[text_detector, image_detector],
        source=source,
        runner_id="runner-mixed-binary",
    )

    # TXT asset → text detector gets text, image detector gets binary
    [_asset] = await pipeline.process([make_asset()])
    assert text_detector.seen == ["some text"]
    assert image_detector.seen == [image_bytes]


@pytest.mark.asyncio
async def test_pipeline_no_truncation_warning_in_scan_stats() -> None:
    content = "x" * 50
    source = DummySource({"type": "DUMMY"}, content=content)
    detector = RecordingDetector(["text/plain"])

    pipeline = DetectorPipeline(
        detectors=[detector],
        source=source,
        runner_id="runner-trunc",
    )

    [asset] = await pipeline.process([make_asset("trunc")])
    assert asset.scan_stats is not None
    assert not any("truncated" in w.lower() for w in (asset.scan_stats.warnings or []))


class FailingDetector(BaseDetector):
    detector_type = "secrets"
    detector_name = "failing"

    async def detect(
        self, content: str | bytes, content_type: str = "text/plain"
    ) -> list[DetectionResult]:
        raise RuntimeError("detector crashed")

    def get_supported_content_types(self) -> list[str]:
        return ["text/plain"]


@pytest.mark.asyncio
async def test_pipeline_detector_error_in_scan_stats() -> None:
    source = DummySource({"type": "DUMMY"}, content="test content")
    failing = FailingDetector()

    pipeline = DetectorPipeline(
        detectors=[failing],
        source=source,
        runner_id="runner-err",
    )

    [asset] = await pipeline.process([make_asset("err")])
    assert asset.scan_stats is not None
    assert asset.scan_stats.errors is not None
    assert any("detector crashed" in e for e in asset.scan_stats.errors)
    assert asset.findings == []


# ── Tags: findings a connector asserted rather than a detector found ─────────


class TaggingSource(DummySource):
    """A source that carries tags, the way a CUSTOM connector notebook does."""

    def __init__(self, recipe: dict[str, Any], tags: dict[str, dict[str, str]]) -> None:
        super().__init__(recipe, content="")
        self._tags = tags

    def said_tags(self, asset_hash: str) -> list[SaidTag]:
        return [SaidTag(key, value) for key, value in self._tags.get(asset_hash, {}).items()]


def make_tag_detector(key: str, name: str, label: str, severity: str = "high"):
    from src.detectors.custom.detector import CustomDetector
    from src.models.generated_detectors import CustomDetectorConfig, TagPipelineSchema

    return CustomDetector(
        CustomDetectorConfig(
            custom_detector_key=key,
            name=name,
            pipeline_schema=TagPipelineSchema(label=label, severity=severity),
        )
    )


@pytest.mark.asyncio
async def test_tags_become_findings() -> None:
    source = TaggingSource({"type": "DUMMY"}, {"1": {"cardholder_data": "pan"}})
    detector = make_tag_detector("cardholder_data", "Cardholder Data", "Cardholder data")

    pipeline = DetectorPipeline(detectors=[detector], source=source, runner_id="runner-tag")
    results = await pipeline.process([make_asset()])

    findings = results[0].findings or []
    assert len(findings) == 1
    assert findings[0].finding_type == "tag:Cardholder data"
    assert findings[0].matched_content == "pan"
    assert findings[0].severity == Severity.high
    assert findings[0].custom_detector_key == "cardholder_data"
    assert DetectorType.CUSTOM in (results[0].scan_stats.detectors_run or [])


@pytest.mark.asyncio
async def test_tag_detector_never_runs_on_content() -> None:
    source = TaggingSource({"type": "DUMMY"}, {})
    detector = make_tag_detector("legal_hold", "Legal Hold", "Legal hold")

    pipeline = DetectorPipeline(detectors=[detector], source=source, runner_id="runner-tag")
    results = await pipeline.process([make_asset()])

    assert not (results[0].findings or [])


@pytest.mark.asyncio
async def test_unknown_tag_key_warns_and_is_skipped() -> None:
    # A typo in a notebook must be visible: silence looks like the feature not
    # working, and there is nothing else to tell the author the key was wrong.
    source = TaggingSource({"type": "DUMMY"}, {"1": {"cardholderdata": "pan"}})
    detector = make_tag_detector("cardholder_data", "Cardholder Data", "Cardholder data")

    pipeline = DetectorPipeline(detectors=[detector], source=source, runner_id="runner-tag")
    results = await pipeline.process([make_asset()])

    assert not (results[0].findings or [])
    warnings = results[0].scan_stats.warnings or []
    assert any("cardholderdata" in warning for warning in warnings)
    assert any("cardholder_data" in warning for warning in warnings)


@pytest.mark.asyncio
async def test_sources_without_tags_are_unaffected() -> None:
    source = DummySource({"type": "DUMMY"}, content="hello world")
    detector = RecordingDetector(["text/plain"])

    pipeline = DetectorPipeline(detectors=[detector], source=source, runner_id="runner-1")
    results = await pipeline.process([make_asset()])

    assert len(results[0].findings or []) == 1
    assert detector.seen == ["hello world"]


class CompleteTaggingSource(TaggingSource):
    """A CUSTOM-connector-like source whose tag set is the whole truth per asset."""

    def asserts_complete_tags(self, asset_hash: str) -> bool:
        return True


def _outcome_keys(asset) -> set[str | None]:
    outcomes = asset.scan_stats.detector_outcomes or []
    return {
        o.custom_detector_key
        for o in outcomes
        if o.status == "OK" or getattr(o.status, "value", None) == "OK"
    }


@pytest.mark.asyncio
async def test_a_withdrawn_tag_reports_an_ok_outcome_so_its_finding_can_resolve() -> None:
    # GENESIS field report P4: run 1 tagged the asset, run 2 no longer does.
    # Without an OK outcome for the tag detector the API keeps the old finding
    # open forever; with it, resolution retires it.
    hidden = make_tag_detector("hidden_total", "Hidden total", "Hidden total")
    missing = make_tag_detector("no_total_row", "No total row", "No total row")

    first = CompleteTaggingSource({"type": "DUMMY"}, {"1": {"hidden_total": "ZUGINS"}})
    [run1] = await DetectorPipeline(
        detectors=[hidden, missing], source=first, runner_id="run-1"
    ).process([make_asset()])
    assert [f.custom_detector_key for f in run1.findings or []] == ["hidden_total"]

    second = CompleteTaggingSource({"type": "DUMMY"}, {"1": {"no_total_row": "KFZAT2"}})
    [run2] = await DetectorPipeline(
        detectors=[hidden, missing], source=second, runner_id="run-2"
    ).process([make_asset()])
    assert [f.custom_detector_key for f in run2.findings or []] == ["no_total_row"]
    assert {"hidden_total", "no_total_row"} <= _outcome_keys(run2)


@pytest.mark.asyncio
async def test_an_asset_with_no_tags_left_still_reports_its_tag_detectors() -> None:
    detector = make_tag_detector("legal_hold", "Legal Hold", "Legal hold")
    source = CompleteTaggingSource({"type": "DUMMY"}, {})
    [asset] = await DetectorPipeline(
        detectors=[detector], source=source, runner_id="run-empty"
    ).process([make_asset()])
    assert not (asset.findings or [])
    assert "legal_hold" in _outcome_keys(asset)


@pytest.mark.asyncio
async def test_a_source_that_may_tag_a_subset_reports_nothing_for_absent_keys() -> None:
    # An augmentation notebook, or any source that does not promise a complete
    # tag set: silence must stay silence, or unrelated findings would resolve.
    detector = make_tag_detector("legal_hold", "Legal Hold", "Legal hold")
    source = TaggingSource({"type": "DUMMY"}, {"1": {"other": "x"}})
    [asset] = await DetectorPipeline(
        detectors=[detector], source=source, runner_id="run-partial"
    ).process([make_asset()])
    assert "legal_hold" not in _outcome_keys(asset)


# ── Reference assets: recorded on purpose without content ───────────────────


class ReferenceSource(TaggingSource):
    """A source whose connector recorded asset "1" with Asset(extract=False)."""

    def extracts_content(self, asset_hash: str) -> bool:
        return asset_hash != "1"

    async def fetch_content(self, asset_id: str) -> tuple[str, str] | None:
        raise AssertionError("fetched content of a reference asset")


@pytest.mark.asyncio
async def test_a_reference_asset_is_not_scanned_and_not_a_coverage_gap() -> None:
    from src.models.generated_single_asset_scan_results import TextExtractionStatus

    source = ReferenceSource({"type": "DUMMY"}, {"1": {"cardholder_data": "pan"}})
    text_detector = RecordingDetector(["text/plain"])
    tag_detector = make_tag_detector("cardholder_data", "Cardholder Data", "Cardholder data")

    pipeline = DetectorPipeline(
        detectors=[text_detector, tag_detector], source=source, runner_id="runner-ref"
    )
    [asset] = await pipeline.process([make_asset()])

    assert text_detector.seen == []
    stats = asset.scan_stats
    assert stats is not None
    assert stats.empty_text is False
    assert stats.text_extraction_status == TextExtractionStatus.NOT_APPLICABLE
    assert not any("no text" in warning.lower() for warning in (stats.warnings or []))
    # Tags are about the asset, not its content, so they still become findings.
    assert [finding.finding_type for finding in asset.findings or []] == ["tag:Cardholder data"]
