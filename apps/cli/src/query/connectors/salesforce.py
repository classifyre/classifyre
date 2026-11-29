"""Salesforce SObjects and Analytics Reports, read live via REST/SOQL.

* ``<source>.objects.<sobject>``: live SOQL via ``/services/data/<ver>/query``
  with column projection pushdown, safe ``WHERE`` predicate pushdown, and
  ``nextRecordsUrl`` streaming pagination.
* ``<source>.reports.<report>``: live Salesforce Analytics Reports API
  (``/analytics/reports/<id>?includeDetails=true``).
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

_SOQL_IDENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_SOQL_OPS = {"=": "=", "!=": "!=", "<": "<", "<=": "<=", ">": ">", ">=": ">="}
_SOQL_BATCH_SIZE = 1000


def _soql_literal(value: Any, sql_type: str) -> str | None:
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
        escaped = value.replace("\\", "\\\\").replace("'", "\\'")
        return f"'{escaped}'"
    return None


def build_soql_where(
    predicates: tuple[Predicate, ...],
    types: dict[str, str],
) -> tuple[str | None, list[Predicate]]:
    """Build a safe SOQL ``WHERE`` clause from DuckDB-pushed predicates."""
    parts: list[str] = []
    sent: list[Predicate] = []
    for pred in predicates:
        col = pred.column
        if col not in types or not _SOQL_IDENT.match(col):
            continue
        col_type = types[col]
        if pred.op == "in":
            lits = [_soql_literal(v, col_type) for v in pred.value]
            if not lits or any(lit is None for lit in lits):
                continue
            parts.append(f"{col} IN ({', '.join(lit for lit in lits if lit is not None)})")
            sent.append(pred)
            continue
        soql_op = _SOQL_OPS.get(pred.op)
        if not soql_op:
            continue
        lit = _soql_literal(pred.value, col_type)
        if lit is None:
            continue
        parts.append(f"{col} {soql_op} {lit}")
        sent.append(pred)
    return " AND ".join(parts) or None, sent


class SalesforceConnector(ArrowConnector):
    product = "Salesforce"
    url_field = "instance_url"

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
        if kind == "reports":
            yield from self._scan_report(client, session, target, location, request, timeout)
            return
        if kind != "objects":
            raise ConnectorError(f"Salesforce has no {kind} tables.")

        recorded = [name for name, _ in location.columns]
        types = dict(location.columns)
        cols = (
            [c for c in request.columns if c in types and _SOQL_IDENT.match(c)]
            if request.columns is not None
            else [c for c in recorded if _SOQL_IDENT.match(c)]
        )
        if not cols:
            cols = ["Id"]

        where_clause, sent = build_soql_where(request.predicates, types)
        soql = f"SELECT {', '.join(cols)} FROM {target}"
        if where_clause:
            soql += f" WHERE {where_clause}"

        headers = {"Sforce-Query-Options": f"batchSize={_SOQL_BATCH_SIZE}"}
        url: str | None = f"{client._api_base()}/query"
        params: dict[str, Any] | None = {"q": soql}
        first = True

        while url:
            response = self._call(session, url, request, timeout, params=params, headers=headers)
            params = None
            if first and response.status_code < 400:
                request.sent(sent)
                first = False
            self._check(response)
            data = response.json()
            raw = data.get("records") if isinstance(data, dict) else None
            if not isinstance(raw, list):
                raise ConnectorError(f"{self.where()} sent records in an unknown form.")
            cleaned = [client._clean_soql_record(r) for r in raw if isinstance(r, dict)]
            if cleaned:
                yield coerce_rows(cleaned, location.columns)
            next_url = data.get("nextRecordsUrl") if isinstance(data, dict) else None
            if not next_url or data.get("done", True):
                return
            url = (
                str(next_url)
                if str(next_url).startswith("http")
                else f"{client._instance_url()}{next_url}"
            )

    def _scan_report(
        self,
        client: Any,
        session: Any,
        report_id: str,
        location: TableLocation,
        request: ScanRequest,
        timeout: float,
    ) -> Iterator[Any]:
        from ...sources.salesforce.source import parse_report_rows

        url = f"{client._api_base()}/analytics/reports/{report_id}"
        response = self._call(session, url, request, timeout, params={"includeDetails": "true"})
        self._check(response)
        _, rows = parse_report_rows(response.json())
        if rows:
            yield coerce_rows(rows, location.columns)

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
