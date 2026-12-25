"""The staged results of one workflow run, scanned before anyone may read them.

A built-in source (docs/prd/WF-workflows.md): nobody configures it, and the
recipe lists the files. Each is a Parquet table reached through a link signed
for that one object, or a path in the all-in-one image, so the scan holds no
key to the platform's storage. Everything else is the object storage family's:
columns, row counts and the scan of every row.
"""

from __future__ import annotations

import logging
import tempfile
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

import requests
from pydantic import BaseModel, ConfigDict, Field

from ...models.generated_input import SandboxInput, SandboxRequired
from ...models.generated_single_asset_scan_results import SingleAssetScanResults
from ...utils.file_transfer import fetch_file
from ...utils.range_reader import HttpRangeReader, open_buffered
from ..object_storage.base import ObjectRef, ObjectStorageSourceBase

logger = logging.getLogger(__name__)


class WorkflowResultFile(BaseModel):
    name: str
    #: https:// link signed for this object, or a local path.
    uri: str
    size: int = 0
    #: Changes with every run, so a result is never taken as scanned already.
    version: str = ""


class WorkflowRequired(SandboxRequired):
    model_config = ConfigDict(extra="forbid")
    files: list[WorkflowResultFile] = Field(default_factory=list)


class WorkflowInput(SandboxInput):
    type: Literal["WORKFLOW"]  # type: ignore[assignment]
    required: WorkflowRequired


class _ResultReader(HttpRangeReader):
    def _fetch_range(self, start: int, end_inclusive: int) -> bytes:
        try:
            return super()._fetch_range(start, end_inclusive)
        except requests.RequestException as exc:
            # The link is a key to the file: only the kind of failure is told.
            raise RuntimeError(
                f"Could not read the result {self._label} ({type(exc).__name__})."
            ) from None


class WorkflowSource(ObjectStorageSourceBase):
    source_type = "workflow"
    provider_label = "WORKFLOW"
    input_model = WorkflowInput
    # A result may be larger than the scan's memory. The check reads its footer
    # and the row groups it looks at, wherever the file is.
    SUPPORTS_RANGE_READS = True
    # Every run makes new files, so there is never one that was checked before.
    SUPPORTS_SCAN_CACHE = False

    def _files(self) -> dict[str, WorkflowResultFile]:
        return {file.name: file for file in self.config.required.files}

    def _scope_option(self, key: str, default: Any = None) -> Any:
        return default

    def _connection_option(self, key: str, default: Any = None) -> Any:
        return default

    def _max_object_bytes(self) -> int:
        # Smaller files are fetched whole, larger ones read by byte range.
        return 64 * 1024 * 1024

    def _list_objects(self) -> Iterator[ObjectRef]:
        for file in self._files().values():
            yield ObjectRef(
                key=file.name,
                size=file.size,
                last_modified=datetime.now(UTC),
                etag=file.version or None,
                content_type_hint="application/parquet",
            )

    def _download_object(self, ref: ObjectRef) -> tuple[bytes, str | None]:
        file = self._files()[ref.key]
        if "://" not in file.uri:
            return Path(file.uri).read_bytes(), "application/parquet"
        try:
            response = requests.get(file.uri, timeout=(10, 300))
        except requests.RequestException as exc:
            # The link is a key to the file: only the kind of failure is told.
            raise RuntimeError(
                f"Could not download the result {ref.key} ({type(exc).__name__})."
            ) from None
        if response.status_code >= 400:
            raise RuntimeError(
                f"Could not download the result {ref.key}: HTTP {response.status_code}."
            )
        return response.content, "application/parquet"

    def _open_object_range_reader(self, ref: ObjectRef) -> Any | None:
        file = self._files()[ref.key]
        if "://" not in file.uri:
            return Path(file.uri).open("rb")
        if not ref.size:
            return None
        return open_buffered(
            _ResultReader(
                requests.Session(), file.uri, size=ref.size, timeout=(10, 300), label=ref.key
            )
        )

    def _stream_object(self, ref: ObjectRef) -> Iterator[bytes]:
        with tempfile.TemporaryDirectory(prefix="workflow-") as folder:
            path = fetch_file(self._files()[ref.key].uri, Path(folder) / "result")
            with path.open("rb") as handle:
                while chunk := handle.read(4 * 1024 * 1024):
                    yield chunk

    def _external_url(self, key: str) -> str:
        return f"workflow://{self.source_id}/{key}"

    def _object_file_name(self, ref: ObjectRef) -> str:
        return f"{ref.key}.parquet"

    def _to_asset(self, ref: ObjectRef) -> SingleAssetScanResults:
        asset = super()._to_asset(ref)
        # A table's name: that it is kept as a file is nobody's concern.
        asset.name = ref.key
        return asset
