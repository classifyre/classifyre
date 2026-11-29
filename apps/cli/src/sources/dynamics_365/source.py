"""Microsoft Dynamics 365 / Dataverse CRM source — entities, saved views, FetchXML lineage.

Uses the Dataverse OData v4 Web API via ``requests`` (no extra Python driver):

* Auth: direct Entra ID Bearer token or Entra ID Service Principal
  (OAuth 2.0 Client Credentials grant scoped to ``<environment_url>/.default``).
* Assets:
  - Standard and custom Dataverse entities/tables (``asset_kind="object"``)
  - Public Saved Views (``asset_kind="view"``, SQL-queryable via ``?savedQuery=<id>``)
* Lineage & Relationships:
  - ``ManyToOneRelationships`` → ``REFERENCE`` (``FOREIGN_KEY``) edges
  - Calculated (``SourceType=1``) & Rollup (``SourceType=2``) attributes →
    ``FLOW`` (``TRANSFORM``) edges with column-level :class:`FieldMapping`
  - Saved View FetchXML parsing → ``FLOW`` (``VIEW``) edges from both the
    primary ``<entity>`` and any ``<link-entity>`` tables, with direct column
    mappings for ``<attribute>`` elements and ``INDIRECT`` mappings for
    ``<filter><condition>`` elements!
  - Out-of-scope upstream/target entities are preserved as ``dynamics365://`` URNs.
"""

from __future__ import annotations

import logging
import xml.etree.ElementTree as ET
from collections.abc import AsyncGenerator, Iterator
from dataclasses import dataclass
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
from ...models.generated_input import Dynamics365Input
from ...models.generated_single_asset_scan_results import AssetType as OutputAssetType
from ...models.generated_single_asset_scan_results import SingleAssetScanResults
from ...utils.urn import Urn
from ..crm_base import BaseCrmSource, CrmAssetHandle, normalize_host

logger = logging.getLogger(__name__)

DEFAULT_STANDARD_ENTITIES: tuple[str, ...] = (
    "account",
    "contact",
    "lead",
    "opportunity",
    "incident",
    "campaign",
    "quote",
    "salesorder",
    "invoice",
    "product",
    "systemuser",
    "task",
)

_DATAVERSE_TYPE_MAP: dict[str, str] = {
    "integer": "BIGINT",
    "bigint": "BIGINT",
    "state": "BIGINT",
    "status": "BIGINT",
    "picklist": "BIGINT",
    "decimal": "DOUBLE",
    "double": "DOUBLE",
    "money": "DOUBLE",
    "boolean": "BOOLEAN",
    "datetime": "TIMESTAMP WITH TIME ZONE",
}

_LOOKUP_ATTRIBUTE_TYPES = frozenset({"lookup", "customer", "owner"})
_SKIP_ATTRIBUTE_TYPES = frozenset({"virtual", "entityname", "managedproperty"})


def dataverse_attr_to_sql_type(attr_type: str | None) -> str:
    return _DATAVERSE_TYPE_MAP.get(str(attr_type or "").lower(), "VARCHAR")


def odata_column_name(attr: dict[str, Any]) -> str:
    """Return the actual OData JSON key for a Dataverse attribute.

    Lookup/Customer/Owner attributes are returned by Dataverse Web API as
    ``_<logicalname>_value`` rather than ``<logicalname>``.
    """
    logical = str(attr.get("LogicalName") or "").strip()
    attr_type = str(attr.get("AttributeType") or "").lower()
    if attr_type in _LOOKUP_ATTRIBUTE_TYPES and logical and not logical.startswith("_"):
        return f"_{logical}_value"
    return logical


@dataclass(frozen=True)
class ParsedFetchXml:
    primary_entity: str | None
    entity_columns: dict[str, list[tuple[str, str]]]  # entity -> [(view_col, src_col)]
    filter_columns: dict[str, list[str]]  # entity -> [cond_attr]


