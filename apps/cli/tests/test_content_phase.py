"""Unit tests for the shared decision whether a scan reads content after discovery."""

from __future__ import annotations

from typing import Any

from src.pipeline.content_phase import plan_content_phase


class _Source:
    def __init__(self, requires: bool = False) -> None:
        self._requires = requires

    def requires_content_phase(self) -> bool:
        return self._requires


def _plan(**overrides: Any) -> Any:
    kwargs: dict[str, Any] = {
        "source": _Source(),
        "detectors": [],
        "detector_init_warnings": [],
        "augmentation": None,
    }
    kwargs.update(overrides)
    return plan_content_phase(**kwargs)


def test_no_consumers_is_metadata_only() -> None:
    plan = _plan()
    assert plan.run is False
    assert "metadata-only" in plan.reason


def test_active_detector_runs_content_phase() -> None:
    assert _plan(detectors=[object()]).run is True


def test_failed_detector_init_still_runs_so_warnings_surface() -> None:
    assert _plan(detector_init_warnings=["Failed to initialize detector PII"]).run is True


def test_augmentation_alone_runs_content_phase() -> None:
    assert _plan(augmentation=object()).run is True


def test_source_can_require_content_phase() -> None:
    assert _plan(source=_Source(requires=True)).run is True


def test_source_without_hook_defaults_to_metadata_only() -> None:
    assert _plan(source=object()).run is False
