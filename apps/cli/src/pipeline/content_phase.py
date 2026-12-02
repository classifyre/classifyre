"""Whether a scan reads asset content at all, decided once per run for every source.

Phase 1 (discovery) lists assets metadata-only. Everything after it — Phase 1.6
child/container expansion and Phase 2 processing — exists to read content:
bodies, attachments, archive members, rows, OCR text. That reading only pays off
when something consumes it, and in a scan the consumers are detectors and
augmentation. With neither configured, the run is an inventory: Phase 1 already
holds everything it will produce, so the content phases are skipped and every
discovered asset is recorded ``SKIPPED`` (discovered, not content-scanned).

The decision lives here, not in connectors, so every source gets it without
opting in. A connector whose Phase 2 must run even without consumers can say so
with ``BaseSource.requires_content_phase()``.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ContentPhasePlan:
    """Whether Phases 1.6 and 2 run for this scan, and why."""

    run: bool
    reason: str


def plan_content_phase(
    *,
    source: Any,
    detectors: list[Any],
    detector_init_warnings: list[str],
    augmentation: Any,
) -> ContentPhasePlan:
    """Decide whether this scan reads content after discovery.

    Detectors that were configured but failed to initialize still count: the
    content phase is what records their init warnings on each asset, so the
    failure stays visible instead of looking like a deliberate inventory run.
    """
    if detectors:
        return ContentPhasePlan(run=True, reason=f"{len(detectors)} detector(s) active")
    if detector_init_warnings:
        return ContentPhasePlan(run=True, reason="configured detectors failed to initialize")
    if augmentation is not None:
        return ContentPhasePlan(run=True, reason="augmentation enabled")
    requires = getattr(source, "requires_content_phase", None)
    if callable(requires) and requires():
        return ContentPhasePlan(run=True, reason="source requires content processing")
    return ContentPhasePlan(
        run=False,
        reason="no active detectors or augmentation; metadata-only inventory",
    )