def parse_fetchxml(fetchxml: str) -> ParsedFetchXml:
    """Parse Dataverse FetchXML into primary entity, linked entities, selected columns, and filter columns."""
    entity_columns: dict[str, list[tuple[str, str]]] = {}
    filter_columns: dict[str, list[str]] = {}
    primary: str | None = None
    if not fetchxml or not fetchxml.strip():
        return ParsedFetchXml(None, entity_columns, filter_columns)

    try:
        root = ET.fromstring(fetchxml)
    except ET.ParseError:
        return ParsedFetchXml(None, entity_columns, filter_columns)

    entity_el = root.find("entity")
    if entity_el is None:
        return ParsedFetchXml(None, entity_columns, filter_columns)

    def _walk(el: ET.Element, alias: str | None = None) -> None:
        nonlocal primary
        ename = str(el.attrib.get("name") or "").strip().lower()
        if not ename:
            return
        if primary is None:
            primary = ename
        entity_columns.setdefault(ename, [])
        for attr in el.findall("attribute"):
            aname = str(attr.attrib.get("name") or "").strip()
            if not aname:
                continue
            view_col = str(attr.attrib.get("alias") or (f"{alias}.{aname}" if alias else aname))
            entity_columns[ename].append((view_col, aname))
        for flt in el.findall(".//filter"):
            # Only collect conditions directly under this entity/link-entity scope
            pass
        for cond in el.findall("filter/condition") + el.findall("filter/filter/condition"):
            cname = str(cond.attrib.get("attribute") or "").strip()
            if cname:
                filter_columns.setdefault(ename, []).append(cname)
        for link in el.findall("link-entity"):
            from_attr = str(link.attrib.get("from") or "").strip()
            to_attr = str(link.attrib.get("to") or "").strip()
            link_alias = str(link.attrib.get("alias") or link.attrib.get("name") or "").strip()
            if to_attr:
                filter_columns.setdefault(ename, []).append(to_attr)
            child_name = str(link.attrib.get("name") or "").strip().lower()
            if child_name and from_attr:
                filter_columns.setdefault(child_name, []).append(from_attr)
            _walk(link, alias=link_alias or None)

    _walk(entity_el)
    return ParsedFetchXml(primary, entity_columns, filter_columns)


