"""HubSpot CRM source — standard & custom objects, lists, associations, and lineage.

Uses HubSpot CRM v3/v4 REST APIs via ``requests`` (no extra driver needed):

* Auth: Private App Bearer token or OAuth 2.0 Refresh Token.
* Assets:
  - Standard CRM objects (contacts, companies, deals, tickets, products,
    line_items, quotes) and custom objects (``asset_kind="object"``)
  - CRM lists/segments (``asset_kind="list"``)
* Lineage & Relationships:
  - Object associations (v4 labels / custom object schema associations) →
    ``REFERENCE`` (``FOREIGN_KEY``) edges
  - Calculated / roll-up properties referencing another CRM object →
    ``FLOW`` (``TRANSFORM``) edges with column-level :class:`FieldMapping`
  - CRM Object → List → ``FLOW`` (``VIEW``) edges with column-level identity
    mappings
  - Out-of-scope upstream/target objects are preserved as ``hubspot://`` URNs.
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
from ...models.generated_input import HubSpotInput
from ...models.generated_single_asset_scan_results import AssetType as OutputAssetType
from ...models.generated_single_asset_scan_results import SingleAssetScanResults
from ...utils.urn import Urn
from ..crm_base import BaseCrmSource, CrmAssetHandle, normalize_host

logger = logging.getLogger(__name__)

# Standard HubSpot CRM object definitions: (api_name, objectTypeId, label)
STANDARD_HUBSPOT_OBJECTS: tuple[tuple[str, str, str], ...] = (
    ("contacts", "0-1", "Contacts"),
    ("companies", "0-2", "Companies"),
    ("deals", "0-3", "Deals"),
    ("tickets", "0-5", "Tickets"),
    ("products", "0-7", "Products"),
    ("line_items", "0-8", "Line Items"),
    ("quotes", "0-14", "Quotes"),
)

# Common association pairs among standard CRM objects
_STANDARD_ASSOC_PAIRS: tuple[tuple[str, str], ...] = (
    ("contacts", "companies"),
    ("deals", "contacts"),
    ("deals", "companies"),
    ("tickets", "contacts"),
    ("tickets", "companies"),
    ("line_items", "deals"),
    ("quotes", "deals"),
)

_REF_OBJECT_ALIASES: dict[str, str] = {
    "contact": "contacts",
    "contacts": "contacts",
    "0-1": "contacts",
    "company": "companies",
    "companies": "companies",
    "0-2": "companies",
    "deal": "deals",
    "deals": "deals",
    "0-3": "deals",
    "ticket": "tickets",
    "tickets": "tickets",
    "0-5": "tickets",
    "product": "products",
    "products": "products",
    "0-7": "products",
    "line_item": "line_items",
    "line_items": "line_items",
    "0-8": "line_items",
    "quote": "quotes",
    "quotes": "quotes",
    "0-14": "quotes",
}

_HS_TYPE_MAP: dict[str, str] = {
    "number": "DOUBLE",
    "bool": "BOOLEAN",
    "date": "DATE",
    "datetime": "TIMESTAMP WITH TIME ZONE",
}


def hs_property_to_sql_type(prop_type: str | None) -> str:
    return _HS_TYPE_MAP.get(str(prop_type or "").lower(), "VARCHAR")


def flatten_hubspot_record(rec: dict[str, Any]) -> dict[str, Any]:
    """Flatten a HubSpot CRM v3 record ({id, createdAt, updatedAt, properties}) to a flat row."""
    row: dict[str, Any] = {}
    if "id" in rec:
        row["id"] = rec.get("id")
    if "createdAt" in rec:
        row["createdAt"] = rec.get("createdAt")
    if "updatedAt" in rec:
        row["updatedAt"] = rec.get("updatedAt")
    props = rec.get("properties")
    if isinstance(props, dict):
        for k, v in props.items():
            row[k] = v
    return row


class HubSpotSource(BaseCrmSource):
    source_type = "hubspot"

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        self.config = HubSpotInput.model_validate(recipe)
        self._resolved_token: str | None = None
        self._resolved_portal_id: str | None = (
            str(self.config.required.portal_id).strip()
            if getattr(self.config.required, "portal_id", None)
            else None
        )

    # ── Endpoint & auth helpers ──────────────────────────────────────────

    def _base_url(self) -> str:
        conn = self._connection_cfg()
        url = getattr(conn, "base_url", None) if conn else None
        return str(url or "https://api.hubapi.com").rstrip("/")

    def _obtain_access_token(self, session: requests.Session) -> str:
        if self._resolved_token:
            return self._resolved_token
        masked = self.config.masked
        token = getattr(masked, "access_token", None)
        if token:
            self._resolved_token = str(token)
            return self._resolved_token

        resp = session.post(
            f"{self._base_url()}/oauth/v1/token",
            data={
                "grant_type": "refresh_token",
                "client_id": str(getattr(masked, "client_id", "") or ""),
                "client_secret": str(getattr(masked, "client_secret", "") or ""),
                "refresh_token": str(getattr(masked, "refresh_token", "") or ""),
            },
            timeout=self._request_timeout(),
        )
        resp.raise_for_status()
        payload = resp.json()
        access_token = payload.get("access_token")
        if not access_token:
            raise ValueError("HubSpot OAuth response did not include an access_token")
        self._resolved_token = str(access_token)
        return self._resolved_token

    def _configure_session(self, session: requests.Session) -> None:
        token = self._obtain_access_token(session)
        session.headers["Authorization"] = f"Bearer {token}"
        session.headers["Accept"] = "application/json"

    def _discover_portal_id(self) -> str:
        if self._resolved_portal_id:
            return self._resolved_portal_id
        try:
            info = self._request_json("GET", f"{self._base_url()}/account-info/v3/details")
            pid = info.get("portalId") if isinstance(info, dict) else None
            if pid is not None:
                self._resolved_portal_id = str(pid)
                return self._resolved_portal_id
        except Exception as exc:
            logger.debug("Could not fetch HubSpot portalId from /account-info/v3/details: %s", exc)
        self._resolved_portal_id = normalize_host(self._base_url())
        return self._resolved_portal_id

    def _object_urn(self, object_name: str) -> str:
        return str(Urn.hubspot(self._discover_portal_id(), "object", object_name))

    def _list_urn(self, list_id: str) -> str:
        return str(Urn.hubspot(self._discover_portal_id(), "list", list_id))

    # ── Discovery ────────────────────────────────────────────────────────

    def _discover_objects(self) -> list[dict[str, Any]]:
        scope = self._scope_cfg()
        include_raw = getattr(scope, "include_objects", None) if scope else None
        include = {s.strip().lower() for s in (include_raw or []) if str(s).strip()}
        exclude_raw = getattr(scope, "exclude_objects", None) if scope else None
        exclude = {s.strip().lower() for s in (exclude_raw or []) if str(s).strip()}
        include_custom = True if scope is None or getattr(scope, "include_custom_objects", None) is None else bool(scope.include_custom_objects)
        obj_limit = getattr(scope, "object_limit", None) if scope else None

        candidates: list[dict[str, Any]] = [
            {
                "name": name,
                "object_type_id": type_id,
                "label": label,
                "is_custom": False,
                "associations": [],
            }
            for name, type_id, label in STANDARD_HUBSPOT_OBJECTS
        ]

        if include_custom:
            try:
                data = self._request_json("GET", f"{self._base_url()}/crm/v3/schemas")
                results = data.get("results") if isinstance(data, dict) else []
                for schema in results or []:
                    if not isinstance(schema, dict):
                        continue
                    name = str(schema.get("name") or schema.get("fullyQualifiedName") or "").strip()
                    if not name:
                        continue
                    labels = schema.get("labels") or {}
                    label = str(labels.get("plural") or labels.get("singular") or name)
                    candidates.append(
                        {
                            "name": name,
                            "object_type_id": str(schema.get("objectTypeId") or name),
                            "fully_qualified_name": str(schema.get("fullyQualifiedName") or name),
                            "label": label,
                            "is_custom": True,
                            "associations": schema.get("associations") or [],
                        }
                    )
            except Exception as exc:
                logger.debug("Could not fetch HubSpot custom schemas: %s", exc)

        selected: list[dict[str, Any]] = []
        for obj in candidates:
            lower = obj["name"].lower()
            if lower in exclude:
                continue
            if include and lower not in include:
                continue
            selected.append(obj)
            if obj_limit and len(selected) >= int(obj_limit):
                break
        return selected

    def _get_properties(self, object_name: str) -> list[dict[str, Any]]:
        data = self._request_json("GET", f"{self._base_url()}/crm/v3/properties/{object_name}")
        results = data.get("results") if isinstance(data, dict) else []
        return [p for p in (results or []) if isinstance(p, dict)]

    def _estimate_object_count(self, object_name: str) -> int | None:
        try:
            data = self._request_json(
                "POST",
                f"{self._base_url()}/crm/v3/objects/{object_name}/search",
                json_body={"limit": 1, "properties": []},
            )
            total = data.get("total") if isinstance(data, dict) else None
            return int(total) if total is not None else None
        except Exception:
            return None

    def _discover_lists(self) -> list[dict[str, Any]]:
        try:
            data = self._request_json(
                "POST",
                f"{self._base_url()}/crm/v3/lists/search",
                json_body={"count": 250, "offset": 0},
            )
            lists = data.get("lists") if isinstance(data, dict) else None
            if isinstance(lists, list):
                return [item for item in lists if isinstance(item, dict)]
        except Exception:
            pass
        try:
            data = self._request_json("GET", f"{self._base_url()}/crm/v3/lists")
            lists = data.get("lists") if isinstance(data, dict) else None
            if isinstance(lists, list):
                return [item for item in lists if isinstance(item, dict)]
        except Exception as exc:
            logger.debug("Could not list HubSpot lists: %s", exc)
        return []

    def _ref_for_object(
        self,
        object_name_or_id: str,
        scanned_objects: dict[str, str],
        type_id_to_name: dict[str, str],
    ) -> Ref:
        key = str(object_name_or_id or "").strip()
        resolved = type_id_to_name.get(key) or _REF_OBJECT_ALIASES.get(key.lower(), key)
        asset_hash = scanned_objects.get(resolved.lower())
        if asset_hash:
            return Ref.asset(asset_hash)
        return Ref.urn(self._object_urn(resolved))

    # ── Extraction & Lineage ─────────────────────────────────────────────

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        if self._aborted:
            return

        portal_id = self._discover_portal_id()
        scope = self._scope_cfg()
        include_lists = True if scope is None or getattr(scope, "include_lists", None) is None else bool(scope.include_lists)
        include_assocs = True if scope is None or getattr(scope, "include_associations", None) is None else bool(scope.include_associations)

        now = datetime.now(UTC)
        discovered = self._discover_objects()
        scanned_objects: dict[str, str] = {}
        type_id_to_name: dict[str, str] = {tid: name for name, tid, _ in STANDARD_HUBSPOT_OBJECTS}
        object_columns: dict[str, list[dict[str, str]]] = {}
        object_props_cache: list[tuple[dict[str, Any], list[dict[str, Any]], str]] = []
        batch: list[SingleAssetScanResults] = []

        # Pass 1: Objects
        for obj in discovered:
            if self._aborted:
                return
            obj_name = obj["name"]
            type_id = obj["object_type_id"]
            type_id_to_name[type_id] = obj_name
            if obj.get("fully_qualified_name"):
                type_id_to_name[obj["fully_qualified_name"]] = obj_name

            try:
                raw_props = self._get_properties(obj_name)
            except Exception as exc:
                logger.warning("Failed to fetch HubSpot properties for %s: %s", obj_name, exc)
                continue

            columns: list[dict[str, str]] = [
                {"name": "id", "type": "VARCHAR"},
                {"name": "createdAt", "type": "TIMESTAMP WITH TIME ZONE"},
                {"name": "updatedAt", "type": "TIMESTAMP WITH TIME ZONE"},
            ]
            seen_cols = {"id", "createdAt", "updatedAt"}
            prop_names: list[str] = []
            order_col: str | None = None

            for p in raw_props:
                pname = str(p.get("name") or "").strip()
                if not pname or pname in seen_cols:
                    continue
                seen_cols.add(pname)
                columns.append({"name": pname, "type": hs_property_to_sql_type(p.get("type"))})
                prop_names.append(pname)
                if pname == "hs_lastmodifieddate":
                    order_col = "hs_lastmodifieddate"
                elif pname == "lastmodifieddate" and order_col is None:
                    order_col = "lastmodifieddate"

            row_count = self._estimate_object_count(obj_name)
            asset_hash = self.generate_hash_id(f"object:{obj_name}")
            scanned_objects[obj_name.lower()] = asset_hash
            object_columns[obj_name.lower()] = columns
            object_props_cache.append((obj, raw_props, asset_hash))

            meta: dict[str, Any] = {
                "object_name": obj_name,
                "label": obj["label"],
                "is_custom": bool(obj["is_custom"]),
                "object_type_id": type_id,
                "portal_id": portal_id,
                "columns": columns,
                "column_count": len(columns),
                "primary_key": "id",
                "queryable": True,
            }
            if row_count is not None:
                meta["row_count"] = row_count
            if obj.get("fully_qualified_name"):
                meta["fully_qualified_name"] = obj["fully_qualified_name"]
            if obj.get("associations"):
                meta["association_count"] = len(obj["associations"])

            self._handles[asset_hash] = CrmAssetHandle(
                kind="object",
                identifier=obj_name,
                display_name=obj_name,
                columns=tuple(c["name"] for c in columns),
                primary_key="id",
                default_order_column=order_col,
                row_count=row_count,
            )

            batch.append(
                SingleAssetScanResults(
                    hash=asset_hash,
                    checksum=self.calculate_checksum(meta),
                    name=obj_name,
                    urn=self._object_urn(obj_name),
                    external_url=f"https://app.hubspot.com/contacts/{portal_id}/objects/{type_id}/views/all/list",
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

        # Emit Associations (FOREIGN_KEY) + Calculated/Rollup Property Lineage (FLOW)
        if include_assocs:
            for obj, raw_props, asset_hash in object_props_cache:
                obj_name = obj["name"]
                # Custom object schema associations
                for assoc in obj.get("associations") or []:
                    if not isinstance(assoc, dict):
                        continue
                    to_id = str(assoc.get("toObjectTypeId") or "").strip()
                    if not to_id or to_id == obj["object_type_id"]:
                        continue
                    self.add_edge(
                        references(
                            Ref.asset(asset_hash),
                            self._ref_for_object(to_id, scanned_objects, type_id_to_name),
                            type=ReferenceType.FOREIGN_KEY,
                            method=Method.SYSTEM_CATALOG,
                            evidence={
                                "association_name": assoc.get("name"),
                                "to_object_type_id": to_id,
                            },
                        )
                    )

                # Calculated / rollup properties referencing another object → FLOW
                flows_by_up: dict[str, list[FieldMapping]] = {}
                for p in raw_props:
                    pname = str(p.get("name") or "")
                    ref_obj_raw = str(p.get("referencedObjectType") or "").strip()
                    calc_formula = str(p.get("calculationFormula") or "").strip()
                    if not (p.get("calculated") or ref_obj_raw or calc_formula):
                        continue
                    if not ref_obj_raw:
                        continue
                    target_name = type_id_to_name.get(ref_obj_raw) or _REF_OBJECT_ALIASES.get(
                        ref_obj_raw.lower(), ref_obj_raw.lower()
                    )
                    if target_name == obj_name.lower():
                        continue
                    src_prop = str(p.get("referencedPropertyName") or pname)
                    flows_by_up.setdefault(target_name, []).append(
                        FieldMapping(
                            downstream=pname,
                            upstreams=[src_prop],
                            transform=calc_formula or None,
                            type=FieldTransform.AGGREGATED if p.get("calculated") else FieldTransform.TRANSFORMED,
                        )
                    )
                for up_obj, mappings in flows_by_up.items():
                    self.add_edge(
                        flow(
                            upstream=self._ref_for_object(up_obj, scanned_objects, type_id_to_name),
                            downstream=Ref.asset(asset_hash),
                            type=FlowType.TRANSFORM,
                            fields=mappings,
                            method=Method.SYSTEM_CATALOG,
                        )
                    )

            # Standard object association labels via v4 API
            for src_obj, dst_obj in _STANDARD_ASSOC_PAIRS:
                if src_obj not in scanned_objects:
                    continue
                try:
                    data = self._request_json(
                        "GET",
                        f"{self._base_url()}/crm/v4/associations/{src_obj}/{dst_obj}/labels",
                    )
                    labels = data.get("results") if isinstance(data, dict) else []
                    if labels:
                        first = labels[0] if isinstance(labels[0], dict) else {}
                        self.add_edge(
                            references(
                                Ref.asset(scanned_objects[src_obj]),
                                self._ref_for_object(dst_obj, scanned_objects, type_id_to_name),
                                type=ReferenceType.FOREIGN_KEY,
                                method=Method.SYSTEM_CATALOG,
                                evidence={
                                    "association_type_id": first.get("typeId"),
                                    "category": first.get("category"),
                                    "label": first.get("label"),
                                },
                            )
                        )
                except Exception as exc:
                    logger.debug("Association probe %s->%s skipped: %s", src_obj, dst_obj, exc)

        # Pass 2: HubSpot Lists/Segments + Object → List FLOW lineage
        if include_lists and not self._aborted:
            for lst in self._discover_lists():
                if self._aborted:
                    return
                list_id = str(lst.get("listId") or lst.get("id") or "").strip()
                if not list_id:
                    continue
                list_name = str(lst.get("name") or f"list_{list_id}")
                obj_type_id = str(lst.get("objectTypeId") or "0-1")
                parent_obj = type_id_to_name.get(obj_type_id) or _REF_OBJECT_ALIASES.get(
                    obj_type_id.lower(), "contacts"
                )
                base_cols = object_columns.get(parent_obj.lower()) or [
                    {"name": "id", "type": "VARCHAR"},
                    {"name": "createdAt", "type": "TIMESTAMP WITH TIME ZONE"},
                    {"name": "updatedAt", "type": "TIMESTAMP WITH TIME ZONE"},
                ]
                size_raw = lst.get("size")
                row_count = int(size_raw) if isinstance(size_raw, (int, float)) else None
                list_hash = self.generate_hash_id(f"list:{list_id}")

                meta = {
                    "list_id": list_id,
                    "list_name": list_name,
                    "parent_object": parent_obj,
                    "object_type_id": obj_type_id,
                    "columns": base_cols,
                }
                if lst.get("processingType"):
                    meta["processing_type"] = str(lst["processingType"])
                if row_count is not None:
                    meta["row_count"] = row_count

                self._handles[list_hash] = CrmAssetHandle(
                    kind="list",
                    identifier=list_id,
                    display_name=list_name,
                    columns=tuple(c["name"] for c in base_cols),
                    primary_key="id",
                    parent_identifier=parent_obj,
                    row_count=row_count,
                )

                self.add_edge(
                    flow(
                        upstream=self._ref_for_object(parent_obj, scanned_objects, type_id_to_name),
                        downstream=Ref.asset(list_hash),
                        type=FlowType.VIEW,
                        fields=[
                            FieldMapping(
                                downstream=c["name"],
                                upstreams=[c["name"]],
                                type=FieldTransform.IDENTITY,
                            )
                            for c in base_cols
                        ],
                        method=Method.SYSTEM_CATALOG,
                        evidence={
                            "list_id": list_id,
                            "processing_type": lst.get("processingType"),
                        },
                    )
                )

                batch.append(
                    SingleAssetScanResults(
                        hash=list_hash,
                        checksum=self.calculate_checksum(meta),
                        name=list_name,
                        urn=self._list_urn(list_id),
                        external_url=f"https://app.hubspot.com/contacts/{portal_id}/objectLists/{list_id}/filters",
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

    def _property_list(self, handle: CrmAssetHandle) -> list[str]:
        return [c for c in handle.columns if c not in ("id", "createdAt", "updatedAt")]

    def _batch_read_objects(self, object_name: str, ids: list[str], properties: list[str]) -> list[dict[str, Any]]:
        if not ids:
            return []
        data = self._request_json(
            "POST",
            f"{self._base_url()}/crm/v3/objects/{object_name}/batch/read",
            json_body={
                "properties": properties,
                "inputs": [{"id": str(i)} for i in ids],
            },
        )
        results = data.get("results") if isinstance(data, dict) else []
        return [flatten_hubspot_record(r) for r in (results or []) if isinstance(r, dict)]

    def _fetch_list_members(
        self,
        handle: CrmAssetHandle,
        *,
        limit: int,
        after: str | None = None,
    ) -> tuple[list[dict[str, Any]], str | None]:
        params: dict[str, Any] = {"limit": min(limit, 100)}
        if after:
            params["after"] = after
        data = self._request_json(
            "GET",
            f"{self._base_url()}/crm/v3/lists/{handle.identifier}/memberships",
            params=params,
        )
        results = data.get("results") if isinstance(data, dict) else []
        ids = [
            str(item.get("recordId") if isinstance(item, dict) else item)
            for item in (results or [])
            if item
        ]
        next_after = (
            ((data.get("paging") or {}).get("next") or {}).get("after")
            if isinstance(data, dict)
            else None
        )
        parent_obj = handle.parent_identifier or "contacts"
        rows = self._batch_read_objects(parent_obj, ids, self._property_list(handle))
        return rows, str(next_after) if next_after else None

    def _fetch_records_page(
        self,
        handle: CrmAssetHandle,
        *,
        limit: int,
        offset: int = 0,
        order_by: str | None = None,
    ) -> list[dict[str, Any]]:
        if handle.kind == "list":
            rows, _ = self._fetch_list_members(handle, limit=limit)
            return rows

        props = self._property_list(handle)
        if order_by:
            try:
                data = self._request_json(
                    "POST",
                    f"{self._base_url()}/crm/v3/objects/{handle.identifier}/search",
                    json_body={
                        "limit": min(limit, 100),
                        "after": str(offset) if offset > 0 else "0",
                        "properties": props,
                        "sorts": [{"propertyName": order_by, "direction": "DESCENDING"}],
                    },
                )
                results = data.get("results") if isinstance(data, dict) else []
                return [flatten_hubspot_record(r) for r in (results or []) if isinstance(r, dict)]
            except Exception as exc:
                logger.debug("HubSpot search sort on %s.%s failed: %s", handle.identifier, order_by, exc)

        params: dict[str, Any] = {"limit": min(limit, 100)}
        if props:
            params["properties"] = ",".join(props)
        if offset > 0:
            params["after"] = str(offset)
        data = self._request_json(
            "GET",
            f"{self._base_url()}/crm/v3/objects/{handle.identifier}",
            params=params,
        )
        results = data.get("results") if isinstance(data, dict) else []
        return [flatten_hubspot_record(r) for r in (results or []) if isinstance(r, dict)]

    def _iter_all_records(
        self,
        handle: CrmAssetHandle,
        *,
        page_size: int,
    ) -> Iterator[list[dict[str, Any]]]:
        after: str | None = None
        if handle.kind == "list":
            while True:
                rows, next_after = self._fetch_list_members(handle, limit=page_size, after=after)
                if rows:
                    yield rows
                if not next_after:
                    break
                after = next_after
            return

        props = self._property_list(handle)
        while True:
            params: dict[str, Any] = {"limit": min(page_size, 100)}
            if props:
                params["properties"] = ",".join(props)
            if after:
                params["after"] = after
            data = self._request_json(
                "GET",
                f"{self._base_url()}/crm/v3/objects/{handle.identifier}",
                params=params,
            )
            results = data.get("results") if isinstance(data, dict) else []
            rows = [flatten_hubspot_record(r) for r in (results or []) if isinstance(r, dict)]
            if rows:
                yield rows
            next_after = (
                ((data.get("paging") or {}).get("next") or {}).get("after")
                if isinstance(data, dict)
                else None
            )
            if not next_after or not rows:
                break
            after = str(next_after)

    # ── Test connection ──────────────────────────────────────────────────

    def test_connection(self) -> dict[str, Any]:
        result: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "source_type": self.recipe.get("type"),
        }
        try:
            info = self._request_json("GET", f"{self._base_url()}/account-info/v3/details")
            pid = info.get("portalId", "unknown") if isinstance(info, dict) else "unknown"
            result["status"] = "SUCCESS"
            result["message"] = f"Successfully connected to HubSpot (portalId={pid})."
        except Exception as exc:
            result["status"] = "FAILURE"
            result["message"] = f"Failed to connect to HubSpot: {exc}"
        return result
