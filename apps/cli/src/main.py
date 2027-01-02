import argparse
import asyncio
import json
import logging
import os
import re
import sys
import tempfile
from pathlib import Path
from typing import Any, cast

# Must run before anything that imports torch (docling does, transitively via
# the source and parser modules below): torch reads this configuration at
# import time, so a later call would have no effect. See torch_runtime.
from .utils.torch_runtime import configure_torch_runtime

configure_torch_runtime()

from .tags import NOTES, TagProblems, problem_text  # noqa: E402
from .utils.process_secrets import consume_request_file, protect_process  # noqa: E402
from .utils.redaction import Redactor, redact_generic, sanitize_for_logging  # noqa: E402

logger = logging.getLogger(__name__)
_SURROGATE_RE = re.compile(r"[\ud800-\udfff]")


_TIMEOUT_PHRASES = ("timed out", "timeout", "connection reset", "errno 110", "connection refused")
_TIMEOUT_MYSQL_CODES = {2003, 2006, 2013}
_TEXT_CHUNK_EMIT_ATTEMPTS = 3


def _is_timeout_error(exc: BaseException) -> bool:
    """Return True when exc represents a connection/read timeout or unreachable host."""
    exc_str = str(exc).lower()
    if any(phrase in exc_str for phrase in _TIMEOUT_PHRASES):
        return True
    if "timeout" in type(exc).__name__.lower():
        return True
    args = getattr(exc, "args", ())
    if args and isinstance(args[0], int) and args[0] in _TIMEOUT_MYSQL_CODES:
        return True
    return False


def _sanitize_for_json(value: Any) -> Any:
    """Recursively replace isolated surrogate code points before JSON encoding."""
    if isinstance(value, str):
        return _SURROGATE_RE.sub("\ufffd", value)
    if isinstance(value, list):
        return [_sanitize_for_json(item) for item in value]
    if isinstance(value, dict):
        return {key: _sanitize_for_json(item) for key, item in value.items()}
    return value


def _safe_text(text: Any, redactor: Redactor | None) -> str:
    """Render ``text`` for logs or stored run errors without secrets.

    Value-based redaction (exact ``masked`` leaves from the recipe) runs
    first, then credential-shaped patterns, so short secrets and
    driver-echoed connection strings are hidden even when the exact value
    is unknown.
    """
    raw = text if isinstance(text, str) else str(text)
    if redactor is not None:
        raw = redactor.redact(raw)
    return redact_generic(raw)


def _safe_error_copy(exc: Exception, redactor: Redactor | None) -> Exception:
    """Copy ``exc`` with redacted args so ``str()`` of it is log-safe.

    Preserves the exception type name used by ``sink.fail()``. Falls back
    to a plain RuntimeError when the copy cannot be made.
    """
    import copy as _copy

    try:
        clone = _copy.copy(exc)
        clone.args = tuple(
            _safe_text(arg, redactor) if isinstance(arg, str) else arg for arg in exc.args
        )
        return clone
    except Exception:
        return RuntimeError(_safe_text(exc, redactor))


def _log_debug_traceback(
    log: Any, message: str, exc: BaseException, redactor: Redactor | None
) -> None:
    """Log a traceback at debug without leaking secrets through exc_info.

    ``logger.debug(..., exc_info=True)`` formats the original exception,
    bypassing any redaction. Formatting first and redacting the text keeps
    the traceback useful while hiding credential values.
    """
    import traceback as _traceback

    formatted = "".join(_traceback.format_exception(type(exc), exc, exc.__traceback__))
    log.debug("%s\n%s", message, _safe_text(formatted, redactor))


async def _emit_text_chunks_with_retry(
    sink: Any,
    asset_hash: str,
    artifact: Any,
    *,
    attempts: int = _TEXT_CHUNK_EMIT_ATTEMPTS,
) -> None:
    """Persist chunk provenance, retrying transient API failures.

    The caller keeps the already-persisted asset successful, but propagates a
    final failure at run level so missing chunks/embeddings cannot look healthy.
    """
    for attempt in range(1, attempts + 1):
        try:
            await sink.emit_text_chunks(asset_hash, artifact)
            return
        except Exception:
            if attempt == attempts:
                raise
            logger.warning(
                "Text-chunk emission failed for asset %s (attempt %d/%d); retrying",
                asset_hash,
                attempt,
                attempts,
            )
            await asyncio.sleep(0.25 * (2 ** (attempt - 1)))


def setup_logging() -> None:
    """Configure the logging facility."""
    logging.basicConfig(
        level=logging.INFO,
        format="%(levelname)s:%(name)s: %(message)s",
        stream=sys.stderr,
    )


def load_local_env() -> None:
    """
    Load KEY=VALUE pairs from .env in the current working directory.
    Existing process environment values take precedence.
    """
    env_path = Path(".env")
    if not env_path.exists():
        return

    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            if not key or key in os.environ:
                continue
            cleaned = value.strip().strip('"').strip("'")
            os.environ[key] = cleaned
    except Exception as exc:
        logger.warning("Failed to load .env file: %s", exc)


def load_recipe(recipe_path: str) -> dict[str, Any]:
    path = Path(recipe_path)
    if not path.exists():
        logger.error("Recipe file not found at %s", recipe_path)
        sys.exit(1)

    with path.open("r", encoding="utf-8") as f:
        try:
            data = json.load(f)
            if not isinstance(data, dict):
                logger.error("Recipe JSON must be an object at top level")
                sys.exit(1)
            return cast(dict[str, Any], data)
        except json.JSONDecodeError as e:
            logger.error("Invalid JSON in recipe file: %s", e)
            sys.exit(1)


def _compute_findings_counts(
    findings: list[Any],
) -> tuple[int, dict[str, int], dict[str, dict[str, int]]]:
    """Return (total, by_severity, by_detector) counts from a findings list.

    Custom detectors are bucketed by their own key, not by the bare ``CUSTOM``
    enum. Every user-authored detector used to collapse into one row reading
    "CUSTOM 2", which says nothing about which of them fired -- and the whole
    point of a custom detector is that the user named it. The key is prefixed so
    the reader can tell a detector bucket from a built-in one and resolve it to
    a title, and so rows written before this change (plain ``CUSTOM``) still
    render sensibly.
    """
    by_severity: dict[str, int] = {}
    by_detector: dict[str, dict[str, int]] = {}

    for f in findings:
        severity = str(getattr(f, "severity", None) or "UNKNOWN")
        detector = str(getattr(f, "detector_type", None) or "UNKNOWN")
        custom_key = getattr(f, "custom_detector_key", None)
        if detector == "CUSTOM" and custom_key:
            detector = f"CUSTOM:{custom_key}"

        by_severity[severity] = by_severity.get(severity, 0) + 1

        entry = by_detector.setdefault(detector, {"total": 0})
        entry["total"] += 1
        entry[severity] = entry.get(severity, 0) + 1

    return len(findings), by_severity, by_detector


