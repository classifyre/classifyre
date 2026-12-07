"""HubSpot CRM objects and lists, read live via HubSpot CRM v3 APIs.

* ``<source>.objects.<object>``:
  - Uses ``POST /crm/v3/objects/<object>/search`` with projection and filter
    pushdown when DuckDB pushes filter predicates (withholding ``!=`` on text
    because HubSpot Search compares text case-insensitively, and falling back
    to the uncapped list endpoint if Search returns HTTP 400/404 or
    ``total >= 10,000`` so rows are never silently truncated).
  - Uses ``GET /crm/v3/objects/<object>`` with cursor pagination and column
    projection when scanning unfiltered.
* ``<source>.lists.<list>``: reads member IDs via
  ``GET /crm/v3/lists/<id>/memberships`` and hydrates only requested properties
  via ``POST /crm/v3/objects/<parent>/batch/read``.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Generator, Iterator
from typing import Any

from ..predicate import Predicate
from .arrow import ConnectorError, ScanRequest
from .base import TableLocation
from .crm_base import HttpCrmConnector
from .crm_types import coerce_rows

PAGE_SIZE = 100
HUBSPOT_SEARCH_CAP = 10_000

_HS_OPS = {
    "=": "EQ",
    "!=": "NEQ",
    "<": "LT",
    "<=": "LTE",
    ">": "GT",
    ">=": "GTE",
}

_SYNTHETIC_COLS = frozenset({"id", "createdAt", "updatedAt"})


def _hs_filter_value(value: Any) -> str | None:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, dt.datetime):
        aware = (
            value.astimezone(dt.UTC) if value.tzinfo is not None else value.replace(tzinfo=dt.UTC)
        )
        return str(int(aware.timestamp() * 1000))
    if isinstance(value, dt.date):
        midnight = dt.datetime(value.year, value.month, value.day, tzinfo=dt.UTC)
        return str(int(midnight.timestamp() * 1000))
    if isinstance(value, str):
        return value
    return None


def build_hubspot_filters(
    predicates: tuple[Predicate, ...],
    types: dict[str, str],
) -> tuple[list[dict[str, Any]], list[Predicate]]:
    """Build HubSpot Search API ``filters`` from DuckDB-pushed predicates.

    ``!=`` and ordering comparisons (``<``, ``<=``, ``>``, ``>=``) on text are
    withheld: HubSpot Search compares strings case-insensitively and does not
    match DuckDB's binary UTF-8 collation.
    """
    filters: list[dict[str, Any]] = []
    sent: list[Predicate] = []
    for pred in predicates:
        col = pred.column
        if col not in types or col in _SYNTHETIC_COLS:
            continue
        if pred.op == "in":
            vals = [_hs_filter_value(v) for v in pred.value]
            if not vals or any(v is None for v in vals):
                continue
            filters.append(
                {
                    "propertyName": col,
                    "operator": "IN",
                    "values": [v for v in vals if v is not None],
                }
            )
            sent.append(pred)
            continue
        if pred.op in ("!=", "<", "<=", ">", ">=") and isinstance(pred.value, str):
            continue
        hs_op = _HS_OPS.get(pred.op)
        if not hs_op:
            continue
        val = _hs_filter_value(pred.value)
        if val is None:
            continue
        filters.append({"propertyName": col, "operator": hs_op, "value": val})
        sent.append(pred)
    return filters, sent


class HubSpotConnector(HttpCrmConnector):
    product = "HubSpot"
    default_base_url = "https://api.hubapi.com"

    def scan(self, location: TableLocation, request: ScanRequest) -> Iterator[Any]:
        kind, target = self.require(location, "schema", "table")
        client = self.source.instance()
        session, timeout = self.open_session(client, request)

        recorded = [name for name, _ in location.columns]
        selected = (
            [c for c in request.columns if c in recorded]
            if request.columns is not None
            else recorded
        )
        props = [c for c in selected if c not in _SYNTHETIC_COLS]

        if kind == "lists":
            parent_obj = location.database or "contacts"
            yield from self._scan_list(
                client,
                session,
                list_id=target,
                parent_obj=parent_obj,
                props=props,
                location=location,
                request=request,
                timeout=timeout,
            )
            return
        if kind != "objects":
            raise ConnectorError(f"HubSpot has no {kind} tables.")

        types = dict(location.columns)
        filters, sent = build_hubspot_filters(request.predicates, types)
        if filters:
            # Try Search API first; if total >= 10,000, fall back to full List scan so we never drop rows.
            used_search = yield from self._try_search(
                client,
                session,
                object_name=target,
                props=props,
                filters=filters,
                sent=sent,
                location=location,
                request=request,
                timeout=timeout,
            )
            if used_search:
                return

        yield from self._scan_object_list(
            client,
            session,
            object_name=target,
            props=props,
            location=location,
            request=request,
            timeout=timeout,
        )

    def _try_search(
        self,
        client: Any,
        session: Any,
        *,
        object_name: str,
        props: list[str],
        filters: list[dict[str, Any]],
        sent: list[Predicate],
        location: TableLocation,
        request: ScanRequest,
        timeout: float,
    ) -> Generator[Any, None, bool]:
        url = f"{client.base_url()}/crm/v3/objects/{object_name}/search"
        after: str | None = None
        first = True
        while True:
            body: dict[str, Any] = {
                "limit": PAGE_SIZE,
                "properties": props,
                "filterGroups": [{"filters": filters}],
            }
            if after:
                body["after"] = after
            response = self.http_call(session, "post", url, request, timeout, json=body)
            if first and response.status_code in (400, 404):
                return False
            self.check_response(response)
            data = response.json()
            if first:
                total = data.get("total") if isinstance(data, dict) else 0
                if isinstance(total, int) and total >= HUBSPOT_SEARCH_CAP:
                    return False
                request.sent(sent)
                first = False
            results = data.get("results") if isinstance(data, dict) else None
            if not isinstance(results, list):
                raise ConnectorError(f"{self.where()} sent records in an unknown form.")
            rows = [self._flatten(r) for r in results if isinstance(r, dict)]
            if rows:
                yield coerce_rows(rows, location.columns)
            next_after = ((data.get("paging") or {}).get("next") or {}).get("after")
            if not next_after or not rows:
                return True
            after = str(next_after)

    def _scan_object_list(
        self,
        client: Any,
        session: Any,
        *,
        object_name: str,
        props: list[str],
        location: TableLocation,
        request: ScanRequest,
        timeout: float,
    ) -> Iterator[Any]:
        from ...sources.hubspot.source import MAX_QUERY_PROPERTIES

        url = f"{client.base_url()}/crm/v3/objects/{object_name}"
        joined = ",".join(props)
        too_long = len(joined) > MAX_QUERY_PROPERTIES
        after: str | None = None
        while True:
            params: dict[str, Any] = {"limit": PAGE_SIZE}
            if joined and not too_long:
                params["properties"] = joined
            if after:
                params["after"] = after
            response = self.http_call(session, "get", url, request, timeout, params=params)
            self.check_response(response)
            data = response.json()
            results = data.get("results") if isinstance(data, dict) else None
            if not isinstance(results, list):
                raise ConnectorError(f"{self.where()} sent records in an unknown form.")
            if too_long and results:
                batch = self.http_call(
                    session,
                    "post",
                    f"{url}/batch/read",
                    request,
                    timeout,
                    json={"properties": props, "inputs": [{"id": str(r["id"])} for r in results]},
                )
                self.check_response(batch)
                results = batch.json().get("results") or []
                # batch/read answers carry no paging: keep the listing's.
            rows = [self._flatten(r) for r in results if isinstance(r, dict)]
            if rows:
                yield coerce_rows(rows, location.columns)
            next_after = ((data.get("paging") or {}).get("next") or {}).get("after")
            if not next_after or not rows:
                return
            after = str(next_after)

    def _scan_list(
        self,
        client: Any,
        session: Any,
        *,
        list_id: str,
        parent_obj: str,
        props: list[str],
        location: TableLocation,
        request: ScanRequest,
        timeout: float,
    ) -> Iterator[Any]:
        after: str | None = None
        while True:
            params: dict[str, Any] = {"limit": PAGE_SIZE}
            if after:
                params["after"] = after
            mem_resp = self.http_call(
                session,
                "get",
                f"{client.base_url()}/crm/v3/lists/{list_id}/memberships",
                request,
                timeout,
                params=params,
            )
            self.check_response(mem_resp)
            mem_data = mem_resp.json()
            raw_ids = mem_data.get("results") if isinstance(mem_data, dict) else []
            ids = [
                str(item.get("recordId") if isinstance(item, dict) else item)
                for item in (raw_ids or [])
                if item
            ]
            if ids:
                batch_resp = self.http_call(
                    session,
                    "post",
                    f"{client.base_url()}/crm/v3/objects/{parent_obj}/batch/read",
                    request,
                    timeout,
                    json={"properties": props, "inputs": [{"id": i} for i in ids]},
                )
                self.check_response(batch_resp)
                batch_data = batch_resp.json()
                results = batch_data.get("results") if isinstance(batch_data, dict) else []
                rows = [self._flatten(r) for r in (results or []) if isinstance(r, dict)]
                if rows:
                    yield coerce_rows(rows, location.columns)
            next_after = ((mem_data.get("paging") or {}).get("next") or {}).get("after")
            if not next_after or not ids:
                return
            after = str(next_after)

    @staticmethod
    def _flatten(rec: dict[str, Any]) -> dict[str, Any]:
        from ...sources.hubspot.source import flatten_hubspot_record

        return flatten_hubspot_record(rec)
