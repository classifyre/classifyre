"""Attio CRM source — objects, lists, record-reference relationships, and lineage.

Uses the Attio v2 REST API via ``requests`` (no extra driver needed):

* Auth: Attio Bearer API access token.
* Assets:
  - Standard and custom Attio objects (companies, people, deals, workspaces,
    users, custom objects — ``asset_kind="object"``)
  - Attio lists layering workflow attributes over a parent object
    (``asset_kind="list"``)
  - Notes written on records, one table for the workspace
    (``asset_kind="note"``)
* Lineage & Relationships:
  - ``record-reference`` and ``relationship`` attributes →
    ``REFERENCE`` (``FOREIGN_KEY``) edges
  - Parent Object → List → ``FLOW`` (``VIEW``) edges with column-level mapping
    (``record_id`` → ``parent_record_id``)
  - Notes → the objects they are written on → ``REFERENCE`` edges
  - Out-of-scope target/parent objects are preserved as ``attio://`` URNs.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncGenerator, Callable, Iterator
from datetime import UTC, datetime
from typing import Any

import requests

from ...graph.edges import (
    FieldMapping,
    FieldTransform,
    FlowType,
    Method,
    Ref,
    ReferenceType,
    flow,
    references,
)
from ...models.generated_input import AttioInput
from ...models.generated_single_asset_scan_results import AssetType as OutputAssetType
from ...models.generated_single_asset_scan_results import SingleAssetScanResults
from ...utils.urn import Urn
from ..crm_base import BaseCrmSource, CrmAssetHandle, normalize_host, select_scoped_items
from .errors import (
    LIST_SCOPES,
    NOTE_SCOPE,
    OBJECT_SCOPE,
    RECORD_SCOPE,
    UNKNOWN_TOKEN,
    AttioAuthError,
    describe_error,
    is_forbidden,
    said,
)

logger = logging.getLogger(__name__)

API_BASE_URL = "https://api.attio.com"
#: The most notes Attio returns for one request.
NOTES_PAGE_SIZE = 50
NOTES_TABLE = "notes"
NOTE_COLUMNS: tuple[tuple[str, str], ...] = (
    ("note_id", "VARCHAR"),
    ("parent_object", "VARCHAR"),
    ("parent_record_id", "VARCHAR"),
    ("title", "VARCHAR"),
    ("content", "VARCHAR"),
    ("meeting_id", "VARCHAR"),
    ("tags", "JSON"),
    ("created_by_type", "VARCHAR"),
    ("created_by_id", "VARCHAR"),
    ("created_at", "TIMESTAMP WITH TIME ZONE"),
)
_ADDRESS_KEYS = (
    "line_1",
    "line_2",
    "line_3",
    "line_4",
    "locality",
    "region",
    "postcode",
    "country_code",
)

_ATTIO_TYPE_MAP: dict[str, str] = {
    "number": "DOUBLE",
    "currency": "DOUBLE",
    "rating": "DOUBLE",
    "checkbox": "BOOLEAN",
    "date": "DATE",
    "timestamp": "TIMESTAMP WITH TIME ZONE",
}


def attio_attr_to_sql_type(attr: dict[str, Any]) -> str:
    base = _ATTIO_TYPE_MAP.get(str(attr.get("type") or "").lower(), "VARCHAR")
    if attr.get("is_multiselect"):
        return f"{base}[]"
    return base


def extract_attio_value(entry: Any) -> Any:
    """Extract a clean scalar/text value from one Attio typed attribute value object."""
    if not isinstance(entry, dict):
        return entry
    if "locality" in entry or "line_1" in entry:
        # The whole address, not only its first line.
        return ", ".join(str(entry[k]) for k in _ADDRESS_KEYS if entry.get(k)) or None
    if "referenced_actor_type" in entry:
        # Records Attio created itself name no actor ID, only "system".
        return entry.get("referenced_actor_id") or entry.get("referenced_actor_type")
    if "interaction_type" in entry:
        parts = (entry.get("interaction_type"), entry.get("interacted_at"))
        return " ".join(str(part) for part in parts if part) or None
    # Order of common Attio attribute value keys
    for key in (
        "value",
        "email_address",
        "domain",
        "full_name",
        "phone_number",
        "original_phone_number",
        "currency_value",
        "target_record_id",
    ):
        if key in entry and entry[key] is not None:
            return entry[key]
    if isinstance(entry.get("option"), dict):
        return entry["option"].get("title") or entry["option"].get("id")
    if isinstance(entry.get("status"), dict):
        return entry["status"].get("title") or entry["status"].get("id")
    return entry


def flatten_attio_values(
    values: dict[str, Any],
    multiselect_attrs: set[str] | None = None,
) -> dict[str, Any]:
    """Flatten Attio ``values`` / ``entry_values`` dict into SQL-ready column values."""
    multi = multiselect_attrs or set()
    flat: dict[str, Any] = {}
    if not isinstance(values, dict):
        return flat
    for slug, items in values.items():
        if not isinstance(items, list):
            flat[slug] = extract_attio_value(items)
            continue
        extracted = [extract_attio_value(item) for item in items]
        extracted = [v for v in extracted if v is not None]
        if slug in multi:
            flat[slug] = extracted
        elif not extracted:
            flat[slug] = None
        elif len(extracted) == 1:
            flat[slug] = extracted[0]
        else:
            flat[slug] = ", ".join(str(v) for v in extracted)
    return flat


def flatten_attio_record(
    rec: dict[str, Any],
    multiselect_attrs: set[str] | None = None,
) -> dict[str, Any]:
    id_block = rec.get("id") or {}
    row: dict[str, Any] = {
        "record_id": id_block.get("record_id")
        if isinstance(id_block, dict)
        else rec.get("record_id"),
        "created_at": rec.get("created_at"),
    }
    row.update(flatten_attio_values(rec.get("values") or {}, multiselect_attrs))
    return row


def flatten_attio_entry(
    entry: dict[str, Any],
    multiselect_attrs: set[str] | None = None,
) -> dict[str, Any]:
    id_block = entry.get("id") or {}
    row: dict[str, Any] = {
        "entry_id": id_block.get("entry_id")
        if isinstance(id_block, dict)
        else entry.get("entry_id"),
        "parent_record_id": entry.get("parent_record_id"),
        "parent_object": entry.get("parent_object"),
        "created_at": entry.get("created_at"),
    }
    row.update(flatten_attio_values(entry.get("entry_values") or {}, multiselect_attrs))
    return row


def flatten_attio_note(note: dict[str, Any]) -> dict[str, Any]:
    id_block = note.get("id") or {}
    actor = note.get("created_by_actor") or {}
    return {
        "note_id": id_block.get("note_id"),
        "parent_object": note.get("parent_object"),
        "parent_record_id": note.get("parent_record_id"),
        "title": note.get("title"),
        # The markdown variant repeats the same text with formatting marks.
        "content": note.get("content_plaintext"),
        "meeting_id": note.get("meeting_id"),
        "tags": note.get("tags") or None,
        "created_by_type": actor.get("type"),
        "created_by_id": actor.get("id"),
        "created_at": note.get("created_at"),
    }


class AttioSource(BaseCrmSource):
    source_type = "attio"

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        self.config = AttioInput.model_validate(recipe)
        conn = self._connection_cfg()
        pinned_ws = getattr(conn, "workspace", None) if conn else None
        self._resolved_workspace: str | None = str(pinned_ws).strip() if pinned_ws else None

    # ── Endpoint & auth helpers ──────────────────────────────────────────

    def base_url(self) -> str:
        return API_BASE_URL

    def _configure_session(
        self,
        session: requests.Session,
        *,
        timeout: float,
        on_request: Callable[[], None] | None = None,
    ) -> None:
        del timeout, on_request
        session.headers["Authorization"] = f"Bearer {self.config.masked.access_token}"
        session.headers["Accept"] = "application/json"

    def _discover_workspace(self) -> str:
        if self._resolved_workspace:
            return self._resolved_workspace
        try:
            info = self._request_json("GET", f"{self.base_url()}/v2/self")
            slug = (
                info.get("workspace_slug") or info.get("workspace_id")
                if isinstance(info, dict)
                else None
            )
            if slug:
                self._resolved_workspace = str(slug).strip()
                return self._resolved_workspace
        except Exception as exc:
            logger.debug("Could not fetch Attio workspace from /v2/self: %s", exc)
        self._resolved_workspace = normalize_host(self.base_url())
        return self._resolved_workspace

    def _object_urn(self, api_slug: str) -> str:
        return str(Urn.attio(self._discover_workspace(), "object", api_slug))

    def _list_urn(self, api_slug: str) -> str:
        return str(Urn.attio(self._discover_workspace(), "list", api_slug))

    def _ref_for_object(
        self,
        slug_or_id: str,
        scanned_objects: dict[str, str],
        id_to_slug: dict[str, str],
    ) -> Ref:
        resolved = id_to_slug.get(slug_or_id, slug_or_id)
        asset_hash = scanned_objects.get(resolved.lower())
        if asset_hash:
            return Ref.asset(asset_hash)
        return Ref.urn(self._object_urn(resolved))

    # ── Discovery ────────────────────────────────────────────────────────

    def _list_objects(self) -> list[dict[str, Any]]:
        data = self._request_json("GET", f"{self.base_url()}/v2/objects")
        raw = data.get("data") if isinstance(data, dict) else []
        if not isinstance(raw, list):
            return []

        scope = self._scope_cfg()
        valid = [o for o in raw if isinstance(o, dict)]
        return select_scoped_items(
            valid,
            name_of=lambda o: str(o.get("api_slug") or ""),
            include=getattr(scope, "include_objects", None) if scope else None,
            exclude=getattr(scope, "exclude_objects", None) if scope else None,
            limit=getattr(scope, "object_limit", None) if scope else None,
        )

    def _get_attributes(self, target: str, identifier: str) -> list[dict[str, Any]]:
        data = self._request_json("GET", f"{self.base_url()}/v2/{target}/{identifier}/attributes")
        raw = data.get("data") if isinstance(data, dict) else []
        return [a for a in (raw or []) if isinstance(a, dict)]

    def _read_failed(self, what: str, exc: Exception) -> None:
        """Say why; a listing that broke says nothing about what is gone."""
        logger.warning(
            "Failed to read Attio %s: %s", what, describe_error(exc, base_url=self.base_url())
        )
        if not is_forbidden(exc):
            self.note_listing_error()
            self.declare_partial_coverage(f"Attio {what} could not be read")

    def _list_lists(self) -> list[dict[str, Any]]:
        try:
            data = self._request_json("GET", f"{self.base_url()}/v2/lists")
            raw = data.get("data") if isinstance(data, dict) else []
            return [lst for lst in (raw or []) if isinstance(lst, dict)]
        except Exception as exc:
            self._read_failed("lists", exc)
            return []

    def _request_notes(self, *, limit: int, offset: int) -> list[dict[str, Any]]:
        data = self._request_json(
            "GET", f"{self.base_url()}/v2/notes", params={"limit": limit, "offset": offset}
        )
        raw = data.get("data") if isinstance(data, dict) else []
        return [n for n in (raw or []) if isinstance(n, dict)]

    def _include_notes(self) -> bool:
        scope = self._scope_cfg()
        return scope is None or getattr(scope, "include_notes", None) is not False

    def _emit_attribute_references(
        self,
        source_hash: str,
        source_slug: str,
        attrs: list[dict[str, Any]],
        scanned_objects: dict[str, str],
        id_to_slug: dict[str, str],
    ) -> None:
        for attr in attrs:
            atype = str(attr.get("type") or "").lower()
            if atype not in ("record-reference", "relationship"):
                continue
            attr_slug = str(attr.get("api_slug") or "")
            cfg = attr.get("config") or {}
            ref_cfg = cfg.get("record_reference") if isinstance(cfg, dict) else None
            targets: list[str] = []
            if isinstance(ref_cfg, dict):
                for key in ("allowed_objects", "allowed_object_ids"):
                    vals = ref_cfg.get(key)
                    if isinstance(vals, list):
                        targets.extend(str(v) for v in vals if v)
            rel_obj = attr.get("relationship")
            if isinstance(rel_obj, dict) and rel_obj.get("object"):
                targets.append(str(rel_obj["object"]))
            for target in dict.fromkeys(targets):
                resolved = id_to_slug.get(target, target)
                if resolved.lower() == source_slug.lower():
                    continue
                self.add_edge(
                    references(
                        Ref.asset(source_hash),
                        self._ref_for_object(resolved, scanned_objects, id_to_slug),
                        type=ReferenceType.FOREIGN_KEY,
                        method=Method.SYSTEM_CATALOG,
                        evidence={
                            "attribute": attr_slug,
                            "is_multiselect": bool(attr.get("is_multiselect", False)),
                        },
                    )
                )

    # ── Extraction & Lineage ─────────────────────────────────────────────

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        if self._aborted:
            return

        workspace = self._discover_workspace()
        scope = self._scope_cfg()
        include_lists = (
            True
            if scope is None or getattr(scope, "include_lists", None) is None
            else bool(scope.include_lists)
        )
        include_rels = (
            True
            if scope is None or getattr(scope, "include_relationships", None) is None
            else bool(scope.include_relationships)
        )

        now = datetime.now(UTC)
        objects = self._list_objects()
        scanned_objects: dict[str, str] = {}
        id_to_slug: dict[str, str] = {}
        obj_attrs_cache: list[tuple[str, list[dict[str, Any]], str]] = []
        batch: list[SingleAssetScanResults] = []

        # Pass 1: Attio Objects
        for obj in objects:
            if self._aborted:
                return
            slug = str(obj.get("api_slug") or "").strip()
            id_block = obj.get("id") or {}
            object_id = str(id_block.get("object_id") or "") if isinstance(id_block, dict) else ""
            if object_id:
                id_to_slug[object_id] = slug

            try:
                raw_attrs = self._get_attributes("objects", slug)
            except Exception as exc:
                self._read_failed(f"attributes of {slug}", exc)
                continue

            columns: list[dict[str, str]] = [
                {"name": "record_id", "type": "VARCHAR"},
                {"name": "created_at", "type": "TIMESTAMP WITH TIME ZONE"},
            ]
            seen = {"record_id", "created_at"}
            multiselect: set[str] = set()
            for attr in raw_attrs:
                aslug = str(attr.get("api_slug") or "").strip()
                if not aslug or aslug in seen:
                    continue
                seen.add(aslug)
                columns.append({"name": aslug, "type": attio_attr_to_sql_type(attr)})
                if attr.get("is_multiselect"):
                    multiselect.add(aslug)

            asset_hash = self.generate_hash_id(f"object:{slug}")
            scanned_objects[slug.lower()] = asset_hash
            obj_attrs_cache.append((slug, raw_attrs, asset_hash))

            is_standard = slug.lower() in {"companies", "people", "deals", "users", "workspaces"}
            meta: dict[str, Any] = {
                "object_name": slug,
                "label": str(obj.get("plural_noun") or slug),
                "is_custom": not is_standard,
                "columns": columns,
                "column_count": len(columns),
                "primary_key": "record_id",
                "queryable": True,
                "workspace_slug": workspace,
            }
            if object_id:
                meta["object_id"] = object_id
            if obj.get("plural_noun"):
                meta["plural_noun"] = str(obj["plural_noun"])
            if obj.get("singular_noun"):
                meta["singular_noun"] = str(obj["singular_noun"])

            self._handles[asset_hash] = CrmAssetHandle(
                kind="object",
                identifier=slug,
                display_name=slug,
                columns=tuple(c["name"] for c in columns),
                primary_key="record_id",
                default_order_column="created_at",
                multiselect_columns=frozenset(multiselect),
            )

            batch.append(
                SingleAssetScanResults(
                    hash=asset_hash,
                    checksum=self.calculate_checksum(meta),
                    name=slug,
                    urn=self._object_urn(slug),
                    external_url=f"https://app.attio.com/{workspace}/objects/{slug}",
                    links=[],
                    asset_type=OutputAssetType.TABLE,
                    source_id=self.source_id,
                    created_at=now,
                    updated_at=now,
                    runner_id=self.runner_id,
                    **self.metadata_fields("object", meta),
                )
            )
            if len(batch) >= self.BATCH_SIZE:
                yield batch
                batch = []

        if include_rels:
            for slug, raw_attrs, asset_hash in obj_attrs_cache:
                self._emit_attribute_references(
                    asset_hash, slug, raw_attrs, scanned_objects, id_to_slug
                )

        # Pass 2: Attio Lists + Parent Object → List FLOW lineage
        if include_lists and not self._aborted:
            for lst in self._list_lists():
                if self._aborted:
                    return
                api_slug = str(lst.get("api_slug") or "").strip()
                if not api_slug:
                    continue
                id_block = lst.get("id") or {}
                list_id = (
                    str(id_block.get("list_id") or api_slug)
                    if isinstance(id_block, dict)
                    else api_slug
                )
                list_name = str(lst.get("name") or api_slug)
                parent_raw = lst.get("parent_object")
                if isinstance(parent_raw, list) and parent_raw:
                    parent_obj = str(parent_raw[0])
                elif isinstance(parent_raw, str) and parent_raw:
                    parent_obj = parent_raw
                else:
                    parent_obj = "companies"
                parent_obj = id_to_slug.get(parent_obj, parent_obj)

                try:
                    raw_attrs = self._get_attributes("lists", api_slug)
                except Exception as exc:
                    self._read_failed(f"attributes of list {api_slug}", exc)
                    raw_attrs = []

                columns = [
                    {"name": "entry_id", "type": "VARCHAR"},
                    {"name": "parent_record_id", "type": "VARCHAR"},
                    {"name": "parent_object", "type": "VARCHAR"},
                    {"name": "created_at", "type": "TIMESTAMP WITH TIME ZONE"},
                ]
                seen = {"entry_id", "parent_record_id", "parent_object", "created_at"}
                multiselect = set()
                for attr in raw_attrs:
                    aslug = str(attr.get("api_slug") or "").strip()
                    if not aslug or aslug in seen:
                        continue
                    seen.add(aslug)
                    columns.append({"name": aslug, "type": attio_attr_to_sql_type(attr)})
                    if attr.get("is_multiselect"):
                        multiselect.add(aslug)

                list_hash = self.generate_hash_id(f"list:{api_slug}")
                meta = {
                    "list_id": list_id,
                    "list_name": list_name,
                    "api_slug": api_slug,
                    "parent_object": parent_obj,
                    "columns": columns,
                }

                self._handles[list_hash] = CrmAssetHandle(
                    kind="list",
                    identifier=api_slug,
                    display_name=list_name,
                    columns=tuple(c["name"] for c in columns),
                    primary_key="entry_id",
                    parent_identifier=parent_obj,
                    default_order_column="created_at",
                    multiselect_columns=frozenset(multiselect),
                )

                self.add_edge(
                    flow(
                        upstream=self._ref_for_object(parent_obj, scanned_objects, id_to_slug),
                        downstream=Ref.asset(list_hash),
                        type=FlowType.VIEW,
                        fields=[
                            FieldMapping(
                                downstream="parent_record_id",
                                upstreams=["record_id"],
                                type=FieldTransform.IDENTITY,
                            )
                        ],
                        method=Method.SYSTEM_CATALOG,
                        evidence={"api_slug": api_slug, "list_id": list_id},
                    )
                )
                if include_rels:
                    self._emit_attribute_references(
                        list_hash, api_slug, raw_attrs, scanned_objects, id_to_slug
                    )

                batch.append(
                    SingleAssetScanResults(
                        hash=list_hash,
                        checksum=self.calculate_checksum(meta),
                        name=list_name,
                        urn=self._list_urn(api_slug),
                        external_url=f"https://app.attio.com/{workspace}/collection/{api_slug}",
                        links=[],
                        asset_type=OutputAssetType.TABLE,
                        source_id=self.source_id,
                        created_at=now,
                        updated_at=now,
                        runner_id=self.runner_id,
                        **self.metadata_fields("list", meta),
                    )
                )
                if len(batch) >= self.BATCH_SIZE:
                    yield batch
                    batch = []

        # Pass 3: Notes
        if self._include_notes() and not self._aborted:
            try:
                first_notes = self._request_notes(limit=NOTES_PAGE_SIZE, offset=0)
            except Exception as exc:
                self._read_failed(f"notes (scope {NOTE_SCOPE})", exc)
            else:
                notes_hash = self.generate_hash_id(f"note:{NOTES_TABLE}")
                columns = [{"name": n, "type": t} for n, t in NOTE_COLUMNS]
                meta = {
                    "columns": columns,
                    "column_count": len(columns),
                    "primary_key": "note_id",
                    "queryable": True,
                }
                self._handles[notes_hash] = CrmAssetHandle(
                    kind="note",
                    identifier=NOTES_TABLE,
                    display_name=NOTES_TABLE,
                    columns=tuple(n for n, _ in NOTE_COLUMNS),
                    primary_key="note_id",
                )
                if include_rels:
                    parents = [str(n.get("parent_object") or "") for n in first_notes]
                    for parent in dict.fromkeys(p for p in parents if p):
                        self.add_edge(
                            references(
                                Ref.asset(notes_hash),
                                self._ref_for_object(parent, scanned_objects, id_to_slug),
                                type=ReferenceType.FOREIGN_KEY,
                                method=Method.SYSTEM_CATALOG,
                                evidence={"attribute": "parent_record_id"},
                            )
                        )
                batch.append(
                    SingleAssetScanResults(
                        hash=notes_hash,
                        checksum=self.calculate_checksum(meta),
                        name=NOTES_TABLE,
                        urn=str(Urn.attio(workspace, "note", NOTES_TABLE)),
                        external_url=f"https://app.attio.com/{workspace}",
                        links=[],
                        asset_type=OutputAssetType.TABLE,
                        source_id=self.source_id,
                        created_at=now,
                        updated_at=now,
                        runner_id=self.runner_id,
                        **self.metadata_fields("note", meta),
                    )
                )

        if batch:
            yield batch

    # ── Record fetching ──────────────────────────────────────────────────

    def _query_url(self, handle: CrmAssetHandle) -> str:
        if handle.kind == "list":
            return f"{self.base_url()}/v2/lists/{handle.identifier}/entries/query"
        return f"{self.base_url()}/v2/objects/{handle.identifier}/records/query"

    def _fetch_records_page(
        self,
        handle: CrmAssetHandle,
        *,
        limit: int,
        offset: int = 0,
        order_by: str | None = None,
    ) -> list[dict[str, Any]]:
        if handle.kind == "note":
            return self._notes_page(limit=int(limit), offset=int(offset))
        body: dict[str, Any] = {"limit": int(limit), "offset": int(offset)}
        if order_by and order_by in handle.columns:
            body["sorts"] = [{"direction": "desc", "attribute": order_by}]
        try:
            data = self._request_json("POST", self._query_url(handle), json_body=body)
        except requests.exceptions.HTTPError as exc:
            if not is_forbidden(exc):
                raise
            scope = LIST_SCOPES if handle.kind == "list" else RECORD_SCOPE
            raise requests.exceptions.HTTPError(
                f"Attio refused to read {handle.identifier} ({said(exc.response)}). "
                f"Give the token {scope}.",
                response=exc.response,
            ) from None
        raw = data.get("data") if isinstance(data, dict) else []
        multi = set(handle.multiselect_columns)
        if handle.kind == "list":
            return [flatten_attio_entry(e, multi) for e in (raw or []) if isinstance(e, dict)]
        return [flatten_attio_record(r, multi) for r in (raw or []) if isinstance(r, dict)]

    def _notes_page(self, *, limit: int, offset: int) -> list[dict[str, Any]]:
        """``limit`` notes from ``offset``, in as many requests as Attio needs."""
        rows: list[dict[str, Any]] = []
        while len(rows) < limit:
            size = min(NOTES_PAGE_SIZE, limit - len(rows))
            notes = self._request_notes(limit=size, offset=offset + len(rows))
            rows.extend(flatten_attio_note(n) for n in notes)
            if len(notes) < size:
                break
        return rows

    def _iter_all_records(
        self,
        handle: CrmAssetHandle,
        *,
        page_size: int,
    ) -> Iterator[list[dict[str, Any]]]:
        offset = 0
        while True:
            rows = self._fetch_records_page(handle, limit=page_size, offset=offset)
            if not rows:
                break
            yield rows
            if len(rows) < page_size:
                break
            offset += len(rows)

    # ── Test connection ──────────────────────────────────────────────────

    def _probe_access(self) -> tuple[list[str], list[str]]:
        """Names of what the token can read, and of what it cannot with its scope."""
        readable: list[str] = []
        skipped: list[str] = []
        try:
            objects = self._list_objects()
        except requests.exceptions.HTTPError as exc:
            if not is_forbidden(exc):
                raise
            return [], [f"objects ({OBJECT_SCOPE})"]
        for obj in objects:
            slug = str(obj.get("api_slug") or "")
            try:
                self._request(
                    "POST",
                    f"{self.base_url()}/v2/objects/{slug}/records/query",
                    json_body={"limit": 1},
                )
                readable.append(slug)
            except requests.exceptions.HTTPError as exc:
                if not is_forbidden(exc):
                    raise
                skipped.append(f"{slug} ({RECORD_SCOPE})")
        scope = self._scope_cfg()
        if scope is None or getattr(scope, "include_lists", None) is not False:
            try:
                self._request("GET", f"{self.base_url()}/v2/lists")
                readable.append("lists")
            except requests.exceptions.HTTPError as exc:
                if not is_forbidden(exc):
                    raise
                skipped.append(f"lists ({LIST_SCOPES})")
        if self._include_notes():
            try:
                self._request_notes(limit=1, offset=0)
                readable.append(NOTES_TABLE)
            except requests.exceptions.HTTPError as exc:
                if not is_forbidden(exc):
                    raise
                skipped.append(f"{NOTES_TABLE} ({NOTE_SCOPE})")
        return readable, skipped

    def test_connection(self) -> dict[str, Any]:
        result: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "source_type": self.recipe.get("type"),
        }
        try:
            info = self._request_json("GET", f"{self.base_url()}/v2/self")
            # An unknown token is answered with 200 and {"active": false}.
            if not isinstance(info, dict) or not info.get("active"):
                raise AttioAuthError(UNKNOWN_TOKEN)
            workspace = info.get("workspace_slug") or info.get("workspace_name") or "unknown"
            readable, skipped = self._probe_access()
        except Exception as exc:
            result["status"] = "FAILURE"
            reason = describe_error(exc, base_url=self.base_url())
            result["message"] = f"Failed to connect to Attio. {reason}"
            return result

        refused = ", ".join(skipped)
        if not [name for name in readable if name not in ("lists", NOTES_TABLE)]:
            granted = ", ".join(str(info.get("scope") or "").split())
            result["status"] = "FAILURE"
            result["message"] = " ".join(
                part
                for part in (
                    f"Signed in to Attio workspace {workspace}, but the token cannot read any "
                    "records.",
                    f"Its scopes: {granted}." if granted else "It has no scopes.",
                    f"Give it {OBJECT_SCOPE} and {RECORD_SCOPE}, plus {LIST_SCOPES} for lists.",
                    f"Refused: {refused}." if refused else "",
                )
                if part
            )
            return result

        result["status"] = "SUCCESS"
        message = (
            f"Successfully connected to Attio (workspace={workspace}). "
            f"Readable: {', '.join(readable)}."
        )
        if refused:
            message += f" No access, so not scanned: {refused}."
        result["message"] = message
        return result
