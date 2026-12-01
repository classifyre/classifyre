"""Regression tests covering every reproduced issue from the b1f4053e code review."""

from __future__ import annotations

import asyncio
import os
import time
import zipfile
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from src.models.generated_single_asset_scan_results import AssetType, SingleAssetScanResults
from src.pipeline.asset_sampler import select_assets_for_processing
from src.pipeline.payload_window import PayloadCursor, PayloadWindowStore
from src.sources import get_source
from src.sources.base import BaseSource
from src.sources.confluence.source import ConfluenceSource
from src.sources.jira.source import JiraSource
from src.sources.local_folder.source import LocalFolderSource
from src.sources.object_storage import base as osb
from src.sources.powerbi.source import PowerBISource
from src.sources.servicedesk.source import ServiceDeskSource
from src.utils.sampling_cursor import encode_sampling_cursor


def _mk_local(
    path: Path,
    strategy: str = "AUTOMATIC",
    rows_per_page: int = 100,
    optional: dict[str, Any] | None = None,
) -> LocalFolderSource:
    recipe: dict[str, Any] = {
        "type": "LOCAL_FOLDER",
        "required": {"path": str(path)},
        "masked": {},
        "optional": optional or {},
        "sampling": {"strategy": strategy, "rows_per_page": rows_per_page},
    }
    return LocalFolderSource(recipe, source_id="s", runner_id="r")


async def _run_phases(src: LocalFolderSource):
    src.set_discovery_only(True)
    stubs: list[SingleAssetScanResults] = []
    async for batch in src.extract_raw():
        stubs.extend(batch)
    src.set_discovery_only(False)
    sel = select_assets_for_processing(src, stubs, getattr(src, "_payload_windows", None))
    kids = await src.expand_selected_assets(list(sel.selected))
    return stubs, sel, kids


def _write_zip(path: Path) -> None:
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("a.txt", "alpha")
        zf.writestr("b.txt", "beta")


@pytest.mark.asyncio
async def test_r1_zip_expansion_failure_never_declares_listing_complete(tmp_path: Path) -> None:
    _write_zip(tmp_path / "x.zip")
    ok = _mk_local(tmp_path)
    _, _, kids = await _run_phases(ok)
    assert len(kids) == 2
    assert ok.listing_complete is False

    bad = _mk_local(tmp_path)

    def boom(_ref: Any) -> Any:
        raise OSError("transient read error")

    bad._download_object = boom  # type: ignore[method-assign]
    _, _, kids2 = await _run_phases(bad)
    assert kids2 == []
    assert bad.listing_complete is False


@pytest.mark.asyncio
async def test_r2_unreadable_local_dir_records_listing_error_and_not_complete(
    tmp_path: Path,
) -> None:
    (tmp_path / "ok.txt").write_text("x")
    locked = tmp_path / "locked"
    locked.mkdir()
    (locked / "secret.csv").write_text("a,b\n1,2\n")
    locked.chmod(0)
    try:
        for strategy in ("AUTOMATIC", "LATEST", "RANDOM"):
            src = _mk_local(tmp_path, strategy)
            stubs, _, _ = await _run_phases(src)
            assert [a.name for a in stubs] == ["ok.txt"]
            assert src._listing_errors >= 1
            assert src.listing_complete is False
    finally:
        locked.chmod(0o755)


@pytest.mark.asyncio
async def test_r3_local_latest_orders_by_mtime_not_ctime(tmp_path: Path) -> None:
    for i in range(10):
        (tmp_path / f"recent{i}.txt").write_text("new")
    time.sleep(0.05)
    for i in range(10):
        old_file = tmp_path / f"archive{i}.txt"
        old_file.write_text("old")
        # mtime 2001, ctime now (like cp -p)
        os.utime(old_file, (1_000_000_000, 1_000_000_000))

    src = _mk_local(tmp_path, "LATEST", 10)
    _, sel, _ = await _run_phases(src)
    assert sorted(a.name for a in sel.selected) == [f"recent{i}.txt" for i in range(10)]
    assert sorted(a.name for a in sel.skipped) == [f"archive{i}.txt" for i in range(10)]


