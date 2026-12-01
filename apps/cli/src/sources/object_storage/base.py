from __future__ import annotations

import asyncio
import hashlib
import io
import itertools
import logging
import tempfile
from abc import ABC, abstractmethod
from collections.abc import AsyncGenerator, Iterator, Mapping
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from typing import Any

from ...models.generated_input import SamplingStrategy
from ...models.generated_single_asset_scan_results import (
    AssetType as OutputAssetType,
)
from ...models.generated_single_asset_scan_results import (
    DetectionResult,
    Location,
    SingleAssetScanResults,
)
from ...utils.archive_extraction import (
    DEFAULT_MAX_ARCHIVE_MEMBERS,
    DEFAULT_MAX_MEMBER_BYTES,
    DEFAULT_MAX_TOTAL_MEMBER_BYTES,
    ArchiveMember,
    is_archive_mime,
    iter_archive_members,
)
from ...utils.embedded_files import (
    DEFAULT_MAX_EMBEDDED_FILES,
    EmbeddedFile,
    has_embedded_files,
    iter_embedded_files,
)
from ...utils.file_metadata import build_columns, extract_file_metadata
from ...utils.file_parser import (
    ARROW_FILE_MIME_TYPE,
    TABULAR_FILE_EXTENSIONS,
    TABULAR_MIME_TYPES,
    count_tabular_rows,
    infer_mime_type_from_file_name,
    normalize_mime_type,
    resolve_mime_type,
    tabular_mime_type_for_name,
)
from ...utils.hashing import hash_id, unhash_id
from ...utils.lakehouse_layout import table_root_of, table_roots
from ...utils.lakehouse_tables import LakehouseTable, TableStorage, describe_table
from ...utils.payload import spool
from ...utils.sampling_frontier import time_rank
from ...utils.sql_files import LINE_FORMATS, describe_file, sql_file_format, suffix_for
from ...utils.table_files import JSON_TABLE_MIME_TYPE, LAKEHOUSE_TABLE_MIME_TYPE
from ...utils.urn import Urn, UrnError
from ..base import BaseSource
from ..dependencies import require_module

logger = logging.getLogger(__name__)

_TEXT_MIME_TYPES = {
    "application/json",
    "application/xml",
    "text/xml",
    "application/x-ndjson",
    "application/ld+json",
}

_TABULAR_MIME_TYPES = TABULAR_MIME_TYPES


_FILE_EXTENSION_HINTS: dict[str, OutputAssetType] = {
    ".png": OutputAssetType.IMAGE,
    ".jpg": OutputAssetType.IMAGE,
    ".jpeg": OutputAssetType.IMAGE,
    ".gif": OutputAssetType.IMAGE,
    ".webp": OutputAssetType.IMAGE,
    ".svg": OutputAssetType.IMAGE,
    ".bmp": OutputAssetType.IMAGE,
    ".ico": OutputAssetType.IMAGE,
    ".mp4": OutputAssetType.VIDEO,
    ".webm": OutputAssetType.VIDEO,
    ".mov": OutputAssetType.VIDEO,
    ".mkv": OutputAssetType.VIDEO,
    ".avi": OutputAssetType.VIDEO,
    ".mp3": OutputAssetType.AUDIO,
    ".wav": OutputAssetType.AUDIO,
    ".aac": OutputAssetType.AUDIO,
    ".ogg": OutputAssetType.AUDIO,
    ".heic": OutputAssetType.IMAGE,
    ".heif": OutputAssetType.IMAGE,
    ".pdf": OutputAssetType.BINARY,
    ".doc": OutputAssetType.BINARY,
    ".docx": OutputAssetType.BINARY,
    ".xls": OutputAssetType.TABLE,
    ".xlsx": OutputAssetType.TABLE,
    ".ppt": OutputAssetType.BINARY,
    ".pptx": OutputAssetType.BINARY,
    ".odt": OutputAssetType.BINARY,
    ".ods": OutputAssetType.TABLE,
    ".odp": OutputAssetType.BINARY,
    ".rtf": OutputAssetType.BINARY,
    ".eml": OutputAssetType.BINARY,
    ".msg": OutputAssetType.BINARY,
    ".zip": OutputAssetType.BINARY,
    ".rar": OutputAssetType.BINARY,
    ".7z": OutputAssetType.BINARY,
    ".tar": OutputAssetType.BINARY,
    ".gz": OutputAssetType.BINARY,
    ".tgz": OutputAssetType.BINARY,
    ".parquet": OutputAssetType.TABLE,
    ".arrow": OutputAssetType.TABLE,
    ".arrows": OutputAssetType.TABLE,
    ".feather": OutputAssetType.TABLE,
    ".ipc": OutputAssetType.TABLE,
    ".json": OutputAssetType.TXT,
    ".xml": OutputAssetType.TXT,
    ".txt": OutputAssetType.TXT,
    ".csv": OutputAssetType.TABLE,
    ".tsv": OutputAssetType.TABLE,
    ".md": OutputAssetType.TXT,
    ".html": OutputAssetType.TXT,
    ".htm": OutputAssetType.TXT,
    # Every other tabular format the parser reads as rows (Avro, ORC, JSON lines,
    # database files, …) — from the parser's own list, so a new one lands here too.
    **dict.fromkeys(TABULAR_FILE_EXTENSIONS, OutputAssetType.TABLE),
}


@dataclass(frozen=True)
class ObjectRef:
    key: str
    size: int
    last_modified: datetime
    etag: str | None = None
    content_type_hint: str | None = None
    # Set on the one ref that stands for a whole lakehouse table (its key is the
    # table root, its size the table's files together). Every other ref is a file.
    table: LakehouseTable | None = field(default=None, compare=False, hash=False)


@dataclass(frozen=True)
class ContentSnapshot:
    mime_type: str
    raw_content: str
    text_content: str
    parse_error: str | None
    downloaded_bytes: int
    # Raw bytes retained for batchable tabular files so fetch_content_pages() can
    # iterate rows in configurable-sized pages instead of one monolithic text blob.
    raw_bytes: bytes | None = None


# Formats a seekable handle buys anything for: the reader can seek to an index
# and pull only the parts it needs. Everything else is extracted whole, so a
# handle would just be a slower way to download the object. The Arrow *streaming*
# layout is deliberately absent: it has no index, so reading it through ranges
# transfers the same bytes in more requests.
_RANGE_READABLE_MIME_TYPES = frozenset(
    {"application/parquet", "application/vnd.apache.parquet", ARROW_FILE_MIME_TYPE}
)


