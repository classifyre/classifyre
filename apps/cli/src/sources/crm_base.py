"""Shared base for CRM connectors (Salesforce, HubSpot, Microsoft Dynamics 365, Attio).

CRM systems expose structured objects (SObjects, CRM objects, Dataverse tables,
Attio objects) plus derived assets (reports, dashboards, lists, saved views).
Every queryable CRM asset emits ``asset_type=OutputAssetType.TABLE`` with
recorded SQL-typed ``columns`` metadata, and formats sampled records via
:func:`~src.sources.tabular_utils.format_tabular_sample_content` so the PII and
Secrets detectors attribute findings to individual columns (enabling automatic
column masking in live SQL queries).

All four sampling strategies (``AUTOMATIC``, ``RANDOM``, ``LATEST``, ``ALL``)
are implemented once here:

* ``AUTOMATIC`` uses ``BaseSource.automatic_offset`` / ``record_automatic_offset``
  so successive runs advance incrementally through each CRM object/list/view.
* ``RANDOM`` picks a bounded random slice or offset where supported.
* ``LATEST`` requests records ordered descending by ``sampling.order_by_column``
  (or the CRM object's default modified/created timestamp field); when no
  ordering column can be resolved and ``sampling.fallback_to_random`` is true,
  it falls back to ``RANDOM``.
* ``ALL`` streams the full table in ``sampling.rows_per_page`` batches through
  ``fetch_content_pages`` (never loading all rows into memory at once).
"""

from __future__ import annotations

import json
import logging
import random
import time
from abc import abstractmethod
from collections.abc import AsyncGenerator, Callable, Iterable, Iterator
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

import requests

from ..graph.edges import Method, Ref, ReferenceType, references
from ..models.generated_input import SamplingStrategy
from ..models.generated_single_asset_scan_results import DetectionResult, SingleAssetScanResults
from ..utils.hashing import hash_id
from .base import BaseSource
from .tabular_utils import build_tabular_location, format_tabular_sample_content

logger = logging.getLogger(__name__)

_MAX_RETRIES = 3
_RETRY_STATUS_CODES = frozenset({429, 502, 503, 504})


@dataclass(frozen=True)
class CrmAssetHandle:
    """Internal handle cached during discovery so content fetching knows what to read."""

    kind: str  # "object" | "list" | "view" | "report" | "dashboard"
    identifier: str  # remote API name / ID / slug
    display_name: str
    columns: tuple[str, ...] = ()
    primary_key: str | None = None
    parent_identifier: str | None = None
    default_order_column: str | None = None
    row_count: int | None = None
    multiselect_columns: frozenset[str] = frozenset()


