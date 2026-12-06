"""Salesforce CRM source — SObjects, Analytics reports, dashboards, and lineage.

Uses Salesforce REST APIs via ``requests`` (no extra Python driver required):

* Auth: OAuth 2.0 Client Credentials (Consumer Key and Consumer Secret of an
  External Client App or Connected App).
* Assets:
  - Standard and custom SObjects (``asset_kind="object"``, SQL-queryable via SOQL)
  - Analytics Reports (``asset_kind="report"``, SQL-queryable via Analytics API)
  - Analytics Dashboards (``asset_kind="dashboard"``)
* Lineage & Relationships:
  - Lookup / Master-Detail fields → ``REFERENCE`` (``FOREIGN_KEY``) edges
  - Cross-object formula & roll-up summary fields → ``FLOW`` (``TRANSFORM``)
    edges with column-level :class:`~src.graph.edges.FieldMapping`
  - SObject → Report → ``FLOW`` (``VIEW``) edges with column-level direct &
    filter indirect mappings
  - Report → Dashboard → ``FLOW`` (``VIEW``) edges
  - Out-of-scope upstream/target SObjects and Reports are preserved as
    ``salesforce://`` URNs so lineage stitches when they are scanned later.
"""

from __future__ import annotations

import logging
import re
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
    flow,
)
from ...models.generated_input import SalesforceInput
from ...models.generated_single_asset_scan_results import AssetType as OutputAssetType
from ...models.generated_single_asset_scan_results import SingleAssetScanResults
from ...utils.urn import Urn
from ..crm_base import BaseCrmSource, CrmAssetHandle, normalize_host, select_scoped_items
from .errors import SalesforceAuthError, describe_error, login_error

logger = logging.getLogger(__name__)

DEFAULT_STANDARD_SOBJECTS: tuple[str, ...] = (
    "Account",
    "Contact",
    "Lead",
    "Opportunity",
    "Case",
    "Campaign",
    "Task",
    "Event",
    "User",
    "Contract",
    "Order",
    "Product2",
    "Quote",
)

# Salesforce field types → DuckDB SQL types
_SF_TYPE_MAP: dict[str, str] = {
    "int": "BIGINT",
    "long": "BIGINT",
    "double": "DOUBLE",
    "currency": "DOUBLE",
    "percent": "DOUBLE",
    "boolean": "BOOLEAN",
    "date": "DATE",
    "datetime": "TIMESTAMP WITH TIME ZONE",
    "address": "JSON",
    "location": "JSON",
}

# Reports and dashboards read per scan: each costs API calls, and Salesforce
# runs at most 500 reports an hour per org. The Analytics lists stop here too.
_MAX_ANALYTICS_ITEMS = 200

# Field types that cannot be selected directly in plain SOQL
_NON_SOQL_TYPES = frozenset({"base64", "complexvalue", "encryptedstring"})

# Matches cross-object formula references like `Account.Industry` or `Parent__r.Total__c`
_FORMULA_REL_RE = re.compile(r"\b([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z][A-Za-z0-9_]*)\b")

# Common Salesforce standard report type names → primary SObject
_REPORT_TYPE_HINTS: dict[str, str] = {
    "accountlist": "Account",
    "account": "Account",
    "contactlist": "Contact",
    "contact": "Contact",
    "leadlist": "Lead",
    "lead": "Lead",
    "opportunity": "Opportunity",
    "opportunityproduct": "Opportunity",
    "caselist": "Case",
    "case": "Case",
    "campaignlist": "Campaign",
    "campaign": "Campaign",
}


def sf_field_to_sql_type(sf_type: str | None) -> str:
    return _SF_TYPE_MAP.get(str(sf_type or "").lower(), "VARCHAR")


def parse_report_rows(report_run: dict[str, Any]) -> tuple[list[str], list[dict[str, Any]]]:
    """Flatten Salesforce Analytics report run JSON into column names + row dicts."""
    meta = report_run.get("reportMetadata") or {}
    detail_cols = [str(c) for c in (meta.get("detailColumns") or []) if c]
    fact_map = report_run.get("factMap") or {}
    rows: list[dict[str, Any]] = []
    if not isinstance(fact_map, dict):
        return detail_cols, rows
    for entry in fact_map.values():
        if not isinstance(entry, dict):
            continue
        raw_rows = entry.get("rows")
        if not isinstance(raw_rows, list):
            continue
        for raw_row in raw_rows:
            cells = raw_row.get("dataCells") if isinstance(raw_row, dict) else None
            if not isinstance(cells, list):
                continue
            row: dict[str, Any] = {}
            for col_name, cell in zip(detail_cols, cells, strict=False):
                if isinstance(cell, dict):
                    val = cell.get("value")
                    row[col_name] = val if val is not None else cell.get("label")
                else:
                    row[col_name] = cell
            rows.append(row)
    return detail_cols, rows