def _asset_to_payload(asset: Any) -> dict[str, Any]:
    if hasattr(asset, "model_dump"):
        payload = asset.model_dump(mode="json", exclude_none=True)
        if isinstance(payload, dict):
            return cast(dict[str, Any], payload)
        raise TypeError(f"model_dump() must return dict, got {type(payload)}")
    if isinstance(asset, dict):
        return cast(dict[str, Any], asset)
    raise TypeError(f"Unsupported asset payload type: {type(asset)}")


def _report_tag_problems(source: Any, sink: Any, redactor: Redactor | None) -> None:
    """Say once per tag and reason what went wrong with tags, in the log and on the run.

    A person who set another value than the notebook is no problem, only worth
    knowing, so those lines are not warnings.
    """
    # Not `or`: an empty list is false, and the sink has to get what is added.
    problems = getattr(sink, "tag_problems", None)
    if problems is None:
        problems = TagProblems()
    problems.merge(source.tag_problems.items())
    for problem in problems.items():
        level = logging.INFO if problem["reason"] in NOTES else logging.WARNING
        logger.log(level, "%s", _safe_text(problem_text(problem), redactor))


async def _flush_buffered_edges(source: Any, sink: Any, redactor: Redactor | None = None) -> None:
    """Emit edges buffered so far, without asking for end-of-run relationships.

    Augmentation can produce an edge per asset; holding a whole scan's lineage
    until the end is how a chatty notebook turns into an OOM. This drains only
    what ``add_edge`` buffered — it must NOT call ``collect_relationships()``,
    which is end-of-run by contract (an incomplete picture to draw conclusions
    from mid-scan).
    """
    if not hasattr(sink, "emit_edges") or not hasattr(source, "drain_edges"):
        return
    try:
        edges = source.drain_edges()
    except Exception as drain_error:
        logger.warning(
            "Could not drain buffered edges (non-fatal): %s",
            _safe_text(drain_error, redactor),
        )
        return
    if not edges:
        return
    report = sink.relationship_report if hasattr(sink, "relationship_report") else None
    try:
        result = await sink.emit_edges(edges)
    except Exception as emit_error:
        logger.warning(
            "Buffered relationship emission failed, %d edge(s) lost (non-fatal): %s",
            len(edges),
            _safe_text(emit_error, redactor),
        )
        if report is not None:
            report.record_lost(
                len(edges),
                _safe_text(f"{type(emit_error).__name__}: {emit_error}", redactor),
            )
        return
    tally = result if isinstance(result, dict) else {}
    if report is not None:
        report.record_emitted(
            emitted=(tally.get("emitted", len(edges)) or 0),
            dropped=(tally.get("dropped", 0) or 0),
        )


async def _emit_relationships(
    source: Any,
    sink: Any,
    *,
    partial: bool = False,
    redactor: Redactor | None = None,
) -> None:
    """Send everything the connector learned about how its assets relate.

    Two sources, one flush: edges buffered mid-scan via ``add_edge`` and edges a
    connector can only assemble at the end via ``collect_relationships``.

    Best-effort by design — a connector that cannot describe its relationships
    should still deliver its assets — but *loudly* best-effort. Edge loss used
    to be invisible at three separate layers, so a scan could report success
    having silently produced no lineage at all. Anything lost is counted here
    and handed to the sink, which carries it into the run record so the run
    stops reporting an unqualified success (see ``set_relationship_losses``).
    """
    if not hasattr(sink, "emit_edges"):
        return

    report = sink.relationship_report if hasattr(sink, "relationship_report") else None

    edges: list[Any] = []
    try:
        if hasattr(source, "drain_edges"):
            edges.extend(source.drain_edges())
        # A partial run never reaches the end of extraction, so asking a
        # connector to assemble end-of-run relationships would give it an
        # incomplete picture to draw conclusions from.
        if not partial and hasattr(source, "collect_relationships"):
            collected = await source.collect_relationships()
            if collected:
                edges.extend(collected)
    except Exception as collect_error:
        # The connector's relationship code raised. How many edges that cost is
        # unknowable — it never got to say — so this is counted as one failed
        # relationship pass rather than as N lost edges.
        logger.warning(
            "Could not collect relationships (non-fatal): %s",
            _safe_text(collect_error, redactor),
        )
        if report is not None:
            report.record_failure(
                _safe_text(f"{type(collect_error).__name__}: {collect_error}", redactor),
            )

    # A connector that declares relationships() but produced nothing is not the
    # same as one that has no lineage to declare, and the difference is exactly
    # the failure mode this reporting exists for: an exception inside
    # relationships() used to leave a green run with zero edges.
    if report is not None and not edges and _declares_relationships(source):
        report.record_empty()

    if not edges:
        return

    try:
        result = await sink.emit_edges(edges)
    except Exception as emit_error:
        logger.warning(
            "Relationship emission failed, %d edge(s) lost (non-fatal): %s",
            len(edges),
            _safe_text(emit_error, redactor),
        )
        if report is not None:
            report.record_lost(
                len(edges),
                _safe_text(f"{type(emit_error).__name__}: {emit_error}", redactor),
            )
        return

    tally = result if isinstance(result, dict) else {}
    unresolved = tally.get("dropped", 0) or 0
    # Edges the sink assembled and then could not send. Same class of loss as
    # emit_edges() raising outright — it just failed per chunk instead of for
    # the whole batch, so it has to reach the same counter.
    lost = tally.get("lost", 0) or 0
    if report is not None:
        report.record_emitted(
            emitted=max(0, len(edges) - unresolved - lost),
            dropped=unresolved,
        )
        if lost:
            errors = tally.get("errors")
            detail = "; ".join(errors) if isinstance(errors, list) and errors else "rejected by API"
            report.record_lost(lost, detail)
    logger.info(
        "Emitted %d relationship edge(s)%s%s%s",
        max(0, len(edges) - unresolved - lost),
        " (partial run)" if partial else "",
        f"; {unresolved} had an endpoint the API could not resolve" if unresolved else "",
        f"; {lost} could not be sent" if lost else "",
    )


def _declares_relationships(source: Any) -> bool:
    """Whether this connector claims to describe relationships at all."""
    declares = getattr(source, "declares_relationships", None)
    if callable(declares):
        try:
            return bool(declares())
        except Exception:  # pragma: no cover - a probe must never fail a scan
            return False
    return hasattr(source, "collect_relationships")


def _check_storage(check: dict[str, Any], recipe: dict[str, Any], result: dict[str, Any]) -> None:
    """Store a small file where the API says, the way jobs store results; or
    read the table it made in a database, the way queries read them."""
    from .utils.file_transfer import TransferError, put_file

    with tempfile.TemporaryDirectory() as folder:
        file = Path(folder) / "check"
        if check.get("table"):
            from .workflow.tables import read_table

            try:
                read_table(recipe, check["table"], file)
            except RuntimeError as exc:
                result.update(status="FAILURE", message=f"A table cannot be read back: {exc}")
            return
        file.write_text(str(check["text"]), encoding="utf-8")
        try:
            put_file(lambda: check["target"], file)
        except TransferError as exc:
            result.update(status="FAILURE", message=str(exc))


