"""HubSpot CRM source — standard & custom objects, lists, associations, and lineage.

Uses HubSpot CRM v3/v4 REST APIs via ``requests`` (no extra driver needed):

* Auth: a service key (Bearer token; older private app tokens work the same)
  or a personal access key, exchanged for a short-lived token.
* Assets:
  - Every built-in CRM object the key can read (see :mod:`.catalog`) and custom
    objects (``asset_kind="object"``), with all their properties, sensitive
    ones included where the key allows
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
from ...models.generated_input import HubSpotInput
from ...models.generated_single_asset_scan_results import AssetType as OutputAssetType
from ...models.generated_single_asset_scan_results import SingleAssetScanResults
from ...utils.urn import Urn
from ..crm_base import BaseCrmSource, CrmAssetHandle, normalize_host, select_scoped_items
from .auth import PersonalAccessKeyAuth
from .catalog import (
    CUSTOM_OBJECT_SCOPES,
    LIST_SCOPE,
    REF_OBJECT_ALIASES,
    STANDARD_HUBSPOT_OBJECTS,
)
from .errors import (
    HubSpotAuthError,
    describe_error,
    is_forbidden,
    records_refused,
    service_key_refused,
)

logger = logging.getLogger(__name__)

API_BASE_URL = "https://api.hubapi.com"
DEFAULT_UI_DOMAIN = "app.hubspot.com"
#: HubSpot answers 414 somewhere past 14,000 characters of address; a longer
#: property list is sent in the body of a batch read instead.
MAX_QUERY_PROPERTIES = 8000
_SENSITIVITY_LEVELS = ("sensitive", "highly_sensitive")
_SYNTHETIC_COLUMNS = ("id", "createdAt", "updatedAt")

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
        self._resolved_portal_id: str | None = None
        self._ui_domain = DEFAULT_UI_DOMAIN
        self._personal_auth: PersonalAccessKeyAuth | None = None
        #: What the key was refused, as "<what> (<scope>)" in the order met.
        self._skipped: dict[str, str] = {}
        self._sensitive: dict[str, set[str]] = {}
        self._sensitive_refused: set[str] = set()

    # ── Endpoint & auth helpers ──────────────────────────────────────────

    def base_url(self) -> str:
        return API_BASE_URL

    def _service_key(self) -> str | None:
        key = getattr(self.config.masked, "service_key", None)
        return str(key).strip() if key else None

    def _configure_session(
        self,
        session: requests.Session,
        *,
        timeout: float,
        on_request: Callable[[], None] | None = None,
    ) -> None:
        session.headers["Accept"] = "application/json"
        key = self._service_key()
        if key:
            session.headers["Authorization"] = f"Bearer {key}"
            return
        auth = PersonalAccessKeyAuth(
            session,
            str(getattr(self.config.masked, "personal_access_key", "")).strip(),
            base_url=self.base_url(),
            timeout=self.request_timeout(),
        )
        auth.exchange(timeout=timeout)
        if on_request is not None:
            on_request()
        session.auth = auth
        self._personal_auth = auth

    def _read_account(self) -> None:
        """Portal ID and the web address of its data centre (e.g. app-eu1)."""
        info = self._request_json("GET", f"{self.base_url()}/account-info/v3/details")
        if not isinstance(info, dict):
            return
        if info.get("portalId") is not None:
            self._resolved_portal_id = str(info["portalId"])
        if info.get("uiDomain"):
            self._ui_domain = str(info["uiDomain"])

    def _discover_portal_id(self) -> str:
        if self._resolved_portal_id:
            return self._resolved_portal_id
        try:
            self._read_account()
        except Exception as exc:
            logger.debug("Could not fetch HubSpot account details: %s", exc)
        if not self._resolved_portal_id:
            self._resolved_portal_id = normalize_host(self.base_url())
        return self._resolved_portal_id

    # ── Access ───────────────────────────────────────────────────────────

    def _skip(self, what: str, scope: str | None) -> None:
        self._skipped[what] = f"{what} ({scope})" if scope else what

    def _read_failed(self, what: str, exc: Exception) -> None:
        """A listing that broke says nothing about what is gone."""
        logger.warning(
            "Failed to read HubSpot %s: %s", what, describe_error(exc, base_url=self.base_url())
        )
        self.note_listing_error()
        self.declare_partial_coverage(f"HubSpot {what} could not be read")

    def _check_readable(self, object_name: str) -> None:
        self._request("GET", f"{self.base_url()}/crm/v3/objects/{object_name}", params={"limit": 1})

    def _object_urn(self, object_name: str) -> str:
        return str(Urn.hubspot(self._discover_portal_id(), "object", object_name))

    def _list_urn(self, list_id: str) -> str:
        return str(Urn.hubspot(self._discover_portal_id(), "list", list_id))

    # ── Discovery ────────────────────────────────────────────────────────

    def _discover_objects(self) -> list[dict[str, Any]]:
        scope = self._scope_cfg()
        include_custom = (
            True
            if scope is None or getattr(scope, "include_custom_objects", None) is None
            else bool(scope.include_custom_objects)
        )

        candidates: list[dict[str, Any]] = [
            {
                "name": obj.name,
                "object_type_id": obj.type_id,
                "label": obj.label,
                "scope": obj.scope,
                "is_custom": False,
                "associations": [],
            }
            for obj in STANDARD_HUBSPOT_OBJECTS
        ]

        if include_custom:
            try:
                data = self._request_json("GET", f"{self.base_url()}/crm/v3/schemas")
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
                            "scope": CUSTOM_OBJECT_SCOPES,
                            "is_custom": True,
                            "associations": schema.get("associations") or [],
                        }
                    )
            except Exception as exc:
                if is_forbidden(exc):
                    self._skip("custom objects", CUSTOM_OBJECT_SCOPES)
                else:
                    self._read_failed("custom object schemas", exc)

        return select_scoped_items(
            candidates,
            name_of=lambda obj: str(obj.get("name") or ""),
            include=getattr(scope, "include_objects", None) if scope else None,
            exclude=getattr(scope, "exclude_objects", None) if scope else None,
            limit=getattr(scope, "object_limit", None) if scope else None,
        )

    def _get_properties(self, object_name: str) -> list[dict[str, Any]]:
        """Every property of an object. Sensitive ones are listed separately by HubSpot."""
        url = f"{self.base_url()}/crm/v3/properties/{object_name}"
        merged: dict[str, dict[str, Any]] = {}
        for level in (None, *_SENSITIVITY_LEVELS):
            try:
                data = self._request_json(
                    "GET", url, params={"dataSensitivity": level} if level else None
                )
            except requests.exceptions.HTTPError as exc:
                if (
                    level is None
                    or exc.response is None
                    or exc.response.status_code not in (400, 403)
                ):
                    raise
                self._sensitive_refused.add(object_name)
                continue
            results = data.get("results") if isinstance(data, dict) else []
            for prop in results or []:
                if not isinstance(prop, dict) or not prop.get("name"):
                    continue
                name = str(prop["name"])
                merged.setdefault(name, prop)
                if str(prop.get("dataSensitivity") or "non_sensitive") != "non_sensitive":
                    self._sensitive.setdefault(object_name, set()).add(name)
        return list(merged.values())

    def _estimate_object_count(self, object_name: str) -> int | None:
        try:
            data = self._request_json(
                "POST",
                f"{self.base_url()}/crm/v3/objects/{object_name}/search",
                json_body={"limit": 1, "properties": []},
            )
            total = data.get("total") if isinstance(data, dict) else None
            return int(total) if total is not None else None
        except Exception:
            return None

    def _discover_lists(self) -> list[dict[str, Any]]:
        found: list[dict[str, Any]] = []
        offset = 0
        try:
            while True:
                data = self._request_json(
                    "POST",
                    f"{self.base_url()}/crm/v3/lists/search",
                    json_body={
                        "count": 250,
                        "offset": offset,
                        "additionalProperties": ["hs_list_size"],
                    },
                )
                page = data.get("lists") if isinstance(data, dict) else None
                if not isinstance(page, list):
                    break
                found.extend(item for item in page if isinstance(item, dict))
                next_offset = data.get("offset")
                if (
                    not data.get("hasMore")
                    or not isinstance(next_offset, int)
                    or next_offset <= offset
                ):
                    break
                offset = next_offset
        except Exception as exc:
            if is_forbidden(exc):
                self._skip("lists", LIST_SCOPE)
            else:
                self._read_failed("lists", exc)
        return found

    def _ref_for_object(
        self,
        object_name_or_id: str,
        scanned_objects: dict[str, str],
        type_id_to_name: dict[str, str],
    ) -> Ref:
        key = str(object_name_or_id or "").strip()
        resolved = type_id_to_name.get(key) or REF_OBJECT_ALIASES.get(key.lower(), key)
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
        include_lists = (
            True
            if scope is None or getattr(scope, "include_lists", None) is None
            else bool(scope.include_lists)
        )
        include_assocs = (
            True
            if scope is None or getattr(scope, "include_associations", None) is None
            else bool(scope.include_associations)
        )

        now = datetime.now(UTC)
        discovered = self._discover_objects()
        scanned_objects: dict[str, str] = {}
        type_id_to_name: dict[str, str] = {o.type_id: o.name for o in STANDARD_HUBSPOT_OBJECTS}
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
                self._check_readable(obj_name)
                raw_props = self._get_properties(obj_name)
            except Exception as exc:
                if is_forbidden(exc):
                    self._skip(obj_name, obj.get("scope"))
                elif getattr(getattr(exc, "response", None), "status_code", None) != 404:
                    self._read_failed(obj_name, exc)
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
                    external_url=f"https://{self._ui_domain}/contacts/{portal_id}/objects/{type_id}/views/all/list",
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
                    target_name = type_id_to_name.get(ref_obj_raw) or REF_OBJECT_ALIASES.get(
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
                            type=FieldTransform.AGGREGATED
                            if p.get("calculated")
                            else FieldTransform.TRANSFORMED,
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
                        f"{self.base_url()}/crm/v4/associations/{src_obj}/{dst_obj}/labels",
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
                parent_obj = type_id_to_name.get(obj_type_id) or REF_OBJECT_ALIASES.get(
                    obj_type_id.lower(), "contacts"
                )
                base_cols = object_columns.get(parent_obj.lower()) or [
                    {"name": "id", "type": "VARCHAR"},
                    {"name": "createdAt", "type": "TIMESTAMP WITH TIME ZONE"},
                    {"name": "updatedAt", "type": "TIMESTAMP WITH TIME ZONE"},
                ]
                size_raw = (lst.get("additionalProperties") or {}).get(
                    "hs_list_size", lst.get("size")
                )
                row_count = int(size_raw) if str(size_raw).isdigit() else None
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
                        external_url=f"https://{self._ui_domain}/contacts/{portal_id}/objectLists/{list_id}/filters",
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

        if self._skipped:
            logger.warning(
                "The HubSpot key has no access, so these were not scanned: %s",
                ", ".join(self._skipped.values()),
            )
        if self._sensitive_refused:
            logger.info(
                "Sensitive properties are not readable for: %s",
                ", ".join(sorted(self._sensitive_refused)),
            )

    # ── Record fetching ──────────────────────────────────────────────────

    def _property_list(self, handle: CrmAssetHandle) -> list[str]:
        return [c for c in handle.columns if c not in _SYNTHETIC_COLUMNS]

    def _without_refused_sensitive(
        self,
        object_name: str,
        properties: list[str],
        read: Callable[[list[str]], Any],
    ) -> Any:
        """Read all properties; if sensitive values are refused, read the rest."""
        try:
            try:
                return read(properties)
            except requests.exceptions.HTTPError as exc:
                sensitive = self._sensitive.get(object_name, set())
                if not is_forbidden(exc) or not sensitive.intersection(properties):
                    raise
            logger.warning(
                "HubSpot refuses the sensitive values of %s; scanning its other properties. "
                "Add the object's sensitive read scope to include them.",
                object_name,
            )
            return read([p for p in properties if p not in sensitive])
        except requests.exceptions.HTTPError as exc:
            if not is_forbidden(exc):
                raise
            # Without this the log shows the whole property list as an address.
            raise requests.exceptions.HTTPError(
                records_refused(object_name, exc.response), response=exc.response
            ) from None

    def _object_page(
        self,
        object_name: str,
        properties: list[str],
        *,
        limit: int,
        after: str | None,
    ) -> tuple[list[dict[str, Any]], str | None]:
        def read(props: list[str]) -> tuple[list[dict[str, Any]], str | None]:
            joined = ",".join(props)
            too_long = len(joined) > MAX_QUERY_PROPERTIES
            params: dict[str, Any] = {"limit": min(limit, 100)}
            if joined and not too_long:
                params["properties"] = joined
            if after:
                params["after"] = after
            data = self._request_json(
                "GET", f"{self.base_url()}/crm/v3/objects/{object_name}", params=params
            )
            results = [r for r in (data.get("results") or []) if isinstance(r, dict)]
            next_after = ((data.get("paging") or {}).get("next") or {}).get("after")
            if too_long and results:
                rows = self._batch_read_objects(object_name, [str(r["id"]) for r in results], props)
            else:
                rows = [flatten_hubspot_record(r) for r in results]
            return rows, str(next_after) if next_after else None

        page: tuple[list[dict[str, Any]], str | None] = self._without_refused_sensitive(
            object_name, properties, read
        )
        return page

    def _batch_read_objects(
        self, object_name: str, ids: list[str], properties: list[str]
    ) -> list[dict[str, Any]]:
        if not ids:
            return []
        data = self._request_json(
            "POST",
            f"{self.base_url()}/crm/v3/objects/{object_name}/batch/read",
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
            f"{self.base_url()}/crm/v3/lists/{handle.identifier}/memberships",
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
        rows = self._without_refused_sensitive(
            parent_obj,
            self._property_list(handle),
            lambda props: self._batch_read_objects(parent_obj, ids, props),
        )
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
                    f"{self.base_url()}/crm/v3/objects/{handle.identifier}/search",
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
                logger.debug(
                    "HubSpot search sort on %s.%s failed: %s", handle.identifier, order_by, exc
                )

        rows, _ = self._object_page(
            handle.identifier, props, limit=limit, after=str(offset) if offset > 0 else None
        )
        return rows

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
            rows, next_after = self._object_page(
                handle.identifier, props, limit=page_size, after=after
            )
            if rows:
                yield rows
            if not next_after or not rows:
                break
            after = next_after

    # ── Test connection ──────────────────────────────────────────────────

    def _granted_scopes(self) -> list[str]:
        if self._personal_auth is not None:
            return self._personal_auth.scopes
        try:
            info = self._request_json(
                "POST",
                f"{self.base_url()}/oauth/v2/private-apps/get/access-token-info",
                json_body={"tokenKey": self._service_key()},
            )
        except Exception:
            return []
        return sorted(str(scope) for scope in info.get("scopes") or [])

    def _probe_access(self) -> list[str]:
        """Which objects (and lists) this key can read. Notes what it cannot."""
        readable: list[str] = []
        for obj in self._discover_objects():
            try:
                self._check_readable(obj["name"])
            except requests.exceptions.HTTPError as exc:
                if is_forbidden(exc):
                    self._skip(obj["name"], obj.get("scope"))
                    continue
                if exc.response is not None and exc.response.status_code == 404:
                    continue
                raise
            readable.append(obj["name"])
        scope = self._scope_cfg()
        if readable and (scope is None or getattr(scope, "include_lists", None) is not False):
            try:
                self._request(
                    "POST",
                    f"{self.base_url()}/crm/v3/lists/search",
                    json_body={"count": 1, "offset": 0},
                )
                readable.append("lists")
            except requests.exceptions.HTTPError as exc:
                if not is_forbidden(exc):
                    raise
                self._skip("lists", LIST_SCOPE)
        return readable

    def test_connection(self) -> dict[str, Any]:
        result: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "source_type": self.recipe.get("type"),
        }
        try:
            self.open_session()
            try:
                self._read_account()
            except requests.exceptions.HTTPError as exc:
                key = self._service_key()
                if key and exc.response is not None and exc.response.status_code == 401:
                    raise HubSpotAuthError(
                        service_key_refused(exc.response, key), response=exc.response
                    ) from None
                raise
            portal = self._resolved_portal_id or "unknown"
            readable = self._probe_access()
        except Exception as exc:
            result["status"] = "FAILURE"
            reason = describe_error(exc, base_url=self.base_url())
            result["message"] = f"Failed to connect to HubSpot. {reason}"
            return result

        skipped = ", ".join(self._skipped.values())
        if not readable:
            granted = self._granted_scopes()
            result["status"] = "FAILURE"
            result["message"] = " ".join(
                part
                for part in (
                    f"Signed in to HubSpot account {portal}, but the key cannot read any CRM data.",
                    f"Its scopes: {', '.join(granted)}." if granted else "",
                    "Add read scopes to the key, for example crm.objects.contacts.read, "
                    "crm.objects.companies.read, crm.objects.deals.read and crm.lists.read, "
                    "and save the key.",
                    f"Refused: {skipped}." if skipped else "No object matched include_objects.",
                )
                if part
            )
            return result

        result["status"] = "SUCCESS"
        message = (
            f"Successfully connected to HubSpot (portalId={portal}). "
            f"Readable: {', '.join(readable)}."
        )
        if skipped:
            message += f" No access, so not scanned: {skipped}."
        result["message"] = message
        return result
