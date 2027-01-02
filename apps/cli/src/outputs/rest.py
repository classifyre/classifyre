from __future__ import annotations

import logging
import random
from typing import Any, Literal, cast
from urllib.parse import urljoin

import requests  # type: ignore[import-untyped]
from pydantic import BaseModel, ConfigDict, Field
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry  # type: ignore[import-untyped]

from ..pipeline.text_artifact import TextArtifact
from ..tags import TagProblems
from ..utils.process_secrets import internal_key
from .base import OutputRuntimeContext, OutputType, RelationshipReport

logger = logging.getLogger(__name__)

# Proves to the API that these write-backs come from a scan job it launched.
# The API has no user authentication, so the ingest endpoints are restricted to
# callers holding this shared secret; the API injects it into every CLI job's
# environment (Kubernetes job env, or inherited from the parent process on
# all-in-one image). Absent locally, where the API leaves the restriction disabled.
INTERNAL_KEY_HEADER = "X-Classifyre-Internal-Key"


def internal_key_headers() -> dict[str, str]:
    key = internal_key()
    return {INTERNAL_KEY_HEADER: key} if key else {}


class _JitteredRetry(Retry):
    """urllib3 Retry subclass that adds ±25 % multiplicative jitter to the
    computed backoff so that multiple concurrent CLI jobs do not all retry
    at exactly the same moment (thundering-herd mitigation).

    The jitter is applied *after* the standard exponential backoff formula
    and the backoff_max cap, so it never pushes the delay above
    backoff_max * 1.25.
    """

    _JITTER_FACTOR: float = 0.25

    def get_backoff_time(self) -> float:  # type: ignore[override]
        base = super().get_backoff_time()
        if base == 0:
            return 0.0
        lo = base * (1 - self._JITTER_FACTOR)
        hi = base * (1 + self._JITTER_FACTOR)
        return random.uniform(lo, hi)


# Retry policy for CLI → API REST calls.
#
# What we retry and why:
#   connect=8  — pod restarted / not yet ready (RemoteDisconnected, ConnectionReset,
#                ConnectTimeout). Request never reached the application.
#   read=8     — API is under load and slow to respond (ReadTimeout), i.e. it did
#                not answer within DEFAULT_REST_TIMEOUT_SEC. Safe to retry because
#                all endpoints are idempotent (bulk ingest is upsert-based,
#                status/findings updates are set-operations) — but note that a
#                retry re-uploads the whole body, which is why that budget is
#                generous rather than tight.
#   status=8   — transient HTTP errors from an overloaded or restarting API:
#                  408 Request Timeout   - API-level timeout
#                  429 Too Many Requests - rate-limited / backpressure
#                  502 Bad Gateway       - proxy has no upstream yet
#                  503 Service Unavail.  - under-pressure / pod not ready
#                  504 Gateway Timeout   - upstream took too long
#
# backoff_factor=2, backoff_max=60: exponential cap at 60 s, with ±25 % jitter
# (see _JitteredRetry). Approximate wait schedule between attempts:
#   attempt 1 → immediate (0 s)
#   attempt 2 → ~2 s
#   attempt 3 → ~4 s
#   attempt 4 → ~8 s
#   attempt 5 → ~16 s
#   attempt 6 → ~32 s
#   attempt 7 → ~60 s  (capped)
#   attempt 8+ → ~60 s (capped)
#
# Status retries are budgeted separately from — and much more generously than —
# connect/read, because the two failures mean opposite things. A connect/read
# failure is a broken request that will not fix itself by waiting much longer.
# A 503 is the API *deliberately* shedding an idempotent batch it wants us to
# send again (see AssetService.bulkIngest and CliBackpressureGuard); giving up
# on it discards ingested work, which is the one outcome backpressure exists to
# avoid. At 60 s per attempt past the ramp, _STATUS_RETRIES ≈ 30 minutes of
# patience: the CLI stalls under sustained pressure but the data still lands.
# Retry-After is honoured when the server sends it (urllib3 default), so the
# API can shorten or lengthen this on its own.
#
# total=None so the status budget is not silently capped by a smaller overall
# count — with total set, whichever limit is lowest wins.
#
# POST and PATCH are explicitly allowed: without this urllib3 only retries
# idempotent methods (GET/HEAD) by default.
_STATUS_RETRIES = 32