async def run_command_async(args: argparse.Namespace, recipe: dict[str, Any]) -> None:
    """Initialize the source and execute the specified command."""
    runner_id = args.runner_id or os.environ.get("RUNNER_ID") or "local-run"
    source_id = args.source_id or os.environ.get("SOURCE_ID")
    if source_id:
        os.environ["SOURCE_ID"] = source_id
    if getattr(args, "output_rest_url", None):
        # Sources such as SANDBOX use the same managed-job API base URL as the
        # REST output sink to list and stream their input content.
        os.environ["CLASSIFYRE_OUTPUT_REST_URL"] = args.output_rest_url

    # The run's augmentation session, when the recipe enables it. Assigned
    # before phase 2; every later use is None-guarded.
    augmentation: Any = None
    # Held at this scope so the finally below can stop code detectors' child
    # processes however the run ends.
    detector_pipeline: Any = None

    # Built before any logging or error formatting: every message below that
    # touches the recipe, a driver error, or a notebook verdict goes through
    # it, so secrets never reach runner logs or stored run errors.
    redactor = Redactor.from_recipe(recipe)
    storage_check = getattr(args, "storage_check", None)

    try:
        from .sources import get_source

        try:
            source = get_source(recipe, source_id=source_id, runner_id=runner_id)
        except ValueError as e:
            logger.error("Failed to initialize source: %s", _safe_text(e, redactor))
            sys.exit(1)

        try:
            if args.command == "test":
                result = source.test_connection()
                if storage_check and result.get("status") == "SUCCESS":
                    _check_storage(storage_check, recipe, result)
                logger.info("Validating test connection output...")
                try:
                    from .utils.validation import validate_test_connection

                    validate_test_connection(result)
                    logger.info("Test connection output is valid")
                except Exception as validation_error:
                    logger.warning(
                        "Test connection output validation failed: %s",
                        _safe_text(validation_error, redactor),
                    )

                print(
                    json.dumps(
                        sanitize_for_logging(result, redactor),
                        indent=2,
                    )
                )
                if result.get("status") == "FAILURE":
                    sys.exit(1)

            elif args.command == "discover":
                result = source.test_connection()
                if result.get("status") == "FAILURE":
                    logger.error(
                        "Aborting: Connection test failed: %s",
                        _safe_text(result.get("message"), redactor),
                    )
                    sys.exit(1)

                logger.info("Discovering resources...")
                data = source.discover()
                print(
                    json.dumps(
                        sanitize_for_logging(data, redactor),
                        indent=2,
                    )
                )

            elif args.command == "extract":
                result = source.test_connection()
                if result.get("status") == "FAILURE":
                    msg = result.get("message", "")
                    logger.error(
                        "Aborting: Connection test failed: %s",
                        _safe_text(msg, redactor),
                    )
                    sys.exit(1)

                logger.info("Starting extraction...")
                from .outputs import create_output_sink

                sink = create_output_sink(args)
                sink_started = False

                try:
                    await sink.start()
                    sink_started = True

                    from .pipeline.detector_pipeline import DetectorPipeline
                    from .pipeline.worker_pool import (
                        ML_WORKER_MB,
                        DetectorWorkerPool,
                        compute_pool_workers,
                        recipe_has_ml_custom_detectors,
                    )

                    # ML-backed custom detectors load a model copy per worker process.
                    pool_workers = compute_pool_workers(
                        override=args.max_pool_workers,
                        per_worker_mb=ML_WORKER_MB
                        if recipe_has_ml_custom_detectors(recipe)
                        else 1024,
                    )
                    worker_pool: DetectorWorkerPool | None = None

                    pipeline = DetectorPipeline.from_recipe(
                        recipe,
                        source,
                        runner_id,
                    )
                    has_detectors = bool(pipeline.detectors)
                    detector_pipeline = pipeline

                    if has_detectors:
                        # Warm this run's optional dependency groups once, here in
                        # the parent process, before the worker pool spawns — so the
                        # pool's worker processes don't each race on their own
                        # `uv sync` against the shared venv. Best-effort: the
                        # lock-protected require_module path remains the safety net.
                        from .utils.dependency_groups import recipe_uv_groups
                        from .utils.uv_sync import warm_groups

                        warm = recipe_uv_groups(recipe)
                        if warm:
                            logger.info(
                                "Warming optional dependency groups: %s",
                                ", ".join(sorted(warm)),
                            )
                            warm_ok, warm_detail = warm_groups(warm)
                            if not warm_ok:
                                logger.warning(
                                    "Dependency warm-up incomplete (workers will retry): %s",
                                    _safe_text(warm_detail, redactor),
                                )

                        worker_pool = DetectorWorkerPool(max_workers=pool_workers)
                        pipeline = DetectorPipeline.from_recipe(
                            recipe,
                            source,
                            runner_id,
                            worker_pool=worker_pool,
                        )
                        detector_pipeline = pipeline

                    from .pipeline.asset_payload_server import AssetPayloadServer
                    from .pipeline.payload_window import PayloadWindowStore
                    from .pipeline.scan_cache import ScanCache

                    # Bounds how much of each asset a run reads, not just how many
                    # assets it reads. The scan cache consults it before skipping,
                    # so a part-scanned payload is never mistaken for a finished one.
                    payload_windows = PayloadWindowStore.from_recipe(recipe)
                    if payload_windows.enabled:
                        logger.info(
                            "Payload sampling active (%s): tabular assets are read %d rows per run",
                            payload_windows.strategy,
                            payload_windows.rows_per_page,
                        )
                    source.attach_payload_windows(payload_windows)

                    # Augmentation runs per asset, after extraction and before
                    # detection. Built here so setup() (lookup tables, package
                    # installs) happens once; attached to the source so tags
                    # and edges land in their generic homes. None when the
                    # recipe does not enable it — provably inert.
                    from .augmentation.session import AugmentationSession

                    augmentation = AugmentationSession.from_recipe(recipe, source)
                    if augmentation is not None:
                        source.attach_augmentation(augmentation)
                        await augmentation.startup()

                    scan_cache = ScanCache(recipe, source, payload_windows=payload_windows)

                    # What the workspace embeds besides text follows its
                    # embedding model, so the API says and the run asks once.
                    # The pipeline prepares that media; the scan cache uses the
                    # same plan to know which unchanged assets still owe theirs.
                    if hasattr(sink, "fetch_embedding_plan"):
                        from .pipeline.media_artifact import EmbeddingPlan

                        embedding_plan = EmbeddingPlan.from_payload(
                            await sink.fetch_embedding_plan()
                        )
                        if embedding_plan.collects_media:
                            logger.info(
                                "Preparing media for embedding: %s",
                                ", ".join(sorted(embedding_plan.media)),
                            )
                        pipeline.set_embedding_plan(embedding_plan)
                        scan_cache.set_embedding_plan(embedding_plan)
                    if scan_cache.enabled:
                        logger.info(
                            "Scan cache active (verify=%s): unchanged assets and"
                            " unchanged detectors will be skipped",
                            scan_cache.verify,
                        )

                    # --- Phase 1: Discovery ---
                    source.set_discovery_only(True)
                    all_stubs: list[Any] = []
                    total_assets = 0
                    output_batch_count = 0

                    async def _register_and_emit_stubs(raw_batch: list[Any]) -> None:
                        nonlocal output_batch_count
                        stub_batch = [_asset_to_payload(asset) for asset in raw_batch]
                        for stub in stub_batch:
                            stub["findings"] = []
                        for asset in raw_batch:
                            payload_windows.bind(asset)

                        # Register BEFORE ingesting so runner_assets exists for
                        # CREATED change_type stamping and prior scan-cache
                        # state is read before ingest overwrites checksums.
                        hashes = [s["hash"] for s in stub_batch if s.get("hash")]
                        if hasattr(sink, "register_discovered_assets") and hashes:
                            register_kwargs: dict[str, Any] = {
                                "include_scan_cache": scan_cache.enabled,
                            }
                            if hasattr(sink, "known_column_checksums"):
                                register_kwargs["include_column_checksums"] = True
                            prior = await sink.register_discovered_assets(
                                hashes,
                                **register_kwargs,
                            )
                            scan_cache.record_prior(prior)

                        await sink.emit_batch(stub_batch, skip_findings=True)
                        output_batch_count += 1

                    # Batch discovery stubs up to 250 items and await each upload
                    # directly so assets reach the API during listing even when
                    # extract_raw() performs synchronous I/O. Send the first page
                    # immediately so the UI and Data Query populate right away,
                    # and flush any buffered stubs if listing fails midway.
                    discovery_batch_size = max(250, int(getattr(source, "BATCH_SIZE", 50) or 50))
                    pending_discovery: list[Any] = []
                    first_batch_sent = False

                    async def _flush_pending_discovery() -> None:
                        while pending_discovery:
                            chunk = pending_discovery[:discovery_batch_size]
                            del pending_discovery[:discovery_batch_size]
                            await _register_and_emit_stubs(chunk)

                    try:
                        async for raw_batch in source.extract_raw():
                            if not raw_batch:
                                continue
                            batch_size = len(raw_batch)
                            total_assets += batch_size
                            all_stubs.extend(raw_batch)
                            if not first_batch_sent:
                                first_batch_sent = True
                                await _register_and_emit_stubs(raw_batch)
                            else:
                                pending_discovery.extend(raw_batch)
                                while len(pending_discovery) >= discovery_batch_size:
                                    chunk = pending_discovery[:discovery_batch_size]
                                    del pending_discovery[:discovery_batch_size]
                                    await _register_and_emit_stubs(chunk)
                            logger.info(
                                "Discovered %s assets (total: %s)",
                                batch_size,
                                total_assets,
                            )
                        await _flush_pending_discovery()
                    except BaseException:
                        if pending_discovery:
                            try:
                                await _flush_pending_discovery()
                            except Exception:
                                logger.warning(
                                    "Failed to flush %d discovered stub(s) after listing error",
                                    len(pending_discovery),
                                    exc_info=True,
                                )
                        raise

                    source.set_discovery_only(False)
                    logger.info("Phase 1 complete: %d assets discovered", total_assets)

                    # --- Phase 1.5: Centralized Asset Sampling ---
                    from .pipeline.asset_sampler import select_assets_for_processing
                    from .pipeline.content_phase import plan_content_phase

                    content_phase = plan_content_phase(
                        source=source,
                        detectors=pipeline.detectors,
                        detector_init_warnings=pipeline.init_warnings,
                        augmentation=augmentation,
                    )
                    if content_phase.run:
                        selection = select_assets_for_processing(source, all_stubs)
                        selected_assets = list(selection.selected)
                        skipped_by_sampling = selection.skipped
                    else:
                        # Nothing would read the content, so Phase 1 is the
                        # whole scan: no child expansion, no Phase 2. Every
                        # asset takes the SKIPPED path below (discovered, not
                        # content-scanned), which keeps existing findings.
                        selected_assets = []
                        skipped_by_sampling = list(all_stubs)
                        logger.info(
                            "Skipping content phases (%s): %d asset(s) recorded from discovery",
                            content_phase.reason,
                            len(skipped_by_sampling),
                        )
                    if skipped_by_sampling:
                        if content_phase.run:
                            logger.info(
                                "Sampling (%s): %d asset(s) selected for processing, %d skipped",
                                payload_windows.strategy,
                                len(selected_assets),
                                len(skipped_by_sampling),
                            )
                        skipped_hashes = [
                            str(a.hash) for a in skipped_by_sampling if getattr(a, "hash", None)
                        ]
                        if hasattr(sink, "update_asset_statuses_bulk") and skipped_hashes:
                            await sink.update_asset_statuses_bulk(skipped_hashes, "SKIPPED")
                        elif hasattr(sink, "update_asset_status"):
                            for skipped_hash in skipped_hashes:
                                await sink.update_asset_status(skipped_hash, "SKIPPED")
                        # Phase 1.5b: bounded schema-only probe for skipped tabular
                        # files missing stored columns (or changed since last probe)
                        # so SQL connections see columns without delaying Phase 1.
                        known_col_checksums = getattr(sink, "known_column_checksums", None)
                        updated_skipped = await source.prepare_skipped_asset_schemas(
                            skipped_by_sampling,
                            known_column_checksums=known_col_checksums,
                        )
                        if updated_skipped:
                            schema_batch_size = max(1, int(getattr(source, "BATCH_SIZE", 50) or 50))
                            for i in range(0, len(updated_skipped), schema_batch_size):
                                schema_stubs = [
                                    _asset_to_payload(a)
                                    for a in updated_skipped[i : i + schema_batch_size]
                                ]
                                for stub in schema_stubs:
                                    stub["findings"] = []
                                await sink.emit_batch(schema_stubs, skip_findings=True)
                                output_batch_count += 1
                        for skipped_hash in skipped_hashes:
                            source.evict_asset_cache(skipped_hash)

                    # --- Phase 1.6: Selected Asset Child / Container Expansion (batched) ---
                    if selected_assets:
                        parent_snapshots = {
                            str(a.hash): (
                                len(getattr(a, "links", None) or []),
                                getattr(a, "checksum", None),
                                dict(a.metadata) if isinstance(a.metadata, dict) else None,
                            )
                            for a in selected_assets
                        }
                        expanded_children_total: list[Any] = []
                        emitted_parent_hashes: set[str] = set()
                        phase16_batch_size = max(250, int(getattr(source, "BATCH_SIZE", 50) or 50))
                        pending_parents: list[dict[str, Any]] = []
                        pending_children: list[Any] = []

                        async def _flush_phase16_parents(force: bool = False) -> None:
                            nonlocal output_batch_count
                            while len(pending_parents) >= phase16_batch_size or (
                                force and pending_parents
                            ):
                                chunk = pending_parents[:phase16_batch_size]
                                del pending_parents[:phase16_batch_size]
                                await sink.emit_batch(chunk, skip_findings=True)
                                output_batch_count += 1

                        async def _flush_phase16_children(force: bool = False) -> None:
                            nonlocal total_assets
                            while len(pending_children) >= phase16_batch_size or (
                                force and pending_children
                            ):
                                chunk = pending_children[:phase16_batch_size]
                                del pending_children[:phase16_batch_size]
                                total_assets += len(chunk)
                                await _register_and_emit_stubs(chunk)

                        async for expanded_parent, children in source.iter_expanded_selected_assets(
                            selected_assets
                        ):
                            if expanded_parent is not None:
                                phash = str(expanded_parent.hash)
                                prev_links, prev_checksum, prev_meta = parent_snapshots.get(
                                    phash, (0, None, None)
                                )
                                cur_links = len(getattr(expanded_parent, "links", None) or [])
                                cur_checksum = getattr(expanded_parent, "checksum", None)
                                cur_meta = (
                                    expanded_parent.metadata
                                    if isinstance(expanded_parent.metadata, dict)
                                    else None
                                )
                                if (
                                    cur_links != prev_links
                                    or cur_checksum != prev_checksum
                                    or cur_meta != prev_meta
                                ):
                                    parent_stub = _asset_to_payload(expanded_parent)
                                    parent_stub["findings"] = []
                                    pending_parents.append(parent_stub)
                                    emitted_parent_hashes.add(phash)
                                    await _flush_phase16_parents()

                            if children:
                                pending_children.extend(children)
                                expanded_children_total.extend(children)
                                await _flush_phase16_children()

                        # Re-emit any selected parent mutated in batch expand_selected_assets()
                        # that wasn't already streamed above.
                        for a in selected_assets:
                            phash = str(a.hash)
                            if phash in emitted_parent_hashes:
                                continue
                            prev_links, prev_checksum, prev_meta = parent_snapshots.get(
                                phash, (0, None, None)
                            )
                            cur_links = len(getattr(a, "links", None) or [])
                            cur_checksum = getattr(a, "checksum", None)
                            cur_meta = a.metadata if isinstance(a.metadata, dict) else None
                            if (
                                cur_links != prev_links
                                or cur_checksum != prev_checksum
                                or cur_meta != prev_meta
                            ):
                                stub = _asset_to_payload(a)
                                stub["findings"] = []
                                pending_parents.append(stub)

                        await _flush_phase16_parents(force=True)
                        await _flush_phase16_children(force=True)

                        if expanded_children_total:
                            logger.info(
                                "Phase 1.6 expanded %d child asset(s) from %d selected parent(s)",
                                len(expanded_children_total),
                                len(selected_assets),
                            )
                            selected_assets.extend(expanded_children_total)

                    # --- Phase 2: Processing ---
                    if selected_assets:
                        processed_count = 0
                        _pw = worker_pool.max_workers if worker_pool else 4
                        max_concurrent = args.max_concurrent_assets or (_pw * 2)
                        max_concurrent = max(1, max_concurrent)
                        _asset_semaphore = asyncio.Semaphore(max_concurrent)
                        logger.info(
                            "Phase 2 starting: %d assets, pool_workers=%s, max_concurrent_assets=%d",
                            len(selected_assets),
                            worker_pool.max_workers if worker_pool else "none",
                            max_concurrent,
                        )
                        error_count = 0
                        skipped_assets = 0
                        skipped_detector_runs = 0
                        chunk_errors: list[str] = []

                        async def _process_one(asset: Any) -> None:
                            async with _asset_semaphore:
                                await _process_one_inner(asset)

                        async def _process_one_inner(asset: Any) -> None:
                            nonlocal processed_count, error_count
                            nonlocal skipped_assets, skipped_detector_runs
                            asset_hash = getattr(asset, "hash", None) or ""
                            try:
                                plan = await scan_cache.plan(asset)
                                skipped_detector_runs += scan_cache.skipped_detector_runs(plan)

                                if plan.mode == "skip":
                                    # Report no detector outcomes at all. The API
                                    # may only resolve a finding whose detector
                                    # reported OK on this asset, so an empty
                                    # outcome set is what preserves the findings
                                    # this run deliberately did not re-check.
                                    skipped_assets += 1
                                    processed_count += 1
                                    logger.info("Cached %s: %s", asset.name, plan.reason)
                                    prior = plan.prior
                                    if hasattr(sink, "update_asset_status"):
                                        await sink.update_asset_status(
                                            asset_hash,
                                            "PROCESSED",
                                            findings_total=prior.findings_total if prior else None,
                                            findings_by_severity=(
                                                prior.findings_by_severity if prior else None
                                            ),
                                            findings_by_detector=(
                                                prior.findings_by_detector if prior else None
                                            ),
                                            cache_hit=True,
                                        )
                                    source.evict_asset_cache(asset_hash)
                                    return

                                if plan.media_only:
                                    logger.info(
                                        "Cached %s, but %s",
                                        asset.name,
                                        plan.reason,
                                    )
                                elif plan.mode == "partial":
                                    logger.info(
                                        "Partially cached %s: running %s",
                                        asset.name,
                                        ", ".join(sorted(plan.run_detector_keys)),
                                    )

                                # Augmentation runs between the scan-cache plan
                                # and detection: tags must exist before the tag
                                # pass, metadata before DetectorScope metadata
                                # predicates, links before the link detectors.
                                # A skipped asset was augmented under this same
                                # revision already, so it needs nothing here.
                                if augmentation is not None:
                                    await augmentation.augment(asset)
                                    if augmentation.flush_requested:
                                        augmentation.clear_flush_request()
                                        await _flush_buffered_edges(source, sink, redactor)

                                if hasattr(sink, "update_asset_status"):
                                    await sink.update_asset_status(asset_hash, "PROCESSING")

                                # What was sent so far, for the counts shown while the asset is read.
                                sent: list[Any] = []

                                async def _on_findings_flushed(
                                    partial: list[Any], sent: list[Any] = sent
                                ) -> None:
                                    stub_payload = _asset_to_payload(asset)
                                    stub_payload["findings"] = [
                                        f.model_dump(mode="json", exclude_none=True)
                                        if hasattr(f, "model_dump")
                                        else f
                                        for f in partial
                                    ]
                                    await sink.emit_batch([stub_payload], skip_findings=False)
                                    sent.extend(partial)
                                    if hasattr(sink, "update_asset_status"):
                                        f_total, f_by_sev, f_by_det = _compute_findings_counts(sent)
                                        await sink.update_asset_status(
                                            asset_hash,
                                            "PROCESSING",
                                            findings_total=f_total,
                                            findings_by_severity=f_by_sev,
                                            findings_by_detector=f_by_det,
                                        )

                                result = await pipeline.process_single_asset(
                                    asset,
                                    on_findings_flushed=_on_findings_flushed,
                                    findings_flush_size=args.detector_flush_batch_size,
                                    only=(
                                        plan.run_detector_keys if plan.mode == "partial" else None
                                    ),
                                )

                                # Chunks first, then the payload that carries the
                                # scan-cache state. A later run reads that state's
                                # presence as "this asset finished", so it must not
                                # be written while the asset's embeddings are still
                                # missing — that would strand them permanently.
                                chunks_ok = True
                                if hasattr(sink, "emit_text_chunks"):
                                    artifact = pipeline.take_text_artifact(asset_hash)
                                    if artifact is not None:
                                        try:
                                            await _emit_text_chunks_with_retry(
                                                sink, asset_hash, artifact
                                            )
                                        except Exception as chunk_exc:
                                            # Findings and the asset remain persisted,
                                            # preserving B-2's graceful degradation.
                                            # The run fails after phase 2 so operators
                                            # cannot mistake missing embeddings for a
                                            # healthy completed scan.
                                            chunks_ok = False
                                            detail = _safe_text(
                                                f"{asset_hash}: {chunk_exc}", redactor
                                            )
                                            chunk_errors.append(detail)
                                            logger.error(
                                                "Text-chunk emission exhausted retries"
                                                " for asset %s: %s",
                                                asset_hash,
                                                _safe_text(chunk_exc, redactor),
                                            )

                                f_total, f_by_sev, f_by_det = _compute_findings_counts(
                                    result.findings or []
                                )
                                if plan.media_only and plan.prior is not None:
                                    # Read again only to send its picture or
                                    # recording: no detector ran, so the counts
                                    # of its last real scan are still its counts.
                                    f_total = plan.prior.findings_total or 0
                                    f_by_sev = plan.prior.findings_by_severity or {}
                                    f_by_det = plan.prior.findings_by_detector or {}
                                payload = _asset_to_payload(result)

                                content_hash = plan.content_hash
                                if scan_cache.tracks_content_hash and content_hash is None:
                                    # Bytes are still cached from the detector run,
                                    # so this digest costs no extra fetch.
                                    content_hash = await scan_cache.content_digest(asset)

                                state = scan_cache.build_state(
                                    plan,
                                    content_hash=content_hash,
                                    detector_outcomes=(
                                        result.scan_stats.detector_outcomes
                                        if result.scan_stats
                                        else None
                                    ),
                                    scan_stats=result.scan_stats,
                                    available_detector_keys=(
                                        pipeline.available_detector_cache_keys()
                                    ),
                                    completed=chunks_ok,
                                    findings_total=f_total,
                                    findings_by_severity=f_by_sev,
                                    findings_by_detector=f_by_det,
                                    media_state=scan_cache.media_state_for(asset),
                                )
                                if state is not None:
                                    payload["scan_cache"] = state

                                await sink.emit_batch([payload], skip_findings=False)

                                if hasattr(sink, "update_asset_status"):
                                    await sink.update_asset_status(
                                        asset_hash,
                                        "PROCESSED",
                                        findings_total=f_total,
                                        findings_by_severity=f_by_sev,
                                        findings_by_detector=f_by_det,
                                    )

                                source.evict_asset_cache(asset_hash)
                                if augmentation is not None:
                                    augmentation.evict(asset)
                                # Payload augmentation and code detectors
                                # fetched for this asset, shared between them.
                                AssetPayloadServer.evict_shared(source, asset)
                                processed_count += 1
                            except Exception as exc:
                                error_count += 1
                                logger.error(
                                    "Asset %s failed: %s",
                                    asset_hash,
                                    _safe_text(exc, redactor),
                                )
                                if hasattr(sink, "update_asset_status"):
                                    try:
                                        error_msg = _safe_text(
                                            str(exc) or type(exc).__name__, redactor
                                        )
                                        await sink.update_asset_status(
                                            asset_hash, "ERROR", error_message=error_msg
                                        )
                                    except Exception:
                                        pass

                        tasks = [asyncio.create_task(_process_one(a)) for a in selected_assets]
                        await asyncio.gather(*tasks, return_exceptions=True)
                        logger.info(
                            "Phase 2 complete: %d processed (%d cached), %d errors,"
                            " %d detector run(s) skipped",
                            processed_count,
                            skipped_assets,
                            error_count,
                            skipped_detector_runs,
                        )
                        if hasattr(sink, "set_scan_cache_savings"):
                            sink.set_scan_cache_savings(skipped_assets, skipped_detector_runs)
                        # finalize() runs once, now that every asset has been
                        # seen — this is where "link two assets by a computed
                        # hash" lands. Its edges join the end-of-run emission
                        # below, like every other buffered edge.
                        if augmentation is not None:
                            await augmentation.finish()
                            summary = augmentation.summary()
                            logger.info(
                                "Augmentation: %d asset(s) augmented, %d failed, "
                                "%d tag(s) asserted, %d edge(s)%s",
                                summary["assets_augmented"],
                                summary["assets_failed"],
                                summary["tags_asserted"],
                                summary["edges"],
                                (
                                    f" (DISABLED mid-run: {summary['disable_reason']})"
                                    if summary["disabled"]
                                    else ""
                                ),
                            )
                            if hasattr(sink, "set_augmentation_stats"):
                                sink.set_augmentation_stats(summary)
                        if chunk_errors:
                            preview = "; ".join(chunk_errors[:3])
                            remaining = len(chunk_errors) - 3
                            if remaining > 0:
                                preview += f"; and {remaining} more"
                            raise RuntimeError(
                                f"Text-chunk emission failed for {len(chunk_errors)}"
                                f" asset(s) after retries: {preview}"
                            )

                    # Code detectors hold child processes for the whole run.
                    for code_summary in pipeline.custom_detector_summaries():
                        logger.info(
                            "Code detector %s: %d asset(s) judged, %d failed, %d finding(s)%s",
                            code_summary["key"],
                            code_summary["assets"],
                            code_summary["failed"],
                            code_summary["findings"],
                            (
                                f" (DISABLED: {_safe_text(code_summary['disabled'], redactor)})"
                                if code_summary["disabled"]
                                else ""
                            ),
                        )

                    # A detector the breaker disabled is not a crash and not a
                    # clean run; the API reports it from the per-asset
                    # `breaker_open[...]` outcomes, and this is the log line an
                    # operator reads first.
                    breaker_disabled = pipeline.breaker_summary()
                    for degraded in breaker_disabled:
                        logger.warning(
                            "Detector %s was disabled mid-run (%s): %s. %d payload(s) "
                            "attempted, %d skipped; the skipped assets keep their "
                            "findings and are retried once the detector works again.",
                            degraded["label"],
                            degraded["cause"],
                            _safe_text(degraded["reason"], redactor),
                            degraded["attempted_payloads"],
                            degraded["skipped_payloads"],
                        )
                    if breaker_disabled and hasattr(sink, "set_detectors_degraded"):
                        # The skipped assets were never evaluated. The sweep
                        # keeps advancing regardless; the API remembers these
                        # keys and restarts the sweep once a run completes with
                        # them healthy, and the scan cache retries the skipped
                        # work then.
                        sink.set_detectors_degraded(
                            [degraded["detector"] for degraded in breaker_disabled]
                        )

                    # Persist the sampling cursor (used by CUSTOM notebooks;
                    # no-op for sources returning None). Only on the normal
                    # completion path — a timed-out run must not advance it.
                    if hasattr(sink, "set_sampling_cursor"):
                        sink.set_sampling_cursor(source.current_sampling_cursor())
                    if hasattr(sink, "set_sampling_fingerprint"):
                        sink.set_sampling_fingerprint(source.sampling_fingerprint())

                    # A connector that covered a slice must say so before
                    # finish(), which is what decides whether absence retires
                    # an asset.
                    cohort_stats = getattr(source, "cohort_stats", None)
                    if cohort_stats and hasattr(sink, "set_cohort_stats"):
                        sink.set_cohort_stats(cohort_stats)

                    if getattr(source, "partial_coverage", False) and hasattr(
                        sink, "set_partial_coverage"
                    ):
                        sink.set_partial_coverage(source.partial_coverage_reason)
                        logger.info(
                            "Run declared partial coverage (%s): no asset will be retired "
                            "for being absent from it",
                            source.partial_coverage_reason or "no reason given",
                        )

                    if getattr(source, "listing_complete", False) and hasattr(
                        sink, "set_listing_complete"
                    ):
                        sink.set_listing_complete()

                    _report_tag_problems(source, sink, redactor)

                    # Relationships go *before* finish(): finish() finalizes the
                    # run and marks it COMPLETED, and edges that land after that
                    # belong to a run that already claimed to be done.
                    await _emit_relationships(source, sink, redactor=redactor)

                    await sink.finish()
                    logger.info(
                        "Extraction completed: %s assets in %s batches",
                        total_assets,
                        output_batch_count,
                    )
                except Exception as extraction_error:
                    if _is_timeout_error(extraction_error):
                        logger.warning(
                            "Source timed out during extraction, partial results flushed: %s",
                            _safe_text(extraction_error, redactor),
                        )
                        # The assets this run did ingest keep their
                        # relationships. Dropping them here is what made a slow
                        # warehouse scan produce a graph with no lineage at all.
                        await _emit_relationships(source, sink, partial=True, redactor=redactor)
                        # A run that timed out mid-extraction did not visit the
                        # rest of the source, so absence from it proves nothing.
                        # Without this the timeout retires every asset the run
                        # never reached — the slower the source, the more of it
                        # gets deleted for being slow.
                        if hasattr(sink, "set_partial_coverage"):
                            sink.set_partial_coverage(
                                "the run timed out during extraction and never "
                                "reached the rest of the source"
                            )
                        await sink.finish()
                        return
                    if sink_started:
                        try:
                            # Redacted copy: sink.fail stores the message on
                            # the run record, which is readable beyond the
                            # operator who holds the credential.
                            await sink.fail(_safe_error_copy(extraction_error, redactor))
                        except Exception as sink_error:
                            logger.error(
                                "Failed to mark sink failure: %s",
                                _safe_text(sink_error, redactor),
                            )
                            _log_debug_traceback(
                                logger, "Sink failure traceback:", sink_error, redactor
                            )
                    raise
                finally:
                    if augmentation is not None:
                        augmentation.close()
                    if detector_pipeline is not None:
                        detector_pipeline.close()
                    if worker_pool is not None:
                        worker_pool.shutdown(wait=True)

        except Exception as e:
            _log_debug_traceback(logger, f"Traceback for {args.command} failure:", e, redactor)
            if _is_timeout_error(e):
                logger.warning("SCAN TIMED OUT (source unreachable): %s", _safe_text(e, redactor))
                return
            logger.error("SCAN FAILED: %s", _safe_text(e, redactor))
            sys.exit(1)
        finally:
            source.cleanup()
    except Exception as e:
        # No recipe redactor here (failure happened before the recipe was
        # usable): generic patterns still hide credential-shaped values.
        _log_debug_traceback(logger, "Traceback for fatal error:", e, None)
        logger.error("FATAL: %s", _safe_text(e, None))
        sys.exit(1)


