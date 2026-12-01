from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from src.sources import get_source, list_available_sources
from src.sources.object_storage.base import ContentSnapshot, ObjectRef
from src.sources.sandbox.source import SandboxSource
from src.utils.sampling_cursor import encode_sampling_cursor


def _recipe(strategy: str = "ALL", rows_per_page: int = 10) -> dict:
    return {
        "type": "SANDBOX",
        "required": {},
        "masked": {},
        "optional": {},
        "sampling": {"strategy": strategy, "rows_per_page": rows_per_page},
    }


def _refs(count: int = 15) -> list[ObjectRef]:
    now = datetime.now(UTC)
    return [
        ObjectRef(
            key=f"file-{index}",
            size=index + 1,
            last_modified=now - timedelta(minutes=index),
            etag=f"hash-{index}",
            content_type_hint="text/plain",
        )
        for index in range(count)
    ]


def test_sandbox_source_is_registered_and_requires_source_id() -> None:
    assert "sandbox" in list_available_sources()
    source = get_source(_recipe(), source_id="source-1", runner_id="runner-1")
    assert isinstance(source, SandboxSource)
    assert source._max_object_bytes() == 50 * 1024 * 1024
    source.cleanup()
    with pytest.raises(ValueError, match="source ID"):
        SandboxSource(_recipe())


async def _sample_sandbox(source: SandboxSource, refs: list[ObjectRef], monkeypatch):
    from src.pipeline.asset_sampler import select_assets_for_processing

    monkeypatch.setattr(source, "_list_objects", lambda: iter(refs))
    source.set_discovery_only(True)
    discovered = [a async for batch in source.extract_raw() for a in batch]
    source.set_discovery_only(False)
    return discovered, select_assets_for_processing(source, discovered)


@pytest.mark.asyncio
async def test_sandbox_sampling_all_latest_and_random(monkeypatch) -> None:
    refs = _refs()
    all_source = SandboxSource(_recipe("ALL"), source_id="source-1")
    latest_source = SandboxSource(_recipe("LATEST"), source_id="source-1")
    random_source = SandboxSource(_recipe("RANDOM"), source_id="source-1")
    try:
        _, sel_all = await _sample_sandbox(all_source, refs, monkeypatch)
        assert [a.metadata["object_key"] for a in sel_all.selected] == [ref.key for ref in refs]

        _, sel_latest = await _sample_sandbox(latest_source, list(reversed(refs)), monkeypatch)
        assert [a.metadata["object_key"] for a in sel_latest.selected] == [
            ref.key for ref in refs[:10]
        ]

        disc_rand, sel_rand = await _sample_sandbox(random_source, refs, monkeypatch)
        assert len(disc_rand) == len(refs)
        assert len(sel_rand.selected) == 10
        assert len(sel_rand.skipped) == len(refs) - 10
    finally:
        all_source.cleanup()
        latest_source.cleanup()
        random_source.cleanup()


@pytest.mark.asyncio
async def test_sandbox_automatic_sampling_reads_new_uploads_first_and_does_not_start_over(
    monkeypatch,
) -> None:
    refs = _refs()

    async def run(listing: list[ObjectRef], cursor: dict | None) -> tuple[list[str], dict | None]:
        if cursor is None:
            monkeypatch.delenv("CLASSIFYRE_SAMPLING_CURSOR", raising=False)
        else:
            monkeypatch.setenv("CLASSIFYRE_SAMPLING_CURSOR", encode_sampling_cursor(cursor))
        source = SandboxSource(_recipe("AUTOMATIC"), source_id="source-1")
        try:
            _disc, sel = await _sample_sandbox(source, listing, monkeypatch)
            next_cursor = source.current_sampling_cursor()
        finally:
            source.cleanup()
        return [a.metadata["object_key"] for a in sel.selected], (
            next_cursor if next_cursor is not None else cursor
        )

    first, cursor = await run(refs, None)
    assert first == [ref.key for ref in refs[:10]]

    # A file uploaded between runs is read before the backfill carries on.
    uploaded = ObjectRef(
        key="file-new",
        size=1,
        last_modified=datetime.now(UTC) + timedelta(minutes=1),
        etag="hash-new",
        content_type_hint="text/plain",
    )
    second, cursor = await run([*refs, uploaded], cursor)
    assert second == ["file-new", *[ref.key for ref in refs[10:]]]
    assert cursor is not None and cursor["objects"]["done"] is True

    # Everything has been read: the sweep does not wrap around and start over.
    third, settled = await run([*refs, uploaded], cursor)
    assert third == []
    assert settled == cursor


@pytest.mark.asyncio
async def test_sandbox_asset_identity_and_file_metadata_are_stable(monkeypatch) -> None:
    source = SandboxSource(_recipe(), source_id="source-1", runner_id="runner-1")
    metadata = {
        "id": "file-id",
        "fileName": "customer.csv",
        "fileSizeBytes": 14,
        "contentHash": "abc123",
        "declaredMimeType": "text/csv",
        "createdAt": "2026-07-17T08:00:00Z",
    }
    source._file_by_id = {"file-id": metadata}
    ref = ObjectRef(
        key="file-id",
        size=14,
        last_modified=datetime(2026, 7, 17, 8, tzinfo=UTC),
        etag="abc123",
        content_type_hint="text/csv",
    )
    monkeypatch.setattr(source, "_list_objects", lambda: iter([ref]))
    monkeypatch.setattr(
        source,
        "_build_snapshot",
        lambda _ref: ContentSnapshot(
            mime_type="text/csv",
            raw_content="name\nAda\n",
            text_content="name\nAda\n",
            parse_error=None,
            downloaded_bytes=14,
        ),
    )
    try:
        assets = [asset async for batch in source.extract() for asset in batch]
        first = assets[0]
        assert first.name == "customer.csv"
        assert first.external_url == "sandbox://source-1/file-id"
        assert first.hash == source.generate_hash_id(first.external_url)

        again = source._to_asset(ref)
        assert again.hash == first.hash
        assert again.checksum == first.checksum
        assert again.name == "customer.csv"
    finally:
        source.cleanup()
