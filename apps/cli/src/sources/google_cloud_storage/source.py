from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from typing import Any

from ...models.generated_input import GoogleCloudStorageInput
from ...utils.lakehouse_storage import gcs_table_storage
from ...utils.lakehouse_tables import TableStorage
from ...utils.range_reader import CallableRangeReader, open_buffered
from ..dependencies import require_module
from ..object_storage.base import ObjectRef, ObjectStorageSourceBase

logger = logging.getLogger(__name__)

_STREAM_CHUNK_BYTES = 1024 * 1024


class GoogleCloudStorageSource(ObjectStorageSourceBase):
    source_type = "google_cloud_storage"
    provider_label = "GOOGLE_CLOUD_STORAGE"
    input_model = GoogleCloudStorageInput

    SUPPORTS_RANGE_READS = True

    def _required_bucket(self) -> str:
        bucket = str(self.config.required.bucket).strip()
        if not bucket:
            raise ValueError("required.bucket must be set")
        return bucket

    def _build_client(self) -> Any:
        storage_module = require_module(
            module_name="google.cloud.storage",
            source_name="Google Cloud Storage",
            uv_groups=["google-cloud-storage"],
            detail="Google Cloud Storage requires google-cloud-storage.",
        )

        project = self._string_or_none(self._connection_option("project_id"))
        credentials_json = self._masked_value("gcp_credentials_json")
        credentials_file = self._string_or_none(self._connection_option("gcp_credentials_file"))

        if credentials_json:
            service_account_module = require_module(
                module_name="google.oauth2.service_account",
                source_name="Google Cloud Storage",
                uv_groups=["google-cloud-storage"],
                detail="Inline service account credentials require google-auth support.",
            )
            credentials = service_account_module.Credentials.from_service_account_info(
                json.loads(credentials_json)
            )
            return storage_module.Client(project=project, credentials=credentials)

        if credentials_file:
            service_account_module = require_module(
                module_name="google.oauth2.service_account",
                source_name="Google Cloud Storage",
                uv_groups=["google-cloud-storage"],
                detail="File-based service account credentials require google-auth support.",
            )
            credentials = service_account_module.Credentials.from_service_account_file(
                credentials_file
            )
            return storage_module.Client(project=project, credentials=credentials)

        return storage_module.Client(project=project)

    def _client(self) -> Any:
        if self._cached_client is None:
            self._cached_client = self._build_client()
        return self._cached_client

    def _lakehouse_storage(self) -> TableStorage | None:
        return gcs_table_storage(
            bucket=self._required_bucket(),
            service_account_json=self._masked_value("gcp_credentials_json"),
            hmac_key_id=self._masked_value("gcs_hmac_key_id"),
            hmac_secret=self._masked_value("gcs_hmac_secret"),
        )

    def _lakehouse_authority(self) -> str | None:
        return self._required_bucket()

    def _list_objects(self) -> Iterator[ObjectRef]:
        client = self._client()
        bucket = self._required_bucket()
        prefix = self._prefix()
        max_keys = self._max_keys_per_page()
        timeout = self._request_timeout_seconds()

        blobs = client.list_blobs(
            bucket_or_name=bucket,
            prefix=prefix or None,
            page_size=max_keys,
            timeout=timeout,
        )
        for blob in blobs:
            key = str(getattr(blob, "name", "") or "")
            if not key or key.endswith("/") or self._is_platform_file(key):
                continue

            size = int(getattr(blob, "size", 0) or 0)
            if size == 0 and not self._include_empty_objects():
                continue
            if not self._object_matches_extension_filters(key):
                continue

            yield ObjectRef(
                key=key,
                size=size,
                last_modified=self._parse_datetime(getattr(blob, "updated", None)),
                etag=str(getattr(blob, "etag", "") or "") or None,
                content_type_hint=str(getattr(blob, "content_type", "") or "") or None,
            )

    def _stream_object(self, ref: ObjectRef) -> Iterator[bytes]:
        """Stream the whole blob in chunks — no cap, nothing held whole."""
        blob = self._client().bucket(self._required_bucket()).blob(ref.key)
        with blob.open("rb") as handle:
            while True:
                chunk = handle.read(_STREAM_CHUNK_BYTES)
                if not chunk:
                    return
                yield chunk

    def _open_object_range_reader(self, ref: ObjectRef) -> Any | None:
        """GCS takes an inclusive byte range, so a columnar blob needs no download."""
        if not ref.size:
            return None
        bucket_name = self._required_bucket()
        blob = self._client().bucket(bucket_name).blob(ref.key)
        timeout = self._request_timeout_seconds()

        def _fetch(start: int, end_inclusive: int) -> bytes:
            return bytes(blob.download_as_bytes(start=start, end=end_inclusive, timeout=timeout))

        return open_buffered(
            CallableRangeReader(_fetch, size=int(ref.size), label=f"gs://{bucket_name}/{ref.key}")
        )

    def _download_object(self, ref: ObjectRef) -> tuple[bytes, str | None]:
        client = self._client()
        bucket_name = self._required_bucket()
        bucket = client.bucket(bucket_name)
        blob = bucket.blob(ref.key)

        timeout = self._request_timeout_seconds()
        max_bytes = self._max_object_bytes()
        # Ranged download: fetch only the capped prefix instead of the whole blob.
        file_bytes = blob.download_as_bytes(start=0, end=max_bytes - 1, timeout=timeout)

        if len(file_bytes) > max_bytes:
            file_bytes = file_bytes[:max_bytes]
        if ref.size > max_bytes:
            logger.warning(
                "Truncated gs://%s/%s to %d of %d bytes for content extraction",
                bucket_name,
                ref.key,
                max_bytes,
                ref.size,
            )

        return file_bytes, ref.content_type_hint

    def _external_url(self, key: str) -> str:
        return f"gs://{self._required_bucket()}/{key}"
