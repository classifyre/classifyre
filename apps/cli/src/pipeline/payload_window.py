"""Apply the sampling strategy *inside* one asset, not just across assets.

A tabular payload has a row axis, so the strategy can address it:

* ``RANDOM`` reads a different ``rows_per_page`` rows every run.
* ``LATEST`` reads the top ``rows_per_page`` rows.
* ``ALL`` reads everything.

Only payloads with a row axis are windowed. A PDF, an image or a Word document
has no meaningful "next 100 rows", so ``window_for`` returns ``None`` for them
and the caller streams the payload unchanged.

Under ``RANDOM``, an unchanged checksum is not proof that this run would scan
the same rows as the last run, so ``advances_for`` tells ``pipeline.scan_cache``
not to skip tabular payloads under ``RANDOM``.
"""

from __future__ import annotations

import random
import threading
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Any

from ..utils.file_parser import is_tabular_mime_type, tabular_mime_type_for_name

STRATEGY_RANDOM = "RANDOM"
STRATEGY_LATEST = "LATEST"
STRATEGY_ALL = "ALL"

# Strategies that read a bounded slice of a payload. ALL is deliberately absent:
# it reads everything, so there is no window to compute.
WINDOWED_STRATEGIES = frozenset({STRATEGY_RANDOM, STRATEGY_LATEST})

# Strategies whose window moves between runs, so an unchanged checksum is not
# proof that this run would scan the same rows.
ADVANCING_STRATEGIES = frozenset({STRATEGY_RANDOM})

DEFAULT_ROWS_PER_PAGE = 100

# A factory the window calls to produce payload rows: (start_row, max_rows) with
# ``max_rows=None`` meaning "to the end". Implemented by ``iter_file_pages``,
# which pushes the bounds down into the parquet/CSV reader so skipped rows are
# never decoded.
PageFactory = Callable[[int, "int | None"], Iterator[str]]


def _coerce_int(value: Any, default: int = 0) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError):
        return default
    return parsed


