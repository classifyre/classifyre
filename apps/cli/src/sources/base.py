import logging
import os
import threading
from abc import ABC, abstractmethod
from collections.abc import AsyncGenerator, Callable, Generator, Iterable, Mapping
from typing import TYPE_CHECKING, Any, Literal, TypeVar

from ..models.generated_single_asset_scan_results import DetectionResult, SingleAssetScanResults
from ..outputs.rest import IngestEdge

if TYPE_CHECKING:
    from ..utils.file_parser import ParsedBytes
from ..utils.hashing import calculate_checksum, normalize_http_url
from ..utils.sampling_cursor import decode_sampling_cursor
from ..utils.sampling_frontier import ListFrontier, OrderedFrontier, RangeFrontier, time_rank
from ..utils.validation import validate_output
from .recipe_normalizer import normalize_source_recipe

logger = logging.getLogger(__name__)

_T = TypeVar("_T")


class BaseSource(ABC):
    """
    Abstract base class for all metadata extraction sources.
    """

    # Stable source identifier, overridden by each concrete source (e.g.
    # "postgresql", "wordpress"). Uppercased it maps to the AssetType enum and
    # the x-asset-metadata catalog key.
    source_type: str = ""

    # Default batch size for streaming asset results
    BATCH_SIZE: int = 50
    HAS_SUCCESSFUL_RUN_ENV = "CLASSIFYRE_SOURCE_HAS_SUCCESSFUL_RUN"
    # The API injects the saved cursor here (gzip + base64 JSON, see
    # utils/sampling_cursor.py) before launching the CLI job. The recipe itself cannot carry it
    # because every source schema sets ``additionalProperties: false``.
    SAMPLING_CURSOR_ENV = "CLASSIFYRE_SAMPLING_CURSOR"
    # What the API hashed to decide whether this source's settings changed
    # since its cursor was written. Handed back on finalize so the API records
    # the settings a cursor was actually written under, not whatever they have
    # become by the time the run ends.
    SAMPLING_FINGERPRINT_ENV = "CLASSIFYRE_SAMPLING_FINGERPRINT"
    # Set when the settings changed but the cursor was left in place because
    # it is not the platform's to drop: a notebook source keeps its own state
    # there. The notebook is told instead (``ctx.config_changed``).
    SAMPLING_RESET_ENV = "CLASSIFYRE_SAMPLING_RESET"

    # ── Scan cache opt-in ────────────────────────────────────────────────
    #
    # Off by default. A source may only opt in when an unchanged ``checksum``
    # genuinely proves the payload is unchanged. That holds for files, whose
    # identity is their bytes; it does not hold for a database row or a paged
    # API response, which can change under the same key with nothing in the
    # metadata to compare — so those sources keep re-scanning.
    #
    # ``SCAN_CACHE_VERIFY`` picks the default strength when the recipe says
    # ``auto``:
    #   "metadata" — the provider supplies a content-derived digest (S3/GCS/Azure
    #                ETag, Drive md5, Dropbox content hash), so an unchanged
    #                checksum is proof and the download can be skipped entirely.
    #   "content"  — the checksum is only mtime and size (local folders), which a
    #                restore-from-backup or a size-preserving edit can reproduce.
    #                Read the bytes and compare a SHA-256; parsing, OCR and
    #                detection are still skipped, which is where the cost is.
    SUPPORTS_SCAN_CACHE: bool = False
    SCAN_CACHE_VERIFY: str = "content"

    # ── Asset-level sampling mode ────────────────────────────────────────
    #
    # - "content":  Phase 1 discovers all assets; sampling bounds content inside
    #               each asset (SQL/lakehouse, search engines, CRMs, MongoDB,
    #               Neo4j, Kafka).
    # - "platform": Phase 1 discovers all top-level assets (metadata-only);
    #               Phase 1.5 (``pipeline.asset_sampler``) selects which assets
    #               run Phase 2 and marks the rest ``SKIPPED``; Phase 1.6
    #               (``expand_selected_assets``) expands children only for
    #               selected parents.
    # - "source":   Source handles discovery windowing itself (streaming or
    #               strictly rate-limited APIs: Slack, Email, WordPress, Reddit,
    #               YouTube, or self-sampling Custom notebooks).
    ASSET_SAMPLING_MODE: Literal["content", "platform", "source"] = "content"

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ):
        """
        Initialize the source with a validated recipe.

        Args:
            recipe: The source configuration recipe
            source_id: Optional source ID (for API runs)
            runner_id: Optional runner ID (for API runs)
        """
        normalized_recipe = normalize_source_recipe(recipe, recipe.get("type"))
        # Cursor carried over from the previous run (AUTOMATIC strategy). Read
        # before the override hook so subclasses can consult it there if needed.
        self._sampling_cursor: dict[str, Any] = self._load_sampling_cursor()
        self._next_sampling_cursor: dict[str, Any] | None = None
        self._partial_coverage: bool = False
        self._partial_coverage_reason: str = ""
        self._listing_complete: bool = False
        self._listing_errors: int = 0
        # Ground an AUTOMATIC sweep has to cover, by cursor key, and whether
        # each unit has been covered once (see ``sweep_complete``).
        self._sweep_units: dict[str, bool] = {}
        self._sweep_wraps: bool = False
        self._sampling_cursor_lock = threading.Lock()
        self._apply_initial_sampling_override(normalized_recipe)
        recipe.clear()
        recipe.update(normalized_recipe)
        self.recipe = normalized_recipe
        self.source_id = source_id
        self.runner_id = runner_id
        self._aborted = False
        self._discovery_only = False
        self._attachment_name_by_hash: dict[str, str] = {}
        # Relationship edges discovered mid-extraction (see add_edge).
        self._pending_edges: list[Any] = []
        self._pending_edges_lock = threading.Lock()
        # Set by main.py for API runs (see attach_payload_windows). None means
        # payloads stream whole.
        self._payload_windows: Any = None
        # Set by main.py when the recipe enables augmentation (see
        # attach_augmentation). None means provably inert: no child process,
        # no tags, no per-asset work.
        self._augmentation_session: Any = None
        # Tags the augmentation notebook asserted, by asset hash. Read by the
        # pipeline's tag pass from worker threads, so guarded by a lock.
        self._augmentation_tags: dict[str, dict[str, str]] = {}
        self._augmentation_tags_lock = threading.Lock()
        # Bytes augmentation already fetched, by asset hash, so the pipeline
        # does not re-download them. Bounded by the augmentation memo policy;
        # dropped by forget_augmentation_bytes() at the end of each asset.
        self._augmentation_bytes: dict[str, tuple[bytes, str]] = {}
        self._augmentation_bytes_lock = threading.Lock()

    def _apply_initial_sampling_override(self, recipe: dict[str, Any]) -> None:
        pass

    # ── AUTOMATIC sampling cursor ────────────────────────────────────────
    #
    # AUTOMATIC sampling keeps a small, opaque, source-defined cursor in the
    # API between runs. Each run reads the prior cursor (``sampling_cursor``),
    # ingests the next slice of not-yet-seen data, then records the advanced
    # cursor (``set_next_sampling_cursor``). The output sink persists it back to
    # the API on finalize via ``current_sampling_cursor``.
    #
    # What a source keeps there is a frontier, not a position (see
    # ``utils/sampling_frontier.py``): each run reads what is new first, then
    # carries on with the backfill, and a finished sweep reads only what is
    # new. A source with nothing to order by -- a table with no increasing key
    # -- keeps an offset and wraps instead (``automatic_offset``), because it
    # cannot tell new from old and going round again is the only way to see
    # everything.
    #
    # The API drops the cursor when the source's configuration or one of its
    # detectors changes, so the next run starts from scratch.

    @property
    def sampling_reset(self) -> bool:
        """Whether this run follows a settings change the cursor has not absorbed."""
        return self._read_bool_env(self.SAMPLING_RESET_ENV) is True

    def sampling_fingerprint(self) -> str | None:
        """The settings fingerprint this run was started with, if the API sent one."""
        return os.environ.get(self.SAMPLING_FINGERPRINT_ENV) or None

    def _load_sampling_cursor(self) -> dict[str, Any]:
        raw = os.environ.get(self.SAMPLING_CURSOR_ENV)
        if not raw:
            return {}
        try:
            return decode_sampling_cursor(raw)
        except Exception as exc:
            logger.warning("Ignoring malformed %s: %s", self.SAMPLING_CURSOR_ENV, exc)
            return {}

    def sampling_cursor(self) -> dict[str, Any]:
        """Return the cursor saved by the previous run (empty on first run)."""
        return self._sampling_cursor

    def set_next_sampling_cursor(self, cursor: dict[str, Any]) -> None:
        """Record the advanced cursor to persist at the end of this run."""
        self._next_sampling_cursor = cursor

    def current_sampling_cursor(self) -> dict[str, Any] | None:
        """Cursor to persist for the next run, or None to leave it unchanged.

        Returns None unless this run advanced the cursor (i.e. AUTOMATIC
        sampling actually ran), so non-AUTOMATIC runs never touch the stored
        cursor.
        """
        return self._next_sampling_cursor

    # ── Has the sweep gone round once? ───────────────────────────────────
    #
    # A cursor that wraps (an offset that returns to 0 at the end, a walk that
    # starts over) never stops moving, by design: walking again is the only way
    # a store that cannot be ordered by age shows its new rows. So "the cursor
    # moved" cannot tell a sweep that is still reaching new ground from one that
    # is going round for the second time, and a scheduler that reads it that way
    # re-runs such a source every minute for good.
    #
    # Each unit of ground therefore records, once, that it has been covered: a
    # frontier says so itself (``done``); a wrapping unit says so by wrapping
    # (kept in the cursor under ``LAPPED_KEY``, which only ever grows). The run
    # reports ``sweep_complete`` when every unit it touched has been covered and
    # at least one of them wraps -- the only case the cursor cannot speak for.

    #: Cursor key listing the wrapping units that have been covered once.
    LAPPED_KEY = "_lapped"

    def _lapped_keys(self) -> set[str]:
        """Wrapping units known to have been covered once, as of this run.

        Callers hold ``_sampling_cursor_lock`` when they mean to write back.
        """
        keys: set[str] = set()
        for cursor in (self._sampling_cursor, self._next_sampling_cursor):
            raw = cursor.get(self.LAPPED_KEY) if isinstance(cursor, dict) else None
            if isinstance(raw, list):
                keys.update(str(k) for k in raw)
        return keys

    def note_sweep_frontier(self, key: str, *, done: bool) -> None:
        """Record whether the frontier under ``key`` has covered its ground."""
        self._sweep_units[key] = bool(done)

    def note_sweep_wrap(self, key: str, *, wrapped: bool) -> None:
        """Record that the wrapping unit ``key`` was read this run.

        ``wrapped`` says this run reached its end and starts over. That is
        remembered in the cursor from then on, so a later run that is
        mid-walk still counts the unit as covered.
        """
        with self._sampling_cursor_lock:
            self._sweep_wraps = True
            lapped = self._lapped_keys()
            if wrapped and key not in lapped:
                lapped.add(key)
                nxt = (
                    self._next_sampling_cursor
                    if isinstance(self._next_sampling_cursor, dict)
                    else dict(self._sampling_cursor)
                )
                self._next_sampling_cursor = {**nxt, self.LAPPED_KEY: sorted(lapped)}
            self._sweep_units[key] = key in lapped

    @property
    def sweep_complete(self) -> bool | None:
        """Whether every unit this run read has been covered at least once.

        None when the run has nothing to say: no unit of it wraps, so the
        cursor itself already tells a finished sweep (it stops moving).
        """
        units = getattr(self, "_sweep_units", None)
        if not getattr(self, "_sweep_wraps", False) or not units:
            return None
        return all(units.values())

    def declare_partial_coverage(self, reason: str = "") -> None:
        """Say that this run looked at only part of the source.

        Retirement is driven by absence: under strategy=ALL an asset missing
        from the run is taken to be gone from the source. That inference is
        only sound if the run actually visited everything, and a connector that
        picks its own cohort each run -- a change feed, a resumable sweep, a
        date window -- never does. Raising this turns the inference off for the
        run.
        """
        self._partial_coverage = True
        if reason and not self._partial_coverage_reason:
            self._partial_coverage_reason = str(reason)

    def note_listing_error(self) -> None:
        """Record that part of the catalog could not be listed this run.

        A listing that skipped a schema, a folder or a label cannot say that
        what it did not list is gone, so it forfeits :meth:`declare_listing_complete`
        and marks partial coverage so absence-based retirement is also blocked
        under ``strategy=ALL``.
        """
        self._listing_errors = getattr(self, "_listing_errors", 0) + 1
        self._listing_complete = False
        self.declare_partial_coverage("partial listing error")

    def declare_listing_complete(self) -> None:
        """Say that discovery named every object of the configured scope.

        Sampling decides how much of each asset is read, not which assets
        exist. A catalog connector (tables, node labels) lists its whole scope
        on every run whatever the strategy, so an asset missing from that list
        is gone and can be retired -- without this, only strategy=ALL ever
        retired anything and every other source kept deleted tables, moved
        databases and renamed labels as "unchanged" forever.

        Ignored when any part of the listing failed or the run declared partial
        coverage.
        """
        if getattr(self, "_listing_errors", 0) == 0:
            self._listing_complete = True

    @property
    def listing_complete(self) -> bool:
        return bool(getattr(self, "_listing_complete", False)) and not self.partial_coverage

    @property
    def partial_coverage(self) -> bool:
        return bool(getattr(self, "_partial_coverage", False))

    @property
    def partial_coverage_reason(self) -> str:
        return str(getattr(self, "_partial_coverage_reason", ""))

    def sampling_strategy(self, default: str = "AUTOMATIC") -> str:
        """Resolved uppercase sampling strategy from config or recipe."""
        raw: Any = None
        config = getattr(self, "config", None)
        sampling = getattr(config, "sampling", None) if config is not None else None
        if sampling is not None:
            raw = getattr(sampling, "strategy", None)
        if raw is None and isinstance(getattr(self, "recipe", None), dict):
            raw_sampling = self.recipe.get("sampling")
            if isinstance(raw_sampling, dict):
                raw = raw_sampling.get("strategy")
        if hasattr(raw, "value"):
            raw = raw.value
        strategy = str(raw or default).strip().upper()
        if strategy not in {"ALL", "AUTOMATIC", "LATEST", "RANDOM"}:
            raise ValueError(f"Unsupported sampling strategy: {strategy!r}")
        return strategy

    def sampling_window_size(self, default: int = 100) -> int:
        """The per-run AUTOMATIC slice size (``rows_per_page``)."""
        config = getattr(self, "config", None)
        sampling = getattr(config, "sampling", None) if config is not None else None
        size = getattr(sampling, "rows_per_page", None)
        if size is None and isinstance(getattr(self, "recipe", None), dict):
            raw_sampling = self.recipe.get("sampling")
            if isinstance(raw_sampling, dict):
                size = raw_sampling.get("rows_per_page")
        try:
            return int(size) if size else default
        except (TypeError, ValueError):
            return default

    def _record_cursor_key(self, key: str, value: Any) -> None:
        """Thread-safely set ``key`` in the cursor to persist for the next run.

        Starts from the cursor this run was given, so a key the run did not
        get to -- a folder that could not be listed, a drive that timed out --
        keeps its place instead of being forgotten and swept again from the
        top.
        """
        with self._sampling_cursor_lock:
            nxt = (
                self._next_sampling_cursor
                if isinstance(self._next_sampling_cursor, dict)
                else dict(self._sampling_cursor)
            )
            nxt = {**nxt, key: value}
            self._next_sampling_cursor = nxt

    def automatic_offset(self, key: str) -> int:
        """Return the saved offset for a keyed AUTOMATIC DB cursor (0 on first run)."""
        saved = self._sampling_cursor.get(key)
        return saved if isinstance(saved, int) and not isinstance(saved, bool) and saved >= 0 else 0

    def record_automatic_offset(
        self, key: str, *, prev_offset: int, fetched: int, track: bool = True
    ) -> None:
        """Advance a keyed offset cursor; wrap to 0 once a page underfills.

        For a store that can only be paged by position (``skip``/``OFFSET``)
        and offers nothing to order by, so new rows cannot be told from old
        ones. Wrapping is how such a source ever sees them.

        ``track=False`` keeps the unit out of ``sweep_complete``, for a caller
        whose cursor holds state this offset knows nothing about.
        """
        size = self.sampling_window_size()
        wrapped = fetched < size
        next_offset = 0 if wrapped else prev_offset + fetched
        self._record_cursor_key(key, next_offset)
        if track:
            self.note_sweep_wrap(key, wrapped=wrapped)

    def automatic_window(
        self,
        items: Iterable[_T],
        *,
        order: Callable[[_T], tuple[Any, str]],
        key: str = "items",
        below_complete: bool = True,
    ) -> list[_T]:
        """Return this run's AUTOMATIC slice of a complete listing.

        Non-tabular sources list their item references, then call this to
        ingest only ``rows_per_page`` of them: what is newer than anything
        read so far comes first, the rest of the budget continues the
        backfill, and once the backfill has reached the end only new items
        are returned.

        ``order`` maps an item to ``(rank, id)``. ``rank`` is what makes one
        item newer than another -- pass a timestamp through ``time_rank`` --
        and must only change when the item does; ``id`` is unique to the item.
        The listing itself may be in any order.

        An item with no rank (``None``) cannot be placed on that axis, so it
        cannot be told from one already read. Those are paged by position and
        wrap around instead, like a table with no key, on whatever the ranked
        items leave of the budget.

        ``below_complete=False`` says the listing is complete above the
        backfill but not below it (see ``ListFrontier.window``).
        """
        ranked: list[tuple[Any, str, _T]] = []
        unranked: list[tuple[str, _T]] = []
        for item in items:
            rank, ident = order(item)
            if rank is None:
                unranked.append((str(ident), item))
            else:
                ranked.append((rank, str(ident), item))

        budget = self.sampling_window_size()
        frontier = self.automatic_frontier(key)
        # While the ranked backfill still has ground to cover it would take
        # the whole budget every run; keep a share for the items it can never
        # reach.
        reserved = min(len(unranked), max(1, budget // 4)) if ranked and not frontier.done else 0
        window = (
            frontier.window(ranked, max(1, budget - reserved), below_complete=below_complete)
            if ranked
            else []
        )
        self.record_automatic_frontier(key, frontier)

        if unranked and budget > len(window):
            window.extend(
                self._automatic_unranked_window(
                    unranked, budget - len(window), key=f"{key}:unranked"
                )
            )
        return window

    def _automatic_unranked_window(
        self, items: list[tuple[str, _T]], size: int, *, key: str
    ) -> list[_T]:
        """The next ``size`` items of an id-ordered list, wrapping at the end."""
        items.sort(key=lambda entry: entry[0])
        saved = self._sampling_cursor.get(key)
        offset = (
            saved
            if isinstance(saved, int) and not isinstance(saved, bool) and 0 <= saved < len(items)
            else 0
        )
        window = items[offset : offset + size]
        next_offset = offset + len(window)
        wrapped = next_offset >= len(items)
        self._record_cursor_key(key, 0 if wrapped else next_offset)
        self.note_sweep_wrap(key, wrapped=wrapped)
        return [item for _, item in window]

    def automatic_ranged_window(
        self,
        *,
        fetch: Callable[[Any, Any], Iterable[_T]],
        order: Callable[[_T], tuple[Any, str]],
        key: str = "items",
    ) -> list[_T]:
        """``automatic_window`` for a listing too long to fetch whole each run.

        ``fetch(lower, upper)`` yields items newest first whose rank lies
        between the two bounds (either may be None). It is a coarse filter: it
        may yield items outside the bounds, and is read only as far as it
        takes to fill the budget. A run asks for what lies at or above the
        newest rank read, then -- with budget left -- for what lies at or
        below the rank the backfill has reached.
        """
        frontier = self.automatic_frontier(key)
        budget = self.sampling_window_size()
        entries: dict[str, tuple[Any, str, _T]] = {}

        def collect(items: Iterable[_T], want: int) -> tuple[int, bool]:
            """Read until ``want`` unread items are in hand; say if that was all."""
            pending = 0
            for item in items:
                rank, ident = order(item)
                if rank is None:
                    continue
                ident = str(ident)
                if ident not in entries and frontier.pending(rank, ident):
                    pending += 1
                entries[ident] = (rank, ident, item)
                if pending > want:
                    return pending, False
            return pending, True

        if frontier.fresh:
            _, complete = collect(fetch(None, None), budget)
            window = frontier.window(entries.values(), budget, below_complete=complete)
        else:
            pending, above_complete = collect(fetch(frontier.head_rank, frontier.gap_rank), budget)
            below_complete = frontier.done
            if above_complete and pending < budget and not frontier.done:
                _, below_complete = collect(fetch(None, frontier.tail_rank), budget - pending)
            window = frontier.window(
                entries.values(),
                budget,
                above_complete=above_complete,
                below_complete=below_complete,
            )
        self.record_automatic_frontier(key, frontier)
        return window

    def automatic_ordered_window(self, listing: list[str], *, key: str) -> list[str]:
        """This run's AUTOMATIC slice of a newest-first list of bare ids.

        For a listing that is in order but carries nothing to order by (see
        ``OrderedFrontier``). Prefer ``automatic_window`` whenever the items
        have a timestamp.
        """
        frontier = OrderedFrontier(self._sampling_cursor.get(key))
        window = frontier.window(listing, self.sampling_window_size())
        state = frontier.to_state()
        if state is not None:
            self._record_cursor_key(key, state)
        self.note_sweep_frontier(key, done=frontier.done or frontier.fresh)
        return window

    def automatic_frontier(self, key: str) -> ListFrontier:
        """The saved frontier for ``key`` (fresh on a first run or after a reset)."""
        return ListFrontier(self._sampling_cursor.get(key))

    def automatic_range_frontier(self, key: str) -> RangeFrontier:
        """The saved range frontier for ``key`` (see ``RangeFrontier``)."""
        return RangeFrontier(self._sampling_cursor.get(key))

    def record_automatic_frontier(self, key: str, frontier: ListFrontier | RangeFrontier) -> None:
        """Persist ``frontier`` under ``key``; a still-fresh one records nothing."""
        state = frontier.to_state()
        if state is not None:
            self._record_cursor_key(key, state)
        self.note_sweep_frontier(key, done=frontier.done or frontier.fresh)

    @staticmethod
    def _read_bool_env(name: str) -> bool | None:
        raw = os.environ.get(name)
        if raw is None:
            return None
        normalized = raw.strip().lower()
        if normalized in {"1", "true", "yes", "y", "on"}:
            return True
        if normalized in {"0", "false", "no", "n", "off"}:
            return False
        return None

    def set_discovery_only(self, value: bool) -> None:
        self._discovery_only = value

    def scan_cache_verification_mode(self) -> str:
        """Return the safe default verification mode for this source instance."""
        return self.SCAN_CACHE_VERIFY

    def should_sample_discovered_assets(self) -> bool:
        """Whether Phase 1.5 (``AssetSampler``) should sample discovered assets."""
        return self.ASSET_SAMPLING_MODE == "platform"

    def asset_sampling_cursor_key(self) -> str:
        """Default AUTOMATIC frontier cursor key when ``ASSET_SAMPLING_MODE == 'platform'``."""
        return "assets"

    def asset_sampling_group(self, asset: SingleAssetScanResults) -> str | None:
        """Optional cursor-group key (e.g. per drive). None uses ``asset_sampling_cursor_key()``."""
        return None

    def asset_sampling_rank(self, asset: SingleAssetScanResults) -> tuple[Any, str]:
        """Return ``(rank, stable_id)`` for AUTOMATIC/LATEST ordering.

        ``rank=None`` means the asset has no timestamp/order value and participates
        in the unranked wrapping bucket under AUTOMATIC.
        """
        return (time_rank(asset.updated_at or asset.created_at), str(asset.hash))

    def asset_sampling_fallback_to_random(self) -> bool:
        """Under LATEST with no ranked items, fall back to random sampling instead of head."""
        return False

    def asset_is_sampling_exempt(self, asset: SingleAssetScanResults) -> bool:
        """Return True for structural/table assets that must never be skipped by sampling."""
        return False

    def is_sweeping_asset(self, asset: SingleAssetScanResults) -> bool:
        """Return True if this asset is still sweeping tabular rows across runs."""
        return False

    def prepare_automatic_sampling(self, assets: list[SingleAssetScanResults]) -> None:
        """Optional hook called right before AUTOMATIC frontier windowing."""
        return None

    async def expand_selected_assets(
        self, selected: list[SingleAssetScanResults]
    ) -> list[SingleAssetScanResults]:
        """Phase 1.6 hook: expand child/container assets for selected parents only."""
        return []

    async def iter_expanded_selected_assets(
        self, selected: list[SingleAssetScanResults]
    ) -> AsyncGenerator[tuple[SingleAssetScanResults | None, list[SingleAssetScanResults]], None]:
        """Streaming Phase 1.6 hook: yield ``(parent, children)`` as each parent expands.

        Defaults to calling :meth:`expand_selected_assets` once for compatibility
        with connectors/tests that override the batch method.
        """
        children = await self.expand_selected_assets(selected)
        if children:
            yield (None, children)

    async def prepare_skipped_asset_schemas(
        self,
        skipped: list[SingleAssetScanResults],
        *,
        known_column_checksums: Mapping[str, str] | None = None,
        max_concurrency: int = 8,
        max_assets: int = 200,
        max_total_bytes: int = 16 * 1024 * 1024,
    ) -> list[SingleAssetScanResults]:
        """Phase 1.5b hook: populate lightweight schema metadata (e.g. ``columns``)
        for skipped tabular files that lack up-to-date columns, bounded by both
        asset count and total read bytes.

        Returns the subset of ``skipped`` whose metadata was updated.
        """
        _ = (skipped, known_column_checksums, max_concurrency, max_assets, max_total_bytes)
        return []

    async def prepare_asset(self, asset: Any) -> None:
        """Called once per asset before its content is read for detection.

        For what only the content tells and the asset's metadata should carry,
        like a table file's columns. Override in subclasses.
        """
        return None

    def evict_asset_cache(self, asset_hash: str) -> None:
        """Free cached content for a processed asset. Override in subclasses."""
        pass

    @abstractmethod
    def test_connection(self) -> dict[str, Any]:
        """
        Verify that the connection to the source is working.
        Should return a dictionary conforming to the test-connection schema.
        """
        pass

    STREAM_DETECTIONS: bool = False

    async def extract(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        """
        Orchestrates extraction + detection.  Calls ``extract_raw()`` for batches,
        applies platform asset sampling & selected child expansion when enabled,
        then runs the detector pipeline (if configured) before yielding results.

        Sources should override ``extract_raw()`` instead of this method.
        """
        pipeline = self._build_pipeline()
        if self.ASSET_SAMPLING_MODE == "platform":
            from ..pipeline.asset_sampler import select_assets_for_processing

            all_assets: list[SingleAssetScanResults] = []
            async for batch in self.extract_raw():
                if batch:
                    all_assets.extend(batch)
            selection = select_assets_for_processing(
                self, all_assets, getattr(self, "_payload_windows", None)
            )
            for skipped in selection.skipped:
                self.evict_asset_cache(str(skipped.hash))
            selected = list(selection.selected)
            async for _parent, parent_children in self.iter_expanded_selected_assets(selected):
                if parent_children:
                    selected.extend(parent_children)
            for i in range(0, len(selected), self.BATCH_SIZE):
                chunk = selected[i : i + self.BATCH_SIZE]
                if pipeline:
                    if self.STREAM_DETECTIONS:
                        async for processed in pipeline.process_stream(chunk):
                            yield [processed]
                        continue
                    chunk = await pipeline.process(chunk)
                if chunk:
                    yield chunk
            return

        async for batch in self.extract_raw():
            if pipeline:
                if self.STREAM_DETECTIONS:
                    async for processed in pipeline.process_stream(batch):
                        yield [processed]
                    continue
                batch = await pipeline.process(batch)  # noqa: PLW2901
            if batch:
                yield batch

    @abstractmethod
    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        """
        The main extraction logic.  Yields batches of raw assets **without**
        running detectors.  The base ``extract()`` wraps this with pipeline
        processing automatically.

        Yields:
            Batches of SingleAssetScanResults objects
        """
        yield []

    def _build_pipeline(self) -> Any:
        config = getattr(self, "config", None)
        detectors = getattr(config, "detectors", None) if config else None
        if not detectors or not any(getattr(d, "enabled", False) for d in detectors):
            return None
        from ..pipeline.detector_pipeline import DetectorPipeline

        return DetectorPipeline.from_recipe(self.recipe, self, self.runner_id)

    @abstractmethod
    def generate_hash_id(self, asset_id: str) -> str:
        """
        Generate a unique stable ID for an asset.
        """
        pass

    def calculate_checksum(self, data: dict[str, Any]) -> str:
        """
        Calculate a stable SHA-256 checksum for a dictionary.
        """
        return calculate_checksum(data)

    def metadata_fields(self, asset_kind: str, data: dict[str, Any]) -> dict[str, Any]:
        """Build the ``asset_kind`` + ``metadata`` kwargs for SingleAssetScanResults.

        Spread into the constructor: ``**self.metadata_fields("page", {...})``.
        ``asset_kind`` is the catalog discriminator (persisted as the asset type
        for display); ``metadata`` is validated against ``x-asset-metadata`` for
        this source/kind — strict (raises) under pytest / ``CLASSIFYRE_STRICT_METADATA``,
        otherwise a warning.
        """
        from .asset_metadata import validate_metadata

        return {
            "asset_kind": asset_kind,
            "metadata": validate_metadata(self.source_type, asset_kind, data),
        }

    def update_asset_metadata(
        self,
        asset: SingleAssetScanResults,
        updates: dict[str, Any],
    ) -> dict[str, Any]:
        """Merge ``updates`` into ``asset.metadata`` after validating against ``x-asset-metadata``."""
        from .asset_metadata import validate_metadata

        existing = dict(asset.metadata) if isinstance(asset.metadata, dict) else {}
        merged = {**existing, **updates}
        asset_kind = getattr(asset, "asset_kind", None)
        validated = (
            validate_metadata(self.source_type, str(asset_kind), merged) if asset_kind else merged
        )
        asset.metadata = validated
        return validated

    @abstractmethod
    def abort(self) -> None:
        """
        Signal the source to stop extraction as soon as possible.
        """
        self._aborted = True

    def cleanup(self) -> None:
        """
        Optional: Clean up resources (close sessions, delete temp files).
        """
        # Default implementation does nothing.

    def get_stats(self) -> dict[str, Any]:
        """
        Optional: Return statistics about the current extraction (total items, success/fail counts).
        """
        return {}

    def discover(self) -> dict[str, Any]:
        """
        Optional: Discover available resources (e.g., list all spaces/projects)
        without performing a full extraction.
        """
        return {}

    def validate_output(self, data: dict[str, Any]) -> None:
        """
        Optional: Use the validation utility to ensure output conforms to schema.
        Can be called during extraction to fail early on bad data.
        """
        source_type = self.recipe.get("type", "").lower()
        validate_output(data, source_type)

    def ensure_location(self, external_url: str, *, fallback: str | None = None) -> str:
        """
        Ensure the asset has a non-empty external URL.
        """
        location = (external_url or "").strip()
        if location:
            return location

        if fallback:
            fallback_value = fallback.strip()
            if fallback_value:
                return fallback_value

        raise ValueError("Asset external_url is required")

    def _attachment_file_name(self, asset_id: str, fallback_url: str) -> str:
        """Return the stored file name for an attachment, or fallback_url if not recorded."""
        stored = self._attachment_name_by_hash.get(asset_id)
        if isinstance(stored, str) and stored.strip():
            return stored.strip()
        return fallback_url

    def parse_asset_bytes(
        self,
        file_bytes: bytes,
        *,
        declared_mime_type: str | None = None,
        file_name: str = "",
    ) -> "ParsedBytes":
        from ..utils.file_parser import parse_bytes

        return parse_bytes(
            file_bytes,
            declared_mime_type=declared_mime_type,
            file_name=file_name,
        )

    def attach_payload_windows(self, store: Any) -> None:
        """Give this source the run's payload-window store.

        Set by ``main.py`` before phase 2. Without it every payload streams whole,
        which is the behaviour a source had before payload windows existed — so a
        source, a test or a local run that never attaches one is unaffected.
        """
        self._payload_windows = store

    def attach_augmentation(self, session: Any) -> None:
        """Give this source the run's augmentation session.

        Set by ``main.py`` before phase 2, when the recipe enables it. Absent
        means provably inert: ``asset_tags()`` returns nothing and no per-asset
        work happens — so a source, a test or a local run that never attaches
        one is unaffected.
        """
        self._augmentation_session = session

    @property
    def augmentation_session(self) -> Any:
        """The run's augmentation session, or None when augmentation is off."""
        return self._augmentation_session

    def record_augmentation_tags(self, asset_hash: str, tags: Mapping[str, str]) -> None:
        """Remember tags the augmentation notebook asserted about one asset."""
        if not asset_hash or not tags:
            return
        with self._augmentation_tags_lock:
            merged = dict(self._augmentation_tags.get(asset_hash, {}))
            merged.update(tags)
            self._augmentation_tags[asset_hash] = merged

    def remember_augmentation_bytes(self, asset_hash: str, raw: bytes, mime: str) -> None:
        """Keep bytes augmentation already fetched, for the pipeline to reuse."""
        if not asset_hash or not raw:
            return
        with self._augmentation_bytes_lock:
            self._augmentation_bytes[asset_hash] = (raw, mime)

    def peek_augmentation_bytes(self, asset_hash: str) -> tuple[bytes, str] | None:
        """Bytes augmentation fetched for this asset, if it fetched any."""
        with self._augmentation_bytes_lock:
            return self._augmentation_bytes.get(asset_hash)

    def forget_augmentation_bytes(self, asset_hash: str) -> None:
        """Drop one asset's memoized bytes. Called at the end of each asset."""
        with self._augmentation_bytes_lock:
            self._augmentation_bytes.pop(asset_hash, None)

    def iter_asset_pages(
        self,
        file_bytes: bytes | Any,
        mime_type: str,
        batch_size: int = 100,
        include_column_names: bool = True,
        *,
        file_name: str = "",
        asset_id: str | None = None,
    ) -> Generator[str, None, None]:
        """Stream an asset's payload as detector-sized pages.

        For a payload with a row axis this is where the sampling strategy stops
        being about *which assets* and starts being about *which rows*: under
        AUTOMATIC/RANDOM/LATEST only one window of the file is read, and the
        position is remembered per asset so the next run continues rather than
        restarting. ``asset_id`` is what ties the window to a stored cursor;
        callers must pass it or the payload streams whole.

        Everything else — PDFs, images, audio — has no row axis and streams
        unchanged.

        ``file_bytes`` may be a seekable binary handle instead of bytes (Parquet
        and Arrow). The window then bounds what is *transferred*, not just what is
        decoded: a source that can serve byte ranges reads the footer and the one
        row group this run needs out of an object it never downloads whole.
        """
        from ..utils.file_parser import count_tabular_rows, iter_file_pages

        def _pages(start_row: int, max_rows: int | None) -> Generator[str, None, None]:
            return iter_file_pages(
                file_bytes,
                mime_type,
                batch_size,
                include_column_names,
                file_name=file_name,
                start_row=start_row,
                max_rows=max_rows,
            )

        store = getattr(self, "_payload_windows", None)
        window = store.window_for(asset_id, mime_type) if store is not None else None
        if window is None:
            return _pages(0, None)

        return window.iterate(
            _pages,
            rows_per_unit=self._payload_rows_per_page_unit(mime_type, batch_size),
            row_count=count_tabular_rows(file_bytes, mime_type),
            on_cursor=lambda cursor: store.record(asset_id, cursor),
        )

    @staticmethod
    def _payload_rows_per_page_unit(mime_type: str, batch_size: int) -> int:
        """How many payload rows one page from ``iter_file_pages`` carries.

        Record-shaped readers (Parquet, Arrow IPC and the ``utils.table_files``
        formats — CSV/TSV, XLSX, JSON lines, Avro, ORC, database files…) emit a
        page per row. Legacy ``.xls`` reaches the detectors as extracted text,
        which is paged in blocks of ``batch_size`` lines — one line per sheet row.
        """
        from ..utils.file_parser import RECORD_SHAPED_MIME_TYPES, normalize_mime_type

        normalized = normalize_mime_type(mime_type)
        return 1 if normalized in RECORD_SHAPED_MIME_TYPES else max(1, batch_size)

    async def fetch_content_bytes(self, asset_id: str) -> tuple[bytes, str] | None:
        """
        Fetch raw bytes and MIME type for an asset (for binary/image detectors).

        Returns (raw_bytes, mime_type) or None if binary content is not available.
        Sources that store raw file bytes should override this method.
        """
        return None

    def extracts_content(self, asset_hash: str) -> bool:
        """Whether this asset's content is meant to be extracted and scanned.

        False for an asset its connector recorded on purpose without content
        (``Asset(extract=False)``): the pipeline then runs no text or binary
        pass, reports no empty-text warning, and records text extraction as
        not applicable. Every asset of every built-in source is extracted.
        """
        return True

    async def fetch_content_pages(self, asset_id: str) -> AsyncGenerator[tuple[str, str], None]:
        """
        Async generator yielding (raw_content, text_content) pages for an asset.

        Default: yields a single result from fetch_content.
        Tabular sources override this to stream pages for ALL strategy.
        """
        result = await self.fetch_content(asset_id)
        if result:
            yield result

    async def fetch_content(self, asset_id: str) -> tuple[str, str] | None:
        """
        Fetch full content for an asset (for detector scanning).

        This method should be implemented by sources that support content fetching.
        It retrieves the full content of an asset given its identifier.

        Args:
            asset_id: Asset identifier (page_id, post_id, document_id, etc.)

        Returns:
            Tuple of (raw_content, text_content) where:
            - raw_content: Original HTML/markup content
            - text_content: Plain text extracted from content
            Returns None if content fetching is not supported or fails.

        Note:
            Default implementation returns None. Sources that support detector
            integration should override this method.
        """
        return None

    def asset_tags(self, asset_hash: str) -> Mapping[str, str]:
        """Facts asserted about an asset, keyed by Tag detector key.

        Two producers: the CUSTOM connector notebook (held by that subclass)
        and the augmentation notebook (held here, for every source type). With
        neither, this returns nothing and the pipeline skips the tag pass
        entirely.
        """
        with self._augmentation_tags_lock:
            return dict(self._augmentation_tags.get(asset_hash, {}))

    def asset_tag_severities(self, asset_hash: str) -> Mapping[str, str]:
        """Per-tag severity overrides, for the keys a connector set one on.

        Only the CUSTOM notebook can express one today (``Tag(value,
        severity=)``); every other source leaves the Tag detector's own
        severity in force, which is what an empty mapping means here.
        """
        return {}

    def asserts_complete_tags(self, asset_hash: str) -> bool:
        """Whether ``asset_tags`` is the *whole* truth about this asset.

        When it is, a Tag detector whose key is absent has positively found
        nothing, and a finding it produced earlier must resolve. Only a
        connector that re-derives every tag on every run can promise that; an
        augmentation notebook may tag a subset, so the default is False.
        """
        return False

    def enrich_finding_location(
        self,
        finding: DetectionResult,
        asset: SingleAssetScanResults,
        text_content: str,
    ) -> None:
        """
        Set a human-readable path on finding.location so users can find the source.

        Override per source type:
        - Tabular (PostgreSQL, MySQL): "schema.table, row N"
        - Web (WordPress): the page URL
        - Slack: permalink or "channel / message_ts"
        """
        pass

    def resolve_link_for_detection(self, link: str) -> str | None:
        """
        Resolve a stored asset link into a concrete HTTP(S) URL for link-based detectors.

        Sources that store non-URL link identifiers (for example, hashed IDs) can override
        this and map those identifiers back to their original URLs.
        """
        return normalize_http_url(link)

    # ── Relationships ────────────────────────────────────────────────────
    #
    # Two ways in, for two shapes of connector.
    #
    # ``add_edge`` is for a connector that learns a relationship while it is
    # walking the source — the natural shape for lineage, where every table
    # brings its own upstreams. Edges are buffered and drained periodically, so
    # a warehouse scan does not hold every column mapping in memory until the
    # end, and a run that dies partway still lands what it found.
    #
    # ``collect_relationships`` is for a connector that can only answer the
    # question once everything is known — the email source pairs messages with
    # attachments this way. It stays because it is the right shape for that job.
    #
    # Both are typed through ``src.graph.edges``: the builders there are what
    # keep a containment relation from being filed as lineage.

    def add_edge(self, edge: Any) -> None:
        """Buffer one relationship edge, to be flushed during the run.

        Safe to call from worker threads.
        """
        if edge is None:
            return
        with self._pending_edges_lock:
            self._pending_edges.append(edge)

    def add_edges(self, edges: Any) -> None:
        """Buffer several edges. Ignores None and empty iterables."""
        if not edges:
            return
        with self._pending_edges_lock:
            self._pending_edges.extend(edge for edge in edges if edge is not None)

    def pending_edge_count(self) -> int:
        with self._pending_edges_lock:
            return len(self._pending_edges)

    def drain_edges(self) -> list[IngestEdge]:
        """Take everything buffered so far, converted to the wire model.

        Called by ``main.py`` between batches and again before the run is
        finalized. Returns wire models rather than SDK objects so the sink stays
        unaware of the builder vocabulary.
        """
        with self._pending_edges_lock:
            buffered = self._pending_edges
            self._pending_edges = []
        return [self._to_ingest_edge(edge) for edge in buffered]

    @staticmethod
    def _to_ingest_edge(edge: Any) -> IngestEdge:
        to_ingest = getattr(edge, "to_ingest", None)
        return to_ingest() if callable(to_ingest) else edge

    async def collect_relationships(self) -> list[IngestEdge]:
        """Return relationships that can only be known once extraction is done.

        Override when the relationship is between two things the connector has
        to see both of first — an email and the attachment it carried. For a
        relationship discovered as you go, prefer ``add_edge``.

        Default: no relationships (empty list).
        """
        return []