def run_command(args: argparse.Namespace, recipe: dict[str, Any]) -> None:
    """Wrapper to run async command."""
    import asyncio

    asyncio.run(run_command_async(args, recipe))


def run_train_command(args: argparse.Namespace) -> None:
    """Fine-tune detector models on labeled training examples.

    Reads pipeline_schema and examples from JSON files, runs GLiNER2 NER
    fine-tuning and/or SetFit classification training, saves artifacts to
    output_dir, and prints a JSON result to stdout for the API to consume.
    """
    import json
    from pathlib import Path

    from .detectors.custom.trainer import GLiNER2Trainer

    schema_path = Path(args.pipeline_schema)
    examples_path = Path(args.examples)
    output_dir = Path(args.output_dir)

    if not schema_path.exists():
        logger.error("Pipeline schema file not found: %s", schema_path)
        sys.exit(1)
    if not examples_path.exists():
        logger.error("Examples file not found: %s", examples_path)
        sys.exit(1)

    try:
        pipeline_schema: dict[str, Any] = json.loads(schema_path.read_text())
        examples_raw: list[dict[str, Any]] = json.loads(examples_path.read_text())
    except json.JSONDecodeError as e:
        logger.error("Invalid JSON in input files: %s", e)
        sys.exit(1)

    trainer = GLiNER2Trainer(pipeline_schema, examples_raw, output_dir)
    result = trainer.train()
    print(json.dumps(result.to_dict()))


