"""Pipeline for running detectors on extracted assets."""

from __future__ import annotations

import asyncio
import functools
import logging
import re
import time
from collections.abc import AsyncGenerator, Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

from ..detectors.base import BaseDetector
from ..detectors.custom.runners._custom_detector import CustomDetectorRunner
from ..detectors.custom.runners._tag import TagRunner
from ..models.generated_single_asset_scan_results import (
    AssetType as OutputAssetType,
)
from ..models.generated_single_asset_scan_results import (
    DetectionResult,
    DetectorOutcome,
    DetectorType,
    ScanStats,
    SingleAssetScanResults,
    Status,
    TextExtractionStatus,
)
from ..sources.base import BaseSource
from ..utils.file_parser import TextExtractionCoverageError, resolve_mime_type
from ..utils.redaction import Redactor, redact_generic, short_id_for_log
from .content_provider import ContentProvider
from .detector_breaker import DetectorBreaker
from .finding_context import attach_context
from .media_artifact import EmbeddingPlan, prepare_media
from .text_artifact import TextArtifact
from .worker_pool import DetectorWorkerPool, is_io_bound_detector

logger = logging.getLogger(__name__)


def _detector_scope(detector: BaseDetector) -> Any | None:
    """The `scope` block on a custom detector's pipeline schema, if it has one."""
    config = getattr(detector, "custom_config", None)
    schema = getattr(config, "pipeline_schema", None) if config is not None else None
    return getattr(schema, "scope", None) if schema is not None else None


def _detector_covers_asset(detector: BaseDetector, asset: SingleAssetScanResults) -> bool:
    """Whether a scoped detector applies to this asset at all.

    Kind and metadata only — the content type is checked separately, at the
    point where the payload's real MIME type is known rather than guessed from
    the asset record.

    Absence of a predicate means "any", so an unscoped detector — every detector
    that existed before scoping — is unaffected.

    Metadata is compared as strings on purpose: an asset's metadata is
    connector-authored JSON where a year can arrive as 2024 or "2024", and a
    scope that silently stopped matching on the type of a number would be a
    worse trap than the one scoping exists to fix. A key the asset does not
    carry excludes it: an absent field is not a match.
    """
    scope = _detector_scope(detector)
    if scope is None:
        return True

    kinds = getattr(scope, "asset_kinds", None)
    if kinds:
        kind = (getattr(asset, "asset_kind", None) or "").strip().lower()
        if kind not in {str(k).strip().lower() for k in kinds}:
            return False

    predicate = getattr(scope, "metadata", None)
    if predicate:
        metadata = getattr(asset, "metadata", None) or {}
        if not isinstance(metadata, dict):
            return False
        for key, expected in predicate.items():
            if key not in metadata:
                return False
            if str(metadata[key]) != str(expected):
                return False

    return True


def _detector_covers_content_type(detector: BaseDetector, content_type: str) -> bool:
    """Whether a scoped detector accepts this payload's content type.

    Checked here rather than on the asset record because the asset carries a
    content *family* (TXT/BINARY/IMAGE) while a scope names MIME types, and the
    real MIME type is only resolved once the payload is in hand.

    Narrowing only. A scope can keep a detector away from PDFs; it can never
    hand a runner content it cannot read, because the engine's own
    ``get_supported_content_types`` still applies on top of this.
    """
    scope = _detector_scope(detector)
    if scope is None:
        return True
    content_types = getattr(scope, "content_types", None)
    if not content_types:
        return True
    actual = (content_type or "").strip().lower()
    if not actual:
        return False
    return any(actual.startswith(str(prefix).strip().lower()) for prefix in content_types)


@functools.lru_cache(maxsize=256)
def _content_pattern(pattern: str) -> re.Pattern[str] | None:
    try:
        return re.compile(pattern, re.IGNORECASE)
    except re.error:
        logger.warning("Ignoring invalid detector scope content_pattern %r", pattern)
        return None


def _detector_covers_text(detector: BaseDetector, content: str | bytes) -> bool:
    """Whether a payload's text contains the scope's ``content_pattern``.

    Checked per payload, so a paged document is narrowed page by page: an
    expensive model runs on the pages that use the words it is asked about,
    not on the whole report. A payload without text never matches.
    """
    scope = _detector_scope(detector)
    pattern = getattr(scope, "content_pattern", None) if scope is not None else None
    if not pattern:
        return True
    if not isinstance(content, str):
        return False
    compiled = _content_pattern(str(pattern))
    return compiled is None or compiled.search(content) is not None


class _DetectorInfo:
    """Serialisable metadata for routing a detector through the process pool."""

    __slots__ = ("config_json", "detector_name", "detector_type")

    def __init__(self, detector_name: str, detector_type: str, config_json: str) -> None:
        self.detector_name = detector_name
        self.detector_type = detector_type
        self.config_json = config_json