def serialize_crm_cell(value: Any) -> str:
    """Render a CRM cell value cleanly as text for tabular detector lines."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, default=str)
    return str(value)


def normalize_host(url: str) -> str:
    """Extract normalized host[:port] from a URL for URN authorities."""
    parsed = urlsplit(str(url or "").strip())
    if parsed.hostname:
        host = parsed.hostname.lower()
        if parsed.port and parsed.port not in (80, 443):
            return f"{host}:{parsed.port}"
        return host
    cleaned = str(url or "").strip().lower().rstrip("/")
    return cleaned.split("/")[0] if cleaned else "unknown"


def select_scoped_items[T](
    items: Iterable[T],
    *,
    name_of: Callable[[T], str],
    include: Iterable[str] | None = None,
    exclude: Iterable[str] | None = None,
    limit: int | None = None,
    default_keep: Callable[[T, str], bool] | None = None,
) -> list[T]:
    """Filter discovered CRM items by case-insensitive allow-list, exclude-list, and limit."""
    inc = {str(s).strip().lower() for s in (include or ()) if str(s).strip()}
    exc = {str(s).strip().lower() for s in (exclude or ()) if str(s).strip()}
    cap = int(limit) if limit else None

    selected: list[T] = []
    for item in items:
        raw_name = name_of(item).strip()
        if not raw_name:
            continue
        lower = raw_name.lower()
        if lower in exc:
            continue
        if inc:
            if lower not in inc:
                continue
        elif default_keep is not None and not default_keep(item, lower):
            continue
        selected.append(item)
        if cap is not None and len(selected) >= cap:
            break
    return selected


class BaseCrmSource(BaseSource):
    """Shared HTTP, sampling, tabular formatting, and finding-location base for CRMs."""

    DEFAULT_TIMEOUT_SECONDS = 120.0
    DEFAULT_PAGE_SIZE = 100
    #: Longest a ``Retry-After`` answer is waited for before trying again.
    MAX_RETRY_AFTER_SECONDS = 10.0

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        self.runner_id = runner_id or "local-run"
        self._handles: dict[str, CrmAssetHandle] = {}
        self._content_cache: dict[str, tuple[str, str]] = {}
        self._http_session: requests.Session | None = None

    # ── Config helpers ───────────────────────────────────────────────────

    def _connection_cfg(self) -> Any:
        optional = getattr(self, "config", None)
        opt = getattr(optional, "optional", None)
        return getattr(opt, "connection", None) if opt is not None else None

    def _scope_cfg(self) -> Any:
        optional = getattr(self, "config", None)
        opt = getattr(optional, "optional", None)
        return getattr(opt, "scope", None) if opt is not None else None

    def _sampling_cfg(self) -> Any:
        return self.config.sampling  # type: ignore[attr-defined]

    def request_timeout(self) -> float:
        """Configured per-request HTTP timeout in seconds."""
        conn = self._connection_cfg()
        val = getattr(conn, "request_timeout_seconds", None) if conn else None
        return float(val) if val else self.DEFAULT_TIMEOUT_SECONDS

    def _verify_ssl(self) -> bool:
        conn = self._connection_cfg()
        val = getattr(conn, "verify_ssl", None) if conn else None
        return True if val is None else bool(val)

    def _include_column_names(self) -> bool:
        val = getattr(self._sampling_cfg(), "include_column_names", None)
        return True if val is None else bool(val)

    def _fallback_to_random(self) -> bool:
        val = getattr(self._sampling_cfg(), "fallback_to_random", None)
        return True if val is None else bool(val)

    def _order_by_column(self, handle: CrmAssetHandle) -> str | None:
        configured = getattr(self._sampling_cfg(), "order_by_column", None)
        if isinstance(configured, str) and configured.strip():
            return configured.strip()
        return handle.default_order_column

    def _rows_per_page(self) -> int:
        val = getattr(self._sampling_cfg(), "rows_per_page", None)
        return max(1, int(val)) if val else self.DEFAULT_PAGE_SIZE

    def _listing_is_limited(self) -> bool:
        scope = self._scope_cfg()
        if scope is None:
            return False
        return bool(getattr(scope, "object_limit", None) or getattr(scope, "entity_limit", None))

    def _declare_listing_if_whole(self) -> None:
        if not self._aborted and not self._listing_is_limited():
            self.declare_listing_complete()

    # ── HTTP transport with safe retry ───────────────────────────────────

    def open_session(
        self,
        *,
        timeout: float | None = None,
        on_request: Callable[[], None] | None = None,
    ) -> requests.Session:
        """Return an authenticated ``requests.Session``, honoring ``timeout`` for OAuth token calls."""
        if self._http_session is None:
            session = requests.Session()
            session.verify = self._verify_ssl()
            self._configure_session(
                session,
                timeout=timeout if timeout is not None else self.request_timeout(),
                on_request=on_request,
            )
            self._http_session = session
        return self._http_session

    @abstractmethod
    def _configure_session(
        self,
        session: requests.Session,
        *,
        timeout: float,
        on_request: Callable[[], None] | None = None,
    ) -> None:
        """Attach authentication headers / default headers to ``session``."""

    def _request(
        self,
        method: str,
        url: str,
        *,
        params: dict[str, Any] | None = None,
        json_body: Any = None,
        data: Any = None,
        headers: dict[str, str] | None = None,
        timeout: float | None = None,
        session: requests.Session | None = None,
    ) -> requests.Response:
        req_timeout = timeout if timeout is not None else self.request_timeout()
        sess = session or self.open_session(timeout=req_timeout)
        last_response: requests.Response | None = None
        for attempt in range(_MAX_RETRIES + 1):
            response = sess.request(
                method,
                url,
                params=params,
                json=json_body,
                data=data,
                headers=headers,
                timeout=req_timeout,
            )
            last_response = response
            if response.status_code not in _RETRY_STATUS_CODES or attempt >= _MAX_RETRIES:
                response.raise_for_status()
                return response
            retry_after = response.headers.get("Retry-After")
            delay = (
                min(float(retry_after), self.MAX_RETRY_AFTER_SECONDS)
                if retry_after and retry_after.isdigit()
                else (0.5 * (2**attempt))
            )
            time.sleep(delay)
        assert last_response is not None
        last_response.raise_for_status()
        return last_response

    def _request_json(
        self,
        method: str,
        url: str,
        *,
        params: dict[str, Any] | None = None,
        json_body: Any = None,
        headers: dict[str, str] | None = None,
        timeout: float | None = None,
        session: requests.Session | None = None,
    ) -> Any:
        response = self._request(
            method,
            url,
            params=params,
            json_body=json_body,
            headers=headers,
            timeout=timeout,
            session=session,
        )
        if not response.content:
            return {}
        return response.json()

    # ── Abstract record-fetching hooks ───────────────────────────────────

    @abstractmethod
    def _fetch_records_page(
        self,
        handle: CrmAssetHandle,
        *,
        limit: int,
        offset: int = 0,
        order_by: str | None = None,
    ) -> list[dict[str, Any]]:
        """Fetch one bounded page of flattened records for ``handle``."""

    @abstractmethod
    def _iter_all_records(
        self,
        handle: CrmAssetHandle,
        *,
        page_size: int,
    ) -> Iterator[list[dict[str, Any]]]:
        """Yield successive pages of flattened records for ``SamplingStrategy.ALL``."""

    # ── Sampling & formatting ────────────────────────────────────────────

    def _random_slice(self, handle: CrmAssetHandle, max_rows: int) -> tuple[list[dict[str, Any]], int]:
        total = handle.row_count or 0
        max_offset = max(0, total - max_rows)
        random_offset = random.randint(0, max_offset) if max_offset > 0 else 0
        rows = self._fetch_records_page(handle, limit=max_rows, offset=random_offset)
        return rows, random_offset

    def _sample_records(self, handle: CrmAssetHandle, max_rows: int) -> tuple[list[dict[str, Any]], int]:
        """Fetch one sample slice according to ``self.config.sampling.strategy``.

        Returns ``(records, row_offset)``.
        """
        strategy = self._sampling_cfg().strategy

        if strategy == SamplingStrategy.AUTOMATIC:
            key = f"{handle.kind}:{handle.identifier}"
            offset = self.automatic_offset(key)
            rows = self._fetch_records_page(handle, limit=max_rows, offset=offset)
            self.record_automatic_offset(key, prev_offset=offset, fetched=len(rows))
            return rows, offset

        if strategy == SamplingStrategy.RANDOM:
            return self._random_slice(handle, max_rows)

        if strategy == SamplingStrategy.LATEST:
            order_col = self._order_by_column(handle)
            if order_col is None and self._fallback_to_random():
                return self._random_slice(handle, max_rows)
            rows = self._fetch_records_page(handle, limit=max_rows, offset=0, order_by=order_col)
            return rows, 0

        # ALL: bounded first page for fetch_content(); fetch_content_pages() streams all pages.
        rows = self._fetch_records_page(handle, limit=max_rows, offset=0)
        return rows, 0

    def _format_records(
        self,
        handle: CrmAssetHandle,
        records: list[dict[str, Any]],
        *,
        row_offset: int = 0,
    ) -> tuple[str, str]:
        column_names = list(handle.columns)
        if not column_names:
            seen: list[str] = []
            for rec in records:
                for k in rec:
                    if k not in seen:
                        seen.append(k)
            column_names = seen
        rows_as_tuples = [tuple(rec.get(col) for col in column_names) for rec in records]
        return format_tabular_sample_content(
            scope_label=handle.kind,
            scope_value=handle.display_name,
            strategy=str(self._sampling_cfg().strategy),
            rows=rows_as_tuples,
            column_names=column_names,
            serialize_cell=serialize_crm_cell,
            include_column_names=self._include_column_names(),
            object_type=handle.kind.upper(),
            raw_metadata={
                "source_type": self.source_type,
                "asset_kind": handle.kind,
                "identifier": handle.identifier,
            },
            row_offset=row_offset,
        )

    async def fetch_content(self, asset_id: str) -> tuple[str, str] | None:
        handle = self._handles.get(asset_id)
        if handle is None or handle.kind == "dashboard":
            return None
        max_rows = self._rows_per_page()
        records, offset = self._sample_records(handle, max_rows)
        if not records:
            return None
        formatted = self._format_records(handle, records, row_offset=offset)
        self._content_cache[asset_id] = formatted
        return formatted

    async def fetch_content_pages(self, asset_id: str) -> AsyncGenerator[tuple[str, str], None]:
        handle = self._handles.get(asset_id)
        if handle is None or handle.kind == "dashboard":
            return

        page_size = self._rows_per_page()
        strategy = self._sampling_cfg().strategy

        if strategy != SamplingStrategy.ALL:
            records, offset = self._sample_records(handle, page_size)
            if records:
                formatted = self._format_records(handle, records, row_offset=offset)
                self._content_cache[asset_id] = formatted
                yield formatted
            return

        offset = 0
        for page in self._iter_all_records(handle, page_size=page_size):
            if self._aborted:
                return
            if not page:
                break
            formatted = self._format_records(handle, page, row_offset=offset)
            self._content_cache[asset_id] = formatted
            yield formatted
            offset += len(page)

    def enrich_finding_location(
        self,
        finding: DetectionResult,
        asset: SingleAssetScanResults,
        text_content: str,
    ) -> None:
        del text_content
        handle = self._handles.get(asset.hash)
        if handle is None:
            return
        cached = self._content_cache.get(asset.hash)
        raw_content = cached[0] if cached else None
        metadata = finding.metadata or {}
        pk_cols = [handle.primary_key] if handle.primary_key else None
        finding.location = build_tabular_location(
            raw_content=raw_content,
            matched_content=finding.matched_content,
            base_path=f"{handle.kind}:{handle.display_name}",
            primary_key_columns=pk_cols,
            row_index=metadata.get("tabular_row_index"),
            column_name=metadata.get("tabular_column_name"),
        )

    # ── Lineage helpers ──────────────────────────────────────────────────

    def _emit_lookup_fk_edges(
        self,
        *,
        source_asset_hash: str,
        source_name: str,
        lookups: Iterable[tuple[str, dict[str, str] | None]],
        target_ref: Callable[[str], Ref],
    ) -> None:
        """Group lookup relationships by target and emit one FOREIGN_KEY edge per pair.

        Emitting a second edge between the same pair of objects would replace
        the first (losing fields such as OwnerId / CreatedById -> User).
        Self-references (case-insensitive match on ``source_name``) are skipped.
        """
        grouped: dict[str, list[dict[str, str]]] = {}
        source_lower = source_name.strip().lower()
        for target, fk in lookups:
            if not target or target.strip().lower() == source_lower:
                continue
            bucket = grouped.setdefault(target, [])
            if fk is not None:
                bucket.append(fk)
        for target, foreign_keys in grouped.items():
            self.add_edge(
                references(
                    Ref.asset(source_asset_hash),
                    target_ref(target),
                    type=ReferenceType.FOREIGN_KEY,
                    method=Method.SYSTEM_CATALOG,
                    evidence={"foreign_keys": foreign_keys} if foreign_keys else {},
                )
            )

    # ── Plumbing ─────────────────────────────────────────────────────────

    def generate_hash_id(self, asset_id: str) -> str:
        return hash_id(self.source_type, asset_id)

    def abort(self) -> None:
        logger.info("Aborting %s extraction...", self.source_type)
        self._aborted = True

    def cleanup(self) -> None:
        if self._http_session is not None:
            try:
                self._http_session.close()
            except Exception:
                pass
            self._http_session = None