def run_evaluate_file_command(args: argparse.Namespace) -> None:
    """Evaluate detector configs against one file or a directory of samples."""
    from .file_evaluation import FileEvaluationRunner

    file_path_str: str | None = args.recipe
    if not file_path_str:
        logger.error("evaluate-file requires a file path as the first argument")
        sys.exit(1)

    file_path = Path(file_path_str)
    if not file_path.exists():
        logger.error("File not found: %s", file_path)
        sys.exit(1)

    detectors: list[dict[str, Any]] = []
    if args.detectors_file:
        detectors_path = Path(args.detectors_file)
        if not detectors_path.exists():
            logger.error("Detectors file not found: %s", detectors_path)
            sys.exit(1)
        try:
            with detectors_path.open("r", encoding="utf-8") as f:
                detectors = json.load(f)
            consume_request_file(detectors_path)
            if not isinstance(detectors, list):
                logger.error("Detectors file must contain a JSON array")
                sys.exit(1)
        except json.JSONDecodeError as e:
            logger.error("Invalid JSON in detectors file: %s", e)
            sys.exit(1)

    try:
        runner = FileEvaluationRunner(detectors)
        output: dict[str, Any]
        if file_path.is_dir():
            evaluations: list[dict[str, Any]] = []
            for sample_path in sorted(p for p in file_path.iterdir() if p.is_file()):
                parsed, findings = runner.run(sample_path)
                item: dict[str, Any] = {
                    "name": sample_path.name,
                    "mime_type": parsed.mime_type,
                    "findings": [f.model_dump(mode="json") for f in findings],
                }
                if parsed.parse_error:
                    item["parse_error"] = parsed.parse_error
                evaluations.append(item)
            output = {"evaluations": evaluations}
        else:
            parsed, findings = runner.run(file_path)
            if parsed.parse_error:
                logger.warning("File parse warning: %s", parsed.parse_error)
            output = {
                "mime_type": parsed.mime_type,
                "findings": [f.model_dump(mode="json") for f in findings],
            }
            if parsed.parse_error:
                output["parse_error"] = parsed.parse_error
        if runner.detector_errors:
            output["detector_errors"] = runner.detector_errors
        print(json.dumps(_sanitize_for_json(output), ensure_ascii=False))
    except Exception as e:
        logger.error("File evaluation failed: %s", _safe_text(e, None))
        _log_debug_traceback(logger, "File evaluation traceback:", e, None)
        sys.exit(1)


