"""Attio CRM source — objects, lists, record-reference relationships, and lineage.

Uses the Attio v2 REST API via ``requests`` (no extra driver needed):

* Auth: Attio Bearer API access token.
* Assets:
  - Standard and custom Attio objects (companies, people, deals, workspaces,
    users, custom objects — ``asset_kind="object"``)
  - Attio lists layering workflow attributes over a parent object
    (``asset_kind="list"``)
* Lineage & Relationships:
  - ``record-reference`` and ``relationship`` attributes →
    ``REFERENCE`` (``FOREIGN_KEY``) edges
  - Parent Object → List → ``FLOW`` (``VIEW``) edges with column-level mapping
    (``record_id`` → ``parent_record_id``)
  - Out-of-scope target/parent objects are preserved as ``attio://`` URNs.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncGenerator, Iterator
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
from ..crm_base import BaseCrmSource, CrmAssetHandle, normalize_host

logger = logging.getLogger(__name__)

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
        "referenced_actor_id",
        "line_1",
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
        "record_id": id_block.get("record_id") if isinstance(id_block, dict) else rec.get("record_id"),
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
        "entry_id": id_block.get("entry_id") if isinstance(id_block, dict) else entry.get("entry_id"),
        "parent_record_id": entry.get("parent_record_id"),
        "parent_object": entry.get("parent_object"),
        "created_at": entry.get("created_at"),
    }
    row.update(flatten_attio_values(entry.get("entry_values") or {}, multiselect_attrs))
    return row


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
        self._resolved_workspace: str | None = (
            str(self.config.required.workspace).strip()
            if getattr(self.config.required, "workspace", None)
            else None
        )
        self._multiselect_by_handle: dict[str, set[str]] = {}

    # ── Endpoint & auth helpers ──────────────────────────────────────────

    def _base_url(self) -> str:
        conn = self._connection_cfg()
        url = getattr(conn, "base_url", None) if conn else None
        return str(url or "https://api.attio.com").rstrip("/")

    def _configure_session(self, session: requests.Session) -> None:
        session.headers["Authorization"] = f"Bearer {self.config.masked.access_token}"
        session.headers["Accept"] = "application/json"

    def _discover_workspace(self) -> str:
        if self._resolved_workspace:
            return self._resolved_workspace
        try:
            info = self._request_json("GET", f"{self._base_url()}/v2/self")
            slug = info.get("workspace_slug") or info.get("workspace_id") if isinstance(info, dict) else None
            if slug:
                self._resolved_workspace = str(slug).strip()
                return self._resolved_workspace
        except Exception as exc:
            logger.debug("Could not fetch Attio workspace from /v2/self: %s", exc)
        self._resolved_workspace = normalize_host(self._base_url())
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
        data = self._request_json("GET", f"{self._base_url()}/v2/objects")
        raw = data.get("data") if isinstance(data, dict) else []
        if not isinstance(raw, list):
            return []

        scope = self._scope_cfg()
        include_raw = getattr(scope, "include_objects", None) if scope else None
        include = {s.strip().lower() for s in (include_raw or []) if str(s).strip()}
        exclude_raw = getattr(scope, "exclude_objects", None) if scope else None
        exclude = {s.strip().lower() for s in (exclude_raw or []) if str(s).strip()}
        obj_limit = getattr(scope, "object_limit", None) if scope else None

        selected: list[dict[str, Any]] = []
        for obj in raw:
            if not isinstance(obj, dict):
                continue
            slug = str(obj.get("api_slug") or "").strip()
            if not slug:
                continue
            lower = slug.lower()
            if lower in exclude:
                continue
            if include and lower not in include:
                continue
            selected.append(obj)
            if obj_limit and len(selected) >= int(obj_limit):
                break
        return selected

    def _get_attributes(self, target: str, identifier: str) -> list[dict[str, Any]]:
        data = self._request_json("GET", f"{self._base_url()}/v2/{target}/{identifier}/attributes")
        raw = data.get("data") if isinstance(data, dict) else []
        return [a for a in (raw or []) if isinstance(a, dict)]

    def _list_lists(self) -> list[dict[str, Any]]:
        try:
            data = self._request_json("GET", f"{self._base_url()}/v2/lists")
            raw = data.get("data") if isinstance(data, dict) else []
            return [lst for lst in (raw or []) if isinstance(lst, dict)]
        except Exception as exc:
            logger.debug("Could not fetch Attio lists: %s", exc)
            return []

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
        include_lists = True if scope is None or getattr(scope, "include_lists", None) is None else bool(scope.include_lists)
        include_rels = True if scope is None or getattr(scope, "include_relationships", None) is None else bool(scope.include_relationships)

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
                logger.warning("Failed to fetch Attio attributes for %s: %s", slug, exc)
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
            self._multiselect_by_handle[asset_hash] = multiselect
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
                self._emit_attribute_references(asset_hash, slug, raw_attrs, scanned_objects, id_to_slug)

        # Pass 2: Attio Lists + Parent Object → List FLOW lineage
        if include_lists and not self._aborted:
            for lst in self._list_lists():
                if self._aborted:
                    return
                api_slug = str(lst.get("api_slug") or "").strip()
                if not api_slug:
                    continue
                id_block = lst.get("id") or {}
                list_id = str(id_block.get("list_id") or api_slug) if isinstance(id_block, dict) else api_slug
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
                    logger.debug("Could not fetch Attio list attributes for %s: %s", api_slug, exc)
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
                self._multiselect_by_handle[list_hash] = multiselect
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
                    self._emit_attribute_references(list_hash, api_slug, raw_attrs, scanned_objects, id_to_slug)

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

        if batch:
            yield batch

    # ── Record fetching ──────────────────────────────────────────────────

    def _multiselect_for(self, handle: CrmAssetHandle) -> set[str]:
        for h_hash, h in self._handles.items():
            if h is handle:
                return self._multiselect_by_handle.get(h_hash, set())
        return set()

    def _query_url(self, handle: CrmAssetHandle) -> str:
        if handle.kind == "list":
            return f"{self._base_url()}/v2/lists/{handle.identifier}/entries/query"
        return f"{self._base_url()}/v2/objects/{handle.identifier}/records/query"

    def _fetch_records_page(
        self,
        handle: CrmAssetHandle,
        *,
        limit: int,
        offset: int = 0,
        order_by: str | None = None,
    ) -> list[dict[str, Any]]:
        body: dict[str, Any] = {"limit": int(limit), "offset": int(offset)}
        if order_by and order_by in handle.columns:
            body["sorts"] = [{"direction": "desc", "attribute": order_by}]
        data = self._request_json("POST", self._query_url(handle), json_body=body)
        raw = data.get("data") if isinstance(data, dict) else []
        multi = self._multiselect_for(handle)
        if handle.kind == "list":
            return [flatten_attio_entry(e, multi) for e in (raw or []) if isinstance(e, dict)]
        return [flatten_attio_record(r, multi) for r in (raw or []) if isinstance(r, dict)]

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

    def test_connection(self) -> dict[str, Any]:
        result: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "source_type": self.recipe.get("type"),
        }
        try:
            info = self._request_json("GET", f"{self._base_url()}/v2/self")
            ws = (info.get("workspace_slug") or info.get("workspace_name") or "unknown") if isinstance(info, dict) else "unknown"
            result["status"] = "SUCCESS"
            result["message"] = f"Successfully connected to Attio (workspace={ws})."
        except Exception as exc:
            result["status"] = "FAILURE"
            result["message"] = f"Failed to connect to Attio: {exc}"
        return result