@dataclass(frozen=True)
class PayloadWindow:
    """The slice of one payload this run reads.

    Holds no bytes: it drives a ``PageFactory`` so the bounds can be pushed into
    the reader instead of decoding rows only to drop them.
    """

    strategy: str
    rows_per_page: int
    rng: random.Random | None = None

    @property
    def start_row(self) -> int:
        """First row this run reads."""
        return 0

    def row_bounds(self, *, row_count: int | None = None) -> tuple[int, int | None]:
        """The concrete ``(start_row, max_rows)`` this run covers.

        For consumers that address the payload's rows directly instead of through a
        ``PageFactory`` — child-asset expansion reads the same rows the detectors
        will.

        ``max_rows`` is None only for a strategy that reads the whole payload.
        Under RANDOM this draws its own window: the two passes then sample the same
        payload independently, which is within what RANDOM promises.
        """
        take = max(1, self.rows_per_page)
        if self.strategy == STRATEGY_LATEST:
            return 0, take
        if self.strategy == STRATEGY_RANDOM:
            if row_count is not None and row_count > 0:
                rng = self.rng or random.Random()
                return rng.randint(0, max(0, row_count - take)), take
            # Without a row count there is nothing to seek into. Reservoir sampling
            # is not available to a direct-addressing caller, so read from the top
            # rather than guess at an offset that may be past the end.
            return 0, take
        return 0, None

    def iterate(
        self,
        pages: PageFactory,
        *,
        rows_per_unit: int = 1,
        row_count: int | None = None,
    ) -> Iterator[str]:
        """Yield this run's rows.

        ``rows_per_unit`` is how many payload rows one yielded page carries.
        Record-shaped readers (Parquet, CSV) emit one row per page, so it is 1;
        a spreadsheet reaches the detectors as extracted text and emits a block
        of lines per page.

        ``row_count`` is the payload's total row count when the reader can supply
        it for free (Parquet keeps it in the footer). RANDOM uses it to seek
        straight to a random window; without it, RANDOM falls back to reservoir
        sampling, which still visits every row but holds only one window.
        """
        take = max(1, self.rows_per_page)
        unit = max(1, rows_per_unit)

        if self.strategy == STRATEGY_LATEST:
            yield from pages(0, take)
            return

        if self.strategy == STRATEGY_RANDOM:
            yield from self._iterate_random(pages, take, unit, row_count)
            return

        # ALL or unknown strategy: read everything rather than silently under-scan.
        yield from pages(0, None)

    # ── RANDOM ───────────────────────────────────────────────────────────

    def _iterate_random(
        self,
        pages: PageFactory,
        take: int,
        unit: int,
        row_count: int | None,
    ) -> Iterator[str]:
        rng = self.rng or random.Random()

        if row_count is not None and row_count > 0:
            # The reader knows the row count up front, so a random window costs
            # one seek instead of a full decode.
            start = rng.randint(0, max(0, row_count - take))
            yield from pages(start, take)
            return

        # No row count available (CSV and friends): reservoir-sample so every
        # page has an equal chance without materialising the payload. One pass,
        # at most one window held.
        capacity = max(1, -(-take // unit))
        reservoir: list[str] = []
        for index, page in enumerate(pages(0, None)):
            if index < capacity:
                reservoir.append(page)
                continue
            slot = rng.randint(0, index)
            if slot < capacity:
                reservoir[slot] = page
        yield from reservoir


class PayloadWindowStore:
    """Per-run payload windowing configuration and asset binding.

    Thread-safe: assets are processed concurrently and page iteration runs on
    worker threads.
    """

    def __init__(
        self,
        strategy: str,
        rows_per_page: int = DEFAULT_ROWS_PER_PAGE,
        *,
        rng: random.Random | None = None,
    ) -> None:
        normalized = (strategy or STRATEGY_LATEST).strip().upper()
        self.strategy = STRATEGY_LATEST if normalized == "AUTOMATIC" else normalized
        self.rows_per_page = (
            rows_per_page if rows_per_page and rows_per_page > 0 else DEFAULT_ROWS_PER_PAGE
        )
        self._rng = rng
        self._lock = threading.Lock()
        self._alias: dict[str, str] = {}
        self._names: dict[str, str] = {}

    # ── Construction ─────────────────────────────────────────────────────

    @classmethod
    def from_recipe(cls, recipe: dict[str, Any]) -> PayloadWindowStore:
        sampling = recipe.get("sampling")
        sampling = sampling if isinstance(sampling, dict) else {}
        return cls(
            strategy=str(sampling.get("strategy") or STRATEGY_LATEST),
            rows_per_page=_coerce_int(sampling.get("rows_per_page"), DEFAULT_ROWS_PER_PAGE),
        )

    @property
    def enabled(self) -> bool:
        """Whether any payload is windowed at all under this strategy."""
        return self.strategy in WINDOWED_STRATEGIES

    # ── Identity ─────────────────────────────────────────────────────────

    def bind(self, asset: Any) -> None:
        """Register an asset's ids and name for this run."""
        asset_hash = str(getattr(asset, "hash", "") or "")
        if not asset_hash:
            return
        name = getattr(asset, "name", None)
        with self._lock:
            self._alias[asset_hash] = asset_hash
            external_url = str(getattr(asset, "external_url", "") or "")
            if external_url:
                self._alias[external_url] = asset_hash
            if name:
                self._names[asset_hash] = str(name)

    # ── Windows ──────────────────────────────────────────────────────────

    def window_for(self, asset_id: str | None, mime_type: str) -> PayloadWindow | None:
        """The window for one payload, or None when it should stream unchanged.

        None covers every case where windowing does not apply: the ALL strategy,
        and any payload without a row axis.
        """
        _ = asset_id
        if not self.enabled or not is_tabular_mime_type(mime_type):
            return None

        return PayloadWindow(
            strategy=self.strategy,
            rows_per_page=self.rows_per_page,
            rng=self._rng,
        )

    # ── Scan-cache interaction ───────────────────────────────────────────

    def advances_for(self, asset: Any) -> bool:
        """Whether this run would read *different* rows of the asset than the last.

        The scan cache skips an asset whose checksum is unchanged. Under RANDOM
        a fresh sample is drawn every run for tabular payloads, so the cache
        must not skip them.
        """
        if self.strategy not in ADVANCING_STRATEGIES:
            return False

        if not self._looks_tabular(asset):
            return False

        return self.strategy == STRATEGY_RANDOM

    def _looks_tabular(self, asset: Any) -> bool:
        """Guess a row axis from the asset's name — no bytes, no download."""
        for candidate in (
            getattr(asset, "name", None),
            getattr(asset, "external_url", None),
        ):
            value = str(candidate or "").strip()
            if value and tabular_mime_type_for_name(_own_format_name(value)) is not None:
                return True
        return False


def _own_format_name(value: str) -> str:
    """The part of an asset id whose extension describes *that asset's* format.

    A child extracted from a container is addressed as ``<container>#<location>``,
    so the container's extension says nothing about the child: an image lifted out
    of a parquet is not row-shaped just because its parent is. Reading the whole id
    would mark every such child as tabular, and ``advances_for`` would then keep the
    scan cache from ever skipping any of them.
    """
    _, separator, fragment = value.rpartition("#")
    return fragment if separator and fragment else value
