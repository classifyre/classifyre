"""Microsoft Dynamics 365 / Dataverse tables and saved views, read live via OData v4.

* ``<source>.objects.<entity>``: OData v4 ``GET /api/data/<ver>/<entitySetName>``
  with ``$select`` column projection, ``$filter`` predicate pushdown, and
  ``@odata.nextLink`` pagination.
* ``<source>.views.<view>``: OData v4
  ``GET /api/data/<ver>/<entitySetName>?savedQuery=<savedqueryid>`` so Dataverse
  executes the FetchXML view server-side.
"""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Iterator
from typing import Any

import requests

from ..predicate import Predicate
from .arrow import ArrowConnector, ConnectorError, ScanRequest
from .base import TableLocation
from .crm_types import coerce_rows

PAGE_SIZE = 500
_ODATA_IDENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_ODATA_OPS = {"=": "eq", "!=": "ne", "<": "lt", "<=": "le", ">": "gt", ">=": "ge"}


def _odata_literal(value: Any, sql_type: str) -> str | None:
    upper = sql_type.strip().upper()
    if upper == "JSON" or upper.endswith("[]"):
        return None
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, dt.datetime):
        aware = value.astimezone(dt.UTC) if value.tzinfo is not None else value.replace(tzinfo=dt.UTC)
        return aware.strftime("%Y-%m-%dT%H:%M:%SZ")
    if isinstance(value, dt.date):
        return value.isoformat()
    if isinstance(value, str):
        escaped = value.replace("'", "''")
        return f"'{escaped}'"
    return None


def build_odata_filter(
    predicates: tuple[Predicate, ...],
    types: dict[str, str],
) -> tuple[str | None, list[Predicate]]:
    """Build a safe OData v4 ``$filter`` expression from DuckDB-pushed predicates."""
    parts: list[str] = []
    sent: list[Predicate] = []
    for pred in predicates:
        col = pred.column
        if col not in types or not _ODATA_IDENT.match(col):
            continue
        col_type = types[col]
        if pred.op == "in":
            lits = [_odata_literal(v, col_type) for v in pred.value]
            if not lits or any(lit is None for lit in lits):
                continue
            or_expr = " or ".join(f"{col} eq {lit}" for lit in lits if lit is not None)
            parts.append(f"({or_expr})")
            sent.append(pred)
            continue
        odata_op = _ODATA_OPS.get(pred.op)
        if not odata_op:
            continue
        lit = _odata_literal(pred.value, col_type)
        if lit is None:
            continue
        parts.append(f"{col} {odata_op} {lit}")
        sent.append(pred)
    return " and ".join(parts) or None, sent


class Dynamics365Connector(ArrowConnector):
    product = "Microsoft Dynamics 365"
    url_field = "environment_url"

    def scan(self, location: TableLocation, request: ScanRequest) -> Iterator[Any]:
        kind, target = self.require(location, "schema", "table")
        client = self.source.instance()
        try:
            session = client._get_session()
        except requests.exceptions.RequestException:
            raise ConnectorError(f"{self.where()} could not authenticate.") from None
        except Exception:
            raise ConnectorError(f"{self.where()} refused the source's credentials.") from None

        timeout = float(client._request_timeout())
        headers = {"Prefer": f"odata.maxpagesize={PAGE_SIZE}"}

        if kind == "views":
            entity_set = location.database
            if not entity_set:
                raise ConnectorError(
                    f"{self.where()} is missing the parent entity set for this saved view: run a scan again."
                )
            url: str | None = f"{client._api_base()}/{entity_set}"
            params: dict[str, Any] | None = {"savedQuery": target}
            sent: list[Predicate] = []
        elif kind == "objects":
            recorded = [name for name, _ in location.columns]
            types = dict(location.columns)
            cols = (
                [c for c in request.columns if c in types and _ODATA_IDENT.match(c)]
                if request.columns is not None
                else [c for c in recorded if _ODATA_IDENT.match(c)]
            )
            filter_expr, sent = build_odata_filter(request.predicates, types)
            url = f"{client._api_base()}/{target}"
            params = {}
            if cols:
                params["$select"] = ",".join(cols)
            if filter_expr:
                params["$filter"] = filter_expr
        else:
            raise ConnectorError(f"Dynamics 365 has no {kind} tables.")

        first = True
        while url:
            response = self._call(session, url, request, timeout, params=params, headers=headers)
            params = None
            if first and response.status_code < 400:
                request.sent(sent)
                first = False
            self._check(response)
            data = response.json()
            raw = data.get("value") if isinstance(data, dict) else None
            if not isinstance(raw, list):
                raise ConnectorError(f"{self.where()} sent records in an unknown form.")
            cleaned = [client._clean_odata_row(r) for r in raw if isinstance(r, dict)]
            if cleaned:
                yield coerce_rows(cleaned, location.columns)
            next_link = data.get("@odata.nextLink") if isinstance(data, dict) else None
            url = str(next_link) if next_link else None

    def _call(
        self,
        session: Any,
        url: str,
        request: ScanRequest,
        timeout: float,
        **kwargs: Any,
    ) -> Any:
        try:
            response = session.get(url, timeout=request.timeout(timeout), **kwargs)
        except requests.exceptions.Timeout:
            raise ConnectorError(f"{self.where()} did not answer in time.", "timeout") from None
        except requests.exceptions.RequestException:
            raise ConnectorError(f"{self.where()} is unreachable.") from None
        request.stats.requests += 1
        return response

    def _check(self, response: Any) -> None:
        if response.status_code in (401, 403):
            raise ConnectorError(f"{self.where()} refused the source's credentials.")
        if response.status_code >= 400:
            raise ConnectorError(f"{self.where()} returned HTTP {response.status_code}.")