class Dynamics365Source(BaseCrmSource):
    source_type = "dynamics_365"

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        self.config = Dynamics365Input.model_validate(recipe)
        self._resolved_token: str | None = None

    # ── Endpoint & auth helpers ──────────────────────────────────────────

    def _environment_url(self) -> str:
        return str(self.config.required.environment_url).rstrip("/")

    def _urn_authority(self) -> str:
        return normalize_host(self._environment_url())

    def _api_version(self) -> str:
        conn = self._connection_cfg()
        ver = getattr(conn, "api_version", None) if conn else None
        ver_str = str(ver or "v9.2").strip()
        if not ver_str.startswith("v"):
            ver_str = f"v{ver_str}"
        return ver_str

    def _api_base(self) -> str:
        return f"{self._environment_url()}/api/data/{self._api_version()}"

    def _obtain_access_token(self, session: requests.Session) -> str:
        if self._resolved_token:
            return self._resolved_token
        masked = self.config.masked
        token = getattr(masked, "access_token", None)
        if token:
            self._resolved_token = str(token)
            return self._resolved_token

        tenant_id = str(getattr(masked, "tenant_id", "") or "")
        client_id = str(getattr(masked, "client_id", "") or "")
        client_secret = str(getattr(masked, "client_secret", "") or "")
        token_url = (
            getattr(masked, "token_url", None)
            or f"https://login.microsoftonline.com/{tenant_id}/oauth2/v2.0/token"
        )
        resp = session.post(
            token_url,
            data={
                "grant_type": "client_credentials",
                "client_id": client_id,
                "client_secret": client_secret,
                "scope": f"{self._environment_url()}/.default",
            },
            timeout=self._request_timeout(),
        )
        resp.raise_for_status()
        payload = resp.json()
        access_token = payload.get("access_token")
        if not access_token:
            raise ValueError("Entra ID OAuth response did not include an access_token")
        self._resolved_token = str(access_token)
        return self._resolved_token

    def _configure_session(self, session: requests.Session) -> None:
        token = self._obtain_access_token(session)
        session.headers["Authorization"] = f"Bearer {token}"
        session.headers["Accept"] = "application/json"
        session.headers["OData-MaxVersion"] = "4.0"
        session.headers["OData-Version"] = "4.0"

    def _entity_urn(self, logical_name: str) -> str:
        return str(Urn.dynamics365(self._urn_authority(), "entity", logical_name))

    def _view_urn(self, view_id: str) -> str:
        return str(Urn.dynamics365(self._urn_authority(), "view", view_id))

    def _ref_for_entity(self, logical_name: str, scanned_entities: dict[str, str]) -> Ref:
        asset_hash = scanned_entities.get(logical_name.lower())
        if asset_hash:
            return Ref.asset(asset_hash)
        return Ref.urn(self._entity_urn(logical_name))

    # ── Discovery ────────────────────────────────────────────────────────

    def _list_entities(self) -> list[dict[str, Any]]:
        data = self._request_json(
            "GET",
            f"{self._api_base()}/EntityDefinitions",
            params={
                "$select": "LogicalName,EntitySetName,SchemaName,DisplayName,IsCustomEntity,PrimaryIdAttribute,ObjectTypeCode"
            },
        )
        raw = data.get("value") if isinstance(data, dict) else []
        if not isinstance(raw, list):
            return []

        scope = self._scope_cfg()
        include_raw = getattr(scope, "include_entities", None) if scope else None
        include = {s.strip().lower() for s in (include_raw or []) if str(s).strip()}
        exclude_raw = getattr(scope, "exclude_entities", None) if scope else None
        exclude = {s.strip().lower() for s in (exclude_raw or []) if str(s).strip()}
        include_custom = True if scope is None or getattr(scope, "include_custom_entities", None) is None else bool(scope.include_custom_entities)
        ent_limit = getattr(scope, "entity_limit", None) if scope else None
        default_std = set(DEFAULT_STANDARD_ENTITIES)

        selected: list[dict[str, Any]] = []
        for entry in raw:
            if not isinstance(entry, dict):
                continue
            logical = str(entry.get("LogicalName") or "").strip().lower()
            entity_set = str(entry.get("EntitySetName") or "").strip()
            if not logical or not entity_set:
                continue
            if logical in exclude:
                continue
            if include:
                if logical not in include:
                    continue
            else:
                is_custom = bool(entry.get("IsCustomEntity", False))
                if logical not in default_std and not (include_custom and is_custom):
                    continue
            selected.append(entry)
            if ent_limit and len(selected) >= int(ent_limit):
                break
        return selected

    def _get_attributes(self, logical_name: str) -> list[dict[str, Any]]:
        data = self._request_json(
            "GET",
            f"{self._api_base()}/EntityDefinitions(LogicalName='{logical_name}')/Attributes",
        )
        raw = data.get("value") if isinstance(data, dict) else []
        return [a for a in (raw or []) if isinstance(a, dict)]

    def _get_many_to_one_relationships(self, logical_name: str) -> list[dict[str, Any]]:
        try:
            data = self._request_json(
                "GET",
                f"{self._api_base()}/EntityDefinitions(LogicalName='{logical_name}')/ManyToOneRelationships",
            )
            raw = data.get("value") if isinstance(data, dict) else []
            return [r for r in (raw or []) if isinstance(r, dict)]
        except Exception as exc:
            logger.debug("Could not fetch ManyToOneRelationships for %s: %s", logical_name, exc)
            return []

    def _estimate_entity_count(self, entity_set_name: str) -> int | None:
        try:
            resp = self._request("GET", f"{self._api_base()}/{entity_set_name}/$count")
            text = resp.text.strip().lstrip("\ufeff")
            return int(text)
        except Exception:
            return None

    def _list_saved_views(self) -> list[dict[str, Any]]:
        try:
            data = self._request_json(
                "GET",
                f"{self._api_base()}/savedqueries",
                params={
                    "$filter": "querytype eq 0",
                    "$select": "savedqueryid,name,returnedtypecode,fetchxml,isdefault,querytype",
                },
            )
            raw = data.get("value") if isinstance(data, dict) else []
            return [v for v in (raw or []) if isinstance(v, dict)]
        except Exception as exc:
            logger.debug("Could not fetch Dataverse savedqueries: %s", exc)
            return []

    @staticmethod
    def _display_label(entry: dict[str, Any], fallback: str) -> str:
        dn = entry.get("DisplayName")
        if isinstance(dn, dict):
            user_loc = dn.get("UserLocalizedLabel")
            if isinstance(user_loc, dict) and user_loc.get("Label"):
                return str(user_loc["Label"])
        if isinstance(dn, str) and dn:
            return dn
        return fallback

    # ── Extraction & Lineage ─────────────────────────────────────────────

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        if self._aborted:
            return

        scope = self._scope_cfg()
        include_views = True if scope is None or getattr(scope, "include_views", None) is None else bool(scope.include_views)
        include_rels = True if scope is None or getattr(scope, "include_relationships", None) is None else bool(scope.include_relationships)

        now = datetime.now(UTC)
        entities = self._list_entities()
        scanned_entities: dict[str, str] = {}
        entity_set_by_logical: dict[str, str] = {}
        entity_col_types: dict[str, dict[str, str]] = {}
        entity_attrs_cache: list[tuple[dict[str, Any], list[dict[str, Any]], str]] = []
        batch: list[SingleAssetScanResults] = []

        # Pass 1: Dataverse Entities
        for entry in entities:
            if self._aborted:
                return
            logical = str(entry.get("LogicalName") or "").strip().lower()
            entity_set = str(entry.get("EntitySetName") or "").strip()
            pk = str(entry.get("PrimaryIdAttribute") or f"{logical}id")

            try:
                raw_attrs = self._get_attributes(logical)
            except Exception as exc:
                logger.warning("Failed to fetch Dataverse attributes for %s: %s", logical, exc)
                continue

            columns: list[dict[str, str]] = []
            col_type_map: dict[str, str] = {}
            lookup_fields: list[str] = []
            seen: set[str] = set()
            order_col: str | None = None

            for attr in raw_attrs:
                attr_type = str(attr.get("AttributeType") or "").lower()
                if attr_type in _SKIP_ATTRIBUTE_TYPES:
                    continue
                if attr.get("IsValidForRead") is False:
                    continue
                col_name = odata_column_name(attr)
                if not col_name or col_name in seen:
                    continue
                seen.add(col_name)
                sql_type = dataverse_attr_to_sql_type(attr_type)
                columns.append({"name": col_name, "type": sql_type})
                col_type_map[col_name] = sql_type
                col_type_map[str(attr.get("LogicalName") or "").lower()] = sql_type
                if attr_type in _LOOKUP_ATTRIBUTE_TYPES:
                    lookup_fields.append(col_name)
                if col_name == "modifiedon":
                    order_col = "modifiedon"
                elif col_name == "createdon" and order_col is None:
                    order_col = "createdon"

            row_count = self._estimate_entity_count(entity_set)
            asset_hash = self.generate_hash_id(f"entity:{logical}")
            scanned_entities[logical] = asset_hash
            entity_set_by_logical[logical] = entity_set
            entity_col_types[logical] = col_type_map
            entity_attrs_cache.append((entry, raw_attrs, asset_hash))

            meta: dict[str, Any] = {
                "object_name": logical,
                "entity_set_name": entity_set,
                "label": self._display_label(entry, logical),
                "is_custom": bool(entry.get("IsCustomEntity", False)),
                "columns": columns,
                "column_count": len(columns),
                "primary_key": pk,
                "queryable": True,
                "environment_url": self._environment_url(),
            }
            if entry.get("SchemaName"):
                meta["schema_name"] = str(entry["SchemaName"])
            if entry.get("ObjectTypeCode") is not None:
                meta["object_type_code"] = int(entry["ObjectTypeCode"])
            if row_count is not None:
                meta["row_count"] = row_count
            if lookup_fields:
                meta["lookup_fields"] = lookup_fields

            self._handles[asset_hash] = CrmAssetHandle(
                kind="object",
                identifier=entity_set,
                display_name=logical,
                columns=tuple(c["name"] for c in columns),
                primary_key=pk,
                default_order_column=order_col,
                row_count=row_count,
            )

            batch.append(
                SingleAssetScanResults(
                    hash=asset_hash,
                    checksum=self.calculate_checksum(meta),
                    name=logical,
                    urn=self._entity_urn(logical),
                    external_url=f"{self._environment_url()}/main.aspx?etn={logical}&pagetype=entitylist",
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

        # Emit Lookup Relationships (FOREIGN_KEY) + Calculated/Rollup Attribute Lineage (FLOW)
        if include_rels:
            for entry, raw_attrs, asset_hash in entity_attrs_cache:
                logical = str(entry.get("LogicalName") or "").strip().lower()
                rels = self._get_many_to_one_relationships(logical)
                for rel in rels:
                    target = str(rel.get("ReferencedEntity") or "").strip().lower()
                    if not target or target == logical:
                        continue
                    self.add_edge(
                        references(
                            Ref.asset(asset_hash),
                            self._ref_for_entity(target, scanned_entities),
                            type=ReferenceType.FOREIGN_KEY,
                            method=Method.SYSTEM_CATALOG,
                            evidence={
                                "referencing_attribute": rel.get("ReferencingAttribute"),
                                "referenced_attribute": rel.get("ReferencedAttribute"),
                                "schema_name": rel.get("SchemaName"),
                            },
                        )
                    )

                # Calculated (SourceType=1) / Rollup (SourceType=2) attributes
                flows_by_up: dict[str, list[FieldMapping]] = {}
                for attr in raw_attrs:
                    source_type = attr.get("SourceType")
                    if source_type not in (1, 2):
                        continue
                    source_entity = str(attr.get("SourceEntity") or attr.get("RollupEntity") or "").strip().lower()
                    if not source_entity or source_entity == logical:
                        continue
                    col = odata_column_name(attr)
                    src_col = str(attr.get("SourceAttribute") or attr.get("RollupAttribute") or col)
                    flows_by_up.setdefault(source_entity, []).append(
                        FieldMapping(
                            downstream=col,
                            upstreams=[src_col],
                            transform=str(attr.get("FormulaDefinition") or "") or None,
                            type=FieldTransform.AGGREGATED if source_type == 2 else FieldTransform.TRANSFORMED,
                        )
                    )
                for up_entity, mappings in flows_by_up.items():
                    self.add_edge(
                        flow(
                            upstream=self._ref_for_entity(up_entity, scanned_entities),
                            downstream=Ref.asset(asset_hash),
                            type=FlowType.TRANSFORM,
                            fields=mappings,
                            method=Method.SYSTEM_CATALOG,
                        )
                    )

        # Pass 2: Dataverse Saved Views + FetchXML Table → View Column-Level Lineage
        if include_views and not self._aborted:
            for view in self._list_saved_views():
                if self._aborted:
                    return
                view_id = str(view.get("savedqueryid") or "").strip()
                if not view_id:
                    continue
                view_name = str(view.get("name") or view_id)
                fetchxml = str(view.get("fetchxml") or "")
                parsed = parse_fetchxml(fetchxml)
                parent_entity = (
                    str(view.get("returnedtypecode") or "").strip().lower()
                    or parsed.primary_entity
                    or ""
                )
                if not parent_entity:
                    continue
                # Only emit views whose primary entity is in scope (if entity_set known)
                entity_set = entity_set_by_logical.get(parent_entity)
                if not entity_set:
                    continue

                # Build view columns from FetchXML <attribute>s (or fall back to parent entity columns)
                parent_types = entity_col_types.get(parent_entity, {})
                view_cols: list[dict[str, str]] = []
                seen_vcols: set[str] = set()
                for ename, pairs in parsed.entity_columns.items():
                    etypes = entity_col_types.get(ename, {})
                    for vcol, scol in pairs:
                        # Map lookup attribute name to OData _<name>_value if that's what the entity exposes
                        actual_col = vcol
                        if vcol not in etypes and f"_{vcol}_value" in etypes:
                            actual_col = f"_{vcol}_value"
                        if actual_col in seen_vcols:
                            continue
                        seen_vcols.add(actual_col)
                        view_cols.append(
                            {
                                "name": actual_col,
                                "type": etypes.get(actual_col) or etypes.get(scol.lower()) or "VARCHAR",
                            }
                        )
                if not view_cols:
                    view_cols = [{"name": k, "type": v} for k, v in parent_types.items()]

                view_hash = self.generate_hash_id(f"view:{view_id}")
                meta = {
                    "view_id": view_id,
                    "view_name": view_name,
                    "parent_object": parent_entity,
                    "entity_set_name": entity_set,
                    "columns": view_cols,
                }
                if view.get("querytype") is not None:
                    meta["query_type"] = int(view["querytype"])
                if view.get("isdefault") is not None:
                    meta["is_default"] = bool(view["isdefault"])
                if fetchxml:
                    meta["fetchxml"] = fetchxml

                self._handles[view_hash] = CrmAssetHandle(
                    kind="view",
                    identifier=view_id,
                    display_name=view_name,
                    columns=tuple(c["name"] for c in view_cols),
                    parent_identifier=entity_set,
                )

                # Emit Entity (+ linked entities) → View FLOW lineage with direct & indirect columns
                upstreams = set(parsed.entity_columns.keys()) | set(parsed.filter_columns.keys())
                if not upstreams:
                    upstreams = {parent_entity}
                for up_entity in sorted(upstreams):
                    mappings: list[FieldMapping] = [
                        FieldMapping(
                            downstream=vcol,
                            upstreams=[scol],
                            type=FieldTransform.IDENTITY,
                        )
                        for vcol, scol in parsed.entity_columns.get(up_entity, [])
                    ]
                    for cond_col in dict.fromkeys(parsed.filter_columns.get(up_entity, [])):
                        mappings.append(
                            FieldMapping(
                                downstream=None,
                                upstreams=[cond_col],
                                type=FieldTransform.INDIRECT,
                            )
                        )
                    self.add_edge(
                        flow(
                            upstream=self._ref_for_entity(up_entity, scanned_entities),
                            downstream=Ref.asset(view_hash),
                            type=FlowType.VIEW,
                            fields=mappings,
                            method=Method.SYSTEM_CATALOG,
                            evidence={"savedqueryid": view_id, "fetchxml": fetchxml} if fetchxml else {"savedqueryid": view_id},
                        )
                    )

                batch.append(
                    SingleAssetScanResults(
                        hash=view_hash,
                        checksum=self.calculate_checksum(meta),
                        name=view_name,
                        urn=self._view_urn(view_id),
                        external_url=f"{self._environment_url()}/main.aspx?etn={parent_entity}&pagetype=entitylist&viewid=%7B{view_id}%7D",
                        links=[],
                        asset_type=OutputAssetType.TABLE,
                        source_id=self.source_id,
                        created_at=now,
                        updated_at=now,
                        runner_id=self.runner_id,
                        **self.metadata_fields("view", meta),
                    )
                )
                if len(batch) >= self.BATCH_SIZE:
                    yield batch
                    batch = []

        if batch:
            yield batch

    # ── Record fetching ──────────────────────────────────────────────────

    @staticmethod
    def _clean_odata_row(rec: dict[str, Any]) -> dict[str, Any]:
        return {k: v for k, v in rec.items() if not k.startswith("@odata.")}

    def _fetch_records_page(
        self,
        handle: CrmAssetHandle,
        *,
        limit: int,
        offset: int = 0,
        order_by: str | None = None,
    ) -> list[dict[str, Any]]:
        if handle.kind == "view":
            entity_set = handle.parent_identifier or ""
            data = self._request_json(
                "GET",
                f"{self._api_base()}/{entity_set}",
                params={"savedQuery": handle.identifier},
                headers={"Prefer": f"odata.maxpagesize={limit}"},
            )
            raw = data.get("value") if isinstance(data, dict) else []
            rows = [self._clean_odata_row(r) for r in (raw or []) if isinstance(r, dict)]
            return rows[offset : offset + limit]

        params: dict[str, Any] = {"$top": int(limit + offset)}
        if handle.columns:
            params["$select"] = ",".join(handle.columns)
        if order_by and order_by in handle.columns:
            params["$orderby"] = f"{order_by} desc"
        data = self._request_json(
            "GET",
            f"{self._api_base()}/{handle.identifier}",
            params=params,
        )
        raw = data.get("value") if isinstance(data, dict) else []
        rows = [self._clean_odata_row(r) for r in (raw or []) if isinstance(r, dict)]
        return rows[offset : offset + limit] if offset > 0 else rows[:limit]

    def _iter_all_records(
        self,
        handle: CrmAssetHandle,
        *,
        page_size: int,
    ) -> Iterator[list[dict[str, Any]]]:
        headers = {"Prefer": f"odata.maxpagesize={page_size}"}
        if handle.kind == "view":
            url: str | None = f"{self._api_base()}/{handle.parent_identifier}"
            params: dict[str, Any] | None = {"savedQuery": handle.identifier}
        else:
            url = f"{self._api_base()}/{handle.identifier}"
            params = {"$select": ",".join(handle.columns)} if handle.columns else None

        while url:
            data = self._request_json("GET", url, params=params, headers=headers)
            params = None  # @odata.nextLink carries all query parameters
            raw = data.get("value") if isinstance(data, dict) else []
            rows = [self._clean_odata_row(r) for r in (raw or []) if isinstance(r, dict)]
            if rows:
                yield rows
            next_link = data.get("@odata.nextLink") if isinstance(data, dict) else None
            url = str(next_link) if next_link else None

    # ── Test connection ──────────────────────────────────────────────────

    def test_connection(self) -> dict[str, Any]:
        result: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "source_type": self.recipe.get("type"),
        }
        try:
            who = self._request_json("GET", f"{self._api_base()}/WhoAmI")
            org_id = who.get("OrganizationId", "unknown") if isinstance(who, dict) else "unknown"
            result["status"] = "SUCCESS"
            result["message"] = f"Successfully connected to Dynamics 365 / Dataverse (OrganizationId={org_id})."
        except Exception as exc:
            result["status"] = "FAILURE"
            result["message"] = f"Failed to connect to Dynamics 365: {exc}"
        return result