class DetectorPipeline:
    """
    Pipeline for running detectors on extracted assets.

    Adds detector findings to assets (CoreOutput schema).
    """

    def __init__(
        self,
        detectors: list[BaseDetector],
        source: BaseSource,
        runner_id: str,
        content_provider: ContentProvider | None = None,
        worker_pool: DetectorWorkerPool | None = None,
    ):
        self.detectors = detectors
        self.source = source
        self.runner_id = runner_id
        # Built once: candidate ids logged per asset below can embed
        # credential material (a reversible base64 asset hash over a secret
        # bearing notebook id), so every id rendered to logs goes through it.
        self._redactor = Redactor.from_recipe(getattr(source, "recipe", None))
        self._worker_pool = worker_pool
        self._detector_info: dict[int, _DetectorInfo] = {}
        if content_provider is not None:
            self.content_provider: ContentProvider = content_provider
        else:
            from .parsed_content_provider import ParsedContentProvider

            self.content_provider = ParsedContentProvider(source)
        self.init_warnings: list[str] = []
        # One per pipeline, and a pipeline lives for one run: a detector
        # disabled here is disabled for this run and nothing longer.
        self._breaker = DetectorBreaker()
        self._text_artifacts: dict[str, TextArtifact] = {}
        # What the workspace wants embedded besides text. Empty until the run
        # asks the API, and empty for good on a text-only embedding model.
        self._embedding_plan = EmbeddingPlan()
        self._text_extraction_errors: dict[str, list[str]] = {}
        self._text_extraction_statuses: dict[str, TextExtractionStatus] = {}

    def take_text_artifact(self, asset_hash: str) -> TextArtifact | None:
        return self._text_artifacts.pop(asset_hash, None)

    def set_embedding_plan(self, plan: EmbeddingPlan) -> None:
        """Say which media, if any, this run prepares for embedding."""
        self._embedding_plan = plan

    async def _collect_media(self, asset: SingleAssetScanResults, artifact: TextArtifact) -> None:
        """Attach the asset's own picture or recording, prepared for embedding.

        Only for an asset that IS a picture or a recording, and only when the
        workspace's model embeds that kind of content. Best-effort throughout:
        media adds a way to find the asset, and failing to prepare it leaves
        the asset exactly as findable as it was before this existed.
        """
        spec = self._embedding_plan.spec_for(asset.asset_type)
        if spec is None:
            return
        for candidate in (asset.external_url, asset.hash):
            asset_id = str(candidate or "").strip()
            if not asset_id:
                continue
            try:
                fetched = await self.content_provider.fetch_bytes(asset_id)
            except Exception as exc:
                logger.warning(
                    "Could not read %s to prepare its %s for embedding: %s",
                    asset.name,
                    spec.modality,
                    redact_generic(self._redactor.redact(str(exc))),
                )
                return
            if not fetched or not fetched[0]:
                continue
            # Decoding and re-encoding is CPU work; keep it off the event loop
            # the rest of the scan is running on.
            items = await asyncio.to_thread(prepare_media, fetched[0], spec)
            for mime_type, data in items:
                artifact.add_media(spec.modality, mime_type, data)
            if items:
                logger.info(
                    "Prepared %d %s item(s) of %s for embedding",
                    len(items),
                    spec.modality,
                    asset.name,
                )
            return

    def _register_detector_info(self, detector: BaseDetector, info: _DetectorInfo) -> None:
        self._detector_info[id(detector)] = info

    def _get_detector_info(self, detector: BaseDetector) -> _DetectorInfo | None:
        return self._detector_info.get(id(detector))

    def breaker_summary(self) -> list[dict[str, Any]]:
        """Detectors this run disabled, and why. Empty when nothing tripped."""
        return self._breaker.summary()

    def available_detector_cache_keys(self) -> frozenset[str]:
        """Cache identities that initialized successfully for this run."""
        return frozenset(
            key
            for detector in self.detectors
            if (key := self.detector_cache_key(detector)) is not None
        )

    def _can_use_pool(self, detector: BaseDetector) -> bool:
        if self._worker_pool is None:
            return False
        info = self._get_detector_info(detector)
        if info is None:
            return False
        return not is_io_bound_detector(info.detector_name)

    async def process(self, assets: list[SingleAssetScanResults]) -> list[SingleAssetScanResults]:
        """Process assets through detector pipeline, returning all results at once."""
        results: list[SingleAssetScanResults] = []
        async for asset in self.process_stream(assets):
            results.append(asset)
        return results

    async def process_stream(
        self, assets: list[SingleAssetScanResults]
    ) -> AsyncGenerator[SingleAssetScanResults, None]:
        """Process assets concurrently, yielding in completion order."""
        tasks = {asyncio.create_task(self.process_single_asset(a)) for a in assets}
        for coro in asyncio.as_completed(tasks):
            yield await coro

    async def process_single_asset(
        self,
        asset: SingleAssetScanResults,
        *,
        on_findings_flushed: Callable[[list[DetectionResult]], Awaitable[None]] | None = None,
        findings_flush_size: int = 50,
        only: frozenset[str] | None = None,
    ) -> SingleAssetScanResults:
        """Process a single asset through detectors.

        ``only`` restricts the run to the given scan-cache detector keys, used
        when the cache proved the remaining detectors would repeat themselves.
        The detectors left out report no outcome, which is precisely what stops
        the API from resolving their existing findings for absence.
        """
        scan_started = datetime.now(UTC)
        text_content_type = self._text_content_type_for_asset(asset.asset_type)
        # Recorded on purpose without content (Asset(extract=False)): there is
        # nothing to extract, so no text or binary pass runs and an empty text
        # is not a coverage gap. Links and tags still apply.
        records_only = not self._extracts_content(asset)
        if records_only:
            text_content_type = None
        link_content = self._build_links_payload(asset.links)

        # What only the content tells (a table file's columns) is added to the
        # asset before it is read, whether or not any detector covers it.
        prepare = getattr(self.source, "prepare_asset", None)
        if prepare is not None and not records_only:
            await prepare(asset)

        active_detectors = self.detectors
        if only is not None:
            active_detectors = [
                detector for detector in self.detectors if self.detector_cache_key(detector) in only
            ]

        # A custom detector is attached to a SOURCE, so by default it runs on
        # every asset that source produces. That is fine for a regex and ruinous
        # for an LLM: one model call per filed PDF and per raw XML blob, 3-25
        # seconds each, on inputs the model had no business reading. Declaring a
        # scope is how a detector says which part of a source it is for, instead
        # of the source being split in two to say it.
        scoped_out = [d for d in active_detectors if not _detector_covers_asset(d, asset)]
        if scoped_out:
            active_detectors = [d for d in active_detectors if d not in scoped_out]
            logger.debug(
                "%s: %d detector(s) out of scope (%s)",
                asset.name,
                len(scoped_out),
                ", ".join(self._detector_log_label(d) for d in scoped_out),
            )

        text_detectors = []
        if text_content_type:
            text_detectors = [
                detector
                for detector in active_detectors
                if self._supports_content_type(
                    detector.get_supported_content_types(),
                    text_content_type,
                )
            ]
        asset_has_binary_primary = self._asset_has_binary_primary_payload(asset.asset_type)
        binary_detectors = [
            detector
            for detector in active_detectors
            if not records_only
            and self._is_binary_detector(detector)
            and (
                asset_has_binary_primary
                or not text_content_type
                or not self._supports_content_type(
                    detector.get_supported_content_types(),
                    text_content_type,
                )
            )
        ]
        link_detectors = [
            detector
            for detector in active_detectors
            if link_content
            and self._supports_content_type(
                detector.get_supported_content_types(),
                "application/x.asset-links",
            )
        ]
        # A detector can qualify for both the text and the binary bucket — a
        # vision-enabled LLM detector supports text plus image/pdf types — and
        # would then run twice per asset (2x cost, 2x provider rate-limit
        # pressure). Keep both passes only for IMAGE assets, where OCR text and
        # pixels are complementary evidence; everywhere else (e.g. extensionless
        # text files typed BINARY) the raw-bytes pass duplicates the text pass.
        if text_detectors and binary_detectors and asset.asset_type != OutputAssetType.IMAGE:
            text_ids = {id(d) for d in text_detectors}
            binary_detectors = [d for d in binary_detectors if id(d) not in text_ids]
        # Any asset we resolved a text content type for is expected to yield
        # text, so warn whenever it yields none. This previously covered only
        # TXT/TABLE/URL — excluding exactly the types whose text is *derived*
        # (IMAGE/BINARY via OCR, AUDIO/VIDEO via transcription), which are the
        # ones where empty output most likely means the content was missed
        # rather than absent. That is why hundreds of empty OCR results across
        # the corpus produced no warning and no asset error at all.
        should_warn_on_empty_text = text_content_type is not None

        all_active = text_detectors + binary_detectors + link_detectors
        detector_names = [self._detector_log_label(d) for d in all_active]
        pool_tag = "[pool]" if self._worker_pool else "[in-process]"
        logger.info("%s Scanning %s [%s]", pool_tag, asset.name, ", ".join(detector_names))

        findings: list[DetectionResult] = []
        detector_types_run: list[DetectorType] = []
        scan_warnings: list[str] = list(self.init_warnings)
        scan_errors: list[str] = []
        # Per-asset, per-detector outcomes. Local to this call, so concurrent
        # assets never share it.
        outcome_sink: dict[tuple[DetectorType, str | None], DetectorOutcome] = {}
        artifact = TextArtifact()
        self._text_artifacts[str(asset.hash)] = artifact

        if text_content_type:
            (
                text_findings,
                text_detector_types_run,
                content_size,
                text_warnings,
                text_errors,
            ) = await self._run_text_detectors_for_asset(
                asset=asset,
                text_content_type=text_content_type,
                detectors=text_detectors,
                warn_on_empty_content=should_warn_on_empty_text,
                on_findings_flushed=on_findings_flushed,
                findings_flush_size=findings_flush_size,
                outcome_sink=outcome_sink,
            )
            findings.extend(text_findings)
            scan_warnings.extend(text_warnings)
            scan_errors.extend(text_errors)
            scan_errors.extend(self._text_extraction_errors.pop(str(asset.hash), []))
            detector_types_run = self._merge_detector_types(
                detector_types_run,
                text_detector_types_run,
            )
        else:
            content_size = 0

        if binary_detectors:
            (
                binary_findings,
                binary_detector_types_run,
                bin_warnings,
                bin_errors,
            ) = await self._run_binary_detectors_for_asset(
                asset=asset,
                detectors=binary_detectors,
                outcome_sink=outcome_sink,
            )
            findings.extend(binary_findings)
            scan_warnings.extend(bin_warnings)
            scan_errors.extend(bin_errors)
            detector_types_run = self._merge_detector_types(
                detector_types_run,
                binary_detector_types_run,
            )

        if link_detectors:
            link_findings, link_detector_types_run, link_errors = await self._run_detectors(
                detectors=link_detectors,
                content=link_content,
                content_type="application/x.asset-links",
                asset_name=asset.name,
                outcome_sink=outcome_sink,
            )
            findings.extend(link_findings)
            scan_errors.extend(link_errors)
            detector_types_run = self._merge_detector_types(
                detector_types_run,
                link_detector_types_run,
            )

            for finding in link_findings:
                self.content_provider.enrich_finding_location(finding, asset, "")

        tag_findings, tag_warnings, tag_detector_types_run = self._apply_asset_tags(
            asset=asset,
            detectors=active_detectors,
            outcome_sink=outcome_sink,
        )
        findings.extend(tag_findings)
        scan_warnings.extend(tag_warnings)
        detector_types_run = self._merge_detector_types(
            detector_types_run,
            tag_detector_types_run,
        )

        # Code detectors run last, once per asset: a rule with needs_findings
        # judges what every other detector found here, and none of them sees
        # another code detector's findings (no ordering between rules).
        code_findings, code_warnings, code_types_run = await self._apply_custom_detectors(
            asset=asset,
            detectors=active_detectors,
            prior_findings=list(findings),
            outcome_sink=outcome_sink,
        )
        findings.extend(code_findings)
        scan_warnings.extend(code_warnings)
        detector_types_run = self._merge_detector_types(detector_types_run, code_types_run)

        if not records_only:
            await self._collect_media(asset, artifact)

        scan_duration = int((datetime.now(UTC) - scan_started).total_seconds() * 1000)

        asset.findings = findings
        asset.scan_stats = ScanStats(
            scanned_at=scan_started,
            duration_ms=scan_duration,
            detectors_run=detector_types_run,
            detector_outcomes=list(outcome_sink.values()) or None,
            content_size_bytes=content_size,
            # Structured rather than left for a consumer to parse out of the
            # warning strings, so missing-text coverage is queryable.
            empty_text=should_warn_on_empty_text and content_size == 0,
            text_extraction_status=self._text_extraction_statuses.pop(
                str(asset.hash),
                (
                    TextExtractionStatus.EXTRACTED
                    if text_content_type and content_size > 0
                    else TextExtractionStatus.EMPTY
                    if text_content_type
                    else TextExtractionStatus.NOT_APPLICABLE
                ),
            ),
            findings_count=len(findings),
            warnings=scan_warnings or None,
            errors=scan_errors or None,
        )

        if findings:
            logger.info(
                "%s Scanned %s: %d finding(s) in %dms",
                pool_tag,
                asset.name,
                len(findings),
                scan_duration,
            )
        else:
            logger.info("%s Scanned %s: no findings (%dms)", pool_tag, asset.name, scan_duration)

        return asset

    # ------------------------------------------------------------------
    # Text detector execution
    # ------------------------------------------------------------------

    async def _run_text_detectors_for_asset(
        self,
        *,
        asset: SingleAssetScanResults,
        text_content_type: str,
        detectors: list[BaseDetector],
        warn_on_empty_content: bool = True,
        on_findings_flushed: Callable[[list[DetectionResult]], Awaitable[None]] | None = None,
        findings_flush_size: int = 50,
        outcome_sink: dict[tuple[DetectorType, str | None], DetectorOutcome] | None = None,
    ) -> tuple[list[DetectionResult], list[DetectorType], int, list[str], list[str]]:
        if on_findings_flushed is not None:
            return await self._run_text_detectors_streaming(
                asset=asset,
                text_content_type=text_content_type,
                detectors=detectors,
                warn_on_empty_content=warn_on_empty_content,
                on_findings_flushed=on_findings_flushed,
                findings_flush_size=findings_flush_size,
                outcome_sink=outcome_sink,
            )
        findings: list[DetectionResult] = []
        detector_types_run: list[DetectorType] = []
        warnings: list[str] = []
        errors: list[str] = []
        content_size = 0
        page_index = 0

        pending_tasks: set[
            asyncio.Task[tuple[list[DetectionResult], list[DetectorType], list[str], str, int]]
        ] = set()

        async def _detect_page(
            page_content: str,
            page_num: int,
        ) -> tuple[list[DetectionResult], list[DetectorType], list[str], str, int]:
            t0 = time.monotonic()
            page_findings, page_types, page_errors = await self._run_detectors(
                detectors=detectors,
                content=page_content,
                content_type=text_content_type,
                asset_name=asset.name,
                page_num=page_num,
                outcome_sink=outcome_sink,
            )
            elapsed = int((time.monotonic() - t0) * 1000)
            snippet = page_content[:120].replace("\n", "\\n") if page_content else ""
            logger.info(
                "  %s page %d: %d findings in %dms — snippet: %s",
                asset.name,
                page_num,
                len(page_findings),
                elapsed,
                snippet,
            )
            if page_findings:
                for f in page_findings[:5]:
                    logger.info(
                        "    finding: type=%s detector=%s matched=%.100s",
                        f.finding_type,
                        f.detector_type,
                        f.matched_content[:100].replace("\n", " "),
                    )
            return page_findings, page_types, page_errors, page_content, page_num

        def _collect_done() -> None:
            done = {t for t in pending_tasks if t.done()}
            for task in done:
                pending_tasks.discard(task)
                page_findings, page_types, page_errors, page_content, _pn = task.result()
                findings.extend(page_findings)
                errors.extend(page_errors)
                nonlocal detector_types_run
                detector_types_run = self._merge_detector_types(
                    detector_types_run,
                    page_types,
                )
                for finding in page_findings:
                    self.content_provider.enrich_finding_location(
                        finding,
                        asset,
                        page_content,
                    )

        max_pending = max(2, self._worker_pool.max_workers * 2 if self._worker_pool else 4)

        async for text_content in self._iter_text_content_pages(asset):
            page_index += 1
            content_size += len(text_content)
            self._text_artifacts[str(asset.hash)].add_page(text_content, page_index)

            if not text_content:
                continue

            while len(pending_tasks) >= max_pending:
                done, pending_tasks = await asyncio.wait(
                    pending_tasks,
                    return_when=asyncio.FIRST_COMPLETED,
                )
                for task in done:
                    page_findings, page_types, page_errors, page_content, _pn = task.result()
                    findings.extend(page_findings)
                    errors.extend(page_errors)
                    detector_types_run = self._merge_detector_types(
                        detector_types_run,
                        page_types,
                    )
                    for finding in page_findings:
                        self.content_provider.enrich_finding_location(
                            finding,
                            asset,
                            page_content,
                        )

            task = asyncio.create_task(_detect_page(text_content, page_index))
            pending_tasks.add(task)

        if pending_tasks:
            await asyncio.gather(*pending_tasks)
            _collect_done()

        if content_size == 0 and warn_on_empty_content:
            msg = self._empty_text_warning(asset)
            logger.warning(msg)
            warnings.append(msg)

        return findings, detector_types_run, content_size, warnings, errors

    async def _run_text_detectors_streaming(
        self,
        *,
        asset: SingleAssetScanResults,
        text_content_type: str,
        detectors: list[BaseDetector],
        warn_on_empty_content: bool = True,
        on_findings_flushed: Callable[[list[DetectionResult]], Awaitable[None]],
        findings_flush_size: int = 50,
        outcome_sink: dict[tuple[DetectorType, str | None], DetectorOutcome] | None = None,
    ) -> tuple[list[DetectionResult], list[DetectorType], int, list[str], list[str]]:
        """Concurrent page processing with periodic flush of the findings made since the last one.

        A flush carries only what is new: sending everything again each time makes a table with a
        match in every row cost the square of its rows.
        """
        findings: list[DetectionResult] = []
        detector_types_run: list[DetectorType] = []
        warnings: list[str] = []
        errors: list[str] = []
        content_size = 0
        flushed_count = 0
        page_index = 0

        pending_tasks: set[
            asyncio.Task[tuple[list[DetectionResult], list[DetectorType], list[str], str, int]]
        ] = set()

        async def _detect_page(
            page_content: str,
            page_num: int,
        ) -> tuple[list[DetectionResult], list[DetectorType], list[str], str, int]:
            t0 = time.monotonic()
            page_findings, page_types, page_errors = await self._run_detectors(
                detectors=detectors,
                content=page_content,
                content_type=text_content_type,
                asset_name=asset.name,
                page_num=page_num,
                outcome_sink=outcome_sink,
            )
            elapsed = int((time.monotonic() - t0) * 1000)
            snippet = page_content[:120].replace("\n", "\\n") if page_content else ""
            logger.info(
                "  %s page %d: %d findings in %dms — snippet: %s",
                asset.name,
                page_num,
                len(page_findings),
                elapsed,
                snippet,
            )
            if page_findings:
                for f in page_findings[:5]:
                    logger.info(
                        "    finding: type=%s detector=%s matched=%.100s",
                        f.finding_type,
                        f.detector_type,
                        f.matched_content[:100].replace("\n", " "),
                    )
            return page_findings, page_types, page_errors, page_content, page_num

        async def _collect_done_and_flush(min_findings: int = 1) -> None:
            nonlocal detector_types_run, flushed_count
            done = {t for t in pending_tasks if t.done()}
            for task in done:
                pending_tasks.discard(task)
                page_findings, page_types, page_errors, page_content, _pn = task.result()
                for finding in page_findings:
                    self.content_provider.enrich_finding_location(
                        finding,
                        asset,
                        page_content,
                    )
                findings.extend(page_findings)
                errors.extend(page_errors)
                detector_types_run = self._merge_detector_types(
                    detector_types_run,
                    page_types,
                )

            unflushed = findings[flushed_count:]
            if len(unflushed) >= max(min_findings, 1):
                logger.debug(
                    "  %s flushing %d findings (%d total)",
                    asset.name,
                    len(unflushed),
                    len(findings),
                )
                await on_findings_flushed(unflushed)
                flushed_count += len(unflushed)

        max_pending = max(2, self._worker_pool.max_workers * 2 if self._worker_pool else 4)

        async for text_content in self._iter_text_content_pages(asset):
            page_index += 1
            content_size += len(text_content)
            self._text_artifacts[str(asset.hash)].add_page(text_content, page_index)

            if not text_content:
                continue

            # Bound the number of detector tasks in flight. While the buffer is
            # full we batch flushes by ``findings_flush_size`` to avoid hammering
            # the API when pages pile up faster than detectors can drain them.
            while len(pending_tasks) >= max_pending:
                await asyncio.wait(pending_tasks, return_when=asyncio.FIRST_COMPLETED)
                await _collect_done_and_flush(findings_flush_size)

            # Steady state: flush findings from any page that has already
            # finished once the unflushed batch reaches findings_flush_size,
            # so real findings stream to the API during the asset instead of
            # only once it is fully processed — without an API batch per page.
            # The remainder below the threshold drains after the last page.
            await _collect_done_and_flush(findings_flush_size)

            task = asyncio.create_task(_detect_page(text_content, page_index))
            pending_tasks.add(task)

        if pending_tasks:
            await asyncio.gather(*pending_tasks)
            await _collect_done_and_flush()

        if content_size == 0 and warn_on_empty_content:
            msg = self._empty_text_warning(asset)
            logger.warning(msg)
            warnings.append(msg)

        return findings, detector_types_run, content_size, warnings, errors

    # ------------------------------------------------------------------
    # Content iteration & binary detectors
    # ------------------------------------------------------------------

    def _extracts_content(self, asset: SingleAssetScanResults) -> bool:
        check = getattr(self.content_provider, "extracts_content", None)
        return True if not callable(check) else bool(check(str(asset.hash)))

    async def _iter_text_content_pages(self, asset: SingleAssetScanResults):
        candidate_ids: list[str] = []

        for candidate in (asset.external_url, asset.hash):
            value = str(candidate or "").strip()
            if not value or value in candidate_ids:
                continue
            candidate_ids.append(value)

        # Candidate ids are logged redacted and shortened: the second
        # candidate is the asset hash, which is reversible base64 over the
        # connector's raw id -- and a notebook that builds ids from secrets
        # turns this line into a credential leak. The head still identifies
        # the document, which is all debugging needs.
        logger.info(
            "_iter_text_content_pages(%s): trying %d candidate(s) %s",
            asset.name,
            len(candidate_ids),
            [short_id_for_log(item, self._redactor) for item in candidate_ids],
        )

        for candidate_id in candidate_ids:
            saw_candidate_content = False
            try:
                async for text_content in self.content_provider.fetch_text_pages(candidate_id):
                    if not text_content:
                        continue
                    saw_candidate_content = True
                    yield text_content
            except TextExtractionCoverageError as exc:
                # Text extraction failure must not discard independent link or
                # binary detector results. The structured empty-text coverage
                # signal still records that this asset was not embedded.
                # Redacted like the candidates above: this message is stored
                # on the run's scan stats.
                safe_cause = redact_generic(self._redactor.redact(str(exc)))
                message = (
                    f"Text extraction failed for "
                    f"{short_id_for_log(candidate_id, self._redactor)}: "
                    f"{safe_cause}"
                )
                logger.warning(message)
                self._text_extraction_errors.setdefault(str(asset.hash), []).append(message)
                self._text_extraction_statuses[str(asset.hash)] = TextExtractionStatus(
                    exc.code.value
                )
                return

            if saw_candidate_content:
                return

            # If fetch_content_pages ran the full bytes-path extraction (even
            # yielding 0 text, e.g. silent audio), the source already did the
            # expensive work.  Don't re-process with another candidate ID for
            # the same asset.
            source = getattr(self.content_provider, "_source", None)
            if source is not None:
                processed: set[str] = getattr(source, "_content_pages_processed", set())
                if candidate_id in processed:
                    return

    async def _run_binary_detectors_for_asset(
        self,
        *,
        asset: SingleAssetScanResults,
        detectors: list[BaseDetector],
        outcome_sink: dict[tuple[DetectorType, str | None], DetectorOutcome] | None = None,
    ) -> tuple[list[DetectionResult], list[DetectorType], list[str], list[str]]:
        """Fetch raw bytes for an asset and run binary/image detectors."""
        warnings: list[str] = []
        candidate_ids: list[str] = []
        for candidate in (asset.external_url, asset.hash):
            value = str(candidate or "").strip()
            if not value or value in candidate_ids:
                continue
            candidate_ids.append(value)

        for candidate_id in candidate_ids:
            result = await self.content_provider.fetch_bytes(candidate_id)
            if result is None:
                continue

            raw_bytes, mime_type = result
            if not raw_bytes:
                continue

            effective_mime_type = self._resolve_binary_mime_type(
                raw_bytes=raw_bytes,
                declared_mime_type=mime_type,
                asset=asset,
            )

            compatible = [
                d
                for d in detectors
                if self._supports_content_type(d.get_supported_content_types(), effective_mime_type)
            ]
            if not compatible:
                continue

            findings, detector_types_run, errors = await self._run_detectors(
                detectors=compatible,
                content=raw_bytes,
                content_type=effective_mime_type,
                asset_name=asset.name,
                outcome_sink=outcome_sink,
            )
            for finding in findings:
                self.content_provider.enrich_finding_location(finding, asset, "")
            return findings, detector_types_run, warnings, errors

        return [], [], [], []

    # ------------------------------------------------------------------
    # Core detector execution
    # ------------------------------------------------------------------

    async def _run_detectors(
        self,
        *,
        detectors: list[BaseDetector],
        content: str | bytes,
        content_type: str,
        asset_name: str = "",
        page_num: int | None = None,
        outcome_sink: dict[tuple[DetectorType, str | None], DetectorOutcome] | None = None,
    ) -> tuple[list[DetectionResult], list[DetectorType], list[str]]:
        """Run all compatible detectors for a single payload.

        CPU-bound detectors are routed through the process pool when
        available; I/O-bound detectors (e.g. broken_links) always run
        in the current event loop.

        When `outcome_sink` is provided, each detector's per-payload result is
        merged into it so the caller can tell a clean scan from a crashed one.

        The batch runs inside the breaker's per-detector gate: assets are
        dispatched concurrently, and without it every in-flight asset would
        pass the skip check before the first refusal is recorded, wasting one
        provider call per asset instead of one per run.
        """
        if not content:
            return [], [], []
        compatible = [
            detector
            for detector in detectors
            if self._supports_content_type(detector.get_supported_content_types(), content_type)
            # A declared scope narrows what the engine already supports; it
            # can never widen it, so this runs after the engine's own check.
            and _detector_covers_content_type(detector, content_type)
            and _detector_covers_text(detector, content)
        ]
        async with self._breaker.first_contact(
            *(self._breaker_key_or_default(detector) for detector in compatible)
        ):
            return await self._run_detectors_inner(
                detectors=compatible,
                content=content,
                content_type=content_type,
                asset_name=asset_name,
                page_num=page_num,
                outcome_sink=outcome_sink,
            )

    async def _run_detectors_inner(
        self,
        *,
        detectors: list[BaseDetector],
        content: str | bytes,
        content_type: str,
        asset_name: str = "",
        page_num: int | None = None,
        outcome_sink: dict[tuple[DetectorType, str | None], DetectorOutcome] | None = None,
    ) -> tuple[list[DetectionResult], list[DetectorType], list[str]]:
        """Dispatch one pre-filtered, breaker-gated batch; see `_run_detectors`."""
        page_tag = f"p{page_num}" if page_num is not None else ""
        tasks: list[asyncio.Task[Any] | asyncio.Future[Any]] = []
        task_start_times: list[float] = []
        task_via: list[str] = []
        runnable_detectors: list[BaseDetector] = []
        errors: list[str] = []

        for detector in detectors:
            # Content-type filtering happened in `_run_detectors`; everything
            # reaching here is compatible.
            # Fail closed: even a detector without a cache identity gets a key
            # with default limits, never "no breaker".
            breaker_key = self._breaker_key_or_default(detector)
            skipped = self._breaker.skip_message(breaker_key)
            if skipped is not None:
                # Not dispatched, and not silent either: an ERROR outcome keeps
                # this asset's findings and keeps the asset out of the scan
                # cache, so the next run evaluates it. One error line per
                # asset, however many pages it has.
                identity = self._detector_identity(detector)
                already_failed = (
                    outcome_sink is not None
                    and identity is not None
                    and identity in outcome_sink
                    and outcome_sink[identity].status == Status.ERROR
                )
                if not already_failed:
                    errors.append(skipped)
                self._record_outcome(outcome_sink, detector, skipped)
                continue

            runnable_detectors.append(detector)
            task_start_times.append(time.monotonic())
            if self._can_use_pool(detector):
                info = self._get_detector_info(detector)
                assert info is not None
                task_via.append("pool")
                tasks.append(
                    asyncio.ensure_future(
                        self._worker_pool.run_detector(  # type: ignore[union-attr]
                            detector_name=info.detector_name,
                            detector_type=info.detector_type,
                            config_json=info.config_json,
                            content=content,
                            content_type=content_type,
                        )
                    )
                )
            else:
                task_via.append("local")
                tasks.append(
                    asyncio.ensure_future(
                        self._run_single_detector(detector, content, content_type)
                    )
                )

        if not tasks:
            return [], [], errors

        results = await asyncio.gather(*tasks, return_exceptions=True)

        detector_types_run: list[DetectorType] = []
        seen_detector_types: set[DetectorType] = set()
        for detector in runnable_detectors:
            detector_type = getattr(detector, "detector_type", "")
            if not detector_type:
                continue
            try:
                detector_type_enum = DetectorType(detector_type.upper())
            except ValueError:
                logger.warning(f"Unknown detector type during scan stats: {detector_type}")
                continue
            if detector_type_enum in seen_detector_types:
                continue
            seen_detector_types.add(detector_type_enum)
            detector_types_run.append(detector_type_enum)

        all_findings: list[DetectionResult] = []
        detected_at = datetime.now(UTC)

        for i, (detector, result) in enumerate(zip(runnable_detectors, results, strict=False)):
            detector_name = self._detector_log_label(detector)
            via = task_via[i]
            loc = f"{asset_name}:{page_tag}" if page_tag else asset_name

            breaker_key = self._breaker_key_or_default(detector)
            if isinstance(result, Exception):
                wall_ms = int((time.monotonic() - task_start_times[i]) * 1000)
                logger.error(
                    "  [%s] %s on %s: FAILED in %dms — %s",
                    via,
                    detector_name,
                    loc,
                    wall_ms,
                    result,
                )
                errors.append(f"{detector_name}: {result}")
                self._record_outcome(outcome_sink, detector, f"{detector_name}: {result}")
                tripped = self._breaker.record(
                    breaker_key, detector, detector_name, error=result, elapsed_ms=wall_ms
                )
                if tripped:
                    logger.error(
                        "%s disabled for the rest of this run: %s. Remaining assets "
                        "record an ERROR outcome for it and are retried next run.",
                        detector_name,
                        tripped,
                    )
                continue

            self._record_outcome(outcome_sink, detector, None)

            # Pool returns (findings, worker_pid, elapsed_ms); in-process returns list
            worker_pid: int | None = None
            if isinstance(result, tuple):
                finding_list, worker_pid, worker_elapsed = result
            else:
                finding_list = result
                worker_elapsed = int((time.monotonic() - task_start_times[i]) * 1000)

            detector_findings: list[DetectionResult] = []
            if isinstance(finding_list, list):
                for finding in finding_list:
                    if isinstance(finding, DetectionResult):
                        finding_with_meta = finding.model_copy(
                            update={
                                "runner_id": self.runner_id,
                                "detected_at": detected_at,
                            }
                        )
                        detector_findings.append(finding_with_meta)
            if isinstance(content, str):
                detector_findings = attach_context(detector_findings, content)

            tripped = self._breaker.record(
                breaker_key,
                detector,
                detector_name,
                error=None,
                elapsed_ms=int(worker_elapsed),
            )
            if tripped:
                logger.error(
                    "%s disabled for the rest of this run: %s. Remaining assets "
                    "record an ERROR outcome for it and are retried next run.",
                    detector_name,
                    tripped,
                )

            pid_tag = f"w{worker_pid}" if worker_pid else via
            if detector_findings:
                logger.info(
                    "  [%s] %s on %s: %d finding(s) in %dms",
                    pid_tag,
                    detector_name,
                    loc,
                    len(detector_findings),
                    worker_elapsed,
                )
            else:
                logger.info(
                    "  [%s] %s on %s: clean (%dms)",
                    pid_tag,
                    detector_name,
                    loc,
                    worker_elapsed,
                )

            all_findings.extend(detector_findings)

        return all_findings, detector_types_run, errors

    # ------------------------------------------------------------------
    # Helpers
    # ------------------------------------------------------------------

    def _build_links_payload(self, links: list[str] | None) -> str:
        if not links:
            return ""

        unique_links: list[str] = []
        seen_links: set[str] = set()
        for link in links:
            value = str(link).strip()
            if not value:
                continue

            resolved = self.content_provider.resolve_link_for_detection(value)
            if not resolved or resolved in seen_links:
                continue

            seen_links.add(resolved)
            unique_links.append(resolved)

        return "\n".join(unique_links)

    async def _run_single_detector(
        self, detector: BaseDetector, content: str | bytes, content_type: str
    ) -> list[DetectionResult]:
        """Run a single detector in-process."""
        return await detector.detect(content, content_type)

    def _text_content_type_for_asset(
        self,
        asset_type: OutputAssetType,
    ) -> str | None:
        mapping = {
            OutputAssetType.TXT: "text/plain",
            OutputAssetType.TABLE: "text/plain",
            OutputAssetType.URL: "text/html",
        }
        if asset_type in mapping:
            return mapping[asset_type]
        if asset_type in {
            OutputAssetType.IMAGE,
            OutputAssetType.BINARY,
            OutputAssetType.AUDIO,
            OutputAssetType.VIDEO,
        }:
            return "text/plain"
        return None

    @staticmethod
    def _resolve_binary_mime_type(
        *,
        raw_bytes: bytes,
        declared_mime_type: str,
        asset: SingleAssetScanResults,
    ) -> str:
        file_name = str(asset.name or "").strip() or str(asset.external_url or "").strip()
        return resolve_mime_type(
            raw_bytes,
            declared_mime_type=declared_mime_type,
            file_name=file_name,
        )

    @staticmethod
    def _is_binary_detector(detector: BaseDetector) -> bool:
        for ct in detector.get_supported_content_types():
            if ct.startswith(("image/", "audio/", "video/")) or ct == "application/octet-stream":
                return True
        return False

    @staticmethod
    def _detector_log_label(detector: BaseDetector) -> str:
        config_name = getattr(getattr(detector, "config", None), "name", None)
        if isinstance(config_name, str) and config_name.strip():
            return config_name.strip()

        detector_name = getattr(detector, "detector_name", "")
        if isinstance(detector_name, str) and detector_name.strip() and detector_name != "base":
            return detector_name.strip()

        return detector.__class__.__name__

    @staticmethod
    def _asset_has_binary_primary_payload(asset_type: OutputAssetType) -> bool:
        return asset_type in {
            OutputAssetType.IMAGE,
            OutputAssetType.VIDEO,
            OutputAssetType.AUDIO,
            OutputAssetType.BINARY,
            OutputAssetType.OTHER,
        }

    @staticmethod
    def _empty_text_warning(asset: SingleAssetScanResults) -> str:
        """Explain an empty text result in terms of how the text was obtained.

        "No content available" reads as unremarkable for a text file and as a
        serious coverage gap for a scanned PDF — the operator cannot tell which
        they are looking at without knowing the extraction path.
        """
        derived = {
            OutputAssetType.IMAGE: "OCR produced no text",
            OutputAssetType.BINARY: "OCR produced no text",
            OutputAssetType.AUDIO: "transcription produced no text",
            OutputAssetType.VIDEO: "transcription/OCR produced no text",
        }
        reason = derived.get(asset.asset_type)
        if reason:
            return (
                f"{reason} for asset {asset.name} — its content was not scanned. "
                f"This is missing coverage, not proof the asset is empty."
            )
        return f"No content available for asset {asset.name}"

    def _apply_asset_tags(
        self,
        *,
        asset: SingleAssetScanResults,
        detectors: list[BaseDetector],
        outcome_sink: dict[tuple[DetectorType, str | None], DetectorOutcome] | None,
    ) -> tuple[list[DetectionResult], list[str], list[DetectorType]]:
        """Turn the source's asserted tags into findings.

        A tag is the one finding that does not come from reading anything. The
        connector already knew the answer; the Tag detector named by the key
        supplies the label and the severity ceiling, and the value the
        connector supplied becomes the matched content. A ``Tag(value,
        severity=)`` may lower the severity of its own finding within that
        ceiling (field report P9).
        """
        tags = self.content_provider.asset_tags(str(asset.hash))
        severities = self._asset_tag_severities(str(asset.hash))
        complete = self._asserts_complete_tags(str(asset.hash))
        if not tags and not complete:
            return [], [], []

        runners = self._tag_runners(detectors)
        findings: list[DetectionResult] = []
        warnings: list[str] = []
        types_run: list[DetectorType] = []

        for key, value in tags.items():
            entry = runners.get(key)
            if entry is None:
                # Almost always a typo in the notebook or a detector that was
                # deleted. Silence would look like the tag simply not working,
                # so name the key and what was available instead.
                available = ", ".join(sorted(runners)) or "none configured"
                msg = (
                    f"Tag '{key}' on asset '{asset.name}' matches no Tag detector "
                    f"and was skipped (available: {available})"
                )
                logger.warning(msg)
                warnings.append(msg)
                continue
            detector, runner = entry
            requested = severities.get(key)
            applied, lowered = runner.bound_severity(requested)
            if lowered:
                # The detector's severity is the ceiling. Saying so is the
                # point: a connector that thinks it raised a finding to
                # CRITICAL and silently did not would act on the wrong
                # severity for as long as nobody checked. Logged as well as
                # collected, because scan warnings live on the asset and the
                # runner log is where an operator actually looks.
                msg = (
                    f"Tag '{key}' on asset '{asset.name}' asked for severity "
                    f"{requested!r}, which its detector does not allow; "
                    f"recorded as {str(applied).upper()}"
                )
                logger.warning(msg)
                warnings.append(msg)
            # The raw request, not `applied`: tag_finding bounds it again and
            # records what was refused on the finding itself.
            finding = runner.tag_finding(value, requested)
            self.content_provider.enrich_finding_location(finding, asset, "")
            findings.append(finding)
            self._record_outcome(outcome_sink, detector, None)
            types_run = self._merge_detector_types(types_run, [DetectorType.CUSTOM])

        if complete:
            # The source's tag set is complete, so an absent key is an answer:
            # this detector found nothing on this asset. Recording OK lets the
            # API resolve what it found in an earlier run. Without it a fact
            # the connector withdrew stayed an open finding for as long as the
            # asset lived (GENESIS field report P4).
            for key, (detector, _runner) in runners.items():
                if key not in tags:
                    self._record_outcome(outcome_sink, detector, None)
                    types_run = self._merge_detector_types(types_run, [DetectorType.CUSTOM])

        return findings, warnings, types_run

    async def _apply_custom_detectors(
        self,
        *,
        asset: SingleAssetScanResults,
        detectors: list[BaseDetector],
        prior_findings: list[DetectionResult],
        outcome_sink: dict[tuple[DetectorType, str | None], DetectorOutcome] | None,
    ) -> tuple[list[DetectionResult], list[str], list[DetectorType]]:
        """Run every code detector (``CODE_DETECTOR``) on this asset.

        Scope was already applied to ``detectors`` by kind and metadata; the
        content-type part is checked here against the asset's declared MIME
        type, and only when it has one -- a rule is never skipped because a
        source did not say what its payload was.

        A detect() that returns records an OK outcome whether or not it
        yielded anything, which is what lets a finding the rule no longer
        yields resolve (GENESIS P4). Any failure records ERROR instead, so a
        broken rule never resolves what it found before.
        """
        runners = self._custom_detector_runners(detectors)
        if not runners:
            return [], [], []

        findings: list[DetectionResult] = []
        warnings: list[str] = []
        types_run: list[DetectorType] = []
        mime = self._asset_declared_mime(asset)

        for detector, runner in runners:
            label = self._detector_log_label(detector)
            if mime and not _detector_covers_content_type(detector, mime):
                continue
            breaker_key = self._breaker_key_or_default(detector)
            # The gate covers the check and the record, not the call: a rule
            # with max_workers > 1 must be able to judge assets concurrently.
            async with self._breaker.first_contact(breaker_key):
                skipped = self._breaker.skip_message(breaker_key)
            if skipped:
                self._record_outcome(outcome_sink, detector, skipped)
                continue
            outcome = await runner.session(self.source).detect(asset, prior_findings)
            error = RuntimeError(outcome.error) if outcome.error else None
            async with self._breaker.first_contact(breaker_key):
                tripped = self._breaker.record(
                    breaker_key, detector, label, error=error, elapsed_ms=outcome.elapsed_ms
                )
            warnings.extend(outcome.warnings)
            types_run = self._merge_detector_types(types_run, [DetectorType.CUSTOM])
            if outcome.error:
                message = f"{label} failed on {asset.name}: {outcome.error}"
                logger.warning(message)
                warnings.append(message)
                self._record_outcome(outcome_sink, detector, f"{label}: {outcome.error}")
            else:
                for finding in outcome.findings:
                    self.content_provider.enrich_finding_location(finding, asset, "")
                findings.extend(outcome.findings)
                self._record_outcome(outcome_sink, detector, None)
            if tripped:
                logger.warning(
                    "Detector %s disabled for the rest of this run: %s. Later assets "
                    "record an ERROR outcome for it and are retried next run.",
                    label,
                    tripped,
                )
        return findings, warnings, types_run

    @staticmethod
    def _asset_declared_mime(asset: Any) -> str | None:
        metadata = getattr(asset, "metadata", None)
        if isinstance(metadata, dict):
            for key in ("mime_type", "content_type", "mimeType"):
                value = metadata.get(key)
                if isinstance(value, str) and "/" in value:
                    return value
        return None

    @staticmethod
    def _custom_detector_runners(
        detectors: list[BaseDetector],
    ) -> list[tuple[BaseDetector, CustomDetectorRunner]]:
        """Code detectors in this run, in recipe order."""
        found: list[tuple[BaseDetector, CustomDetectorRunner]] = []
        for detector in detectors:
            runner = getattr(detector, "runner", None)
            if isinstance(runner, CustomDetectorRunner):
                found.append((detector, runner))
        return found

    def custom_detector_summaries(self) -> list[dict[str, Any]]:
        """Per code detector counters, for the run log."""
        summaries: list[dict[str, Any]] = []
        for _detector, runner in self._custom_detector_runners(self.detectors):
            session = getattr(runner, "_session", None)
            if session is not None:
                summaries.append(session.summary())
        return summaries

    def close(self) -> None:
        """Stop every code detector's child processes."""
        for _detector, runner in self._custom_detector_runners(self.detectors):
            try:
                runner.close()
            except Exception as exc:  # pragma: no cover - best effort
                logger.debug("Closing code detector failed: %s", exc)

    def _asset_tag_severities(self, asset_hash: str) -> dict[str, str]:
        """Per-tag severities this source asked for, or nothing.

        Probed rather than called outright: a provider written before Tag
        severities existed still satisfies the pipeline's contract.
        """
        probe = getattr(self.content_provider, "asset_tag_severities", None)
        if not callable(probe):
            return {}
        return dict(probe(asset_hash) or {})

    def _asserts_complete_tags(self, asset_hash: str) -> bool:
        probe = getattr(self.content_provider, "asserts_complete_tags", None)
        return bool(probe(asset_hash)) if callable(probe) else False

    @staticmethod
    def _tag_runners(detectors: list[BaseDetector]) -> dict[str, tuple[BaseDetector, Any]]:
        """Tag detectors in this run, keyed by the key a notebook writes."""
        found: dict[str, tuple[BaseDetector, Any]] = {}
        for detector in detectors:
            runner = getattr(detector, "runner", None)
            if not isinstance(runner, TagRunner):
                continue
            key = getattr(getattr(detector, "custom_config", None), "custom_detector_key", None)
            if isinstance(key, str) and key:
                found[key] = (detector, runner)
        return found

    @staticmethod
    def _detector_identity(detector: BaseDetector) -> tuple[DetectorType, str | None] | None:
        """Return (type, custom_key) for a detector, or None if unclassifiable.

        The custom key matters: every custom detector reports detector_type
        CUSTOM, so type alone cannot tell two of them apart.
        """
        raw_type = getattr(detector, "detector_type", "")
        if not raw_type:
            return None
        try:
            detector_type = DetectorType(raw_type.upper())
        except ValueError:
            return None

        custom_key = getattr(getattr(detector, "custom_config", None), "custom_detector_key", None)
        return detector_type, custom_key if isinstance(custom_key, str) else None

    def _breaker_key(self, detector: BaseDetector) -> str | None:
        """Breaker identity: the scan-cache key, so one custom detector never
        trips another that shares its CUSTOM type."""
        return self.detector_cache_key(detector)

    def _breaker_key_or_default(self, detector: BaseDetector) -> str:
        """Breaker identity that fails closed.

        A detector the scan cache cannot identify (no usable type/key) gets a
        stable per-class key with default limits instead of no breaker at all:
        an unkeyed detector that refuses on every asset must still be switched
        off for the rest of the run.
        """
        key = self._breaker_key(detector)
        if key is not None:
            return key
        return f"UNKEYED::{type(detector).__name__}"

    @classmethod
    def detector_cache_key(cls, detector: BaseDetector) -> str | None:
        """Scan-cache identity for a detector, matching ``pipeline.scan_cache``.

        Same shape as the detector identity used for outcomes, flattened to the
        string the cache stores its configuration fingerprints under.
        """
        identity = cls._detector_identity(detector)
        if identity is None:
            return None
        detector_type, custom_key = identity
        type_value = detector_type.value.upper()
        return f"CUSTOM::{custom_key}" if type_value == "CUSTOM" and custom_key else type_value

    @classmethod
    def _record_outcome(
        cls,
        sink: dict[tuple[DetectorType, str | None], DetectorOutcome] | None,
        detector: BaseDetector,
        error: str | None,
    ) -> None:
        """Merge one detector's result for one payload into the per-asset sink.

        A detector runs over many payloads (pages, binary, links). It is
        reported OK only if it completed on all of them: a detector that raised
        on any page has an unknown result overall, and callers must not read its
        silence as "found nothing".
        """
        if sink is None:
            return
        identity = cls._detector_identity(detector)
        if identity is None:
            return

        existing = sink.get(identity)
        if existing is not None and existing.status == Status.ERROR:
            # Already failed elsewhere; the first failure is the useful one.
            return

        detector_type, custom_key = identity
        sink[identity] = DetectorOutcome(
            detector_type=detector_type,
            custom_detector_key=custom_key,
            status=Status.ERROR if error else Status.OK,
            error=error,
        )

    @staticmethod
    def _merge_detector_types(
        existing: list[DetectorType],
        incoming: list[DetectorType],
    ) -> list[DetectorType]:
        merged = list(existing)
        seen = set(existing)
        for detector_type in incoming:
            if detector_type in seen:
                continue
            seen.add(detector_type)
            merged.append(detector_type)
        return merged

    def _supports_content_type(self, supported: list[str], content_type: str) -> bool:
        if content_type in supported:
            return True

        for supported_type in supported:
            if supported_type.endswith("/*"):
                prefix = supported_type[:-1]
                if content_type.startswith(prefix):
                    return True

        if content_type == "text/html" and "text/plain" in supported:
            return True

        return False

    async def _fetch_content(self, asset: SingleAssetScanResults) -> tuple[str, str]:
        content_type = self._asset_type_to_content_type(asset.asset_type)

        async for text_content in self._iter_text_content_pages(asset):
            return text_content, content_type

        return "", content_type

    # ------------------------------------------------------------------
    # Factory
    # ------------------------------------------------------------------

    @classmethod
    def from_recipe(
        cls,
        recipe: dict[str, Any],
        source: BaseSource,
        runner_id: str,
        worker_pool: DetectorWorkerPool | None = None,
    ) -> DetectorPipeline:
        """Create pipeline from recipe configuration."""
        from ..detectors import get_detector
        from ..detectors.config import parse_detector_config

        detector_configs = recipe.get("detectors", [])

        if not detector_configs:
            return cls(
                detectors=[],
                source=source,
                runner_id=runner_id,
                worker_pool=worker_pool,
            )

        detectors: list[BaseDetector] = []
        detector_infos: list[tuple[BaseDetector, _DetectorInfo]] = []
        init_warnings: list[str] = []

        for detector_item in detector_configs:
            if not detector_item.get("enabled", True):
                continue

            detector_type = detector_item.get("type", "").upper()
            raw_config = detector_item.get("config", {})

            try:
                detector_name, typed_config = parse_detector_config(
                    detector_type=detector_type,
                    raw_config=raw_config,
                )

                detector = get_detector(detector_name, typed_config)
                detectors.append(detector)

                config_json = typed_config.model_dump_json()
                info = _DetectorInfo(
                    detector_name=detector_name,
                    detector_type=detector_type,
                    config_json=config_json,
                )
                detector_infos.append((detector, info))

                logger.info("Initialized detector: %s", detector_name)
            except Exception as e:
                msg = f"Failed to initialize detector {detector_type}: {e}"
                logger.error(msg)
                init_warnings.append(msg)

        from .parsed_content_provider import ParsedContentProvider

        pipeline = cls(
            detectors=detectors,
            source=source,
            runner_id=runner_id,
            content_provider=ParsedContentProvider(source),
            worker_pool=worker_pool,
        )
        for detector, info in detector_infos:
            pipeline._register_detector_info(detector, info)
        pipeline.init_warnings = init_warnings
        return pipeline
