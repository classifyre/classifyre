"""Unit tests for payload-level sampling windows.

These cover the arithmetic only — no files, no sources. The counterpart
``test_payload_window_parquet.py`` drives the same logic through real Parquet and
CSV bytes.
"""

from __future__ import annotations

import random
from types import SimpleNamespace
from typing import Any

import pytest

from src.pipeline.payload_window import (
    PayloadWindow,
    PayloadWindowStore,
)

PARQUET = "application/parquet"
CSV = "text/csv"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
PDF = "application/pdf"


def _rows(total: int) -> list[str]:
    return [f"row_{i + 1}" for i in range(total)]


def _factory(total: int, calls: list[tuple[int, int | None]] | None = None) -> Any:
    """A page factory over ``total`` single-row pages, recording its bounds."""
    pages = _rows(total)

    def _pages(start_row: int, max_rows: int | None):
        if calls is not None:
            calls.append((start_row, max_rows))
        window = pages[start_row:] if max_rows is None else pages[start_row : start_row + max_rows]
        yield from window

    return _pages


def _asset(
    *,
    hash: str = "h1",
    checksum: str = "c1",
    name: str = "data.parquet",
    external_url: str = "s3://bucket/data.parquet",
) -> SimpleNamespace:
    return SimpleNamespace(hash=hash, checksum=checksum, name=name, external_url=external_url)


def _store(strategy: str, rows: int = 100, **kwargs: Any) -> PayloadWindowStore:
    store = PayloadWindowStore(strategy, rows, **kwargs)
    store.bind(_asset())
    return store


# ── Strategy selection ───────────────────────────────────────────────────


def test_all_strategy_has_no_window() -> None:
    store = _store("ALL")
    assert store.enabled is False
    assert store.window_for("h1", PARQUET) is None


@pytest.mark.parametrize("strategy", ["RANDOM", "LATEST"])
def test_non_tabular_payload_has_no_window(strategy: str) -> None:
    store = _store(strategy)
    assert store.window_for("h1", PDF) is None
    assert store.window_for("h1", "image/png") is None


@pytest.mark.parametrize("mime", [PARQUET, CSV, XLSX, "text/tab-separated-values"])
def test_tabular_payloads_get_a_window(mime: str) -> None:
    assert _store("LATEST").window_for("h1", mime) is not None


def test_recipe_defaults_to_latest_100() -> None:
    store = PayloadWindowStore.from_recipe({"type": "S3", "sampling": {}})
    assert (store.strategy, store.rows_per_page) == ("LATEST", 100)

    configured = PayloadWindowStore.from_recipe(
        {"sampling": {"strategy": "RANDOM", "rows_per_page": 25}}
    )
    assert (configured.strategy, configured.rows_per_page) == ("RANDOM", 25)


# ── LATEST ───────────────────────────────────────────────────────────────


def test_latest_reads_the_top_rows_every_run() -> None:
    calls: list[tuple[int, int | None]] = []
    store = _store("LATEST", 50)
    window = store.window_for("h1", PARQUET)
    assert window is not None

    assert list(window.iterate(_factory(1000, calls))) == _rows(1000)[:50]
    assert calls == [(0, 50)]


# ── RANDOM ───────────────────────────────────────────────────────────────


def test_random_seeks_when_the_row_count_is_known() -> None:
    """A known row count turns RANDOM into one seek, not a full decode."""
    calls: list[tuple[int, int | None]] = []
    store = _store("RANDOM", 100, rng=random.Random(7))
    window = store.window_for("h1", PARQUET)
    assert window is not None

    pages = list(window.iterate(_factory(1000, calls), row_count=1000))

    assert len(calls) == 1
    start, limit = calls[0]
    assert limit == 100
    assert 0 <= start <= 900
    assert pages == _rows(1000)[start : start + 100]


def test_random_windows_differ_between_runs() -> None:
    starts = set()
    for seed in range(12):
        store = _store("RANDOM", 100, rng=random.Random(seed))
        window = store.window_for("h1", PARQUET)
        assert window is not None
        calls: list[tuple[int, int | None]] = []
        list(window.iterate(_factory(10_000, calls), row_count=10_000))
        starts.add(calls[0][0])
    assert len(starts) > 1


