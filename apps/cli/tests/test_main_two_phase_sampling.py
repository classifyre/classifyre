"""End-to-end orchestration tests for Phase 1 / 1.5 / 1.6 / 2 in ``main.py``."""

from __future__ import annotations

import argparse
from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from src.main import run_command_async
from src.models.generated_single_asset_scan_results import AssetType, SingleAssetScanResults
from src.sources.base import BaseSource


class _FakePlatformSource(BaseSource):
    source_type = "s3_compatible_storage"
    ASSET_SAMPLING_MODE = "platform"
    SUPPORTS_SCAN_CACHE = True
    SCAN_CACHE_VERIFY = "metadata"

    def __init__(self, recipe: dict[str, Any], assets: list[SingleAssetScanResults]) -> None:
        super().__init__(recipe)
        self._assets = assets
        self.evicted: list[str] = []
        self.expanded_parents: list[str] = []
        self.fetched: list[str] = []

    def test_connection(self) -> dict[str, Any]:
        return {"status": "SUCCESS", "message": "ok"}

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        yield list(self._assets)

    async def expand_selected_assets(
        self, selected: list[SingleAssetScanResults]
    ) -> list[SingleAssetScanResults]:
        self.expanded_parents = [str(a.hash) for a in selected]
        children: list[SingleAssetScanResults] = []
        for parent in selected:
            if parent.name.endswith(".zip"):
                child = SingleAssetScanResults(
                    hash=f"{parent.hash}#member",
                    checksum=f"child-{parent.checksum}",
                    name=f"{parent.name}#member.txt",
                    external_url=f"{parent.external_url}#member.txt",
                    links=[],
                    asset_type=AssetType.TXT,
                    source_id=parent.source_id,
                    created_at=parent.created_at,
                    updated_at=parent.updated_at,
                    runner_id=parent.runner_id,
                )
                parent.links.append(child.hash)
                children.append(child)
        return children

    def evict_asset_cache(self, asset_hash: str) -> None:
        self.evicted.append(asset_hash)

    async def fetch_content(self, asset_id: str) -> tuple[str, str] | None:
        self.fetched.append(asset_id)
        return ("hello world", "hello world")

    def generate_hash_id(self, asset_id: str) -> str:
        return asset_id

    def abort(self) -> None:
        self._aborted = True


class _FakeSink:
    def __init__(self) -> None:
        self.emitted_batches: list[tuple[list[dict[str, Any]], bool]] = []
        self.registered_hashes: list[list[str]] = []
        self.status_updates: list[tuple[str, str]] = []
        self.bulk_status_updates: list[tuple[list[str], str]] = []
        self.sampling_cursor: dict[str, Any] | None = None
        self.listing_complete = False
        self.finished = False

    async def start(self) -> None:
        pass

    async def register_discovered_assets(
        self,
        hashes: list[str],
        *,
        include_scan_cache: bool = False,
    ) -> Any:
        _ = include_scan_cache
        self.registered_hashes.append(list(hashes))
        return []

    async def emit_batch(
        self, assets: list[dict[str, Any]], *, skip_findings: bool = False
    ) -> None:
        self.emitted_batches.append((list(assets), skip_findings))

    async def update_asset_status(self, asset_hash: str, status: str, **_kwargs: Any) -> None:
        self.status_updates.append((asset_hash, status))

    async def update_asset_statuses_bulk(self, asset_hashes: list[str], status: str) -> None:
        self.bulk_status_updates.append((list(asset_hashes), status))

    def set_sampling_cursor(self, cursor: dict[str, Any] | None) -> None:
        self.sampling_cursor = cursor

    def set_listing_complete(self) -> None:
        self.listing_complete = True

    async def finish(self) -> None:
        self.finished = True


def _args() -> argparse.Namespace:
    return argparse.Namespace(
        command="extract",
        runner_id="run-1",
        source_id="src-1",
        output_rest_url=None,
        output_type="rest",
        output_batch_size=50,
        output_file_path=None,
        managed_runner=True,
        max_pool_workers=1,
        max_concurrent_assets=2,
        detector_flush_batch_size=5,
    )


