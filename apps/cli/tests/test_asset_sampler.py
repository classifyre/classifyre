"""Unit tests for centralized Phase 1.5 asset sampling (``pipeline.asset_sampler``)."""

from __future__ import annotations

import random
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from typing import Any

from src.models.generated_single_asset_scan_results import (
    AssetType,
    SingleAssetScanResults,
)
from src.pipeline.asset_sampler import select_assets_for_processing
from src.pipeline.payload_window import PayloadWindowStore
from src.sources.base import BaseSource
from src.utils.sampling_cursor import encode_sampling_cursor


class _PlatformTestSource(BaseSource):
    source_type = "test_platform"
    ASSET_SAMPLING_MODE = "platform"

    def __init__(
        self,
        recipe: dict[str, Any],
        *,
        cursor_key: str = "assets",
        groups: dict[str, str] | None = None,
        exempt_hashes: set[str] | None = None,
        ranks: dict[str, Any] | None = None,
        fallback_to_random: bool = False,
        sweeping: set[str] | None = None,
    ) -> None:
        super().__init__(recipe)
        self._cursor_key = cursor_key
        self._groups = groups or {}
        self._exempt = exempt_hashes or set()
        self._ranks = ranks
        self._fallback_random = fallback_to_random
        self._sweeping = sweeping or set()
        self.finalized: tuple[list[str], list[str]] | None = None
        self.prepared_groups: list[list[str]] = []

    def asset_sampling_cursor_key(self) -> str:
        return self._cursor_key

    def asset_sampling_group(self, asset: SingleAssetScanResults) -> str | None:
        return self._groups.get(str(asset.hash))

    def asset_is_sampling_exempt(self, asset: SingleAssetScanResults) -> bool:
        return str(asset.hash) in self._exempt

    def asset_sampling_rank(self, asset: SingleAssetScanResults) -> tuple[Any, str]:
        if self._ranks is not None:
            return (self._ranks.get(str(asset.hash)), str(asset.hash))
        return super().asset_sampling_rank(asset)

    def asset_sampling_fallback_to_random(self) -> bool:
        return self._fallback_random

    def is_sweeping_asset(self, asset: SingleAssetScanResults) -> bool:
        return str(asset.hash) in self._sweeping

    def prepare_automatic_sampling(self, assets: list[SingleAssetScanResults]) -> None:
        self.prepared_groups.append([str(a.hash) for a in assets])

    def finalize_asset_sampling(
        self,
        *,
        selected: list[SingleAssetScanResults],
        skipped: list[SingleAssetScanResults],
    ) -> None:
        self.finalized = ([str(a.hash) for a in selected], [str(a.hash) for a in skipped])

    def test_connection(self) -> dict[str, Any]:
        return {"status": "SUCCESS"}

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        if False:
            yield []

    def generate_hash_id(self, asset_id: str) -> str:
        return asset_id

    def abort(self) -> None:
        self._aborted = True


def _recipe(strategy: str, rows_per_page: int = 2) -> dict[str, Any]:
    return {
        "type": "S3_COMPATIBLE_STORAGE",
        "required": {"bucket": "test"},
        "sampling": {"strategy": strategy, "rows_per_page": rows_per_page},
    }


def _make_assets(count: int, *, base: datetime | None = None) -> list[SingleAssetScanResults]:
    origin = base or datetime(2026, 1, 1, tzinfo=UTC)
    return [
        SingleAssetScanResults(
            hash=f"h-{i:02d}",
            checksum=f"c-{i:02d}",
            name=f"file_{i:02d}.csv",
            external_url=f"s3://test/file_{i:02d}.csv",
            links=[],
            asset_type=AssetType.TABLE,
            source_id="src-1",
            created_at=origin + timedelta(hours=i),
            updated_at=origin + timedelta(hours=i),
            runner_id="run-1",
        )
        for i in range(count)
    ]


def test_all_strategy_selects_everything() -> None:
    source = _PlatformTestSource(_recipe("ALL", rows_per_page=2))
    assets = _make_assets(5)

    selection = select_assets_for_processing(source, assets)

    assert [a.hash for a in selection.selected] == [a.hash for a in assets]
    assert selection.skipped == []
    assert source.finalized == ([a.hash for a in assets], [])


def test_latest_strategy_selects_newest_and_skips_rest() -> None:
    source = _PlatformTestSource(_recipe("LATEST", rows_per_page=2))
    assets = _make_assets(5)

    selection = select_assets_for_processing(source, assets)

    assert [a.hash for a in selection.selected] == ["h-04", "h-03"]
    assert [a.hash for a in selection.skipped] == ["h-00", "h-01", "h-02"]


def test_random_strategy_is_unseeded_and_respects_limit() -> None:
    source = _PlatformTestSource(_recipe("RANDOM", rows_per_page=3))
    assets = _make_assets(30)

    sel1 = select_assets_for_processing(source, assets, rng=random.Random(1))
    sel2 = select_assets_for_processing(source, assets, rng=random.Random(2))

    assert len(sel1.selected) == 3
    assert len(sel1.skipped) == 27
    assert {a.hash for a in sel1.selected} != {a.hash for a in sel2.selected}