@pytest.mark.asyncio
async def test_r4_rotating_parquet_embedded_window_never_declares_listing_complete(
    tmp_path: Path,
) -> None:
    pa = pytest.importorskip("pyarrow")
    pq = pytest.importorskip("pyarrow.parquet")
    png = bytes.fromhex(
        "89504e470d0a1a0a0000000d494844520000000100000001080600000"
        "01f15c4890000000a49444154789c6300010000050001a5f645400000000049454e44ae426082"
    )
    rows = [{"bytes": png, "path": f"{i}.png"} for i in range(25)]
    pq.write_table(pa.table({"image": rows}), tmp_path / "img.parquet")

    cursor: dict[str, Any] | None = None
    seen: list[set[str]] = []
    for _ in range(2):
        src = _mk_local(tmp_path, "AUTOMATIC", 10)
        store = PayloadWindowStore.from_recipe(src.recipe)
        src.attach_payload_windows(store)
        src.set_discovery_only(True)
        stubs = [a async for batch in src.extract_raw() for a in batch]
        for a in stubs:
            store.bind(a)
        if cursor:
            store.record_prior([{"hash": stubs[0].hash, "cursor": cursor}])
        src.set_discovery_only(False)
        sel = select_assets_for_processing(src, stubs, store)
        kids = await src.expand_selected_assets(list(sel.selected))
        assert src.listing_complete is False
        seen.append({k.name for k in kids})
        w = store.window_for(stubs[0].hash, "application/vnd.apache.parquet")
        assert w is not None
        start, count = w.row_bounds(row_count=25)
        cursor = replace(
            PayloadCursor(),
            offset=start + (count or 0),
            strategy="AUTOMATIC",
            checksum=str(stubs[0].checksum),
        ).to_payload()

    # Different windows ran across the two scans, and neither could retire Run 1's children.
    assert len(seen[0] - seen[1]) == len(seen[0])


@pytest.mark.asyncio
async def test_r5_skipped_csv_and_parquet_get_columns_for_sql_connections(
    tmp_path: Path,
) -> None:
    pa = pytest.importorskip("pyarrow")
    pq = pytest.importorskip("pyarrow.parquet")
    for i in range(12):
        (tmp_path / f"t{i:02d}.csv").write_text("email,name\na@example.com,Bob\n")
    pq.write_table(
        pa.table({"id": [1, 2], "email": ["a@example.com", "b@example.com"]}),
        tmp_path / "00_older.parquet",
    )
    os.utime(tmp_path / "00_older.parquet", (1_500_000_000, 1_500_000_000))

    src = _mk_local(tmp_path, "LATEST", 10)
    _, sel, _ = await _run_phases(src)
    assert len(sel.skipped) == 3

    updated = await src.prepare_skipped_asset_schemas(sel.skipped)
    assert len(updated) == 3
    for asset in sel.skipped:
        cols = (asset.metadata or {}).get("columns")
        assert isinstance(cols, list) and len(cols) == 2
        assert {c["name"] for c in cols} >= {"email"}


@pytest.mark.asyncio
async def test_r6_is_sweeping_asset_is_o1_at_100k_scale(tmp_path: Path) -> None:
    src = _mk_local(tmp_path, "AUTOMATIC", 100)
    keys = [f"k/{i}.parquet" for i in range(2000)]
    src._sampling_cursor = {src.SWEEPING_CURSOR_KEY: keys}

    class _Stub:
        def __init__(self, h: str) -> None:
            self.hash = h

    n = 100_000
    src._object_key_by_hash = {str(i): f"z/{i}" for i in range(n)}
    src._object_key_by_hash["42"] = "k/500.parquet"
    stubs = [_Stub(str(i)) for i in range(n)]

    t0 = time.perf_counter()
    hits = sum(1 for stub in stubs if src.is_sweeping_asset(stub))  # type: ignore[arg-type]
    elapsed = time.perf_counter() - t0
    assert hits == 1
    assert elapsed < 1.0, f"is_sweeping_asset over 100k assets took {elapsed:.2f}s (expected <1s)"


@pytest.mark.asyncio
async def test_r7_lakehouse_manifest_error_records_listing_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    (tmp_path / "ok.txt").write_text("x")
    delta_log = tmp_path / "orders" / "_delta_log"
    delta_log.mkdir(parents=True)
    (delta_log / "00000000000000000000.json").write_text('{"commitInfo":{}}\n')
    (tmp_path / "orders" / "part-0.parquet").write_bytes(b"PAR1")

    def boom(*_args: Any, **_kwargs: Any) -> Any:
        raise OSError("manifest read timed out")

    monkeypatch.setattr(osb, "describe_table", boom)
    src = _mk_local(tmp_path, "AUTOMATIC")
    stubs, _, _ = await _run_phases(src)
    assert [a.name for a in stubs] == ["ok.txt"]
    assert src._listing_errors >= 1
    assert src.listing_complete is False