def _sample_assets() -> list[SingleAssetScanResults]:
    origin = datetime(2026, 6, 1, tzinfo=UTC)
    names = ["a.csv", "b.csv", "c.csv", "d.zip"]
    return [
        SingleAssetScanResults(
            hash=f"h-{i}",
            checksum=f"ck-{i}",
            name=name,
            external_url=f"s3://bucket/{name}",
            links=[],
            asset_type=AssetType.BINARY if name.endswith(".zip") else AssetType.TABLE,
            source_id="src-1",
            created_at=origin + timedelta(hours=i),
            updated_at=origin + timedelta(hours=i),
            runner_id="run-1",
        )
        for i, name in enumerate(names)
    ]


@pytest.mark.asyncio
async def test_main_two_phase_discovers_all_skips_unsampled_and_expands_selected(
    monkeypatch,
) -> None:
    recipe = {
        "type": "S3_COMPATIBLE_STORAGE",
        "required": {"bucket": "bucket"},
        "sampling": {"strategy": "LATEST", "rows_per_page": 2},
        "detectors": [],
    }
    assets = _sample_assets()
    source = _FakePlatformSource(recipe, assets)
    sink = _FakeSink()

    monkeypatch.setattr("src.main.get_source", lambda *_a, **_kw: source)
    monkeypatch.setattr("src.main.create_output_sink", lambda *_a, **_kw: sink)
    # No detectors here: without this the run would stop after discovery.
    monkeypatch.setattr(source, "requires_content_phase", lambda: True)

    await run_command_async(_args(), recipe)

    assert sink.finished is True
    # Phase 1 discovered and emitted ALL 4 top-level assets upfront
    first_batch, first_skip_findings = sink.emitted_batches[0]
    assert first_skip_findings is True
    assert {item["hash"] for item in first_batch} == {"h-0", "h-1", "h-2", "h-3"}

    # Phase 1.5 marked the 2 older assets SKIPPED in bulk and evicted their caches
    assert sink.bulk_status_updates == [(["h-0", "h-1"], "SKIPPED")]
    assert "h-0" in source.evicted and "h-1" in source.evicted

    # Phase 1.6 expanded ONLY the 2 selected parents (h-3, h-2 — newest first) -> h-3#member created
    assert set(source.expanded_parents) == {"h-2", "h-3"}
    assert any("h-3#member" in batch for batch in sink.registered_hashes)

    # Phase 2 processed ONLY selected parents + expanded child (NOT h-0 or h-1)
    processed_hashes = {h for h, status in sink.status_updates if status == "PROCESSED"}
    assert processed_hashes == {"h-2", "h-3", "h-3#member"}
    assert "h-0" not in processed_hashes and "h-1" not in processed_hashes
    assert sink.sampling_cursor is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "detectors",
    [
        [],
        [
            {"type": "SECRETS", "enabled": False},
            {"type": "PII", "enabled": False},
        ],
    ],
    ids=["none-configured", "all-disabled"],
)
async def test_main_without_detectors_stops_after_discovery(
    monkeypatch, detectors: list[dict[str, Any]]
) -> None:
    """No enabled detector or augmentation reads content, so Phases 1.6 and 2 never run."""
    recipe = {
        "type": "S3_COMPATIBLE_STORAGE",
        "required": {"bucket": "bucket"},
        "sampling": {"strategy": "ALL"},
        "detectors": detectors,
    }
    assets = _sample_assets()
    source = _FakePlatformSource(recipe, assets)
    sink = _FakeSink()

    monkeypatch.setattr("src.main.get_source", lambda *_a, **_kw: source)
    monkeypatch.setattr("src.main.create_output_sink", lambda *_a, **_kw: sink)

    await run_command_async(_args(), recipe)

    assert sink.finished is True
    # Discovery still records every asset.
    first_batch, first_skip_findings = sink.emitted_batches[0]
    assert first_skip_findings is True
    assert {item["hash"] for item in first_batch} == {"h-0", "h-1", "h-2", "h-3"}
    # Every asset is SKIPPED (discovered, not content-scanned), in one bulk call.
    assert sink.bulk_status_updates == [(["h-0", "h-1", "h-2", "h-3"], "SKIPPED")]
    # Nothing was expanded, fetched or processed.
    assert source.expanded_parents == []
    assert source.fetched == []
    assert not [h for h, status in sink.status_updates if status in {"PROCESSING", "PROCESSED"}]
    # No emission carried findings: no Phase 2 payloads.
    assert all(skip for _batch, skip in sink.emitted_batches)