class ObjectStorageSourceBase(BaseSource, ABC):
    provider_label = "OBJECT_STORAGE"
    input_model: Any = None

    # Phase 1 discovers ALL objects metadata-only; AssetSampler selects which
    # objects run Phase 2 and marks the rest SKIPPED.
    ASSET_SAMPLING_MODE = "platform"

    # An object's identity is its bytes, and every backing provider here reports
    # a digest of them as the ETag, which is folded into the checksum. An
    # unchanged checksum is therefore proof enough to skip the download outright.
    # LocalFolderSource overrides this: its "ETag" is only mtime and size.
    SUPPORTS_SCAN_CACHE = True
    SCAN_CACHE_VERIFY = "metadata"

    # Whether this provider can serve byte ranges of an object. Set alongside an
    # ``_open_object_range_reader`` override; the two are read at different points
    # (discovery decides from the listing, phase 2 opens the handle) and must agree.
    SUPPORTS_RANGE_READS = False

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id=source_id, runner_id=runner_id)
        if self.input_model is None:
            raise ValueError("input_model must be set in source subclass")
        self.config = self.input_model.model_validate(recipe)
        self.runner_id = runner_id or "local-run"
        self._cached_client: Any | None = None

        self._seen_hashes: set[str] = set()
        self._content_cache: dict[str, tuple[str, str]] = {}
        self._hash_to_uri: dict[str, str] = {}
        self._object_ref_by_hash: dict[str, ObjectRef] = {}
        # Objects opened by prepare_asset, for the page reader to take over.
        self._prepared: dict[str, tuple[Any, str]] = {}
        # Object key per asset hash for the whole run. Unlike the ref map it is
        # never evicted: the AUTOMATIC sweeping list is written at the end of
        # the run, after every asset's cache has been released.
        self._object_key_by_hash: dict[str, str] = {}
        self._file_processing_deps_checked = False
        # Keyed by both asset_hash and external_url for O(1) lookup from either.
        self._bytes_cache: dict[str, bytes] = {}
        # Archive members and embedded files can expand to 100 MB per container.
        # Keep their discovery-to-processing lifetime on disk so many containers
        # cannot multiply that budget into unbounded resident memory.
        self._member_bytes_cache: dict[str, Path] = {}
        self._member_cache_dir: tempfile.TemporaryDirectory[str] | None = None
        self._mime_cache: dict[str, str] = {}
        # asset_ids for which fetch_content_pages ran the full bytes path
        # (even if it produced no text, e.g. all-silence audio).  Checked by
        # ParsedContentProvider to skip its fallback iter_asset_pages path,
        # which would otherwise re-run an expensive transcription a second time.
        self._content_pages_processed: set[str] = set()

    def _asset_type_value(self) -> str:
        type_value = self.config.type
        return type_value.value if hasattr(type_value, "value") else str(type_value)

    def _connection_option(self, key: str, default: Any = None) -> Any:
        optional = self.config.optional
        # Not every source models a `connection` block — the local folder groups
        # its options under `traversal` — so its absence is a normal shape, not an
        # error, and must yield the default rather than raise.
        connection = getattr(optional, "connection", None) if optional else None
        if connection is not None:
            value = getattr(connection, key, None)
            if value is not None:
                return value
        return default

    def _scope_option(self, key: str, default: Any = None) -> Any:
        optional = self.config.optional
        if optional and optional.scope:
            value = getattr(optional.scope, key, None)
            if value is not None:
                return value
        return default

    def _masked_value(self, key: str) -> str | None:
        masked = getattr(self.config, "masked", None)
        if masked is None:
            return None
        value = getattr(masked, key, None)
        if isinstance(value, str) and value.strip():
            return value.strip()
        return None

    def _string_or_none(self, value: Any) -> str | None:
        if value is None:
            return None
        text = str(value).strip()
        return text if text else None

    def _prefix(self) -> str:
        value = self._scope_option("prefix", "")
        return str(value).strip() if value else ""

    def _max_keys_per_page(self) -> int:
        value = self._connection_option("max_keys_per_page", 200)
        try:
            parsed = int(value)
        except (TypeError, ValueError):
            return 200
        return min(max(parsed, 1), 1000)

    def _request_timeout_seconds(self) -> float:
        value = self._connection_option("request_timeout_seconds", 30)
        try:
            parsed = float(value)
        except (TypeError, ValueError):
            return 30.0
        return max(parsed, 1.0)

    def _verify_ssl(self) -> bool:
        value = self._connection_option("verify_ssl", True)
        return bool(value) if isinstance(value, bool) else True

    def _include_empty_objects(self) -> bool:
        return bool(self._scope_option("include_empty_objects", False))

    def _include_object_metadata(self) -> bool:
        return bool(self._scope_option("include_object_metadata", True))

    def _include_content_preview(self) -> bool:
        return bool(self._scope_option("include_content_preview", True))

    def scan_cache_verification_mode(self) -> str:
        """Do not trust a digest that the configured checksum omits.

        ``include_object_metadata=false`` removes the provider ETag/content hash
        from the discovery checksum. Existing sources may already carry that
        setting, so enabling the scan cache by default must conservatively fall
        back to hashing bytes for them.
        """
        if self.SCAN_CACHE_VERIFY == "metadata" and not self._include_object_metadata():
            return "content"
        return super().scan_cache_verification_mode()

    # Shared cap across the object-storage family (S3-compatible, GCS, Azure Blob)
    # so a single huge object can't OOM the scan pod. Mirrors local_folder's
    # DEFAULT_MAX_FILE_BYTES guard, but sourced from each provider's own
    # optional.connection.max_object_bytes field (schema default 5MB) when set.
    DEFAULT_MAX_OBJECT_BYTES = 5 * 1024 * 1024

    def _max_object_bytes(self) -> int:
        value = self._connection_option("max_object_bytes", self.DEFAULT_MAX_OBJECT_BYTES)
        try:
            parsed = int(value)
        except (TypeError, ValueError):
            return self.DEFAULT_MAX_OBJECT_BYTES
        return max(parsed, 1024)

    def _normalized_extension_filters(self, key: str) -> list[str]:
        values = self._scope_option(key, [])
        if not isinstance(values, list):
            return []
        normalized: list[str] = []
        for value in values:
            if not isinstance(value, str):
                continue
            cleaned = value.strip().lower()
            if not cleaned:
                continue
            if not cleaned.startswith("."):
                cleaned = f".{cleaned}"
            normalized.append(cleaned)
        return normalized

    def _include_extensions(self) -> list[str]:
        return self._normalized_extension_filters("include_extensions")

    def _exclude_extensions(self) -> list[str]:
        return self._normalized_extension_filters("exclude_extensions")

    def _object_matches_extension_filters(self, key: str) -> bool:
        key_lower = key.lower()
        include_extensions = self._include_extensions()
        exclude_extensions = self._exclude_extensions()

        if include_extensions and not any(key_lower.endswith(ext) for ext in include_extensions):
            return False
        if exclude_extensions and any(key_lower.endswith(ext) for ext in exclude_extensions):
            return False
        return True

    def _parse_datetime(self, value: Any) -> datetime:
        if isinstance(value, datetime):
            if value.tzinfo is None:
                return value.replace(tzinfo=UTC)
            return value.astimezone(UTC)

        if isinstance(value, str) and value.strip():
            normalized = value.strip().replace("Z", "+00:00")
            try:
                parsed = datetime.fromisoformat(normalized)
                if parsed.tzinfo is None:
                    return parsed.replace(tzinfo=UTC)
                return parsed.astimezone(UTC)
            except ValueError:
                pass

        return datetime.now(UTC)

    def _split_table_files(self, refs: list[ObjectRef]) -> list[ObjectRef]:
        """Replace every lakehouse table's files with one ref for the table.

        A table's files are not the table: they include files the table has
        removed, files of older snapshots, and rows its deletion vectors or
        delete files have struck out, under column names it may have renamed.
        Scanned one by one they report data the table no longer holds. So the
        files are dropped and the table is read as one asset, through its
        format's own reader (``utils.lakehouse_tables``).

        A provider that cannot hand the readers its storage
        (``_lakehouse_storage`` returns None) still drops the files, and says so.
        """
        roots = table_roots(ref.key for ref in refs)
        if not roots:
            return refs
        kept: list[ObjectRef] = []
        members: dict[str, list[ObjectRef]] = {root: [] for root in roots}
        for ref in refs:
            root = table_root_of(ref.key, roots)
            if root is None:
                kept.append(ref)
            else:
                members[root].append(ref)
        storage = self._lakehouse_storage()
        for root, table_format in sorted(roots.items()):
            files = members[root]
            if storage is None:
                logger.info(
                    "Skipped the %s table at %s/ (%d object(s)): %s cannot read lakehouse "
                    "tables, and its files on their own are not the table",
                    table_format,
                    root,
                    len(files),
                    self.provider_label,
                )
                continue
            if table_format in storage.unreadable:
                logger.warning(
                    "Skipped the %s table at %s/ (%d object(s)): %s",
                    table_format,
                    root,
                    len(files),
                    storage.unreadable[table_format],
                )
                continue
            kept.append(
                ObjectRef(
                    key=root,
                    size=sum(ref.size or 0 for ref in files),
                    last_modified=max(ref.last_modified for ref in files),
                    content_type_hint=LAKEHOUSE_TABLE_MIME_TYPE,
                    table=LakehouseTable(
                        root=root,
                        table_format=table_format,
                        storage=storage,
                        keys=sorted(ref.key for ref in files),
                    ),
                )
            )
            logger.info(
                "Reading the %s table at %s/ as one table (%d file(s))",
                table_format,
                root,
                len(files),
            )
        return kept

    # ── Lakehouse tables ─────────────────────────────────────────────────

    def _lakehouse_storage(self) -> TableStorage | None:
        """How the table readers reach this provider's storage, or None.

        Providers whose objects DuckDB and the format readers can open
        (S3-compatible, Azure Blob, GCS, local folders) override this.
        """
        return None

    def _lakehouse_authority(self) -> str | None:
        """The URN authority for tables in this source: its bucket or account.

        A name, never a URL or path: ``Urn.of`` writes it raw, so a slash or
        ``://`` in it breaks every table URN this source emits.
        """
        return None

    def _lakehouse_prefix(self) -> list[str]:
        """Path segments between the authority and the table root, if any.

        Azure names a table account-first (``Urn.abfss`` puts the container in
        the path), and a local folder names it under its absolute root, so both
        add their scope here. S3 and GCS buckets need nothing: the bucket is
        the authority and the key is the path.
        """
        return []

    def _read_key(self, key: str) -> bytes:
        """Whole bytes of one small object — a table's metadata file."""
        data, _content_type = self._download_object(
            ObjectRef(key=key, size=0, last_modified=datetime.now(UTC))
        )
        return data

    def _table_to_asset(self, ref: ObjectRef) -> SingleAssetScanResults:
        """One table asset for a lakehouse table, described by its own metadata."""
        assert ref.table is not None
        table = describe_table(ref.table, self._read_key)
        # The version is what changes when the table does, so it is the checksum
        # input and the payload cursor's binding.
        ref = replace(ref, etag=table.fingerprint())
        external_url = self._external_url(ref.key)
        asset_hash = self.generate_hash_id(external_url)
        metadata: dict[str, Any] = {
            "provider": self.provider_label,
            "object_key": ref.key,
            "asset_type": OutputAssetType.TABLE.value,
            "table_format": table.table_format,
            "version": table.version,
            "size_bytes": ref.size,
            "last_modified": ref.last_modified.isoformat(),
        }
        authority = self._lakehouse_authority()
        prefix = self._lakehouse_prefix()
        asset_metadata: dict[str, Any] = {
            "provider": self.provider_label,
            "object_key": ref.key,
            # Where another tool would name it: the bucket (or account and
            # container, or folder) as the database, the table's directory as
            # its name.
            "database": "/".join([authority, *prefix]) if authority else self.provider_label,
            "table_name": ref.key,
            "table_type": "TABLE",
            "size_bytes": ref.size,
            "mime_type": LAKEHOUSE_TABLE_MIME_TYPE,
            **self._extra_asset_metadata(ref),
            **{k: v for k, v in table.metadata.items() if v is not None},
        }
        if table.version:
            asset_metadata["table_version"] = table.version
        urn: str | None = None
        if authority:
            try:
                urn = str(
                    Urn.of(
                        table.table_format,
                        authority,
                        *prefix,
                        *[p for p in ref.key.split("/") if p],
                    )
                )
            except UrnError as exc:
                logger.debug("No URN for table %s: %s", ref.key, exc)
        asset = SingleAssetScanResults(
            hash=asset_hash,
            checksum=self.calculate_checksum(metadata),
            name=ref.key.split("/")[-1] or ref.key,
            external_url=external_url,
            links=[],
            asset_type=OutputAssetType.TABLE,
            source_id=self.source_id,
            created_at=ref.last_modified,
            updated_at=ref.last_modified,
            runner_id=self.runner_id,
            urn=urn,
            **self.metadata_fields("table", asset_metadata),
        )
        self._hash_to_uri[asset_hash] = external_url
        self._object_ref_by_hash[asset_hash] = ref
        self._object_key_by_hash[asset_hash] = ref.key
        return asset

    AUTOMATIC_CURSOR_KEY = "objects"

    #: Cursor key listing the objects whose rows are still being swept: a table
    #: file an earlier run read one window of, with rows left beyond it.
    SWEEPING_CURSOR_KEY = "objects:sweeping"

    def asset_sampling_cursor_key(self) -> str:
        return self.AUTOMATIC_CURSOR_KEY

    def asset_sampling_rank(self, asset: SingleAssetScanResults) -> tuple[Any, str]:
        ref = self._object_ref_by_hash.get(str(asset.hash))
        if ref is not None:
            # LATEST always orders by the file's own modification time (mtime);
            # AUTOMATIC delegates to _automatic_rank so LocalFolderSource can
            # prefer arrival time (ctime) with churn detection.
            if self.sampling_strategy() == "LATEST":
                return (time_rank(ref.last_modified), ref.key)
            return (self._automatic_rank(ref), ref.key)
        return super().asset_sampling_rank(asset)

    def is_sweeping_asset(self, asset: SingleAssetScanResults) -> bool:
        key = self._object_key_by_hash.get(str(asset.hash))
        return bool(key and key in self._sweeping_object_keys())

    def _sweeping_object_keys(self) -> set[str]:
        raw = self._sampling_cursor.get(self.SWEEPING_CURSOR_KEY)
        if not isinstance(raw, list):
            return set()
        cache_sig = (id(raw), len(raw))
        cached = getattr(self, "_sweeping_keys_cache", None)
        if cached is not None and cached[0] == cache_sig:
            return cached[1]
        keys = {str(key) for key in raw}
        self._sweeping_keys_cache = (cache_sig, keys)
        return keys

    def current_sampling_cursor(self) -> dict[str, Any] | None:
        self._record_sweeping_objects()
        return super().current_sampling_cursor()

    def _record_sweeping_objects(self) -> None:
        """Carry the objects with rows left into the next run's cursor.

        An object this run read keeps its place when its row cursor is not yet
        exhausted and loses it when it is. One the run did not get to (it
        failed, or the run stopped short) stays, so its sweep is not forgotten.
        """
        store = getattr(self, "_payload_windows", None)
        if store is None or self.config.sampling.strategy != SamplingStrategy.AUTOMATIC:
            return
        sweeping = self._sweeping_object_keys()
        for asset_hash, key in self._object_key_by_hash.items():
            cursor = store.advanced_cursor(asset_hash) or store.advanced_cursor(
                self._external_url(key)
            )
            if cursor is None:
                continue
            if cursor.exhausted:
                sweeping.discard(key)
            else:
                sweeping.add(key)
        if sweeping or self.SWEEPING_CURSOR_KEY in self._sampling_cursor:
            self._record_cursor_key(self.SWEEPING_CURSOR_KEY, sorted(sweeping))
        self.note_sweep_frontier(self.SWEEPING_CURSOR_KEY, done=not sweeping)

    def _automatic_rank(self, ref: ObjectRef) -> int:
        """What makes one object newer than another for AUTOMATIC.

        An object store stamps ``last_modified`` itself, at upload, so it is
        both "when this changed" and "when this arrived". A source whose
        timestamps are carried over from somewhere else overrides this.
        """
        return time_rank(ref.last_modified)

    def _file_extension(self, key: str) -> str:
        return PurePosixPath(key).suffix.lower()

    def _object_file_name(self, ref: ObjectRef) -> str:
        """File name used for MIME inference and normalized metadata."""
        return ref.key

    def _asset_type_from_mime_or_key(self, mime_type: str | None, key: str) -> OutputAssetType:
        normalized_mime = normalize_mime_type(mime_type)
        extension = self._file_extension(key)

        if normalized_mime in _TABULAR_MIME_TYPES:
            return OutputAssetType.TABLE
        if normalized_mime.startswith("image/"):
            return OutputAssetType.IMAGE
        if normalized_mime.startswith("video/"):
            return OutputAssetType.VIDEO
        if normalized_mime.startswith("audio/"):
            return OutputAssetType.AUDIO
        if normalized_mime.startswith("text/") or normalized_mime in _TEXT_MIME_TYPES:
            return OutputAssetType.TXT

        if extension in _FILE_EXTENSION_HINTS:
            return _FILE_EXTENSION_HINTS[extension]

        if normalized_mime and normalized_mime != "application/octet-stream":
            return OutputAssetType.BINARY

        return OutputAssetType.OTHER

    @staticmethod
    def _asset_kind_for_asset_type(asset_type: OutputAssetType) -> str:
        mapping: dict[OutputAssetType, str] = {
            OutputAssetType.IMAGE: "image",
            OutputAssetType.AUDIO: "audio",
            OutputAssetType.VIDEO: "video",
        }
        return mapping.get(asset_type, "file")

    @classmethod
    def _asset_kind_for_mime(cls, mime_type: str | None, asset_type: OutputAssetType) -> str:
        """Catalog kind for an asset: archives get their own kind for display."""
        if mime_type and is_archive_mime(mime_type):
            return "archive"
        return cls._asset_kind_for_asset_type(asset_type)

    def _extra_asset_metadata(self, ref: ObjectRef) -> dict[str, Any]:
        """Provider-specific normalized metadata merged into every asset built
        from ``ref`` — the object itself and any embedded-image or archive-member
        child derived from it. Keys must be declared in the provider's
        ``x-asset-metadata`` catalog entry. Default: nothing extra."""
        return {}

    def _ensure_file_processing_dependencies(self) -> None:
        if self._file_processing_deps_checked:
            return
        self._file_processing_deps_checked = True

        # Object storage sources rely on file-processing extras for MIME detection
        # and document text extraction (PDF/DOCX/XLSX).
        for module_name in ("filetype", "pdfplumber", "docx", "openpyxl"):
            try:
                require_module(
                    module_name=module_name,
                    source_name=f"{self.provider_label} source",
                    uv_groups=["file-processing"],
                    detail=(
                        "Object storage text extraction requires file-processing dependencies."
                    ),
                )
            except Exception as exc:
                logger.debug(
                    "Optional file-processing module %s unavailable for %s: %s",
                    module_name,
                    self.provider_label,
                    exc,
                )

    def _is_container_object(self, ref: ObjectRef) -> bool:
        """Whether this object may hold child assets, judged without downloading it.

        Name-and-header only: the point is to decide whether reading the object is
        worth it, so it must not require having read it.
        """
        file_name = self._object_file_name(ref)
        mime = normalize_mime_type(ref.content_type_hint)
        if not mime or mime == "application/octet-stream":
            mime = infer_mime_type_from_file_name(file_name)
        if not (has_embedded_files(mime) or is_archive_mime(mime)):
            return False

        # An object the downloader would refuse or truncate cannot be expanded
        # anyway — a partial parquet has no footer, a partial zip no directory — so
        # reading it during discovery would spend the egress for nothing. Unless it
        # can be range-read, in which case its footer is reachable and its embedded
        # files are not lost to its size.
        max_bytes = self._max_object_bytes()
        if ref.size and ref.size > max_bytes:
            if self._range_read_mime(ref) is not None:
                return True
            logger.info(
                "Not expanding container %s during discovery: %d bytes exceeds the "
                "%d-byte object limit, so its embedded assets are skipped",
                ref.key,
                ref.size,
                max_bytes,
            )
            return False
        return True

    def _build_snapshot(self, ref: ObjectRef) -> ContentSnapshot:
        # Phase 1 discovery is strictly metadata-only: zero downloads, even for
        # containers. Containers are expanded in Phase 1.6 (expand_selected_assets)
        # only for the parents selected by AssetSampler.
        skip_download = self._discovery_only or not self._include_content_preview()
        range_mime = self._range_read_mime(ref)
        if range_mime is not None or skip_download:
            mime = range_mime or normalize_mime_type(ref.content_type_hint)
            if not mime:
                mime = infer_mime_type_from_file_name(self._object_file_name(ref))
            return ContentSnapshot(
                mime_type=mime or "application/octet-stream",
                raw_content="",
                text_content="",
                parse_error=None,
                downloaded_bytes=0,
            )

        try:
            file_bytes, content_type_hint = self._download_object(ref)
        except Exception as exc:
            logger.warning("Failed to download object %s: %s", ref.key, exc)
            return ContentSnapshot(
                mime_type=(ref.content_type_hint or "application/octet-stream"),
                raw_content="",
                text_content="",
                parse_error=str(exc),
                downloaded_bytes=0,
            )

        self._ensure_file_processing_dependencies()
        mime_type = resolve_mime_type(
            file_bytes,
            declared_mime_type=content_type_hint or ref.content_type_hint or "",
            file_name=self._object_file_name(ref),
        )
        normalized_mime = normalize_mime_type(mime_type)

        # Images and audio/video are extractable automatically. Opaque binaries
        # remain available to binary detectors but have no text page stream.
        # Archives keep their bytes so member files can be expanded into child
        # assets (the container itself still yields no text pages).
        is_non_extractable = normalized_mime == "application/octet-stream"

        return ContentSnapshot(
            mime_type=mime_type,
            raw_content="",
            text_content="",
            parse_error=None,
            downloaded_bytes=len(file_bytes),
            raw_bytes=None if is_non_extractable else file_bytes,
        )

    #: How much of a file is read to learn its columns: for a line-based file the
    #: rows DuckDB samples to type them; others (a JSON array, a geo file) only
    #: parse whole, up to the larger limit.
    SCHEMA_HEAD_BYTES = 4 * 1024 * 1024
    SCHEMA_MAX_FILE_BYTES = 64 * 1024 * 1024

    async def prepare_asset(self, asset: SingleAssetScanResults) -> None:
        """Record the columns a SQL query of this file returns, before it is read.

        Without them the catalog, a SQL connection and column masks know the
        file as a table with no columns. The object opened here is the one the
        pages are then read from, so a scan still downloads it once.
        """
        asset_hash = str(asset.hash)
        ref = self._object_ref_by_hash.get(asset_hash)
        metadata = asset.metadata
        if ref is None or ref.table is not None or not isinstance(metadata, dict):
            return
        mime = metadata.get("mime_type")
        fmt = sql_file_format(mime if isinstance(mime, str) else None, ref.key)
        if fmt is None or not self._include_content_preview():
            return
        # Parquet and Avro are read for their metadata during discovery.
        if fmt in ("parquet", "avro") and metadata.get("columns"):
            return
        try:
            held = self._bytes_cache.get(asset_hash)
            if held is not None:
                columns = self._columns_of(io.BytesIO(held), fmt)
            else:
                handle, stream_mime = self._open_object(ref)
                self._prepared[asset_hash] = (handle, stream_mime)
                columns = self._columns_of(handle, fmt)
                handle.seek(0)
        except Exception as exc:
            logger.warning(
                "No columns recorded for %s, so SQL connections cannot serve it: %s", ref.key, exc
            )
            return
        if columns:
            self.update_asset_metadata(asset, {"columns": columns})

    # Bounds for Phase 1.5b skipped-file schema probing so it neither stalls
    # Phase 1.6 nor downloads gigabytes / loads hundreds of MB of JSON into RAM.
    SCHEMA_PROBE_MAX_TOTAL_BYTES: int = 16 * 1024 * 1024
    SCHEMA_PROBE_MAX_JSON_BYTES: int = 2 * 1024 * 1024
    SCHEMA_PROBE_MAX_NON_RANGE_FILE_BYTES: int = 1 * 1024 * 1024

    def _estimate_schema_probe_bytes(self, ref: ObjectRef, fmt: str) -> int | None:
        """Estimate bytes required to probe ``ref`` for SQL columns.

        Returns ``None`` when the file exceeds the safe per-file cap for
        skipped-asset schema probing (e.g., large JSON or oversized file on a
        non-range-readable store such as Dropbox).
        """
        size = int(ref.size or 0)
        if fmt not in LINE_FORMATS and fmt != "parquet":
            # Full-file formats (JSON): cap per-file size so 8 concurrent probes
            # never pull 8 x 64 MB into memory.
            if size > self.SCHEMA_PROBE_MAX_JSON_BYTES:
                return None
            return size if size > 0 else self.SCHEMA_PROBE_MAX_JSON_BYTES
        if self.SUPPORTS_RANGE_READS:
            if fmt == "parquet":
                return min(size, 256 * 1024) if size > 0 else 256 * 1024
            return min(size, self.SCHEMA_HEAD_BYTES) if size > 0 else self.SCHEMA_HEAD_BYTES
        # Non-range-readable store (e.g. Dropbox): whole file is downloaded.
        if size > self.SCHEMA_PROBE_MAX_NON_RANGE_FILE_BYTES:
            return None
        return size if size > 0 else self.SCHEMA_PROBE_MAX_NON_RANGE_FILE_BYTES

    def _describe_skipped_tabular_file(
        self,
        asset: SingleAssetScanResults,
        ref: ObjectRef,
        fmt: str,
    ) -> list[dict[str, Any]] | None:
        """Read only bounded header/footer bytes of a skipped tabular file to record SQL columns."""
        handle: Any | None = None
        try:
            if self.SUPPORTS_RANGE_READS:
                try:
                    handle = self._open_object_range_reader(ref)
                except Exception:
                    handle = None
            if handle is None:
                if ref.size and ref.size > self.SCHEMA_PROBE_MAX_NON_RANGE_FILE_BYTES:
                    return None
                handle, _mime = self._open_object(ref)
            return self._columns_of(
                handle,
                fmt,
                max_full_file_bytes=self.SCHEMA_PROBE_MAX_JSON_BYTES,
            )
        except Exception as exc:
            logger.debug("Schema-only read skipped for %s: %s", ref.key, exc)
            return None
        finally:
            if handle is not None:
                try:
                    handle.close()
                except Exception:
                    pass

    async def prepare_skipped_asset_schemas(
        self,
        skipped: list[SingleAssetScanResults],
        *,
        known_column_checksums: Mapping[str, str] | None = None,
        max_concurrency: int = 8,
        max_assets: int = 200,
        max_total_bytes: int | None = None,
    ) -> list[SingleAssetScanResults]:
        """Populate ``columns`` for skipped CSV/JSON/Parquet files that lack
        up-to-date stored columns, bounded by both asset count and total bytes.

        Because ``known_column_checksums`` carries the stored checksum for each
        asset that already has persisted ``columns`` in Postgres, unchanged files
        probed on an earlier run are skipped automatically and the next run
        continues probing where the previous run stopped.
        """
        if self._aborted or not skipped or not self._include_content_preview():
            return []

        byte_budget = (
            self.SCHEMA_PROBE_MAX_TOTAL_BYTES
            if max_total_bytes is None
            else max(0, max_total_bytes)
        )
        bytes_planned = 0
        candidates: list[tuple[SingleAssetScanResults, ObjectRef, str]] = []
        for asset in skipped:
            if len(candidates) >= max_assets:
                break
            asset_hash = str(asset.hash)
            if (
                known_column_checksums is not None
                and known_column_checksums.get(asset_hash) == asset.checksum
            ):
                continue
            ref = self._object_ref_by_hash.get(asset_hash)
            metadata = asset.metadata
            if ref is None or ref.table is not None or not isinstance(metadata, dict):
                continue
            if metadata.get("columns"):
                continue
            mime = metadata.get("mime_type")
            fmt = sql_file_format(mime if isinstance(mime, str) else None, ref.key)
            if fmt is None:
                continue
            estimated = self._estimate_schema_probe_bytes(ref, fmt)
            if estimated is None:
                continue
            if bytes_planned + estimated > byte_budget:
                continue
            bytes_planned += estimated
            candidates.append((asset, ref, fmt))

        if not candidates:
            return []

        sem = asyncio.Semaphore(max(1, max_concurrency))
        updated: list[SingleAssetScanResults] = []

        async def _probe(
            asset: SingleAssetScanResults, ref: ObjectRef, fmt: str
        ) -> SingleAssetScanResults | None:
            if self._aborted:
                return None
            async with sem:
                if self._aborted:
                    return None
                columns = await asyncio.to_thread(
                    self._describe_skipped_tabular_file, asset, ref, fmt
                )
                if columns:
                    self.update_asset_metadata(asset, {"columns": columns})
                    return asset
                return None

        results = await asyncio.gather(
            *(_probe(asset, ref, fmt) for asset, ref, fmt in candidates),
            return_exceptions=False,
        )
        for item in results:
            if item is not None:
                updated.append(item)
        return updated

    def _columns_of(
        self,
        handle: Any,
        fmt: str,
        *,
        max_full_file_bytes: int | None = None,
    ) -> list[dict[str, Any]] | None:
        """The columns of an open file; None when it is too large to describe."""
        handle.seek(0)
        if fmt == "parquet":
            import pyarrow.parquet as pq  # type: ignore[import-untyped]

            schema = pq.ParquetFile(handle).schema_arrow
            return build_columns(
                list(schema.names), {field.name: str(field.type) for field in schema}
            )
        by_line = fmt in LINE_FORMATS
        limit = (
            self.SCHEMA_HEAD_BYTES
            if by_line
            else (
                max_full_file_bytes
                if max_full_file_bytes is not None
                else self.SCHEMA_MAX_FILE_BYTES
            )
        )
        data = handle.read(limit + 1)
        if len(data) > limit:
            if not by_line:
                return None
            # Whole lines only: half a row would change what the columns look like.
            data = data[: data.rfind(b"\n", 0, limit) + 1]
            if not data:
                return None
        with tempfile.NamedTemporaryFile(suffix=suffix_for(fmt)) as copy:
            copy.write(data)
            copy.flush()
            columns = describe_file(copy.name, fmt)
        return build_columns([name for name, _ in columns], dict(columns))

    def _drop_prepared(self, asset_hash: str) -> None:
        prepared = self._prepared.pop(asset_hash, None)
        if prepared is not None:
            try:
                prepared[0].close()
            except Exception:  # pragma: no cover - close is best effort
                pass

    def _content_mime(self, asset_id: str, mime: str) -> str:
        """A ``.json`` file SQL reads as a table is scanned as one, row by row.

        Its findings then name the column they are in, which is what column
        masks go by; scanned as one text they would mask nothing.
        """
        asset_hash, _ = self._object_identity(asset_id)
        ref = self._object_ref_by_hash.get(asset_hash)
        if ref is None or ref.table is not None:
            return mime
        return JSON_TABLE_MIME_TYPE if sql_file_format(mime, ref.key) == "json" else mime

    def _to_asset(self, ref: ObjectRef) -> SingleAssetScanResults:
        if ref.table is not None:
            return self._table_to_asset(ref)
        external_url = self._external_url(ref.key)
        asset_hash = self.generate_hash_id(external_url)

        snapshot = self._build_snapshot(ref)
        file_name = self._object_file_name(ref)
        asset_type = self._asset_type_from_mime_or_key(snapshot.mime_type, file_name)

        if snapshot.text_content:
            self._content_cache[asset_hash] = (snapshot.raw_content, snapshot.text_content)
        if snapshot.raw_bytes is not None:
            self._mime_cache[asset_hash] = snapshot.mime_type
            self._mime_cache[external_url] = snapshot.mime_type
            if not self._discovery_only:
                self._bytes_cache[asset_hash] = snapshot.raw_bytes
                self._bytes_cache[external_url] = snapshot.raw_bytes

        metadata: dict[str, Any] = {
            "provider": self.provider_label,
            "object_key": ref.key,
            "asset_type": asset_type.value,
        }
        if self._include_object_metadata():
            # Containers used to be downloaded during Phase 1 (up to max_object_bytes),
            # contributing downloaded_bytes to the checksum basis. Preserve that value
            # during metadata-only discovery so existing containers and Parquet sweeps
            # keep identical checksums without downloading bytes in Phase 1.
            expected_downloaded_bytes = snapshot.downloaded_bytes
            if (
                self._discovery_only
                and expected_downloaded_bytes == 0
                and self._include_content_preview()
                and self._is_container_object(ref)
                and self._range_read_mime(ref) is None
                and ref.size > 0
            ):
                expected_downloaded_bytes = min(ref.size, self._max_object_bytes())
            metadata.update(
                {
                    "size_bytes": ref.size,
                    "etag": ref.etag,
                    "last_modified": ref.last_modified.isoformat(),
                    "mime_type": snapshot.mime_type,
                    "downloaded_bytes": expected_downloaded_bytes,
                    "parse_error": snapshot.parse_error,
                }
            )

        # Normalized metadata persisted on the asset (consistent keys across
        # sources). Merge richer file-level metadata when the bytes are available.
        asset_metadata: dict[str, Any] = {
            "provider": self.provider_label,
            "object_key": ref.key,
            "size_bytes": ref.size,
            "mime_type": snapshot.mime_type,
            **self._extra_asset_metadata(ref),
        }
        if ref.etag:
            asset_metadata["etag"] = ref.etag
        if snapshot.parse_error:
            asset_metadata["parse_error"] = snapshot.parse_error
        if snapshot.raw_bytes is not None:
            file_meta = extract_file_metadata(
                snapshot.raw_bytes,
                snapshot.mime_type,
                file_name=file_name,
            )
            asset_metadata.update({k: v for k, v in file_meta.items() if v is not None})

        asset = SingleAssetScanResults(
            hash=asset_hash,
            checksum=self.calculate_checksum(metadata),
            name=file_name.split("/")[-1] or file_name,
            external_url=external_url,
            links=[],
            asset_type=asset_type,
            source_id=self.source_id,
            created_at=ref.last_modified,
            updated_at=ref.last_modified,
            runner_id=self.runner_id,
            **self.metadata_fields(
                self._asset_kind_for_mime(snapshot.mime_type, asset_type), asset_metadata
            ),
        )
        self._hash_to_uri[asset_hash] = external_url
        self._object_ref_by_hash[asset_hash] = ref
        self._object_key_by_hash[asset_hash] = ref.key
        return asset

    def _extract_embedded_children(
        self,
        *,
        parent: SingleAssetScanResults,
        payload: bytes | Any,
        mime_type: str,
        ref: ObjectRef,
    ) -> list[SingleAssetScanResults]:
        """Extract embedded files for one parent container, deduplicated by hash."""
        parent_children: list[SingleAssetScanResults] = []
        try:
            start_row, max_rows = self._embedded_row_bounds_for(parent, mime_type, payload)
            for embedded in iter_embedded_files(
                payload,
                mime_type,
                start_row=start_row,
                max_rows=max_rows,
                max_files=self._max_embedded_files(),
            ):
                child = self._build_child_embedded_asset(parent, embedded, ref)
                if child.hash not in parent.links:
                    parent.links.append(child.hash)
                if child.hash not in self._seen_hashes:
                    self._seen_hashes.add(child.hash)
                    parent_children.append(child)
        except Exception as exc:
            logger.warning(
                "Failed to extract embedded files from %s: %s",
                parent.external_url,
                exc,
            )
        return parent_children

    async def iter_expanded_selected_assets(
        self, selected: list[SingleAssetScanResults]
    ) -> AsyncGenerator[tuple[SingleAssetScanResults | None, list[SingleAssetScanResults]], None]:
        """Stream Phase 1.6 container expansion parent by parent."""
        if self._aborted or not self._include_content_preview():
            return

        for parent in selected:
            if self._aborted:
                break
            ref = self._object_ref_by_hash.get(str(parent.hash))
            if ref is None or ref.table is not None or not self._is_container_object(ref):
                continue

            parent_children: list[SingleAssetScanResults] = []

            range_mime = self._range_read_mime(ref)
            if range_mime is not None and has_embedded_files(range_mime):
                handle: Any = None
                try:
                    handle = self._open_object_range_reader(ref)
                    if handle is not None:
                        parent_children.extend(
                            self._extract_embedded_children(
                                parent=parent,
                                payload=handle,
                                mime_type=range_mime,
                                ref=ref,
                            )
                        )
                except Exception as exc:
                    logger.warning(
                        "Failed to open range reader for %s: %s",
                        parent.external_url,
                        exc,
                    )
                finally:
                    if handle is not None:
                        try:
                            handle.close()
                        except Exception:  # pragma: no cover - close is best effort
                            pass
                if parent_children:
                    yield (parent, parent_children)
                continue

            prev_discovery_only = self._discovery_only
            self._discovery_only = False
            try:
                snapshot = self._build_snapshot(ref)
            finally:
                self._discovery_only = prev_discovery_only
            if snapshot.raw_bytes is None:
                continue

            if has_embedded_files(snapshot.mime_type):
                parent_children.extend(
                    self._extract_embedded_children(
                        parent=parent,
                        payload=snapshot.raw_bytes,
                        mime_type=snapshot.mime_type,
                        ref=ref,
                    )
                )

            if is_archive_mime(snapshot.mime_type):
                for child in self._expand_child_archive_assets(
                    parent=parent,
                    file_bytes=snapshot.raw_bytes,
                    mime_type=snapshot.mime_type,
                    ref=ref,
                ):
                    if child.hash not in self._seen_hashes:
                        self._seen_hashes.add(child.hash)
                        parent_children.append(child)

            if parent_children:
                yield (parent, parent_children)

    async def expand_selected_assets(
        self, selected: list[SingleAssetScanResults]
    ) -> list[SingleAssetScanResults]:
        """Expand containers (archives & files with embedded media) for selected parents only."""
        children: list[SingleAssetScanResults] = []
        async for _parent, parent_children in self.iter_expanded_selected_assets(selected):
            children.extend(parent_children)
        return children

    def _embedded_row_bounds_for(
        self,
        parent: SingleAssetScanResults,
        mime_type: str,
        payload: bytes | Any,
    ) -> tuple[int, int | None]:
        """The row slice of a container this run expands, taken from its payload window.

        ``(0, None)`` — the whole container — for the ALL strategy and for anything
        without a row axis (office documents), matching how those stream.
        """
        store = getattr(self, "_payload_windows", None)
        if store is None:
            return 0, None
        window = store.window_for(parent.hash, mime_type)
        if window is None:
            return 0, None
        return window.row_bounds(row_count=count_tabular_rows(payload, mime_type))

    def _build_child_embedded_asset(
        self,
        parent: SingleAssetScanResults,
        embedded: EmbeddedFile,
        ref: ObjectRef,
    ) -> SingleAssetScanResults:
        # Row numbers in the location are absolute, so the same embedded file keeps
        # the same url — and therefore the same hash — whichever window found it.
        # That is what makes a second run update its child rather than duplicate it.
        child_url = f"{parent.external_url}#{embedded.location}"
        child_hash = self.generate_hash_id(child_url)
        child_type = self._asset_type_from_mime_or_key(embedded.mime_type, embedded.location)
        metadata: dict[str, Any] = {
            "provider": self.provider_label,
            "object_key": f"{ref.key}#{embedded.location}",
            "source_hash": parent.hash,
            "location": embedded.location,
            "mime_type": embedded.mime_type,
            "size_bytes": len(embedded.file_bytes),
            **self._extra_asset_metadata(ref),
        }
        file_meta = extract_file_metadata(
            embedded.file_bytes,
            embedded.mime_type,
            file_name=embedded.location,
        )
        metadata.update({k: v for k, v in file_meta.items() if v is not None})
        self._spool_member_bytes(child_hash, child_url, embedded.file_bytes, embedded.mime_type)
        return SingleAssetScanResults(
            hash=child_hash,
            # The child identity is stable across parent revisions. Include the
            # parent's content-derived checksum so a same-size replacement at
            # the same embedded location cannot reuse the child's cached scan.
            checksum=self.calculate_checksum({**metadata, "parent_checksum": parent.checksum}),
            name=f"{parent.name}#{embedded.location}",
            external_url=child_url,
            links=[],
            asset_type=child_type,
            source_id=self.source_id,
            created_at=ref.last_modified,
            updated_at=ref.last_modified,
            runner_id=self.runner_id,
            **self.metadata_fields(
                self._asset_kind_for_mime(embedded.mime_type, child_type), metadata
            ),
        )

    def _spool_member_bytes(
        self,
        child_hash: str,
        child_url: str,
        data: bytes,
        mime_type: str,
    ) -> None:
        """Park a child's bytes on disk for the discovery-to-processing gap.

        Phase 1 must discover every asset before phase 2 starts (B-4), so holding
        these in memory would make the per-container extraction cap unbounded across
        the whole source. Keyed by both hash and url because the pipeline resolves
        an asset by either.
        """
        if self._member_cache_dir is None:
            self._member_cache_dir = tempfile.TemporaryDirectory(prefix="classifyre-members-")
        cache_name = hashlib.sha256(child_hash.encode()).hexdigest()
        member_path = Path(self._member_cache_dir.name) / cache_name
        member_path.write_bytes(data)
        self._member_bytes_cache[child_hash] = member_path
        self._member_bytes_cache[child_url] = member_path
        self._mime_cache[child_hash] = mime_type
        self._mime_cache[child_url] = mime_type
        self._hash_to_uri[child_hash] = child_url

    def _expand_child_archive_assets(
        self,
        *,
        parent: SingleAssetScanResults,
        file_bytes: bytes,
        mime_type: str,
        ref: ObjectRef,
    ) -> list[SingleAssetScanResults]:
        """Expand archive members into child assets linked from the parent
        (appended to ``parent.links``, never removing existing links)."""
        members: list[SingleAssetScanResults] = []
        try:
            for member in iter_archive_members(
                file_bytes,
                mime_type,
                file_name=self._object_file_name(ref),
                max_members=self._archive_limit("max_archive_members", DEFAULT_MAX_ARCHIVE_MEMBERS),
                max_member_bytes=self._archive_limit(
                    "max_archive_member_bytes", DEFAULT_MAX_MEMBER_BYTES
                ),
                max_total_bytes=self._archive_limit(
                    "max_archive_total_bytes", DEFAULT_MAX_TOTAL_MEMBER_BYTES
                ),
            ):
                child = self._build_child_archive_member_asset(parent, member, ref)
                members.append(child)
                if child.hash not in parent.links:
                    parent.links.append(child.hash)
        except Exception as exc:
            logger.warning("Failed to expand archive members from %s: %s", parent.external_url, exc)
        return members

    def _build_child_archive_member_asset(
        self,
        parent: SingleAssetScanResults,
        member: ArchiveMember,
        ref: ObjectRef,
    ) -> SingleAssetScanResults:
        child_url = f"{parent.external_url}#{member.location}"
        child_hash = self.generate_hash_id(child_url)
        member_type = self._asset_type_from_mime_or_key(member.mime_type, member.location)
        metadata: dict[str, Any] = {
            "provider": self.provider_label,
            "object_key": f"{ref.key}#{member.location}",
            "source_hash": parent.hash,
            "location": member.location,
            "mime_type": member.mime_type,
            "size_bytes": len(member.member_bytes),
            **self._extra_asset_metadata(ref),
        }
        file_meta = extract_file_metadata(
            member.member_bytes,
            member.mime_type,
            file_name=member.location,
        )
        metadata.update({k: v for k, v in file_meta.items() if v is not None})
        self._spool_member_bytes(child_hash, child_url, member.member_bytes, member.mime_type)
        return SingleAssetScanResults(
            hash=child_hash,
            # Member path, MIME type and size can all stay equal while its bytes
            # change. The parent checksum carries the provider digest/version.
            checksum=self.calculate_checksum({**metadata, "parent_checksum": parent.checksum}),
            name=f"{parent.name}#{member.location}",
            external_url=child_url,
            links=[],
            asset_type=member_type,
            source_id=self.source_id,
            created_at=ref.last_modified,
            updated_at=ref.last_modified,
            runner_id=self.runner_id,
            **self.metadata_fields(
                self._asset_kind_for_mime(member.mime_type, member_type), metadata
            ),
        )

    def test_connection(self) -> dict[str, Any]:
        result = {
            "timestamp": datetime.now(UTC).isoformat(),
            "source_type": self.recipe.get("type"),
        }
        try:
            count = sum(1 for _ in itertools.islice(self._list_objects(), 100))
            result["status"] = "SUCCESS"
            result["message"] = (
                f"Connected to {self.provider_label}. "
                f"Found {'100+' if count >= 100 else count} object(s) in current scope."
            )
        except Exception as exc:
            result["status"] = "FAILURE"
            result["message"] = f"Failed to connect to {self.provider_label}: {exc}"
        return result

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        if self._aborted:
            return

        self._seen_hashes = set()
        self._content_cache = {}
        self._hash_to_uri = {}
        self._object_ref_by_hash = {}
        self._object_key_by_hash = {}
        self._bytes_cache = {}
        self._reset_member_cache()
        self._mime_cache = {}
        self._content_pages_processed = set()

        # Only materialize the full object listing when lakehouse table layout
        # detection is active; otherwise stream batches as listing pages arrive.
        if self._lakehouse_storage() is not None:
            refs: Any = self._split_table_files(list(self._list_objects()))
        else:
            refs = self._list_objects()

        batch: list[SingleAssetScanResults] = []
        for ref in refs:
            if self._aborted:
                break

            try:
                asset = self._to_asset(ref)
            except Exception as exc:
                self.note_listing_error()
                logger.warning("Skipping object %s due to transformation error: %s", ref.key, exc)
                continue

            if asset.hash in self._seen_hashes:
                continue
            self._seen_hashes.add(asset.hash)
            batch.append(asset)

            if len(batch) >= self.BATCH_SIZE:
                yield batch
                batch = []

        if batch:
            yield batch

    def _object_identity(self, asset_id: str) -> tuple[str, str]:
        """The (asset hash, external URL) pair an asset id stands for.

        The pipeline addresses an asset by either, and child assets arrive as an
        encoded ``<parent>_#_<url>`` id, so every lookup has to normalize first.
        """
        external_url = self._hash_to_uri.get(asset_id)
        if external_url is not None:
            return asset_id, external_url

        decoded = asset_id
        if "_#_" not in decoded:
            try:
                decoded = unhash_id(asset_id)
            except Exception:
                decoded = asset_id
        if "_#_" in decoded:
            _, candidate = decoded.split("_#_", maxsplit=1)
            return self.generate_hash_id(candidate), candidate
        return self.generate_hash_id(asset_id), asset_id

    def _open_object_range_reader(self, ref: ObjectRef) -> Any | None:
        """A seekable handle over this object, or None when ranges are unavailable.

        Overridden by providers whose backend serves HTTP ``Range`` requests —
        which must also set ``SUPPORTS_RANGE_READS``. The default is None, which
        keeps every other source on the download-and-parse path it has always used.
        """
        return None

    def _range_read_mime(self, ref: ObjectRef) -> str | None:
        """The MIME to range-read this object as, or None to download it normally.

        Byte-capping a Parquet file does not produce fewer rows, it produces a
        headless file with no rows at all — the footer that indexes the row groups
        is the part that gets cut off. So for an oversized Parquet the choice is
        not "read some of it" but "read it by ranges or not at all", and this is
        where that decision is made, for both its rows and its embedded children.
        Everything else still goes down the capped-download path, where truncation
        costs detail rather than the file.

        Decided from the listing alone — no request — because discovery consults
        it before it would otherwise fetch the object.
        """
        if not self.SUPPORTS_RANGE_READS or ref.table is not None:
            return None
        if not ref.size or ref.size <= self._max_object_bytes():
            return None
        mime = tabular_mime_type_for_name(self._object_file_name(ref)) or ""
        return mime if mime in _RANGE_READABLE_MIME_TYPES else None

    def _open_row_reader(self, asset_id: str) -> tuple[Any, str] | None:
        """A range-reading handle for an object too large to download, if possible."""
        ref_hash, _ = self._object_identity(asset_id)
        ref = self._object_ref_by_hash.get(ref_hash)
        if ref is None:
            return None

        mime = self._range_read_mime(ref)
        if mime is None:
            return None

        try:
            handle = self._open_object_range_reader(ref)
        except Exception as exc:
            logger.warning("Range reader unavailable for %s: %s", ref.key, exc)
            return None
        if handle is None:
            return None

        logger.info(
            "Reading %s (%d bytes) by byte range: only the footer and the row "
            "groups this run's window covers are transferred",
            ref.key,
            ref.size,
        )
        return handle, mime

    def _stream_object(self, ref: ObjectRef) -> Iterator[bytes]:
        """Yield an object's bytes in chunks, for providers that can stream.

        The default has nothing to stream from — it defers to ``_download_object``,
        which is what an unmigrated provider still implements — so overriding this
        is what moves a provider off "the whole object must fit in memory".
        """
        file_bytes, _hint = self._download_object(ref)
        yield file_bytes

    def _open_object(self, ref: ObjectRef) -> tuple[Any, str]:
        """A seekable handle over an object, and the MIME type to read it as.

        This is the path that decides how big a file the scan can survive. The
        bytes are streamed into a ``SpooledTemporaryFile``: a small object stays
        in memory exactly as before, and a large one rolls over to a temp file, so
        resident memory is bounded by the spool threshold rather than by the
        largest file in the corpus. Parsers take the handle, so nothing copies it
        back into the heap.

        Prefers a range reader when the provider has one, which transfers less
        again — only the parts of the object the parser actually touches.

        A lakehouse table is not opened at all: its readers address the storage
        themselves, so the "payload" is the table description.
        """
        if ref.table is not None:
            return ref.table, LAKEHOUSE_TABLE_MIME_TYPE
        range_mime = self._range_read_mime(ref)
        if range_mime is not None:
            handle = self._open_object_range_reader(ref)
            if handle is not None:
                return handle, range_mime

        spooled = spool(
            self._stream_object(ref),
            threshold_bytes=self._spool_threshold_bytes(),
            max_bytes=self._hard_size_limit_bytes(),
            label=f"{self.provider_label}:{ref.key}",
        )
        mime_type = resolve_mime_type(
            spooled,
            declared_mime_type=ref.content_type_hint or "",
            file_name=self._object_file_name(ref),
        )
        return spooled, mime_type

    def _spool_threshold_bytes(self) -> int:
        """How much of one object may sit in memory before it spills to disk.

        This is what ``max_object_bytes`` now means for providers that stream: not
        "the largest file we can read" but "the largest we hold in RAM". The file
        size a scan can handle is free disk.
        """
        return max(0, self._max_object_bytes())

    def _archive_limit(self, option: str, default: int) -> int:
        """A fan-out ceiling for archive expansion, from config or the default.

        These are the limits that stay: unlike a size cap they are not protecting
        memory but bounding *how many assets one object may become*, and the
        decompression ratio they imply is the only thing standing between a scan
        and a zip bomb. Configurable so a corpus of legitimately large archives
        can raise them deliberately.
        """
        value = self._connection_option(option, default)
        try:
            parsed = int(value)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return default
        return parsed if parsed > 0 else default

    def _max_embedded_files(self) -> int:
        """How many embedded files one container may expand into per run."""
        return self._archive_limit("max_embedded_files", DEFAULT_MAX_EMBEDDED_FILES)

    def _hard_size_limit_bytes(self) -> int | None:
        """A hard refusal ceiling, or None for no limit (the default).

        Distinct from the spool threshold on purpose: refusing an object is a
        policy choice, while spilling it to disk is an implementation detail.
        """
        value = self._connection_option("max_file_bytes", None)
        try:
            parsed = int(value)  # type: ignore[arg-type]
        except (TypeError, ValueError):
            return None
        return parsed if parsed > 0 else None

    async def fetch_content_bytes(self, asset_id: str) -> tuple[bytes, str] | None:
        raw_bytes = self._bytes_cache.get(asset_id)
        if raw_bytes is None:
            member_path = self._member_bytes_cache.get(asset_id)
            if member_path is not None:
                raw_bytes = member_path.read_bytes()
        mime = self._mime_cache.get(asset_id, "")
        if raw_bytes is not None and mime:
            return raw_bytes, mime

        asset_hash, external_url = self._object_identity(asset_id)

        ref = self._object_ref_by_hash.get(asset_hash)
        if ref is None or ref.table is not None:
            # A table has rows, not bytes: binary detectors have nothing to read.
            return None

        try:
            file_bytes, content_type_hint = self._download_object(ref)
        except Exception as exc:
            logger.warning("Failed to download object %s for binary fetch: %s", ref.key, exc)
            return None

        mime_type = resolve_mime_type(
            file_bytes,
            declared_mime_type=content_type_hint or ref.content_type_hint or "",
            file_name=ref.key,
        )
        self._mime_cache[asset_hash] = mime_type
        if external_url:
            self._mime_cache[external_url] = mime_type
        return file_bytes, mime_type

    async def fetch_content_pages(self, asset_id: str) -> AsyncGenerator[tuple[str, str], None]:
        raw_bytes = self._bytes_cache.get(asset_id)
        if raw_bytes is None:
            member_path = self._member_bytes_cache.get(asset_id)
            if member_path is not None:
                raw_bytes = member_path.read_bytes()
        mime = self._mime_cache.get(asset_id, "")

        if raw_bytes is None:
            # Normal phase-2 path: discovery ran with discovery_only=True, so no
            # bytes were ever cached. The object is opened once here, as a handle
            # — a range reader where the provider supports one, otherwise a
            # spooled copy that lives in memory only while it is small enough to.
            #
            # Falling through to fetch_content() instead would download the
            # object via _build_snapshot() and then discard it (the snapshot
            # carries no text for object storage), leaving the caller's
            # fetch_content_bytes() fallback to download the very same object a
            # second time — 2x egress on every object-storage scan.
            #
            # The handle is closed when this generator finishes, whether or not
            # the asset is evicted (the caller skips eviction on error), so a
            # failed asset cannot leak a spool file.
            asset_hash, _external_url = self._object_identity(asset_id)
            ref = self._object_ref_by_hash.get(asset_hash)
            if ref is not None:
                handle: Any = None
                try:
                    prepared = self._prepared.pop(asset_hash, None)
                    handle, stream_mime = prepared or self._open_object(ref)
                    logger.info(
                        "fetch_content_pages(%s): streaming %s as %s",
                        asset_id,
                        ref.key,
                        stream_mime or "unknown",
                    )
                    async for page in self._pump_pages(
                        asset_id, handle, self._content_mime(asset_id, stream_mime)
                    ):
                        yield "", page
                finally:
                    if handle is not None:
                        try:
                            handle.close()
                        except Exception:  # pragma: no cover - close is best effort
                            pass
                self._content_pages_processed.add(asset_id)
                return

        logger.info(
            "fetch_content_pages(%s): raw_bytes=%s mime=%s processed=%s",
            asset_id,
            f"{len(raw_bytes)} bytes" if raw_bytes is not None else "MISS",
            mime or "MISS",
            asset_id in self._content_pages_processed,
        )

        if raw_bytes is not None:
            async for page in self._pump_pages(
                asset_id, raw_bytes, self._content_mime(asset_id, mime)
            ):
                yield "", page
            self._content_pages_processed.add(asset_id)
            return

        result = await self.fetch_content(asset_id)
        if result:
            yield result

    async def _pump_pages(
        self,
        asset_id: str,
        payload: bytes | Any,
        mime: str,
    ) -> AsyncGenerator[str, None]:
        """Yield an asset's pages, produced on a worker thread.

        ``payload`` is either the object's bytes or a seekable handle over them;
        the page iterator treats both the same, and the sampling window bounds
        either one.

        Streaming from a thread instead of materializing via ``list()`` lets
        detectors start on the first page while the rest are still being produced
        — which for transcription is the difference between minutes of idle time
        and none.
        """
        sampling = self.config.sampling
        batch_size = int(sampling.rows_per_page or 100)
        include_col_names = bool(
            sampling.include_column_names if sampling.include_column_names is not None else True
        )
        file_name = self._file_name_for_asset_id(asset_id)

        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[str | None] = asyncio.Queue()

        exc_info: list[BaseException | None] = [None]

        page_count: int = 0

        def _produce() -> None:
            nonlocal page_count
            try:
                for page in self.iter_asset_pages(
                    payload,
                    mime,
                    batch_size,
                    include_col_names,
                    file_name=file_name,
                    asset_id=asset_id,
                ):
                    loop.call_soon_threadsafe(queue.put_nowait, page)
                    page_count += 1
            except BaseException as exc:
                exc_info[0] = exc
            finally:
                loop.call_soon_threadsafe(queue.put_nowait, None)

        task = loop.run_in_executor(None, _produce)

        while True:
            page = await queue.get()
            if page is None:
                break
            yield page

        await task
        if exc_info[0] is not None:
            raise exc_info[0]  # type: ignore[misc]

        logger.info(
            "fetch_content_pages(%s): streamed %d page(s) from %s",
            asset_id,
            page_count,
            file_name,
        )

    def _file_name_for_asset_id(self, asset_id: str) -> str:
        external_url = self._hash_to_uri.get(asset_id)
        if external_url is None:
            decoded = asset_id
            if "_#_" not in decoded:
                try:
                    decoded = unhash_id(asset_id)
                except Exception:
                    decoded = asset_id
            if "_#_" in decoded:
                _, candidate = decoded.split("_#_", maxsplit=1)
                external_url = candidate
            else:
                external_url = asset_id

        ref_hash = self.generate_hash_id(external_url)
        ref = self._object_ref_by_hash.get(ref_hash)
        if ref is not None:
            return ref.key
        return external_url

    async def fetch_content(self, asset_id: str) -> tuple[str, str] | None:
        if asset_id in self._content_cache:
            return self._content_cache[asset_id]

        external_url = self._hash_to_uri.get(asset_id)
        asset_hash = asset_id
        if external_url is None:
            decoded = asset_id
            if "_#_" not in decoded:
                try:
                    decoded = unhash_id(asset_id)
                except Exception:
                    decoded = asset_id
            if "_#_" in decoded:
                _, candidate = decoded.split("_#_", maxsplit=1)
                external_url = candidate
                asset_hash = self.generate_hash_id(candidate)
            else:
                external_url = asset_id
                asset_hash = self.generate_hash_id(asset_id)

        cached = self._content_cache.get(asset_hash)
        if cached is not None:
            return cached

        ref = self._object_ref_by_hash.get(asset_hash)
        if ref is None:
            return None

        snapshot = self._build_snapshot(ref)
        if not snapshot.text_content:
            return None

        content = (snapshot.raw_content, snapshot.text_content)
        self._content_cache[asset_hash] = content
        if external_url:
            self._hash_to_uri[asset_hash] = external_url
        return content

    def generate_hash_id(self, asset_id: str) -> str:
        asset_hash = hash_id(self._asset_type_value(), asset_id)
        self._hash_to_uri[asset_hash] = asset_id
        return asset_hash

    def enrich_finding_location(
        self,
        finding: DetectionResult,
        asset: SingleAssetScanResults,
        text_content: str,
    ) -> None:
        _ = text_content
        finding.location = Location(path=asset.external_url)

    def evict_asset_cache(self, asset_hash: str) -> None:
        external_url = self._hash_to_uri.get(asset_hash)
        archive_path = self._member_bytes_cache.pop(asset_hash, None)
        self._content_cache.pop(asset_hash, None)
        self._bytes_cache.pop(asset_hash, None)
        self._mime_cache.pop(asset_hash, None)
        self._object_ref_by_hash.pop(asset_hash, None)
        self._drop_prepared(asset_hash)
        if external_url:
            archive_path = self._member_bytes_cache.pop(external_url, archive_path)
            self._content_cache.pop(external_url, None)
            self._bytes_cache.pop(external_url, None)
            self._mime_cache.pop(external_url, None)
        if archive_path is not None:
            archive_path.unlink(missing_ok=True)

    def _reset_member_cache(self) -> None:
        self._member_bytes_cache = {}
        if self._member_cache_dir is not None:
            self._member_cache_dir.cleanup()
            self._member_cache_dir = None

    def abort(self) -> None:
        logger.info("Aborting object storage extraction...")
        super().abort()

    def cleanup(self) -> None:
        for asset_hash in list(self._prepared):
            self._drop_prepared(asset_hash)
        self._reset_member_cache()
        client = self._cached_client
        if client is None:
            return
        close_fn = getattr(client, "close", None)
        if callable(close_fn):
            try:
                close_fn()
            except Exception:
                logger.debug("Failed to close object storage client cleanly")

    @abstractmethod
    def _list_objects(self) -> Iterator[ObjectRef]:
        raise NotImplementedError

    @abstractmethod
    def _download_object(self, ref: ObjectRef) -> tuple[bytes, str | None]:
        raise NotImplementedError

    @abstractmethod
    def _external_url(self, key: str) -> str:
        raise NotImplementedError