def test_automatic_strategy_sweeps_across_runs_new_first_then_backfill(monkeypatch) -> None:
    assets = _make_assets(5)

    # Run 1: takes newest 2 (h-04, h-03)
    src1 = _PlatformTestSource(_recipe("AUTOMATIC", rows_per_page=2), cursor_key="objects")
    sel1 = select_assets_for_processing(src1, assets)
    assert {a.hash for a in sel1.selected} == {"h-03", "h-04"}
    assert {a.hash for a in sel1.skipped} == {"h-00", "h-01", "h-02"}
    cursor1 = src1.current_sampling_cursor()
    assert cursor1 is not None

    # Run 2 with saved cursor: backfills next 2 (h-02, h-01)
    monkeypatch.setenv(BaseSource.SAMPLING_CURSOR_ENV, encode_sampling_cursor(cursor1))
    src2 = _PlatformTestSource(_recipe("AUTOMATIC", rows_per_page=2), cursor_key="objects")
    sel2 = select_assets_for_processing(src2, assets)
    assert {a.hash for a in sel2.selected} == {"h-01", "h-02"}
    assert {a.hash for a in sel2.skipped} == {"h-00", "h-03", "h-04"}
    cursor2 = src2.current_sampling_cursor()
    assert cursor2 is not None

    # Run 3: finishes backfill (h-00)
    monkeypatch.setenv(BaseSource.SAMPLING_CURSOR_ENV, encode_sampling_cursor(cursor2))
    src3 = _PlatformTestSource(_recipe("AUTOMATIC", rows_per_page=2), cursor_key="objects")
    sel3 = select_assets_for_processing(src3, assets)
    assert {a.hash for a in sel3.selected} == {"h-00"}
    assert {a.hash for a in sel3.skipped} == {"h-01", "h-02", "h-03", "h-04"}
    cursor3 = src3.current_sampling_cursor()
    assert cursor3 is not None

    # Run 4 (sweep done, nothing new): 0 selected, all 5 skipped
    monkeypatch.setenv(BaseSource.SAMPLING_CURSOR_ENV, encode_sampling_cursor(cursor3))
    src4 = _PlatformTestSource(_recipe("AUTOMATIC", rows_per_page=2), cursor_key="objects")
    sel4 = select_assets_for_processing(src4, assets)
    assert sel4.selected == []
    assert len(sel4.skipped) == 5


def test_automatic_reincludes_unfinished_payload_window_sweeping_asset(monkeypatch) -> None:
    assets = _make_assets(4)
    src1 = _PlatformTestSource(_recipe("AUTOMATIC", rows_per_page=2), cursor_key="objects")
    sel1 = select_assets_for_processing(src1, assets)
    assert {a.hash for a in sel1.selected} == {"h-02", "h-03"}

    # Simulate h-03 still having an unexhausted payload cursor on Run 2
    store = PayloadWindowStore(strategy="AUTOMATIC", rows_per_page=100)
    for asset in assets:
        store.bind(asset)
    store.record_prior(
        [
            {
                "hash": "h-03",
                "cursor": {
                    "v": 1,
                    "kind": "rows",
                    "offset": 100,
                    "rows_seen": 100,
                    "passes": 0,
                    "exhausted": False,
                    "checksum": "c-03",
                    "strategy": "AUTOMATIC",
                },
            }
        ]
    )

    monkeypatch.setenv(
        BaseSource.SAMPLING_CURSOR_ENV, encode_sampling_cursor(src1.current_sampling_cursor() or {})
    )
    src2 = _PlatformTestSource(_recipe("AUTOMATIC", rows_per_page=2), cursor_key="objects")
    sel2 = select_assets_for_processing(src2, assets, payload_windows=store)
    # Backfills h-00, h-01 AND keeps sweeping h-03
    assert {a.hash for a in sel2.selected} == {"h-00", "h-01", "h-03"}
    assert {a.hash for a in sel2.skipped} == {"h-02"}


def test_per_group_and_exempt_assets() -> None:
    assets = _make_assets(5)
    # h-00 is an exempt drive container; h-01/h-02 in drive A; h-03/h-04 in drive B
    source = _PlatformTestSource(
        _recipe("LATEST", rows_per_page=1),
        exempt_hashes={"h-00"},
        groups={"h-01": "drive:A", "h-02": "drive:A", "h-03": "drive:B", "h-04": "drive:B"},
    )

    selection = select_assets_for_processing(source, assets)

    assert [a.hash for a in selection.selected] == ["h-00", "h-02", "h-04"]
    assert [a.hash for a in selection.skipped] == ["h-01", "h-03"]


def test_unranked_latest_respects_fallback_to_random() -> None:
    assets = _make_assets(5)
    no_ranks = {a.hash: None for a in assets}

    src_head = _PlatformTestSource(
        _recipe("LATEST", rows_per_page=2), ranks=no_ranks, fallback_to_random=False
    )
    sel_head = select_assets_for_processing(src_head, assets)
    assert [a.hash for a in sel_head.selected] == ["h-00", "h-01"]

    src_rand = _PlatformTestSource(
        _recipe("LATEST", rows_per_page=2), ranks=no_ranks, fallback_to_random=True
    )
    sel_rand = select_assets_for_processing(src_rand, assets, rng=random.Random(42))
    assert len(sel_rand.selected) == 2
    assert len(sel_rand.skipped) == 3