def main() -> None:
    setup_logging()
    load_local_env()
    # Before anything can start notebook code (src/utils/process_secrets.py).
    protect_process()
    if len(sys.argv) > 1 and sys.argv[1] == "query":
        # A query answers a person waiting in the browser: skip importing every
        # connector (list_available_sources) and telemetry start-up.
        from .query.runner import run_query_command

        sys.exit(run_query_command(sys.argv[2] if len(sys.argv) > 2 else None))
    if len(sys.argv) > 1 and sys.argv[1] == "query-worker":
        # The warm host for the same queries (src/query/worker.py): it imports
        # what a query needs once, in its fork server, not here.
        from .query.worker import run_worker_command

        sys.exit(run_worker_command())
    from .telemetry import init_telemetry

    init_telemetry()

    from .sources.dropbox.auth import add_dropbox_auth_arguments, run_dropbox_auth_command

    parser = argparse.ArgumentParser(description="Classifyre Metadata Extraction CLI")
    parser.add_argument(
        "command",
        choices=[
            "test",
            "extract",
            "discover",
            "notebook",
            "evaluate-file",
            "train",
            "dropbox-auth",
        ],
        help="Command to run",
    )
    parser.add_argument(
        "recipe",
        nargs="?",
        default=None,
        help=(
            "Path to recipe JSON (a file path for evaluate-file, an execution request for notebook)"
        ),
    )
    parser.add_argument("--debug", action="store_true", help="Enable debug logging")
    parser.add_argument(
        "--output-type",
        choices=["rest", "file", "console"],
        default=None,
        help="Output destination type for extract",
    )
    parser.add_argument(
        "--output-batch-size",
        type=int,
        default=None,
        help="Output batch size override (default: 20)",
    )
    parser.add_argument(
        "--output-rest-url",
        default=None,
        help=(
            "Complete REST API base URL, including any namespace/path prefix "
            "(defaults to CLASSIFYRE_OUTPUT_REST_URL, API_URL, or http://localhost:8000)"
        ),
    )
    parser.add_argument(
        "--output-file-path",
        default=None,
        help="File output path for NDJSON envelopes",
    )
    parser.add_argument("--source-id", default=None, help="Source UUID for REST output")
    parser.add_argument("--runner-id", default=None, help="Runner UUID for REST output")
    parser.add_argument(
        "--managed-runner",
        action="store_true",
        help="Managed mode for API-orchestrated REST runs",
    )
    parser.add_argument(
        "--detectors-file",
        default=None,
        help="Path to JSON file with detector configs (evaluate-file only)",
    )
    # train-command arguments
    parser.add_argument(
        "--pipeline-schema",
        default=None,
        help="Path to pipeline schema JSON file (train command only)",
    )
    parser.add_argument(
        "--examples",
        default=None,
        help="Path to training examples JSON file (train command only)",
    )
    parser.add_argument(
        "--output-dir",
        default=None,
        help="Directory to write trained model artifacts (train command only)",
    )
    parser.add_argument(
        "--detector-flush-batch-size",
        type=int,
        default=None,
        help="How many detector-processed assets to accumulate before pushing findings to the API (default: 5, env: CLASSIFYRE_DETECTOR_FLUSH_BATCH_SIZE)",
    )
    parser.add_argument(
        "--max-pool-workers",
        type=int,
        default=None,
        help="Max OS processes in the detector pool. Auto-sized from CPU/memory when omitted (env: CLASSIFYRE_MAX_POOL_WORKERS)",
    )
    parser.add_argument(
        "--max-concurrent-assets",
        type=int,
        default=None,
        help="Max assets processed concurrently in Phase 2. Controls DB connection usage. Defaults to pool_workers*2 (env: CLASSIFYRE_MAX_CONCURRENT_ASSETS)",
    )
    add_dropbox_auth_arguments(parser)

    args = parser.parse_args()

    if args.detector_flush_batch_size is None:
        env_val = os.environ.get("CLASSIFYRE_DETECTOR_FLUSH_BATCH_SIZE")
        try:
            args.detector_flush_batch_size = int(env_val) if env_val else 5
        except ValueError:
            args.detector_flush_batch_size = 5
    args.detector_flush_batch_size = max(args.detector_flush_batch_size, 1)

    if args.max_pool_workers is None:
        env_val = os.environ.get("CLASSIFYRE_MAX_POOL_WORKERS")
        try:
            args.max_pool_workers = int(env_val) if env_val else None
        except ValueError:
            args.max_pool_workers = None

    if args.max_concurrent_assets is None:
        env_val = os.environ.get("CLASSIFYRE_MAX_CONCURRENT_ASSETS")
        try:
            args.max_concurrent_assets = int(env_val) if env_val else None
        except ValueError:
            args.max_concurrent_assets = None

    if args.debug:
        logging.getLogger().setLevel(logging.DEBUG)

    if args.command == "dropbox-auth":
        sys.exit(run_dropbox_auth_command(args))

    if args.command == "notebook":
        from .notebook.cli import run_notebook_command

        sys.exit(run_notebook_command(args))

    if args.command == "evaluate-file":
        run_evaluate_file_command(args)
        return

    if args.command == "train":
        if not args.pipeline_schema or not args.examples or not args.output_dir:
            logger.error("train requires --pipeline-schema, --examples, and --output-dir")
            sys.exit(1)
        run_train_command(args)
        return

    if not args.recipe:
        logger.error("recipe argument is required for this command")
        sys.exit(1)

    recipe = load_recipe(args.recipe)
    consume_request_file(args.recipe)
    # Not part of any source's settings: only the test of a bucket has it.
    args.storage_check = recipe.pop("storage_check", None)

    # Resolve resource overrides from recipe when CLI args / env vars are not set
    recipe_resources = recipe.get("resources") or {}
    if args.max_pool_workers is None and isinstance(recipe_resources.get("max_pool_workers"), int):
        args.max_pool_workers = recipe_resources["max_pool_workers"]
    if args.max_concurrent_assets is None and isinstance(
        recipe_resources.get("max_concurrent_assets"), int
    ):
        args.max_concurrent_assets = recipe_resources["max_concurrent_assets"]

    source_type = recipe.get("type", "").lower()
    if not source_type:
        from .sources import list_available_sources

        logger.error(
            "Recipe must have a 'type' field (e.g., 'POSTGRESQL', 'JIRA', 'S3_COMPATIBLE_STORAGE')"
        )
        logger.info("Available source types: %s", ", ".join(list_available_sources()))
        sys.exit(1)

    logger.info("Validating recipe for %s...", source_type)
    from .utils.validation import RecipeValidationError, validate_input

    try:
        validate_input(recipe, source_type)
        logger.info("Recipe is valid")
    except RecipeValidationError as e:
        # Already log-safe by construction (masked values hidden); the extra
        # pass only guards credential-shaped patterns in driver text.
        logger.error("%s", _safe_text(e, Redactor.from_recipe(recipe)))
        sys.exit(1)
    except Exception as e:
        logger.error(
            "Recipe validation failed: %s",
            _safe_text(e, Redactor.from_recipe(recipe)),
        )
        sys.exit(1)

    run_command(args, recipe)


if __name__ == "__main__":
    main()
