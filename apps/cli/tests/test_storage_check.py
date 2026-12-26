"""Keeping Classifyre's own files in a bucket of an S3 source."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from src import main
from src.sources.azure_blob_storage.source import AzureBlobStorageSource
from src.sources.google_cloud_storage.source import GoogleCloudStorageSource
from src.sources.s3_compatible_storage.source import S3CompatibleStorageSource
from src.utils import file_transfer

KEYS = ["exports/a.csv", "classifyre/workflows/ns/w/r/t.parquet", "classifyre-notes.txt"]


def test_scans_skip_the_files_classifyre_keeps_there(monkeypatch: pytest.MonkeyPatch) -> None:
    s3 = S3CompatibleStorageSource(
        {"type": "S3_COMPATIBLE_STORAGE", "required": {"bucket": "b"}, "masked": {}}
    )
    listing = {"Contents": [{"Key": key, "Size": 3} for key in KEYS]}
    monkeypatch.setattr(s3, "_client", lambda: SimpleNamespace(list_objects_v2=lambda **_: listing))
    gcs = GoogleCloudStorageSource(
        {"type": "GOOGLE_CLOUD_STORAGE", "required": {"bucket": "b"}, "masked": {}}
    )
    blobs = [SimpleNamespace(name=key, size=3) for key in KEYS]
    monkeypatch.setattr(gcs, "_client", lambda: SimpleNamespace(list_blobs=lambda **_: blobs))
    azure = AzureBlobStorageSource(
        {
            "type": "AZURE_BLOB_STORAGE",
            "required": {"account_url": "https://a.blob.core.windows.net", "container": "b"},
            "masked": {},
        }
    )
    pages = SimpleNamespace(by_page=lambda: [blobs])
    container = SimpleNamespace(list_blobs=lambda **_: pages)
    monkeypatch.setattr(
        azure, "_client", lambda: SimpleNamespace(get_container_client=lambda _name: container)
    )
    for source in (s3, gcs, azure):
        assert [ref.key for ref in source._list_objects()] == [
            "exports/a.csv",
            "classifyre-notes.txt",
        ]


def test_the_job_stores_a_file_where_the_api_says(tmp_path: Path) -> None:
    target = tmp_path / "file"
    result: dict[str, Any] = {"status": "SUCCESS", "message": "ok"}
    main._check_storage({"target": {"path": str(target)}, "text": "hello"}, {}, result)
    assert target.read_text() == "hello"
    assert result == {"status": "SUCCESS", "message": "ok"}


def test_a_refused_upload_fails_the_test_without_showing_the_link(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        file_transfer.requests, "put", lambda *_a, **_k: SimpleNamespace(status_code=403)
    )
    result: dict[str, Any] = {"status": "SUCCESS", "message": "ok"}
    check = {"target": {"url": "https://s3/put?signature=secret"}, "text": "hello"}
    main._check_storage(check, {}, result)
    assert result["status"] == "FAILURE"
    assert "HTTP 403" in result["message"]
    assert "secret" not in result["message"]