def _run_custom(nb: str, strategy: str = "AUTOMATIC"):
    src = get_source(
        {
            "type": "CUSTOM",
            "required": {
                "notebook": {"revision": 1, "cells": [{"id": "nb", "type": "code", "source": nb}]}
            },
            "masked": {},
            "optional": {},
            "sampling": {"strategy": strategy, "rows_per_page": 10},
        },
        source_id="s",
        runner_id="r",
    )
    try:

        async def go():
            return [a async for batch in src.extract_raw() for a in batch]

        found = asyncio.run(go())
        sel = select_assets_for_processing(src, found)
        return found, sel, src._self_sampled, src.listing_complete, src.current_sampling_cursor()
    finally:
        src.cleanup()


_NB_HEAD = """from classifyre import Asset, ctx

def test_connection() -> dict:
    return {"status": "SUCCESS", "message": "ok"}

"""


@pytest.mark.parametrize("strategy", ["AUTOMATIC", "LATEST", "RANDOM"])
def test_r8_custom_page_size_and_strategy_reads_stay_platform_sampled(strategy: str) -> None:
    """Reading ctx.page_size / ctx.strategy / ctx.cursor does NOT disable Phase 1.5 sampling."""
    nb_pager = (
        _NB_HEAD
        + """
def extract():
    size = ctx.page_size
    for start in range(0, 60, size):
        for i in range(start, start + size):
            yield Asset(id=f"r{i}", name=f"r{i}", content="x")
"""
    )
    found, sel, self_sampled, listing_complete, _ = _run_custom(nb_pager, strategy)
    assert len(found) == 60
    assert len(sel.selected) == 10
    assert len(sel.skipped) == 50
    assert self_sampled is False
    assert listing_complete is False

    nb_state = (
        _NB_HEAD
        + """
def extract():
    _ = f"last run {ctx.cursor.get('at')} {ctx.strategy}"
    for i in range(60):
        yield Asset(id=f"s{i}", name=f"s{i}", content="x")
"""
    )
    found2, sel2, self_sampled2, listing_complete2, _ = _run_custom(nb_state, strategy)
    assert len(found2) == 60
    assert len(sel2.selected) == 10
    assert len(sel2.skipped) == 50
    assert self_sampled2 is False
    assert listing_complete2 is False