class SalesforceSource(BaseCrmSource):
    source_type = "salesforce"

    def __init__(
        self,
        recipe: dict[str, Any],
        source_id: str | None = None,
        runner_id: str | None = None,
    ) -> None:
        super().__init__(recipe, source_id, runner_id)
        self.config = SalesforceInput.model_validate(recipe)
        self._resolved_token: str | None = None
        self._resolved_instance_url: str | None = None

    # ── Endpoint & auth helpers ──────────────────────────────────────────

    def instance_url(self) -> str:
        if self._resolved_instance_url:
            return self._resolved_instance_url.rstrip("/")
        return str(self.config.required.instance_url).rstrip("/")

    def _urn_authority(self) -> str:
        return normalize_host(self.instance_url())

    def _api_version(self) -> str:
        conn = self._connection_cfg()
        ver = getattr(conn, "api_version", None) if conn else None
        ver_str = str(ver or "v66.0").strip()
        if not ver_str.startswith("v"):
            ver_str = f"v{ver_str}"
        return ver_str

    def api_base(self) -> str:
        return f"{self.instance_url()}/services/data/{self._api_version()}"

    def _obtain_access_token(
        self,
        session: requests.Session,
        *,
        timeout: float,
        on_request: Callable[[], None] | None = None,
    ) -> str:
        if self._resolved_token:
            return self._resolved_token
        configured_instance = str(self.config.required.instance_url).rstrip("/")
        conn = self._connection_cfg()
        configured_token_url = getattr(conn, "token_url", None) if conn else None
        token_url = str(configured_token_url or f"{configured_instance}/services/oauth2/token")

        resp = session.post(
            token_url,
            data={
                "grant_type": "client_credentials",
                "client_id": self.config.masked.client_id,
                "client_secret": self.config.masked.client_secret,
            },
            timeout=timeout,
        )
        if on_request is not None:
            on_request()
        try:
            resp.raise_for_status()
            payload = resp.json()
        except (requests.exceptions.HTTPError, ValueError):
            raise SalesforceAuthError(
                login_error(resp, token_url=token_url, instance_url=configured_instance),
                response=resp,
            ) from None
        token = payload.get("access_token")
        if not token:
            raise SalesforceAuthError(
                f"{token_url} answered without an access token. Check that the instance URL "
                "is the org's My Domain URL.",
                response=resp,
            )
        self._resolved_token = str(token)
        if payload.get("instance_url"):
            self._resolved_instance_url = str(payload["instance_url"]).rstrip("/")
        return self._resolved_token

    def _configure_session(
        self,
        session: requests.Session,
        *,
        timeout: float,
        on_request: Callable[[], None] | None = None,
    ) -> None:
        token = self._obtain_access_token(session, timeout=timeout, on_request=on_request)
        session.headers["Authorization"] = f"Bearer {token}"
        session.headers["Accept"] = "application/json"

    def _sobject_urn(self, api_name: str) -> str:
        return str(Urn.salesforce(self._urn_authority(), "object", api_name))

    def _report_urn(self, report_id: str) -> str:
        return str(Urn.salesforce(self._urn_authority(), "report", report_id))

    def _dashboard_urn(self, dashboard_id: str) -> str:
        return str(Urn.salesforce(self._urn_authority(), "dashboard", dashboard_id))

    # ── Discovery ────────────────────────────────────────────────────────

    def _list_sobjects(self) -> list[dict[str, Any]]:
        data = self._request_json("GET", f"{self.api_base()}/sobjects/")
        raw = data.get("sobjects") if isinstance(data, dict) else []
        if not isinstance(raw, list):
            return []

        scope = self._scope_cfg()
        include_custom = (
            True
            if scope is None or getattr(scope, "include_custom_objects", None) is None
            else bool(scope.include_custom_objects)
        )
        default_std = {s.lower() for s in DEFAULT_STANDARD_SOBJECTS}
        queryable = [e for e in raw if isinstance(e, dict) and e.get("queryable", True)]
        return select_scoped_items(
            queryable,
            name_of=lambda e: str(e.get("name") or ""),
            include=getattr(scope, "include_objects", None) if scope else None,
            exclude=getattr(scope, "exclude_objects", None) if scope else None,
            limit=getattr(scope, "object_limit", None) if scope else None,
            default_keep=lambda e, low: (
                low in default_std
                or (include_custom and bool(e.get("custom", low.endswith("__c"))))
            ),
        )

    def _describe_sobject(self, api_name: str) -> dict[str, Any]:
        return self._request_json("GET", f"{self.api_base()}/sobjects/{api_name}/describe")

    def _estimate_sobject_count(self, api_name: str) -> int | None:
        try:
            data = self._request_json(
                "GET",
                f"{self.api_base()}/query",
                params={"q": f"SELECT COUNT() FROM {api_name}"},
            )
            total = data.get("totalSize") if isinstance(data, dict) else None
            return int(total) if total is not None else None
        except Exception as exc:
            logger.debug("Could not count Salesforce SObject %s: %s", api_name, exc)
            return None

    def _list_readable(self, soql: str, name_field: str) -> list[dict[str, Any]] | None:
        """Every record of a listing query the user may read; None if refused.

        The Analytics lists hold only what their user opened lately, which is
        nothing for a dedicated integration user. SOQL lists what it may read.
        """
        try:
            data = self._request_json("GET", f"{self.api_base()}/query", params={"q": soql})
        except Exception as exc:
            logger.warning("Could not list with SOQL, using the recently viewed list: %s", exc)
            return None
        records = data.get("records") if isinstance(data, dict) else None
        if not isinstance(records, list):
            return None
        rows = [self.clean_record(r) for r in records if isinstance(r, dict)]
        if len(rows) >= _MAX_ANALYTICS_ITEMS:
            logger.warning("Only the first %d of these are read: %s", _MAX_ANALYTICS_ITEMS, soql)
        return [
            {**row, "name": row.get(name_field), "folderName": row.get("FolderName")}
            for row in rows
        ]

    def _list_reports(self) -> list[dict[str, Any]]:
        listed = self._list_readable(
            "SELECT Id, Name, FolderName FROM Report "
            f"ORDER BY LastRunDate DESC NULLS LAST LIMIT {_MAX_ANALYTICS_ITEMS}",
            "Name",
        )
        if listed is not None:
            return listed
        try:
            data = self._request_json("GET", f"{self.api_base()}/analytics/reports")
            if isinstance(data, list):
                return [r for r in data if isinstance(r, dict)]
            if isinstance(data, dict) and isinstance(data.get("records"), list):
                return [r for r in data["records"] if isinstance(r, dict)]
        except Exception as exc:
            logger.debug("Could not list Salesforce Analytics reports: %s", exc)
        return []

    def _describe_report(self, report_id: str) -> dict[str, Any]:
        return self._request_json(
            "GET", f"{self.api_base()}/analytics/reports/{report_id}/describe"
        )

    def _list_dashboards(self) -> list[dict[str, Any]]:
        listed = self._list_readable(
            "SELECT Id, Title, FolderName FROM Dashboard "
            f"ORDER BY LastModifiedDate DESC LIMIT {_MAX_ANALYTICS_ITEMS}",
            "Title",
        )
        if listed is not None:
            return listed
        try:
            data = self._request_json("GET", f"{self.api_base()}/analytics/dashboards")
            if isinstance(data, list):
                return [d for d in data if isinstance(d, dict)]
            if isinstance(data, dict) and isinstance(data.get("dashboards"), list):
                return [d for d in data["dashboards"] if isinstance(d, dict)]
        except Exception as exc:
            logger.debug("Could not list Salesforce Analytics dashboards: %s", exc)
        return []

    def _describe_dashboard(self, dashboard_id: str) -> dict[str, Any]:
        return self._request_json(
            "GET", f"{self.api_base()}/analytics/dashboards/{dashboard_id}/describe"
        )

    # ── Extraction & Lineage ─────────────────────────────────────────────

    def _ref_for_sobject(self, api_name: str, scanned_objects: dict[str, str]) -> Ref:
        asset_hash = scanned_objects.get(api_name.lower())
        if asset_hash:
            return Ref.asset(asset_hash)
        return Ref.urn(self._sobject_urn(api_name))

    def _ref_for_report(self, report_id: str, scanned_reports: dict[str, str]) -> Ref:
        asset_hash = scanned_reports.get(report_id)
        if asset_hash:
            return Ref.asset(asset_hash)
        return Ref.urn(self._report_urn(report_id))

    def _emit_sobject_edges(
        self,
        api_name: str,
        asset_hash: str,
        describe: dict[str, Any],
        scanned_objects: dict[str, str],
    ) -> None:
        fields = describe.get("fields") or []
        rel_name_to_targets: dict[str, list[str]] = {}
        child_rels = describe.get("childRelationships") or []
        child_rel_to_object: dict[str, str] = {}
        for cr in child_rels:
            if isinstance(cr, dict) and cr.get("relationshipName") and cr.get("childSObject"):
                child_rel_to_object[str(cr["relationshipName"]).lower()] = str(cr["childSObject"])

        # First pass: collect lookup/master-detail relationships (FOREIGN_KEY)
        lookups: list[tuple[str, dict[str, str]]] = []
        for field in fields:
            if not isinstance(field, dict):
                continue
            fname = str(field.get("name") or "")
            ftype = str(field.get("type") or "").lower()
            refs_to = [str(t) for t in (field.get("referenceTo") or []) if t]
            rel_name = str(field.get("relationshipName") or "")
            if rel_name and refs_to:
                rel_name_to_targets[rel_name.lower()] = refs_to
            if ftype == "reference" and refs_to:
                for target_obj in refs_to:
                    lookups.append((target_obj, {"fromColumn": fname, "toColumn": "Id"}))
        self._emit_lookup_fk_edges(
            source_asset_hash=asset_hash,
            source_name=api_name,
            lookups=lookups,
            target_ref=lambda target_obj: self._ref_for_sobject(target_obj, scanned_objects),
        )

        # Second pass: roll-up summary fields (SYSTEM_CATALOG) & cross-object formula
        # regex matches (HEURISTIC) → FLOW lineage, tagged honestly by derivation method.
        catalog_flow_by_upstream: dict[str, list[FieldMapping]] = {}
        heuristic_flow_by_upstream: dict[str, list[FieldMapping]] = {}
        for field in fields:
            if not isinstance(field, dict) or not field.get("calculated"):
                continue
            fname = str(field.get("name") or "")
            formula = str(field.get("calculatedFormula") or "").strip()
            summarized_object = str(
                field.get("summarizedObject") or field.get("summaryObject") or ""
            ).strip()
            summarized_field = str(field.get("summarizedField") or "").strip()

            if summarized_object:
                # Roll-up summary field declared directly in Salesforce describe metadata
                up_col = summarized_field or fname
                op = str(field.get("summaryOperation") or "ROLLUP").upper()
                catalog_flow_by_upstream.setdefault(summarized_object, []).append(
                    FieldMapping(
                        downstream=fname,
                        upstreams=[up_col],
                        transform=f"{op}({summarized_object}.{up_col})",
                        steps=(op,),
                        type=FieldTransform.AGGREGATED,
                    )
                )
                continue

            if formula:
                for rel_ref, ref_col in _FORMULA_REL_RE.findall(formula):
                    rel_lower = rel_ref.lower()
                    targets = rel_name_to_targets.get(rel_lower)
                    if not targets and rel_lower in child_rel_to_object:
                        targets = [child_rel_to_object[rel_lower]]
                    if not targets:
                        continue
                    for target_obj in targets:
                        if target_obj.lower() == api_name.lower():
                            continue
                        heuristic_flow_by_upstream.setdefault(target_obj, []).append(
                            FieldMapping(
                                downstream=fname,
                                upstreams=[ref_col],
                                transform=formula,
                                type=FieldTransform.TRANSFORMED,
                            )
                        )

        for upstream_obj, mappings in catalog_flow_by_upstream.items():
            self.add_edge(
                flow(
                    upstream=self._ref_for_sobject(upstream_obj, scanned_objects),
                    downstream=Ref.asset(asset_hash),
                    type=FlowType.TRANSFORM,
                    fields=mappings,
                    method=Method.SYSTEM_CATALOG,
                )
            )

        for upstream_obj, mappings in heuristic_flow_by_upstream.items():
            self.add_edge(
                flow(
                    upstream=self._ref_for_sobject(upstream_obj, scanned_objects),
                    downstream=Ref.asset(asset_hash),
                    type=FlowType.TRANSFORM,
                    fields=mappings,
                    method=Method.HEURISTIC,
                )
            )

    def _infer_report_upstreams(
        self,
        report_meta: dict[str, Any],
        known_objects: dict[str, str],
    ) -> tuple[str | None, dict[str, list[tuple[str, str]]]]:
        """Return ``(primary_object, {sobject: [(report_col, source_field)]})``."""
        by_obj: dict[str, list[tuple[str, str]]] = {}
        detail_cols = [str(c) for c in (report_meta.get("detailColumns") or []) if c]
        rt = report_meta.get("reportType") or {}
        rt_type = str(rt.get("type") or "").strip()

        # Infer primary SObject from reportType
        primary: str | None = None
        if rt_type:
            if rt_type.lower() in _REPORT_TYPE_HINTS:
                primary = _REPORT_TYPE_HINTS[rt_type.lower()]
            elif rt_type.lower() in known_objects:
                primary = next(
                    (k for k in DEFAULT_STANDARD_SOBJECTS if k.lower() == rt_type.lower()),
                    rt_type,
                )
            else:
                # e.g. "AccountCustomEntity$Invoice__c" or "Opportunity"
                first_part = rt_type.split("$")[0].split("@")[0].strip()
                primary = _REPORT_TYPE_HINTS.get(first_part.lower(), first_part or None)

        for col in detail_cols:
            if "." in col:
                prefix, _, field_name = col.partition(".")
                obj = _REPORT_TYPE_HINTS.get(prefix.lower(), prefix)
                by_obj.setdefault(obj, []).append((col, field_name))
                if primary is None:
                    primary = obj
            elif primary:
                by_obj.setdefault(primary, []).append((col, col))

        if not by_obj and primary:
            by_obj[primary] = []
        return primary, by_obj

    async def extract_raw(self) -> AsyncGenerator[list[SingleAssetScanResults], None]:
        if self._aborted:
            return

        scope = self._scope_cfg()
        include_rels = (
            True
            if scope is None or getattr(scope, "include_relationships", None) is None
            else bool(scope.include_relationships)
        )
        include_reports = (
            True
            if scope is None or getattr(scope, "include_reports", None) is None
            else bool(scope.include_reports)
        )
        include_dashboards = (
            True
            if scope is None or getattr(scope, "include_dashboards", None) is None
            else bool(scope.include_dashboards)
        )

        now = datetime.now(UTC)
        sobject_list = self._list_sobjects()
        describes: list[tuple[dict[str, Any], dict[str, Any], str]] = []
        scanned_objects: dict[str, str] = {}
        batch: list[SingleAssetScanResults] = []

        # Pass 1: describe & emit all SObject assets
        for entry in sobject_list:
            if self._aborted:
                return
            api_name = str(entry.get("name") or "")
            try:
                desc = self._describe_sobject(api_name)
            except Exception as exc:
                logger.warning("Failed to describe Salesforce SObject %s: %s", api_name, exc)
                continue

            raw_fields = [f for f in (desc.get("fields") or []) if isinstance(f, dict)]
            columns: list[dict[str, str]] = []
            query_cols: list[str] = []
            formula_fields: list[str] = []
            lookup_fields: list[str] = []
            order_col: str | None = None

            for f in raw_fields:
                fname = str(f.get("name") or "").strip()
                if not fname:
                    continue
                ftype = str(f.get("type") or "").lower()
                sql_type = sf_field_to_sql_type(ftype)
                if ftype not in _NON_SOQL_TYPES:
                    columns.append({"name": fname, "type": sql_type})
                    query_cols.append(fname)
                if f.get("calculated"):
                    formula_fields.append(fname)
                if ftype == "reference" and f.get("referenceTo"):
                    lookup_fields.append(fname)
                if fname == "LastModifiedDate":
                    order_col = "LastModifiedDate"
                elif fname == "SystemModstamp" and order_col is None:
                    order_col = "SystemModstamp"
                elif fname == "CreatedDate" and order_col is None:
                    order_col = "CreatedDate"

            row_count = self._estimate_sobject_count(api_name)
            asset_hash = self.generate_hash_id(f"object:{api_name}")
            scanned_objects[api_name.lower()] = asset_hash
            describes.append((entry, desc, asset_hash))

            meta: dict[str, Any] = {
                "object_name": api_name,
                "label": str(desc.get("label") or entry.get("label") or api_name),
                "is_custom": bool(desc.get("custom", api_name.endswith("__c"))),
                "columns": columns,
                "column_count": len(columns),
                "primary_key": "Id",
                "queryable": bool(desc.get("queryable", True)),
                "api_version": self._api_version(),
                "instance_url": self.instance_url(),
            }
            if row_count is not None:
                meta["row_count"] = row_count
            if desc.get("keyPrefix"):
                meta["key_prefix"] = str(desc["keyPrefix"])
            if formula_fields:
                meta["formula_fields"] = formula_fields
            if lookup_fields:
                meta["lookup_fields"] = lookup_fields

            self._handles[asset_hash] = CrmAssetHandle(
                kind="object",
                identifier=api_name,
                display_name=api_name,
                columns=tuple(query_cols),
                primary_key="Id",
                default_order_column=order_col,
                row_count=row_count,
            )

            asset = SingleAssetScanResults(
                hash=asset_hash,
                checksum=self.calculate_checksum(meta),
                name=api_name,
                urn=self._sobject_urn(api_name),
                external_url=f"{self.instance_url()}/lightning/o/{api_name}/list",
                links=[],
                asset_type=OutputAssetType.TABLE,
                source_id=self.source_id,
                created_at=now,
                updated_at=now,
                runner_id=self.runner_id,
                **self.metadata_fields("object", meta),
            )
            batch.append(asset)
            if len(batch) >= self.BATCH_SIZE:
                yield batch
                batch = []

        # Emit SObject relationships & formula/rollup lineage once all SObject hashes are known
        if include_rels:
            for entry, desc, asset_hash in describes:
                self._emit_sobject_edges(
                    str(entry.get("name") or ""),
                    asset_hash,
                    desc,
                    scanned_objects,
                )

        # Pass 2: Salesforce Analytics Reports + SObject → Report FLOW lineage
        scanned_reports: dict[str, str] = {}
        if include_reports and not self._aborted:
            for rep in self._list_reports():
                if self._aborted:
                    return
                report_id = str(rep.get("id") or rep.get("Id") or "").strip()
                if not report_id:
                    continue
                try:
                    rdesc = self._describe_report(report_id)
                except Exception as exc:
                    logger.debug("Could not describe Salesforce report %s: %s", report_id, exc)
                    continue

                rmeta = rdesc.get("reportMetadata") or {}
                rext = rdesc.get("reportExtendedMetadata") or {}
                col_info = rext.get("detailColumnInfo") or {}
                report_name = str(rmeta.get("name") or rep.get("name") or report_id)
                detail_cols = [str(c) for c in (rmeta.get("detailColumns") or []) if c]
                columns = [
                    {
                        "name": col,
                        "type": sf_field_to_sql_type(
                            (col_info.get(col) or {}).get("dataType")
                            if isinstance(col_info, dict)
                            else None
                        ),
                    }
                    for col in detail_cols
                ]

                primary_obj, upstreams_by_obj = self._infer_report_upstreams(rmeta, scanned_objects)
                report_hash = self.generate_hash_id(f"report:{report_id}")
                scanned_reports[report_id] = report_hash

                meta = {
                    "report_id": report_id,
                    "report_name": report_name,
                    "columns": columns,
                }
                rt = rmeta.get("reportType") or {}
                if rt.get("type"):
                    meta["report_type"] = str(rt["type"])
                if rmeta.get("reportFormat"):
                    meta["report_format"] = str(rmeta["reportFormat"])
                if rep.get("folderName") or rmeta.get("folderId"):
                    meta["folder_name"] = str(rep.get("folderName") or rmeta.get("folderId"))
                if primary_obj:
                    meta["parent_object"] = primary_obj

                self._handles[report_hash] = CrmAssetHandle(
                    kind="report",
                    identifier=report_id,
                    display_name=report_name,
                    columns=tuple(detail_cols),
                    parent_identifier=primary_obj,
                )

                # Emit SObject → Report FLOW lineage with column-level + filter indirect mappings
                filters = [f for f in (rmeta.get("reportFilters") or []) if isinstance(f, dict)]
                for up_obj, col_pairs in upstreams_by_obj.items():
                    mappings: list[FieldMapping] = [
                        FieldMapping(
                            downstream=rep_col,
                            upstreams=[src_field],
                            type=FieldTransform.IDENTITY,
                        )
                        for rep_col, src_field in col_pairs
                    ]
                    for flt in filters:
                        fcol = str(flt.get("column") or "")
                        if not fcol:
                            continue
                        if "." in fcol:
                            f_obj, _, f_field = fcol.partition(".")
                            if (
                                _REPORT_TYPE_HINTS.get(f_obj.lower(), f_obj).lower()
                                == up_obj.lower()
                            ):
                                mappings.append(
                                    FieldMapping(
                                        downstream=None,
                                        upstreams=[f_field],
                                        type=FieldTransform.INDIRECT,
                                    )
                                )
                        elif up_obj == primary_obj:
                            mappings.append(
                                FieldMapping(
                                    downstream=None,
                                    upstreams=[fcol],
                                    type=FieldTransform.INDIRECT,
                                )
                            )
                    self.add_edge(
                        flow(
                            upstream=self._ref_for_sobject(up_obj, scanned_objects),
                            downstream=Ref.asset(report_hash),
                            type=FlowType.VIEW,
                            fields=mappings,
                            method=Method.HEURISTIC,
                            evidence={
                                "report_type": rt.get("type"),
                                "report_format": rmeta.get("reportFormat"),
                            },
                        )
                    )

                batch.append(
                    SingleAssetScanResults(
                        hash=report_hash,
                        checksum=self.calculate_checksum(meta),
                        name=report_name,
                        urn=self._report_urn(report_id),
                        external_url=f"{self.instance_url()}/lightning/r/Report/{report_id}/view",
                        links=[],
                        asset_type=OutputAssetType.TABLE,
                        source_id=self.source_id,
                        created_at=now,
                        updated_at=now,
                        runner_id=self.runner_id,
                        **self.metadata_fields("report", meta),
                    )
                )
                if len(batch) >= self.BATCH_SIZE:
                    yield batch
                    batch = []

        # Pass 3: Salesforce Analytics Dashboards + Report → Dashboard FLOW lineage
        if include_dashboards and not self._aborted:
            for dash in self._list_dashboards():
                if self._aborted:
                    return
                dash_id = str(dash.get("id") or dash.get("Id") or "").strip()
                if not dash_id:
                    continue
                try:
                    ddesc = self._describe_dashboard(dash_id)
                except Exception as exc:
                    logger.debug("Could not describe Salesforce dashboard %s: %s", dash_id, exc)
                    continue

                dash_name = str(
                    ddesc.get("name") or dash.get("title") or dash.get("name") or dash_id
                )
                components = [c for c in (ddesc.get("components") or []) if isinstance(c, dict)]
                report_ids = list(
                    dict.fromkeys(str(c["reportId"]) for c in components if c.get("reportId"))
                )
                dash_hash = self.generate_hash_id(f"dashboard:{dash_id}")
                meta = {
                    "dashboard_id": dash_id,
                    "dashboard_name": dash_name,
                    "component_count": len(components),
                    "report_ids": report_ids,
                }
                if ddesc.get("folderName") or dash.get("folderName"):
                    meta["folder_name"] = str(ddesc.get("folderName") or dash.get("folderName"))

                self._handles[dash_hash] = CrmAssetHandle(
                    kind="dashboard",
                    identifier=dash_id,
                    display_name=dash_name,
                )

                for comp in components:
                    rid = str(comp.get("reportId") or "").strip()
                    if not rid:
                        continue
                    self.add_edge(
                        flow(
                            upstream=self._ref_for_report(rid, scanned_reports),
                            downstream=Ref.asset(dash_hash),
                            type=FlowType.VIEW,
                            method=Method.SYSTEM_CATALOG,
                            evidence={"component_title": comp.get("header") or comp.get("title")},
                        )
                    )

                batch.append(
                    SingleAssetScanResults(
                        hash=dash_hash,
                        checksum=self.calculate_checksum(meta),
                        name=dash_name,
                        urn=self._dashboard_urn(dash_id),
                        external_url=f"{self.instance_url()}/lightning/r/Dashboard/{dash_id}/view",
                        links=[],
                        asset_type=OutputAssetType.OTHER,
                        source_id=self.source_id,
                        created_at=now,
                        updated_at=now,
                        runner_id=self.runner_id,
                        **self.metadata_fields("dashboard", meta),
                    )
                )
                if len(batch) >= self.BATCH_SIZE:
                    yield batch
                    batch = []

        if batch:
            yield batch

    # ── Record fetching ──────────────────────────────────────────────────

    @staticmethod
    def clean_record(rec: dict[str, Any]) -> dict[str, Any]:
        return {k: v for k, v in rec.items() if k != "attributes"}

    def _build_soql(
        self,
        handle: CrmAssetHandle,
        *,
        limit: int | None = None,
        offset: int = 0,
        order_by: str | None = None,
    ) -> str:
        cols = list(handle.columns) or ["Id"]
        soql = f"SELECT {', '.join(cols)} FROM {handle.identifier}"
        if order_by and order_by in cols:
            soql += f" ORDER BY {order_by} DESC"
        if limit is not None:
            soql += f" LIMIT {int(limit)}"
        if offset > 0:
            soql += f" OFFSET {int(offset)}"
        return soql

    def _run_report(self, handle: CrmAssetHandle) -> list[dict[str, Any]]:
        """Run a report and return its detail rows.

        Salesforce refuses to run some saved reports with 400 Bad Request, for
        example one with no columns selected. Such a report has no rows to
        scan, so it reads as empty instead of failing the asset.
        """
        try:
            run = self._request_json(
                "GET",
                f"{self.api_base()}/analytics/reports/{handle.identifier}",
                params={"includeDetails": "true"},
            )
        except requests.HTTPError as exc:
            response = exc.response
            if response is None or response.status_code != 400:
                raise
            logger.warning(
                "Salesforce cannot run report %s (%s), so it is read as empty: %s",
                handle.display_name,
                handle.identifier,
                (response.text or "")[:300],
            )
            return []
        _, rows = parse_report_rows(run)
        return rows

    def _fetch_records_page(
        self,
        handle: CrmAssetHandle,
        *,
        limit: int,
        offset: int = 0,
        order_by: str | None = None,
    ) -> list[dict[str, Any]]:
        if handle.kind == "report":
            return self._run_report(handle)[offset : offset + limit]

        # SOQL OFFSET has a platform cap of 2000; clamp safely for sampling
        effective_offset = min(offset, 2000)
        soql = self._build_soql(handle, limit=limit, offset=effective_offset, order_by=order_by)
        data = self._request_json("GET", f"{self.api_base()}/query", params={"q": soql})
        raw = data.get("records") if isinstance(data, dict) else []
        return [self.clean_record(r) for r in raw if isinstance(r, dict)]

    def _iter_all_records(
        self,
        handle: CrmAssetHandle,
        *,
        page_size: int,
    ) -> Iterator[list[dict[str, Any]]]:
        if handle.kind == "report":
            rows = self._run_report(handle)
            for idx in range(0, len(rows), page_size):
                yield rows[idx : idx + page_size]
            return

        soql = self._build_soql(handle)
        headers = {"Sforce-Query-Options": f"batchSize={max(200, min(page_size, 2000))}"}
        data = self._request_json(
            "GET",
            f"{self.api_base()}/query",
            params={"q": soql},
            headers=headers,
        )
        while True:
            raw = data.get("records") if isinstance(data, dict) else []
            cleaned = [self.clean_record(r) for r in raw if isinstance(r, dict)]
            for idx in range(0, len(cleaned), page_size):
                yield cleaned[idx : idx + page_size]
            next_url = data.get("nextRecordsUrl") if isinstance(data, dict) else None
            if not next_url or data.get("done", True):
                break
            url = (
                next_url if str(next_url).startswith("http") else f"{self.instance_url()}{next_url}"
            )
            data = self._request_json("GET", url, headers=headers)

    # ── Test connection ──────────────────────────────────────────────────

    def test_connection(self) -> dict[str, Any]:
        result: dict[str, Any] = {
            "timestamp": datetime.now(UTC).isoformat(),
            "source_type": self.recipe.get("type"),
        }
        try:
            # Sign in first: the token response can move the API to another host.
            self.open_session()
            data = self._request_json("GET", f"{self.api_base()}/sobjects/")
            count = len(data.get("sobjects") or []) if isinstance(data, dict) else 0
            result["status"] = "SUCCESS"
            result["message"] = f"Successfully connected to Salesforce ({count} SObjects visible)."
        except Exception as exc:
            result["status"] = "FAILURE"
            reason = describe_error(exc, instance_url=self.instance_url())
            result["message"] = f"Failed to connect to Salesforce. {reason}"
        return result
