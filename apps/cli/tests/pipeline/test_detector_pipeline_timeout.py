"""Tests for DetectorPipeline local async detector timeout & error formatting."""

from __future__ import annotations

import asyncio

import pytest

from src.detectors.base import BaseDetector
from src.models.generated_single_asset_scan_results import DetectionResult
from src.pipeline.detector_pipeline import DetectorPipeline


class _SlowAsyncDetector(BaseDetector):
    detector_type = "broken_links"
    detector_name = "slow_local"

    def __init__(self) -> None:
        super().__init__(None)
        self.cancelled = False

    def get_supported_content_types(self) -> list[str]:
        return ["text/plain"]

    async def detect(
        self, content: str | bytes, content_type: str = "text/plain"
    ) -> list[DetectionResult]:
        try:
            await asyncio.sleep(30)
        except asyncio.CancelledError:
            self.cancelled = True
            raise
        return []


class _DummySource:
    recipe = None


@pytest.mark.asyncio
async def test_local_detector_timeout_cancels_task_and_formats_message(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CLASSIFYRE_DETECTOR_TIMEOUT_SEC", "1")
    detector = _SlowAsyncDetector()
    pipeline = DetectorPipeline(
        detectors=[detector],
        source=_DummySource(),  # type: ignore[arg-type]
        runner_id="run-1",
    )

    findings, _types, errors = await pipeline._run_detectors(
        detectors=[detector],
        content="hello world",
        content_type="text/plain",
        asset_name="doc.txt",
    )
    assert findings == []
    assert detector.cancelled is True
    assert len(errors) == 1
    assert "timed out after 1s" in errors[0]