def test_random_reservoir_samples_when_the_row_count_is_unknown() -> None:
    """CSV has no cheap row count, so RANDOM samples in one bounded pass."""
    store = _store("RANDOM", 10, rng=random.Random(3))
    window = store.window_for("h1", CSV)
    assert window is not None

    pages = list(window.iterate(_factory(500), row_count=None))

    assert len(pages) == 10
    assert len(set(pages)) == 10
    assert set(pages) <= set(_rows(500))


def test_random_reservoir_covers_the_whole_payload_over_many_runs() -> None:
    """Every row must be reachable, not just the first window."""
    seen: set[str] = set()
    for seed in range(40):
        store = _store("RANDOM", 5, rng=random.Random(seed))
        window = store.window_for("h1", CSV)
        assert window is not None
        seen.update(window.iterate(_factory(60), row_count=None))
    assert len(seen) > 5
    # Rows from the tail are reachable, which a "first N" implementation fails.
    assert any(row in seen for row in _rows(60)[40:])


# ── Identity ─────────────────────────────────────────────────────────────


def test_unbound_asset_id_still_gets_a_bounded_window() -> None:
    """An unregistered id still gets a bounded window."""
    store = PayloadWindowStore("LATEST", 100)
    window = store.window_for("never-seen", PARQUET)
    assert window is not None
    assert window.start_row == 0


# ── Scan-cache interaction ───────────────────────────────────────────────


def test_advances_for_is_always_true_under_random() -> None:
    store = _store("RANDOM", 100)
    assert store.advances_for(_asset()) is True


@pytest.mark.parametrize("strategy", ["LATEST", "ALL"])
def test_advances_for_is_false_for_stable_strategies(strategy: str) -> None:
    assert _store(strategy, 100).advances_for(_asset()) is False


def test_advances_for_is_false_for_a_payload_with_no_row_axis() -> None:
    store = PayloadWindowStore("RANDOM", 100)
    pdf = _asset(name="report.pdf", external_url="s3://bucket/report.pdf")
    store.bind(pdf)
    assert store.advances_for(pdf) is False


def test_advances_for_is_false_for_a_child_lifted_out_of_a_tabular_parent() -> None:
    """The container's extension must not make its children look row-shaped.

    An image extracted from a parquet is addressed under the parquet's name; if
    that counted as a row axis, the cache could never skip any embedded child.
    """
    store = PayloadWindowStore("RANDOM", 100)
    child = _asset(
        hash="h2",
        name="data.parquet#row=12;col=image",
        external_url="s3://bucket/data.parquet#row=12;col=image",
    )
    store.bind(child)
    assert store.advances_for(child) is False


def test_advances_for_is_true_for_a_tabular_child_of_a_container() -> None:
    """A CSV pulled out of an archive does have its own row axis."""
    store = PayloadWindowStore("RANDOM", 100)
    child = _asset(
        hash="h3",
        name="docs.zip#reports/q3.csv",
        external_url="s3://bucket/docs.zip#reports/q3.csv",
    )
    store.bind(child)
    assert store.advances_for(child) is True


# ── Window shape ─────────────────────────────────────────────────────────


def test_unknown_strategy_reads_everything_rather_than_under_scanning() -> None:
    calls: list[tuple[int, int | None]] = []
    window = PayloadWindow(strategy="SOMETHING_NEW", rows_per_page=10)
    assert list(window.iterate(_factory(30, calls))) == _rows(30)
    assert calls == [(0, None)]


# ── Direct row addressing (row_bounds) ───────────────────────────────────


def test_row_bounds_latest_reads_the_top_of_the_payload() -> None:
    assert PayloadWindow(strategy="LATEST", rows_per_page=10).row_bounds() == (0, 10)


def test_row_bounds_random_seeks_inside_the_payload() -> None:
    window = PayloadWindow(strategy="RANDOM", rows_per_page=10, rng=random.Random(7))
    start, take = window.row_bounds(row_count=100)
    assert take == 10
    assert 0 <= start <= 90


def test_row_bounds_random_without_a_row_count_reads_from_the_top() -> None:
    """No total means no safe offset to seek to — guessing could land past the end."""
    window = PayloadWindow(strategy="RANDOM", rows_per_page=10, rng=random.Random(7))
    assert window.row_bounds() == (0, 10)


def test_row_bounds_unwindowed_strategy_reads_everything() -> None:
    assert PayloadWindow(strategy="ALL", rows_per_page=10).row_bounds() == (0, None)