def test_r9_custom_conditional_cursor_never_retires_on_quiet_run(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    nb = (
        _NB_HEAD
        + """
def extract():
    since = ctx.cursor.get("since", 0)
    latest = since
    for i in range(since, 3 if since < 3 else since):
        latest = i + 1
        yield Asset(id=f"r{i}", name=f"r{i}", content="x")
    if since:
        yield Asset(id="summary", name="summary", content="nothing new")
    if latest != since:
        ctx.set_cursor({"since": latest})
"""
    )
    _, _, ss1, lc1, cur = _run_custom(nb, "AUTOMATIC")
    assert ss1 is True and lc1 is False and cur == {"since": 3}

    monkeypatch.setenv(BaseSource.SAMPLING_CURSOR_ENV, encode_sampling_cursor(cur))
    found2, sel2, _ss2, lc2, _ = _run_custom(nb, "AUTOMATIC")
    assert [a.name for a in found2] == ["summary"]
    assert len(sel2.selected) == 1
    assert lc2 is False


def test_r10_custom_top_level_limit_survives_set_offset() -> None:
    nb = (
        _NB_HEAD
        + """
LIMIT = ctx.limit or 10

def extract():
    for i in range(LIMIT + 5):
        yield Asset(id=f"r{i}", name=f"r{i}", content="x")
"""
    )
    found, sel, self_sampled, _, _ = _run_custom(nb, "AUTOMATIC")
    assert len(found) == 15
    assert len(sel.selected) == 15
    assert sel.skipped == []
    assert self_sampled is True


def test_r11_custom_explicit_set_self_sampled_controls_platform_sampling() -> None:
    nb_true = (
        _NB_HEAD
        + """
def extract():
    ctx.set_self_sampled(True)
    for i in range(25):
        yield Asset(id=f"r{i}", name=f"r{i}", content="x")
"""
    )
    found, sel, self_sampled, _, _ = _run_custom(nb_true, "LATEST")
    assert len(found) == 25
    assert len(sel.selected) == 25
    assert sel.skipped == []
    assert self_sampled is True

    nb_false = (
        _NB_HEAD
        + """
def extract():
    _ = ctx.limit
    ctx.set_self_sampled(False)
    for i in range(25):
        yield Asset(id=f"r{i}", name=f"r{i}", content="x")
"""
    )
    found2, sel2, self_sampled2, _, _ = _run_custom(nb_false, "LATEST")
    assert len(found2) == 25
    assert len(sel2.selected) == 10
    assert len(sel2.skipped) == 15
    assert self_sampled2 is False


@pytest.mark.asyncio
async def test_r12_jira_and_servicedesk_expansion_and_eviction() -> None:
    jira = JiraSource(
        {
            "type": "JIRA",
            "required": {
                "base_url": "https://acme.atlassian.net",
                "account_email": "bot@acme.com",
            },
            "masked": {"api_token": "tok"},
            "sampling": {"strategy": "LATEST", "rows_per_page": 10},
        },
        source_id="s",
        runner_id="r",
    )
    issues = [
        {
            "id": str(i),
            "key": f"ENG-{i}",
            "fields": {
                "summary": f"Issue {i}",
                "description": f"Body {i}",
                "created": f"2026-01-{i + 1:02d}T00:00:00Z",
                "updated": f"2026-01-{i + 1:02d}T00:00:00Z",
                "attachment": [
                    {
                        "id": f"att-{i}",
                        "filename": f"spec-{i}.pdf",
                        "content": f"https://acme.atlassian.net/att/{i}",
                        "mimeType": "application/pdf",
                    }
                ],
            },
        }
        for i in range(12)
    ]
    comment_calls: list[str] = []
    jira.client.stream_jira_search_jql = lambda **_kw: iter(issues)  # type: ignore[method-assign]
    jira._fetch_issue_comments = lambda key: comment_calls.append(key) or [{"body": "hello"}]  # type: ignore[method-assign]

    stubs = [a async for batch in jira.extract_raw() for a in batch]
    assert len(stubs) == 12
    assert comment_calls == []  # Zero per-issue comment fetches in Phase 1

    sel = select_assets_for_processing(jira, stubs)
    assert len(sel.selected) == 10
    assert len(sel.skipped) == 2
    for skipped in sel.skipped:
        jira.evict_asset_cache(str(skipped.hash))
        assert str(skipped.hash) not in jira._asset_content_cache
        assert str(skipped.hash) not in jira._issue_by_hash

    expanded_children: list[SingleAssetScanResults] = []
    async for _parent, kids in jira.iter_expanded_selected_assets(sel.selected):
        expanded_children.extend(kids)
    assert len(comment_calls) == 10  # Only selected issues expanded
    assert len(expanded_children) == 20  # 10 comment assets + 10 attachment assets

    sd = ServiceDeskSource(
        {
            "type": "SERVICEDESK",
            "required": {
                "base_url": "https://acme.atlassian.net",
                "account_email": "bot@acme.com",
            },
            "masked": {"api_token": "tok"},
            "sampling": {"strategy": "LATEST", "rows_per_page": 10},
        },
        source_id="s",
        runner_id="r",
    )
    reqs = [
        {
            "issueId": str(i),
            "issueKey": f"SD-{i}",
            "createdDate": {"iso8601": f"2026-01-{i + 1:02d}T00:00:00Z"},
            "requestFieldValues": [{"label": "Summary", "value": f"Req {i}"}],
        }
        for i in range(12)
    ]
    sd_comment_calls: list[str] = []

    def _fake_sd_iter(path: str, **_kw: Any) -> list[dict[str, Any]]:
        if path.endswith("/comment"):
            sd_comment_calls.append(path)
            return [{"id": "c1", "body": "reply"}]
        return []

    sd.client.stream_servicedesk_values = lambda *_a, **_kw: iter(reqs)  # type: ignore[method-assign]
    sd.client.iter_servicedesk_values = _fake_sd_iter  # type: ignore[method-assign]

    sd_stubs = [a async for batch in sd.extract_raw() for a in batch]
    assert len(sd_stubs) == 12 and sd_comment_calls == []
    sd_sel = select_assets_for_processing(sd, sd_stubs)
    for skipped in sd_sel.skipped:
        sd.evict_asset_cache(str(skipped.hash))
        assert str(skipped.hash) not in sd._asset_content_cache
    sd_kids = await sd.expand_selected_assets(sd_sel.selected)
    assert len(sd_comment_calls) == 10
    assert len(sd_kids) == 10


@pytest.mark.asyncio
async def test_r12_confluence_expansion_streams_selected_pages_only() -> None:
    conf = ConfluenceSource(
        {
            "type": "CONFLUENCE",
            "required": {
                "base_url": "https://acme.atlassian.net",
                "account_email": "bot@acme.com",
            },
            "masked": {"api_token": "tok"},
            "sampling": {"strategy": "LATEST", "rows_per_page": 10},
        },
        source_id="s",
        runner_id="r",
    )
    pages = [
        {
            "id": str(i),
            "title": f"Page {i}",
            "status": "current",
            "createdAt": f"2026-01-{i + 1:02d}T00:00:00Z",
            "version": {"createdAt": f"2026-01-{i + 1:02d}T00:00:00Z"},
        }
        for i in range(12)
    ]
    fetched_pages: list[str] = []
    conf._fetch_spaces = lambda: [{"id": "42", "key": "ENG"}]  # type: ignore[method-assign]
    conf.client.stream_confluence_results = lambda *_a, **_kw: iter(pages)  # type: ignore[method-assign]
    conf.client.iter_confluence_results = lambda *_a, **_kw: []  # type: ignore[method-assign]

    def fake_get_json(path: str, **_kw: Any) -> dict[str, Any]:
        fetched_pages.append(path)
        pid = path.rsplit("/", 1)[-1]
        return {"id": pid, "title": f"Page {pid}", "body": {"storage": {"value": "<p>Body</p>"}}}

    conf.client.get_json = fake_get_json  # type: ignore[method-assign]
    stubs = [a async for batch in conf.extract_raw() for a in batch]
    assert len(stubs) == 12 and fetched_pages == []
    sel = select_assets_for_processing(conf, stubs)
    assert len(sel.selected) == 10 and len(sel.skipped) == 2
    for skipped in sel.skipped:
        conf.evict_asset_cache(str(skipped.hash))
        assert str(skipped.hash) not in conf._page_ref_by_hash

    streamed_parents = 0
    async for parent, _kids in conf.iter_expanded_selected_assets(sel.selected):
        if parent is not None:
            streamed_parents += 1
    assert streamed_parents == 10
    assert len(fetched_pages) == 10


@pytest.mark.asyncio
async def test_r14_powerbi_defers_dataset_tables_to_phase_1_6() -> None:
    pbi = PowerBISource(
        {
            "type": "POWERBI",
            "required": {"auth_mode": "ACCESS_TOKEN"},
            "masked": {"access_token": "tok"},
            "optional": {"extraction": {"extract_dataset_schema": True}},
            "sampling": {"strategy": "LATEST", "rows_per_page": 10},
        },
        source_id="s",
        runner_id="r",
    )
    table_calls: list[str] = []
    pbi._list_workspaces = lambda: [{"id": "ws1", "name": "WS"}]  # type: ignore[method-assign]
    pbi._list_datasets = lambda _ws: [  # type: ignore[method-assign]
        {"id": f"ds-{i}", "name": f"DS {i}", "createdDate": f"2026-01-{i + 1:02d}T00:00:00Z"}
        for i in range(12)
    ]
    pbi._list_reports = lambda _ws: []  # type: ignore[method-assign]
    pbi._list_dashboards = lambda _ws: []  # type: ignore[method-assign]
    pbi._dataset_upstream_urns = lambda _ws, _ds: []  # type: ignore[method-assign]
    pbi._list_dataset_tables = lambda _ws, ds_id: table_calls.append(ds_id) or [{"name": "t1"}]  # type: ignore[method-assign]

    stubs = [a async for batch in pbi.extract_raw() for a in batch]
    assert len(stubs) == 13  # 1 workspace + 12 datasets
    assert table_calls == []  # Zero /tables calls in Phase 1!

    sel = select_assets_for_processing(pbi, stubs)
    selected_datasets = [
        a for a in sel.selected if pbi._asset_lookup[str(a.hash)].kind == "dataset"
    ]
    await pbi.expand_selected_assets(sel.selected)
    assert len(table_calls) == len(selected_datasets)
    assert len(table_calls) < 12  # Skipped datasets never fetched /tables!


def test_r15_100k_asset_sampler_performance_and_unknown_strategy_rejected() -> None:
    class _MemSource(BaseSource):
        source_type = "s3_compatible_storage"
        ASSET_SAMPLING_MODE = "platform"

        def test_connection(self) -> dict[str, Any]:
            return {"status": "SUCCESS"}

        async def extract_raw(self):
            yield []

        async def fetch_content(self, asset_id: str):
            return None

        def generate_hash_id(self, asset_id: str) -> str:
            return asset_id

        def abort(self) -> None:
            self._aborted = True

    origin = datetime(2026, 1, 1, tzinfo=UTC)
    n = 100_000
    stubs = [
        SingleAssetScanResults(
            hash=f"h-{i}",
            checksum="ck",
            name=f"file-{i}.csv",
            external_url=f"s3://b/file-{i}.csv",
            links=[],
            asset_type=AssetType.TABLE,
            source_id="s",
            created_at=origin + timedelta(seconds=i),
            updated_at=origin + timedelta(seconds=i),
            runner_id="r",
        )
        for i in range(n)
    ]

    src_auto = _MemSource({"sampling": {"strategy": "AUTOMATIC", "rows_per_page": 100}})
    t0 = time.perf_counter()
    sel = select_assets_for_processing(src_auto, stubs)
    dt = time.perf_counter() - t0
    assert len(sel.selected) == 100
    assert len(sel.skipped) == n - 100
    assert dt < 15.0, f"100k AUTOMATIC sampling took {dt:.2f}s (expected <15s, non-quadratic)"

    # Repeat RANDOM draws are fresh per run
    src_rand = _MemSource({"sampling": {"strategy": "RANDOM", "rows_per_page": 25}})
    draws = {
        tuple(a.hash for a in select_assets_for_processing(src_rand, stubs).selected)
        for _ in range(3)
    }
    assert len(draws) > 1

    # Unknown strategy raises ValueError instead of silently failing open
    src_bad = _MemSource({"sampling": {"strategy": "AUTOMATIC", "rows_per_page": 10}})
    src_bad.recipe["sampling"]["strategy"] = "BOGUS"
    with pytest.raises(ValueError, match="Unsupported sampling strategy"):
        select_assets_for_processing(src_bad, stubs[:20])


def test_r16_phase1_uploads_start_before_listing_ends_and_save_on_failure(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """First assets reach the API during listing, and buffered stubs flush if listing fails."""
    import argparse
    import json
    import threading
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    from src.main import run_command_async
    from src.outputs.base import OutputRuntimeContext
    from src.outputs.rest import RestOutputSink

    events: list[tuple[float, str, int]] = []
    lock = threading.Lock()

    class _Handler(BaseHTTPRequestHandler):
        def _handle(self) -> None:
            length = int(self.headers.get("content-length") or 0)
            raw = self.rfile.read(length) if length else b""
            body = json.loads(raw) if raw else {}
            with lock:
                events.append((time.monotonic(), self.path, len(body.get("assets") or [])))
            out = b"{}"
            self.send_response(200)
            self.send_header("content-length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        do_POST = do_PATCH = do_GET = do_PUT = _handle  # noqa: N815

        def log_message(self, *_args: Any) -> None:
            pass

    def _mk_stub(i: int) -> SingleAssetScanResults:
        t = datetime(2026, 6, 1, tzinfo=UTC)
        return SingleAssetScanResults(
            hash=f"h-{i}",
            checksum=f"c-{i}",
            name=f"f{i}.csv",
            external_url=f"s3://b/f{i}.csv",
            links=[],
            asset_type=AssetType.TABLE,
            source_id="src-1",
            created_at=t,
            updated_at=t,
            runner_id="run-1",
        )

    class _SyncListingSource(BaseSource):
        source_type = "s3_compatible_storage"
        ASSET_SAMPLING_MODE = "platform"

        def __init__(self, recipe: dict[str, Any], pages: int, fail_at: int | None = None) -> None:
            super().__init__(recipe)
            self.pages = pages
            self.fail_at = fail_at
            self.listed_at: float | None = None

        def test_connection(self) -> dict[str, Any]:
            return {"status": "SUCCESS"}

        async def extract_raw(self):
            for p in range(self.pages):
                if self.fail_at == p:
                    raise RuntimeError("listing page failed")
                time.sleep(0.02)
                yield [_mk_stub(p * 50 + j) for j in range(50)]
            self.listed_at = time.monotonic()

        async def fetch_content(self, _a: str):
            return ("x", "x")

        def generate_hash_id(self, a: str) -> str:
            return a

        def abort(self) -> None:
            self._aborted = True

    def _run_case(
        pages: int, fail_at: int | None
    ) -> tuple[_SyncListingSource, list[tuple[float, str, int]], str | None]:
        events.clear()
        srv = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            recipe = {
                "type": "S3_COMPATIBLE_STORAGE",
                "required": {"bucket": "b"},
                "sampling": {"strategy": "LATEST", "rows_per_page": 1},
                "detectors": [],
            }
            src = _SyncListingSource(recipe, pages, fail_at)
            sink = RestOutputSink(
                OutputRuntimeContext(
                    source_id="src-1", runner_id="run-1", managed_runner=True, batch_size=50
                ),
                base_url=f"http://127.0.0.1:{srv.server_port}",
                timeout_sec=30,
            )
            monkeypatch.setattr("src.main.get_source", lambda *_a, **_k: src)
            monkeypatch.setattr("src.main.create_output_sink", lambda *_a, **_k: sink)
            cli_args = argparse.Namespace(
                command="extract",
                runner_id="run-1",
                source_id="src-1",
                output_rest_url=None,
                output_type="rest",
                output_batch_size=50,
                output_file_path=None,
                managed_runner=True,
                max_pool_workers=1,
                max_concurrent_assets=1,
                detector_flush_batch_size=5,
            )
            err = None
            try:
                asyncio.run(run_command_async(cli_args, recipe))
            except BaseException as exc:
                err = type(exc).__name__
            bulk = [e for e in events if e[1].endswith("/assets/bulk")]
            return src, bulk, err
        finally:
            srv.shutdown()

    # Case 1: 20 pages (1,000 assets) — first batch reaches API well BEFORE listing finishes
    src_ok, bulk_ok, err_ok = _run_case(20, None)
    assert err_ok is None
    assert src_ok.listed_at is not None
    assert bulk_ok[0][0] < src_ok.listed_at
    # 50 (first immediate page) + 250 + 250 + 250 + 200 = 5 Phase 1 bulk calls + 1 Phase 2 scan call
    assert len(bulk_ok) <= 7

    # Case 2: Listing fails at page 14 (700 assets yielded) — all 700 reach the API
    _src_fail, bulk_fail, err_fail = _run_case(20, fail_at=14)
    assert err_fail == "SystemExit"
    assert sum(b[2] for b in bulk_fail) == 700


@pytest.mark.asyncio
async def test_r17_phase16_batches_parents_and_children(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """100 Jira issues with 1 attachment each take <= 3 Phase 1.6 API calls, not 300."""
    from src.main import run_command_async
    from tests.test_main_two_phase_sampling import _args, _FakeSink

    issues = [
        {
            "id": str(i),
            "key": f"P-{i}",
            "fields": {
                "summary": f"s{i}",
                "updated": "2026-01-01T00:00:00.000+0000",
                "created": "2026-01-01T00:00:00.000+0000",
                "attachment": [
                    {
                        "id": f"at{i}",
                        "filename": f"f{i}.txt",
                        "mimeType": "text/plain",
                        "content": f"https://x.atlassian.net/a/{i}",
                        "size": 3,
                        "created": "2026-01-01T00:00:00.000+0000",
                    }
                ],
            },
        }
        for i in range(100)
    ]
    recipe: dict[str, Any] = {
        "type": "JIRA",
        "required": {"base_url": "https://x.atlassian.net", "account_email": "a@b.co"},
        "masked": {"api_token": "t"},
        "optional": {},
        "sampling": {"strategy": "ALL"},
        "detectors": [],
    }
    src = JiraSource(recipe, source_id="s", runner_id="r")
    src.client.stream_jira_search_jql = lambda **_k: iter(issues)  # type: ignore[method-assign]
    src.client.get_json = lambda *_a, **_k: {"comments": []}  # type: ignore[method-assign]
    sink = _FakeSink()
    marks: dict[str, tuple[int, int]] = {}
    orig_sdo = src.set_discovery_only

    def _sdo(value: bool) -> None:
        if not value:
            marks["p1"] = (
                len([b for b in sink.emitted_batches if b[1]]),
                len(sink.registered_hashes),
            )
        return orig_sdo(value)

    src.set_discovery_only = _sdo  # type: ignore[method-assign]
    monkeypatch.setattr("src.main.get_source", lambda *_a, **_k: src)
    monkeypatch.setattr("src.main.create_output_sink", lambda *_a, **_k: sink)

    await run_command_async(_args(), recipe)
    stubs = [b for b in sink.emitted_batches if b[1]]
    p16_bulk_calls = len(stubs) - marks["p1"][0]
    p16_register_calls = len(sink.registered_hashes) - marks["p1"][1]
    assert p16_bulk_calls <= 2, f"Expected <=2 Phase 1.6 bulk calls, got {p16_bulk_calls}"
    assert p16_register_calls <= 1, (
        f"Expected <=1 Phase 1.6 register call, got {p16_register_calls}"
    )


@pytest.mark.asyncio
async def test_r18_skipped_schema_probe_advances_across_runs_and_caps_bytes(
    tmp_path: Path,
) -> None:
    """500 skipped CSVs are probed 200 -> 200 -> 100 -> 0 across runs via known_column_checksums,
    and oversized JSON / total byte limits are enforced."""
    for i in range(510):
        (tmp_path / f"t{i:03d}.csv").write_text("id,email\n1,a@example.com\n", encoding="utf-8")

    # Simulate persisted hash -> checksum map returned by /assets/discover
    persisted_col_checksums: dict[str, str] = {}
    probed_sets: list[set[str]] = []

    for _run in range(4):
        src = _mk_local(tmp_path, strategy="LATEST", rows_per_page=10)
        src.set_discovery_only(True)
        stubs = [a async for batch in src.extract_raw() for a in batch]
        src.set_discovery_only(False)
        sel = select_assets_for_processing(src, stubs, None)
        assert len(sel.skipped) == 500
        updated = await src.prepare_skipped_asset_schemas(
            sel.skipped,
            known_column_checksums=persisted_col_checksums,
        )
        probed_sets.append({a.name for a in updated})
        for a in updated:
            assert isinstance(a.metadata, dict) and a.metadata.get("columns")
            persisted_col_checksums[str(a.hash)] = str(a.checksum)

    assert [len(s) for s in probed_sets] == [200, 200, 100, 0]
    assert len(set.union(*probed_sets)) == 500

    # Modify one previously probed CSV -> its checksum changes and it is re-probed
    changed = tmp_path / "t000.csv"
    changed.write_text("id,email,phone\n1,a@example.com,555\n", encoding="utf-8")
    os.utime(changed, (time.time() - 86400, time.time() - 86400))
    src5 = _mk_local(tmp_path, strategy="LATEST", rows_per_page=10)
    src5.set_discovery_only(True)
    stubs5 = [a async for batch in src5.extract_raw() for a in batch]
    src5.set_discovery_only(False)
    sel5 = select_assets_for_processing(src5, stubs5, None)
    updated5 = await src5.prepare_skipped_asset_schemas(
        sel5.skipped,
        known_column_checksums=persisted_col_checksums,
    )
    assert [a.name for a in updated5] == ["t000.csv"]
    col_names = [c["name"] for c in updated5[0].metadata["columns"]]
    assert col_names == ["id", "email", "phone"]

    # Byte budget & oversized JSON cap enforced
    big_dir = tmp_path / "caps"
    big_dir.mkdir()
    (big_dir / "small.json").write_text('[{"a": 1, "b": 2}]', encoding="utf-8")
    (big_dir / "huge.json").write_bytes(b'[{"a": "' + b"x" * (3 * 1024 * 1024) + b'"}]')
    src_cap = _mk_local(big_dir, strategy="LATEST", rows_per_page=10)
    src_cap.set_discovery_only(True)
    stubs_cap = [a async for batch in src_cap.extract_raw() for a in batch]
    src_cap.set_discovery_only(False)
    updated_cap = await src_cap.prepare_skipped_asset_schemas(stubs_cap)
    assert {a.name for a in updated_cap} == {"small.json"}


@pytest.mark.asyncio
async def test_r19_powerbi_new_table_changes_dataset_checksum() -> None:
    """Adding a table to a Power BI dataset updates its checksum in Phase 1.6."""

    def _pbi(tables: list[dict[str, Any]]) -> PowerBISource:
        src = PowerBISource(
            {
                "type": "POWERBI",
                "required": {"auth_mode": "ACCESS_TOKEN"},
                "masked": {"access_token": "t"},
                "optional": {"extraction": {"extract_dataset_schema": True}},
                "sampling": {"strategy": "ALL"},
            },
            source_id="s",
            runner_id="r",
        )
        src._list_workspaces = lambda: [{"id": "ws1", "name": "WS"}]  # type: ignore[method-assign]
        src._list_datasets = lambda _w: [  # type: ignore[method-assign]
            {"id": "ds1", "name": "Sales", "createdDate": "2026-01-01T00:00:00Z"}
        ]
        src._list_reports = lambda _w: []  # type: ignore[method-assign]
        src._list_dashboards = lambda _w: []  # type: ignore[method-assign]
        src._dataset_upstream_urns = lambda _w, _d: []  # type: ignore[method-assign]
        src._list_dataset_tables = lambda _w, _d: tables  # type: ignore[method-assign]
        return src

    checksums: list[str] = []
    for tables in ([{"name": "orders"}], [{"name": "orders"}, {"name": "patients_ssn"}]):
        src = _pbi(tables)
        stubs = [a async for batch in src.extract_raw() for a in batch]
        await src.expand_selected_assets(stubs)
        ds = next(a for a in stubs if src._asset_lookup[str(a.hash)].kind == "dataset")
        checksums.append(str(ds.checksum))
    assert checksums[0] != checksums[1]


@pytest.mark.asyncio
async def test_r20_listing_error_blocks_retirement_under_all(tmp_path: Path) -> None:
    """An unreadable subdirectory under strategy=ALL marks partial_coverage so retirement is blocked."""
    (tmp_path / "ok.txt").write_text("x", encoding="utf-8")
    locked = tmp_path / "locked"
    locked.mkdir()
    (locked / "secret.csv").write_text("a,b\n1,2\n", encoding="utf-8")
    locked.chmod(0)
    try:
        src = _mk_local(tmp_path, strategy="ALL")
        stubs = [a async for batch in src.extract_raw() for a in batch]
        assert [a.name for a in stubs] == ["ok.txt"]
        assert src._listing_errors >= 1
        assert src.listing_complete is False
        assert src.partial_coverage is True
    finally:
        locked.chmod(0o755)