_RETRY_POLICY = _JitteredRetry(
    total=None,
    connect=8,
    read=8,
    status=_STATUS_RETRIES,
    other=8,
    backoff_factor=2,
    backoff_max=60,
    status_forcelist={408, 429, 502, 503, 504},
    allowed_methods={"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"},
    raise_on_status=False,
)


def _drop_none_recursive(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: _drop_none_recursive(item) for key, item in value.items() if item is not None}
    if isinstance(value, list):
        return [_drop_none_recursive(item) for item in value if item is not None]
    return value


class BulkIngestAssetsRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    runner_id: str = Field(serialization_alias="runnerId")
    assets: list[dict[str, Any]]
    finalize_run: bool = Field(False, serialization_alias="finalizeRun")
    skip_findings: bool = Field(False, serialization_alias="skipFindings")


class IngestEdge(BaseModel):
    """A source-derived relationship edge for the investigation graph.

    Identify endpoints by UUID (from_id / to_id) or by asset hash
    (from_hash / to_hash — the API resolves hashes to UUIDs).
    """

    model_config = ConfigDict(populate_by_name=True)

    from_type: str = Field(serialization_alias="fromType")
    from_id: str | None = Field(None, serialization_alias="fromId")
    from_hash: str | None = Field(None, serialization_alias="fromHash")
    from_urn: str | None = Field(None, serialization_alias="fromUrn")
    to_type: str = Field(serialization_alias="toType")
    to_id: str | None = Field(None, serialization_alias="toId")
    to_hash: str | None = Field(None, serialization_alias="toHash")
    to_urn: str | None = Field(None, serialization_alias="toUrn")
    relation_type: str = Field(serialization_alias="relationType")
    confidence: float = 1.0

    # ── Lineage ──────────────────────────────────────────────────────────
    #
    # All optional, so a CLI built before lineage existed still ingests against
    # a newer API, and a newer CLI still ingests against an older one. When
    # ``relation_class`` is absent the API derives it from ``relation_type``,
    # using the same table the backfill migration used.
    relation_class: str | None = Field(None, serialization_alias="relationClass")
    granularity: str | None = Field(None, serialization_alias="granularity")
    method: str | None = Field(None, serialization_alias="method")
    #: Column-level dependencies: ``[{downstream, upstreams[], transform, type}]``.
    #: A null ``downstream`` is an indirect dependency (an ORDER BY or a join
    #: key) recorded against the dataset rather than against every output column.
    field_mappings: list[dict[str, Any]] | None = Field(None, serialization_alias="fieldMappings")
    #: What this edge was read from: ``{sql, queryId, runId}``.
    evidence: dict[str, Any] | None = Field(None, serialization_alias="evidence")
    #: The job/query/notebook that moved the data, when one is known.
    via_id: str | None = Field(None, serialization_alias="viaId")
    via_urn: str | None = Field(None, serialization_alias="viaUrn")


class BulkIngestEdgesRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    edges: list[IngestEdge]
    #: Which source these hashes belong to. An asset hash is only unique per
    #: source, so without this the API has to guess which of two assets sharing
    #: a hash an edge meant. Cross-source targeting goes through a URN instead.
    source_id: str | None = Field(None, serialization_alias="sourceId")


class FinalizeIngestRunRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    runner_id: str = Field(serialization_alias="runnerId")
    seen_hashes: list[str] = Field(serialization_alias="seenHashes")
    # Sampling cursor to persist on the source for the next run (CUSTOM notebooks).
    # Omitted (None) when unchanged so the stored cursor is left untouched.
    sampling_cursor: dict[str, Any] | None = Field(None, serialization_alias="samplingCursor")
    # The settings fingerprint the run was started with, echoed back so the API
    # can record that those settings have now been scanned under.
    sampling_fingerprint: str | None = Field(None, serialization_alias="samplingFingerprint")
    # What the scan cache saved, so the run can report it.
    assets_skipped_cached: int | None = Field(None, serialization_alias="assetsSkippedCached")
    detector_runs_skipped: int | None = Field(None, serialization_alias="detectorRunsSkipped")
    # What happened to this run's lineage. See outputs.base.RelationshipReport:
    # a failed or lost relationship pass must downgrade the run, because a green
    # run with no edges is indistinguishable from a green run with edges.
    relationships_emitted: int | None = Field(None, serialization_alias="relationshipsEmitted")
    relationships_failed: int | None = Field(None, serialization_alias="relationshipsFailed")
    relationships_lost: int | None = Field(None, serialization_alias="relationshipsLost")
    relationships_dropped: int | None = Field(None, serialization_alias="relationshipsDropped")
    relationship_errors: list[str] | None = Field(None, serialization_alias="relationshipErrors")
    # "This run covered a slice of the source." Suppresses retirement: absence
    # from a cohort run is not evidence that an asset is gone.
    partial_coverage: bool | None = Field(None, serialization_alias="partialCoverage")
    discovery_complete: bool | None = Field(None, serialization_alias="discoveryComplete")
    # Per ctx.cohort(): keys each band visited, and the weights it ran with.
    cohort_stats: dict[str, Any] | None = Field(None, serialization_alias="cohortStats")
    # Detectors the circuit breaker disabled mid-run (scan-cache identity
    # keys). Their skipped assets carry breaker_open ERROR outcomes and were
    # never evaluated. The API remembers the keys while the sweep keeps
    # advancing; the first later run that completes with none of them degraded
    # restarts the sweep and retries the skipped work.
    detectors_degraded: list[str] | None = Field(None, serialization_alias="detectorsDegraded")
    # What went wrong with tags, once per tag and reason (src/tags/problems.py).
    tag_problems: list[dict[str, Any]] | None = Field(None, serialization_alias="tagProblems")


class UpdateRunnerStatusRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    status: Literal["COMPLETED", "ERROR"]
    error_message: str | None = Field(None, serialization_alias="errorMessage")


class ExternalRunnerResponse(BaseModel):
    id: str
    source_id: str = Field(validation_alias="sourceId")


# Applied to connection establishment only, kept short so a refused or
# unreachable API fails fast and is retried by _RETRY_POLICY. How long the API
# may then take to answer is a separate budget (timeout_sec, 5 min by default).
_CONNECT_TIMEOUT_SEC = 30


class RestOutputSink:
    output_type: OutputType = "rest"

    def __init__(
        self,
        context: OutputRuntimeContext,
        *,
        base_url: str,
        timeout_sec: int | None,
    ):
        self.context = context
        self.batch_size = context.batch_size
        self.base_url = base_url.rstrip("/")
        self.timeout_sec = timeout_sec
        self.session = requests.Session()
        # Disable keep-alive so stale pooled connections are never reused after
        # a pod restart or server-side keep-alive timeout.  Each request opens
        # a fresh TCP connection, which is cheap enough for our batch cadence.
        self.session.headers.update({"Connection": "close"})
        self.session.headers.update(internal_key_headers())
        adapter = HTTPAdapter(max_retries=_RETRY_POLICY)
        self.session.mount("http://", adapter)
        self.session.mount("https://", adapter)
        self._runner_id = context.runner_id
        self._seen_hashes: set[str] = set()
        self._sampling_cursor: dict[str, Any] | None = None
        self._sampling_fingerprint: str | None = None
        self._scan_cache_savings: tuple[int, int] | None = None
        self._partial_coverage: bool = False
        self._partial_coverage_reason: str = ""
        self._listing_complete: bool = False
        self._detectors_degraded: list[str] = []
        self._cohort_stats: dict[str, Any] | None = None
        self._known_column_checksums: dict[str, str] = {}
        self.relationship_report = RelationshipReport()
        # What the API found wrong with tags it was sent, until main.py adds
        # what this process found (finish() reports both).
        self.tag_problems = TagProblems()

    @property
    def known_column_checksums(self) -> dict[str, str]:
        """Map of assetHash -> stored checksum for assets already holding persisted columns."""
        return self._known_column_checksums

    def set_sampling_cursor(self, cursor: dict[str, Any] | None) -> None:
        """Record the sampling cursor to persist on finalize."""
        self._sampling_cursor = cursor

    def set_sampling_fingerprint(self, fingerprint: str | None) -> None:
        """Record the settings fingerprint this run was started with."""
        self._sampling_fingerprint = fingerprint

    def set_partial_coverage(self, reason: str = "") -> None:
        """Mark this run as having covered only part of the source."""
        self._partial_coverage = True
        if reason:
            self._partial_coverage_reason = str(reason)

    def set_listing_complete(self) -> None:
        """Mark that discovery named every object of the configured scope."""
        self._listing_complete = True

    def set_detectors_degraded(self, keys: list[str]) -> None:
        """Record detectors the breaker disabled mid-run, for the next run's sweep."""
        seen: set[str] = set(self._detectors_degraded)
        for key in keys:
            if key and key not in seen:
                seen.add(key)
                self._detectors_degraded.append(key)

    def set_cohort_stats(self, stats: dict[str, Any]) -> None:
        """Record what each cohort band visited, to report on finalize."""
        self._cohort_stats = dict(stats) if stats else None

    def set_scan_cache_savings(self, assets_skipped: int, detector_runs_skipped: int) -> None:
        """Record what the scan cache saved, to report on finalize."""
        self._scan_cache_savings = (assets_skipped, detector_runs_skipped)

    async def start(self) -> None:
        if not self.context.source_id:
            raise ValueError("REST output requires source_id")

        if self._runner_id:
            return

        if self.context.managed_runner:
            raise ValueError("managed_runner mode requires runner_id")

        payload = await self._request_json_async(
            "POST",
            f"/sources/{self.context.source_id}/runners/external",
        )
        response = ExternalRunnerResponse.model_validate(payload)
        self._runner_id = response.id
        logger.info("Created external runner %s for source %s", response.id, response.source_id)

    # Batching heuristic only — the API no longer caps request bodies, so this
    # bounds per-request memory/latency rather than avoiding a 413. A single
    # asset larger than this is still sent whole, in its own request.
    _MAX_BATCH_BYTES = 20 * 1024 * 1024  # 20 MB

    async def emit_batch(
        self, assets: list[dict[str, Any]], *, skip_findings: bool = False
    ) -> None:
        if not assets:
            return

        source_id = self._require_source_id()
        runner_id = self._require_runner_id()

        for asset in assets:
            hash_value = asset.get("hash")
            if hash_value is not None:
                self._seen_hashes.add(str(hash_value))

        for chunk in self._split_by_size(assets):
            cleaned_chunk = cast(list[dict[str, Any]], _drop_none_recursive(chunk))
            payload = BulkIngestAssetsRequest(
                runner_id=runner_id,
                assets=cleaned_chunk,
                finalize_run=False,
                skip_findings=skip_findings,
            )
            # A JSON tag may hold null on purpose, which the clean-up drops.
            for cleaned, asset in zip(cleaned_chunk, chunk, strict=True):
                if asset.get("asserted_tags"):
                    cleaned["asserted_tags"] = asset["asserted_tags"]
            result = await self._request_json_async(
                "POST",
                f"/sources/{source_id}/assets/bulk",
                payload.model_dump(mode="json", by_alias=True),
            )
            self.tag_problems.merge((result or {}).get("tagProblems") or [])

    async def emit_text_chunks(self, asset_hash: str, artifact: TextArtifact) -> None:
        """Send extracted text provenance; the API embeds it asynchronously.

        Prepared pictures and clips ride in the same request, because the API
        replaces everything it holds for the asset in one step.
        """
        source_id = self._require_source_id()
        body: dict[str, Any] = {"assetHash": asset_hash, "chunks": artifact.chunks}
        if artifact.media:
            body["media"] = artifact.media
        await self._request_json_async("POST", f"/sources/{source_id}/embeddings/chunks", body)

    async def fetch_embedding_plan(self) -> dict[str, Any]:
        """What this workspace wants prepared for embedding besides text.

        Asked once per run. An API that predates the endpoint answers 404, and
        any failure here means the same thing: prepare no media, and embed the
        text as every scan before this did.
        """
        try:
            return await self._request_json_async("GET", "/embeddings/collection")
        except Exception as exc:
            logger.info("No embedding collection plan (%s); embedding text only", exc)
            return {}

    def _split_by_size(self, assets: list[dict[str, Any]]) -> list[list[dict[str, Any]]]:
        """Split assets into chunks that each stay under _MAX_BATCH_BYTES."""
        import json as _json

        chunks: list[list[dict[str, Any]]] = []
        current: list[dict[str, Any]] = []
        current_bytes = 0

        for asset in assets:
            asset_bytes = len(_json.dumps(asset, ensure_ascii=False).encode())
            if current and current_bytes + asset_bytes > self._MAX_BATCH_BYTES:
                chunks.append(current)
                current = []
                current_bytes = 0
            current.append(asset)
            current_bytes += asset_bytes

        if current:
            chunks.append(current)

        return chunks

    async def finish(self) -> None:
        source_id = self._require_source_id()
        runner_id = self._require_runner_id()

        savings = self._scan_cache_savings
        lineage = self.relationship_report
        payload = FinalizeIngestRunRequest(
            runner_id=runner_id,
            seen_hashes=sorted(self._seen_hashes),
            sampling_cursor=self._sampling_cursor,
            sampling_fingerprint=self._sampling_fingerprint,
            assets_skipped_cached=savings[0] if savings else None,
            detector_runs_skipped=savings[1] if savings else None,
            # Sent even when zero: "this run emitted edges and lost none" is a
            # different claim from "this run never reported on its lineage",
            # and only the first should let a run finish as COMPLETED.
            relationships_emitted=lineage.emitted,
            relationships_failed=lineage.failed,
            relationships_lost=lineage.lost,
            relationships_dropped=lineage.dropped,
            relationship_errors=lineage.errors or None,
            partial_coverage=True if self._partial_coverage else None,
            discovery_complete=True if self._listing_complete else None,
            cohort_stats=self._cohort_stats,
            detectors_degraded=self._detectors_degraded or None,
            tag_problems=self.tag_problems.items() or None,
        )
        await self._request_json_async(
            "POST",
            f"/sources/{source_id}/assets/finalize",
            payload.model_dump(mode="json", by_alias=True, exclude_none=True),
        )

        status_payload = UpdateRunnerStatusRequest(status="COMPLETED")
        await self._request_json_async(
            "PATCH",
            f"/runners/{runner_id}/status",
            status_payload.model_dump(mode="json"),
        )

    async def fail(self, error: Exception) -> None:
        if not self._runner_id:
            return

        # Defense in depth: the caller already redacts known recipe values,
        # but the sink is the last point before the message is stored on the
        # run record, so credential-shaped patterns are hidden here as well.
        from ..utils.redaction import redact_generic

        error_message = redact_generic(f"{type(error).__name__}: {error}")
        try:
            payload = UpdateRunnerStatusRequest(status="ERROR", error_message=error_message)
            await self._request_json_async(
                "PATCH",
                f"/runners/{self._runner_id}/status",
                payload.model_dump(mode="json", by_alias=True, exclude_none=True),
            )
        except Exception as update_error:
            logger.warning(
                "Failed to update runner status to ERROR after failure %s: %s",
                redact_generic(str(error)),
                redact_generic(str(update_error)),
            )

    async def emit_edges(self, edges: list[IngestEdge]) -> dict[str, Any]:
        """Bulk-upsert source-derived relationship edges to the investigation graph.

        Idempotent — safe to call repeatedly with overlapping data, which is
        what makes mid-scan flushing safe.

        Returns the API's tally: ``upserted`` written, ``external`` parked
        against a URN whose asset has not been ingested yet, and ``dropped``
        thrown away because an endpoint could not be resolved at all. The caller
        logs it; a silent zero here used to be indistinguishable from success.

        A chunk the API refused outright is counted under ``lost`` — those edges
        were assembled and then could not be sent, which is a different failure
        from an endpoint the API could not resolve. Booking them as ``dropped``
        (the bucket that is "expected in small numbers") once hid a total
        lineage loss behind a green run.
        """
        totals: dict[str, Any] = {"upserted": 0, "external": 0, "dropped": 0, "lost": 0}
        errors: list[str] = []
        if not edges:
            return totals

        _edge_batch = 500
        for i in range(0, len(edges), _edge_batch):
            chunk = edges[i : i + _edge_batch]
            payload = BulkIngestEdgesRequest(edges=chunk, source_id=self.context.source_id)
            try:
                response = await self._request_json_async(
                    "POST",
                    "/graph/edges",
                    payload.model_dump(mode="json", by_alias=True),
                )
                if isinstance(response, dict):
                    for key in ("upserted", "external", "dropped"):
                        value = response.get(key)
                        if isinstance(value, int):
                            totals[key] += value
                logger.debug("Emitted %d source-derived edges to graph", len(chunk))
            except Exception as exc:
                # Edge emission is best-effort: log and continue — but a chunk
                # the API rejected is lost, not dropped, so the run is
                # downgraded rather than reporting an unqualified success.
                # Redacted: these messages land on the run record.
                from ..utils.redaction import redact_generic as _redact_generic

                totals["lost"] += len(chunk)
                message = _redact_generic(f"{type(exc).__name__}: {exc}")
                if message not in errors:
                    errors.append(message)
                logger.warning("Failed to emit edges to graph: %s", _redact_generic(str(exc)))
        if errors:
            totals["errors"] = errors
        return totals

    async def register_discovered_assets(
        self,
        hashes: list[str],
        *,
        include_scan_cache: bool = False,
        include_column_checksums: bool = False,
    ) -> list[dict[str, Any]]:
        """Register discovered hashes, optionally collecting their prior state.

        The prior state has to be read here and nowhere later: the Phase 1 stub
        ingest that follows overwrites ``Asset.checksum`` with the incoming value,
        so a comparison made after it would match the new checksum against itself
        and skip every asset.
        """
        runner_id = self._require_runner_id()
        cache: list[dict[str, Any]] = []
        for i in range(0, len(hashes), 500):
            chunk = hashes[i : i + 500]
            body: dict[str, Any] = {"assetHashes": chunk}
            if include_scan_cache:
                body["includeScanCache"] = True
            if include_column_checksums:
                body["includeColumnChecksums"] = True
            response = await self._request_json_async(
                "POST",
                f"/runners/{runner_id}/assets/discover",
                body,
            )
            if not isinstance(response, dict):
                continue
            if include_scan_cache:
                entries = response.get("cache")
                if isinstance(entries, list):
                    cache.extend(entry for entry in entries if isinstance(entry, dict))
            if include_column_checksums:
                col_map = response.get("columnChecksums")
                if isinstance(col_map, dict):
                    for asset_hash, stored_checksum in col_map.items():
                        if isinstance(asset_hash, str) and isinstance(stored_checksum, str):
                            self._known_column_checksums[asset_hash] = stored_checksum
        return cache

    async def update_asset_status(
        self,
        asset_hash: str,
        status: str,
        *,
        error_message: str | None = None,
        findings_total: int | None = None,
        findings_by_severity: dict[str, int] | None = None,
        findings_by_detector: dict[str, dict[str, int]] | None = None,
        cache_hit: bool = False,
    ) -> None:
        runner_id = self._require_runner_id()
        item: dict[str, Any] = {"assetHash": asset_hash, "status": status}
        if error_message is not None:
            item["errorMessage"] = error_message[:2000]
        if findings_total is not None:
            item["findingsTotal"] = findings_total
        if findings_by_severity is not None:
            item["findingsBySeverity"] = findings_by_severity
        if findings_by_detector is not None:
            item["findingsByDetector"] = findings_by_detector
        if cache_hit:
            item["cacheHit"] = True
        await self._request_json_async(
            "PATCH",
            f"/runners/{runner_id}/assets/status",
            {"assets": [item]},
        )

    async def update_asset_statuses_bulk(
        self,
        asset_hashes: list[str],
        status: str,
    ) -> None:
        """Batch-update many runner assets to the same status (e.g. ``SKIPPED``)."""
        if not asset_hashes:
            return
        runner_id = self._require_runner_id()
        for i in range(0, len(asset_hashes), 500):
            chunk = asset_hashes[i : i + 500]
            await self._request_json_async(
                "PATCH",
                f"/runners/{runner_id}/assets/status",
                {"assets": [{"assetHash": asset_hash, "status": status} for asset_hash in chunk]},
            )

    def _require_source_id(self) -> str:
        source_id = self.context.source_id
        if not source_id:
            raise ValueError("source_id is required for REST output")
        return source_id

    def _require_runner_id(self) -> str:
        if not self._runner_id:
            raise ValueError("runner_id is required for REST output")
        return self._runner_id

    async def _request_json_async(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Offload blocking HTTP + urllib3 retry sleeps off the asyncio event loop."""
        import asyncio

        return await asyncio.to_thread(self._request_json, method, path, payload)

    def _request_json(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        url = urljoin(f"{self.base_url}/", path.lstrip("/"))
        response = self.session.request(
            method=method,
            url=url,
            json=payload,
            # (connect, read): the read budget is the API's whole processing
            # time, not just the first byte. None waits indefinitely.
            timeout=(_CONNECT_TIMEOUT_SEC, self.timeout_sec),
        )

        if response.status_code >= 400:
            from ..utils.redaction import redact_generic as _redact_generic2

            body_preview = _redact_generic2(response.text.strip()[:400])
            raise RuntimeError(
                f"REST output request failed ({method} {url}): "
                f"{response.status_code} {response.reason} {body_preview}"
            )

        if not response.text.strip():
            return {}

        try:
            parsed = response.json()
        except ValueError:
            return {}

        if not isinstance(parsed, dict):
            raise RuntimeError(f"Expected JSON object response from {method} {url}")

        return cast(dict[str, Any], parsed)
