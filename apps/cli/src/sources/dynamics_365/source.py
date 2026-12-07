"""Microsoft Dynamics 365 / Dataverse CRM source — entities, saved views, FetchXML lineage.

Uses the Dataverse OData v4 Web API via ``requests`` (no extra Python driver):

* Auth: Entra ID app registration (client credentials scoped to
  ``<environment_url>/.default``), added as an application user.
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
from collections.abc import AsyncGenerator, Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit

import requests

from ...graph.edges import (
    FieldMapping,
    FieldTransform,
    FlowType,
    Method,
    Ref,
    flow,
)
from ...models.generated_input import Dynamics365Input
from ...models.generated_single_asset_scan_results import AssetType as OutputAssetType
from ...models.generated_single_asset_scan_results import SingleAssetScanResults
from ...utils.urn import Urn
from ..crm_base import BaseCrmSource, CrmAssetHandle, normalize_host, select_scoped_items
from .auth import ClientCredentialsAuth
from .errors import ROLE_HINT, describe_error, is_forbidden, said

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
    # Activities and notes: free text about people.
    "task",
    "email",
    "phonecall",
    "appointment",
    "annotation",
)

API_VERSION = "v9.2"
#: The most rows Dataverse returns in one page; it supports no ``$skip``.
MAX_PAGE_SIZE = 5000
#: Request addresses are limited to 32 KB. A longer column list is left out,
#: which makes Dataverse answer with every column.
MAX_SELECT_LENGTH = 24000
#: How many tables the connection test tries before it answers.
_PROBED_TABLES = 25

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
# Not properties a query can select: party lists are read by expanding the
# activity parties, calendar rules are a relationship.
_SKIP_ATTRIBUTE_TYPES = frozenset(
    {"virtual", "entityname", "managedproperty", "partylist", "calendarrules"}
)
#: Base64 file contents of a note's attachment.
_SKIP_COLUMNS = frozenset({"documentbody"})


def dataverse_attr_to_sql_type(attr_type: str | None) -> str:
    return _DATAVERSE_TYPE_MAP.get(str(attr_type or "").lower(), "VARCHAR")


def is_selectable(attr: dict[str, Any]) -> bool:
    """Whether the attribute is a property ``$select`` accepts.

    One that is not fails the whole query, so the table would not be read.
    """
    if attr.get("IsValidForRead") is False or attr.get("IsValidODataAttribute") is False:
        return False
    # Derived from another attribute, such as the display name of a lookup.
    if attr.get("AttributeOf"):
        return False
    if str(attr.get("LogicalName") or "").lower() in _SKIP_COLUMNS:
        return False
    type_name = attr.get("AttributeTypeName")
    if isinstance(type_name, dict) and type_name.get("Value") == "MultiSelectPicklistType":
        # Reported as "Virtual", but selectable: answers like "2,3,8".
        return True
    return str(attr.get("AttributeType") or "").lower() not in _SKIP_ATTRIBUTE_TYPES


def environment_origin(url: str) -> str:
    """``https://<host>`` of whatever was pasted from the browser or Power Apps.

    The app's pages (``/main.aspx?...``) and the Web API endpoint
    (``https://org.api.crm.dynamics.com/api/data/v9.2/``) name the same
    environment.
    """
    parts = urlsplit(url.strip())
    host = (parts.hostname or "").lower().replace(".api.crm", ".crm")
    port = f":{parts.port}" if parts.port and parts.port != 443 else ""
    return f"{parts.scheme}://{host}{port}" if host else url.rstrip("/")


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
    # Dataverse's service protection limits name waits of this order.
    MAX_RETRY_AFTER_SECONDS = 120.0

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        self.config = Dynamics365Input.model_validate(recipe)
        #: Tables the application user may not read.
        self._refused: list[str] = []

    # ── Endpoint & auth helpers ──────────────────────────────────────────

    def _environment_url(self) -> str:
        return environment_origin(str(self.config.required.environment_url))

    def _urn_authority(self) -> str:
        return normalize_host(self._environment_url())

    def api_base(self) -> str:
        return f"{self._environment_url()}/api/data/{API_VERSION}"

    def _configure_session(
        self,
        session: requests.Session,
        *,
        timeout: float,
        on_request: Callable[[], None] | None = None,
    ) -> None:
        masked = self.config.masked
        auth = ClientCredentialsAuth(
            session,
            environment_url=self._environment_url(),
            tenant_id=masked.tenant_id.strip(),
            client_id=masked.client_id.strip(),
            client_secret=masked.client_secret.strip(),
            timeout=self.request_timeout(),
        )
        auth.fetch_token(timeout=timeout)
        if on_request is not None:
            on_request()
        session.auth = auth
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
            f"{self.api_base()}/EntityDefinitions",
            params={
                "$select": "LogicalName,EntitySetName,SchemaName,DisplayName,IsCustomEntity,PrimaryIdAttribute,ObjectTypeCode"
            },
        )
        raw = data.get("value") if isinstance(data, dict) else []
        if not isinstance(raw, list):
            return []

        scope = self._scope_cfg()
        include_custom = (
            True
            if scope is None or getattr(scope, "include_custom_entities", None) is None
            else bool(scope.include_custom_entities)
        )
        default_std = set(DEFAULT_STANDARD_ENTITIES)
        valid = [
            e for e in raw if isinstance(e, dict) and str(e.get("EntitySetName") or "").strip()
        ]
        return select_scoped_items(
            valid,
            name_of=lambda e: str(e.get("LogicalName") or ""),
            include=getattr(scope, "include_entities", None) if scope else None,
            exclude=getattr(scope, "exclude_entities", None) if scope else None,
            limit=getattr(scope, "entity_limit", None) if scope else None,
            default_keep=lambda e, low: (
                low in default_std or (include_custom and bool(e.get("IsCustomEntity", False)))
            ),
        )

    def _get_attributes(self, logical_name: str) -> list[dict[str, Any]]:
        data = self._request_json(
            "GET",
            f"{self.api_base()}/EntityDefinitions(LogicalName='{logical_name}')/Attributes",
        )
        raw = data.get("value") if isinstance(data, dict) else []
        return [a for a in (raw or []) if isinstance(a, dict)]

    def _get_many_to_one_relationships(self, logical_name: str) -> list[dict[str, Any]]:
        try:
            data = self._request_json(
                "GET",
                f"{self.api_base()}/EntityDefinitions(LogicalName='{logical_name}')/ManyToOneRelationships",
            )
            raw = data.get("value") if isinstance(data, dict) else []
            return [r for r in (raw or []) if isinstance(r, dict)]
        except Exception as exc:
            logger.debug("Could not fetch ManyToOneRelationships for %s: %s", logical_name, exc)
            return []

    def _read_failed(self, what: str, exc: Exception) -> None:
        """Say why; a listing that broke says nothing about what is gone."""
        logger.warning(
            "Failed to read Dataverse %s: %s",
            what,
            describe_error(exc, environment_url=self._environment_url()),
        )
        if not is_forbidden(exc):
            self.note_listing_error()
            self.declare_partial_coverage(f"Dataverse {what} could not be read")

    def _check_readable(self, entity_set_name: str, primary_key: str) -> None:
        self._request(
            "GET",
            f"{self.api_base()}/{entity_set_name}",
            params={"$select": primary_key},
            headers={"Prefer": "odata.maxpagesize=1"},
        )

    def _estimate_entity_count(self, entity_set_name: str) -> int | None:
        try:
            resp = self._request("GET", f"{self.api_base()}/{entity_set_name}/$count")
            text = resp.text.strip().lstrip("\ufeff")
            return int(text)
        except Exception:
            return None

    def _list_saved_views(self) -> list[dict[str, Any]]:
        views: list[dict[str, Any]] = []
        try:
            for page in self._pages(
                f"{self.api_base()}/savedqueries",
                {
                    "$filter": "querytype eq 0",
                    "$select": "savedqueryid,name,returnedtypecode,fetchxml,isdefault,querytype",
                },
                MAX_PAGE_SIZE,
            ):
                views.extend(page)
        except Exception as exc:
            self._read_failed("saved views", exc)
        return views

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
        include_views = (
            True
            if scope is None or getattr(scope, "include_views", None) is None
            else bool(scope.include_views)
        )
        include_rels = (
            True
            if scope is None or getattr(scope, "include_relationships", None) is None
            else bool(scope.include_relationships)
        )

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
                self._check_readable(entity_set, pk)
                raw_attrs = self._get_attributes(logical)
            except Exception as exc:
                if is_forbidden(exc):
                    self._refused.append(logical)
                else:
                    self._read_failed(f"table {logical}", exc)
                continue

            columns: list[dict[str, str]] = []
            col_type_map: dict[str, str] = {}
            lookup_fields: list[str] = []
            seen: set[str] = set()
            order_col: str | None = None

            for attr in raw_attrs:
                attr_type = str(attr.get("AttributeType") or "").lower()
                if not is_selectable(attr):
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
            # Dataverse counts no further than 5,000 for a request like this.
            if row_count is not None and row_count < MAX_PAGE_SIZE:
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
                lookups: list[tuple[str, dict[str, str] | None]] = []
                for rel in self._get_many_to_one_relationships(logical):
                    target = str(rel.get("ReferencedEntity") or "").strip().lower()
                    referencing = str(rel.get("ReferencingAttribute") or "").strip()
                    referenced = str(rel.get("ReferencedAttribute") or "").strip()
                    if not referencing or not referenced:
                        lookups.append((target, None))
                        continue
                    item = {
                        # A relationship's own attribute is always a lookup.
                        "fromColumn": odata_column_name(
                            {"LogicalName": referencing, "AttributeType": "Lookup"}
                        ),
                        "toColumn": referenced,
                    }
                    if rel.get("SchemaName"):
                        item["constraintName"] = str(rel["SchemaName"])
                    lookups.append((target, item))
                self._emit_lookup_fk_edges(
                    source_asset_hash=asset_hash,
                    source_name=logical,
                    lookups=lookups,
                    target_ref=lambda target: self._ref_for_entity(target, scanned_entities),
                )

                # Calculated (SourceType=1) / Rollup (SourceType=2) attributes
                flows_by_up: dict[str, list[FieldMapping]] = {}
                for attr in raw_attrs:
                    source_type = attr.get("SourceType")
                    if source_type not in (1, 2):
                        continue
                    source_entity = (
                        str(attr.get("SourceEntity") or attr.get("RollupEntity") or "")
                        .strip()
                        .lower()
                    )
                    if not source_entity or source_entity == logical:
                        continue
                    col = odata_column_name(attr)
                    src_col = str(attr.get("SourceAttribute") or attr.get("RollupAttribute") or col)
                    flows_by_up.setdefault(source_entity, []).append(
                        FieldMapping(
                            downstream=col,
                            upstreams=[src_col],
                            transform=str(attr.get("FormulaDefinition") or "") or None,
                            type=FieldTransform.AGGREGATED
                            if source_type == 2
                            else FieldTransform.TRANSFORMED,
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
                                "type": etypes.get(actual_col)
                                or etypes.get(scol.lower())
                                or "VARCHAR",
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
                    view_mappings: list[FieldMapping] = [
                        FieldMapping(
                            downstream=vcol,
                            upstreams=[scol],
                            type=FieldTransform.IDENTITY,
                        )
                        for vcol, scol in parsed.entity_columns.get(up_entity, [])
                    ]
                    for cond_col in dict.fromkeys(parsed.filter_columns.get(up_entity, [])):
                        view_mappings.append(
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
                            fields=view_mappings,
                            method=Method.SYSTEM_CATALOG,
                            evidence={"savedqueryid": view_id, "fetchxml": fetchxml}
                            if fetchxml
                            else {"savedqueryid": view_id},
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

        if self._refused:
            logger.warning(
                "The application user may not read these tables, so they were not scanned: %s. %s",
                ", ".join(self._refused),
                ROLE_HINT,
            )

    # ── Record fetching ──────────────────────────────────────────────────

    @staticmethod
    def clean_record(rec: dict[str, Any]) -> dict[str, Any]:
        return {
            # "." in a linked table's column of a saved view may arrive encoded.
            key.replace("_x002e_", ".").replace("_x002E_", "."): value
            for key, value in rec.items()
            if "@" not in key
        }

    def _pages(
        self,
        url: str,
        params: dict[str, Any] | None,
        page_size: int,
    ) -> Iterator[list[dict[str, Any]]]:
        """Rows of a query, page by page through ``@odata.nextLink``."""
        headers = {"Prefer": f"odata.maxpagesize={min(max(page_size, 1), MAX_PAGE_SIZE)}"}
        next_url: str | None = url
        while next_url:
            try:
                data = self._request_json("GET", next_url, params=params, headers=headers)
            except requests.exceptions.HTTPError as exc:
                if exc.response is None:
                    raise
                # Without this the log shows the whole column list as an address.
                raise requests.exceptions.HTTPError(
                    f"Dataverse refused to read {url.rsplit('/', 1)[-1]} ({said(exc.response)}).",
                    response=exc.response,
                ) from None
            params = None  # @odata.nextLink carries all query parameters
            raw = data.get("value") if isinstance(data, dict) else []
            yield [self.clean_record(r) for r in (raw or []) if isinstance(r, dict)]
            next_link = data.get("@odata.nextLink") if isinstance(data, dict) else None
            next_url = str(next_link) if next_link else None

    def _query(
        self, handle: CrmAssetHandle, order_by: str | None = None
    ) -> tuple[str, dict[str, Any]]:
        if handle.kind == "view":
            return (
                f"{self.api_base()}/{handle.parent_identifier}",
                {"savedQuery": handle.identifier},
            )
        params: dict[str, Any] = {}
        select = ",".join(handle.columns)
        if select and len(select) <= MAX_SELECT_LENGTH:
            params["$select"] = select
        if order_by and order_by in handle.columns:
            params["$orderby"] = f"{order_by} desc"
        return f"{self.api_base()}/{handle.identifier}", params

    def _fetch_records_page(
        self,
        handle: CrmAssetHandle,
        *,
        limit: int,
        offset: int = 0,
        order_by: str | None = None,
    ) -> list[dict[str, Any]]:
        url, params = self._query(handle, order_by)
        wanted = offset + limit
        rows: list[dict[str, Any]] = []
        seen = 0
        # No $skip: read past the rows before ``offset`` page by page.
        for page in self._pages(url, params, wanted):
            rows.extend(page[max(offset - seen, 0) : max(wanted - seen, 0)])
            seen += len(page)
            if seen >= wanted:
                break
        return rows

    def _iter_all_records(
        self,
        handle: CrmAssetHandle,
        *,
        page_size: int,
    ) -> Iterator[list[dict[str, Any]]]:
        url, params = self._query(handle)
        for rows in self._pages(url, params, page_size):
            if rows:
                yield rows

    # ── Test connection ──────────────────────────────────────────────────

    def _probe_access(self) -> tuple[list[str], list[str], int]:
        """Tables the application user can and cannot read, and how many were not tried."""
        entities = self._list_entities()
        standard = {name: i for i, name in enumerate(DEFAULT_STANDARD_ENTITIES)}
        entities.sort(key=lambda e: standard.get(str(e.get("LogicalName")), len(standard)))
        readable: list[str] = []
        refused: list[str] = []
        for entry in entities[:_PROBED_TABLES]:
            logical = str(entry.get("LogicalName") or "")
            primary_key = str(entry.get("PrimaryIdAttribute") or f"{logical}id")
            try:
                self._check_readable(str(entry.get("EntitySetName") or ""), primary_key)
            except requests.exceptions.HTTPError as exc:
                if not is_forbidden(exc):
                    raise
                refused.append(logical)
                continue
            readable.append(logical)
        return readable, refused, max(len(entities) - _PROBED_TABLES, 0)

    def test_connection(self) -> dict[str, Any]:
        result: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "source_type": self.recipe.get("type"),
        }
        try:
            who = self._request_json("GET", f"{self.api_base()}/WhoAmI")
            org_id = who.get("OrganizationId", "unknown") if isinstance(who, dict) else "unknown"
            # Signing in needs no security role; reading rows does.
            readable, refused, untried = self._probe_access()
        except Exception as exc:
            result["status"] = "FAILURE"
            reason = describe_error(exc, environment_url=self._environment_url())
            result["message"] = f"Failed to connect to Dynamics 365. {reason}"
            return result

        if not readable:
            result["status"] = "FAILURE"
            result["message"] = " ".join(
                (
                    f"Signed in to Dataverse (OrganizationId={org_id}), but no table can be read.",
                    f"Refused: {', '.join(refused)}. {ROLE_HINT}"
                    if refused
                    else "No table matched include_entities.",
                )
            )
            return result

        message = (
            f"Successfully connected to Dynamics 365 / Dataverse (OrganizationId={org_id}). "
            f"Readable: {', '.join(readable)}."
        )
        if untried:
            message += f" {untried} more tables are checked during the scan."
        if refused:
            message += f" No access, so not scanned: {', '.join(refused)}."
        result["status"] = "SUCCESS"
        result["message"] = message
        return result
