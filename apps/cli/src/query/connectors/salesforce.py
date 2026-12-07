"""Salesforce SObjects and Analytics Reports, read live via REST/SOQL.

* ``<source>.objects.<sobject>``: live SOQL via ``/services/data/<ver>/query``
  with column projection pushdown, safe ``WHERE`` predicate pushdown (skipping
  ``!=`` on text because SOQL string equality is case-insensitive, and falling
  back to an unfiltered scan if Salesforce returns HTTP 400 on a non-filterable
  field), and ``nextRecordsUrl`` streaming pagination.
* ``<source>.reports.<report>``: live Salesforce Analytics Reports API
  (``/analytics/reports/<id>?includeDetails=true``).
"""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Iterator
from typing import Any

from ..predicate import Predicate
from .arrow import ConnectorError, ScanRequest
from .base import TableLocation
from .crm_base import HttpCrmConnector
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
        aware = (
            value.astimezone(dt.UTC) if value.tzinfo is not None else value.replace(tzinfo=dt.UTC)
        )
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
    """Build a safe SOQL ``WHERE`` clause from DuckDB-pushed predicates.

    ``!=`` and ordering comparisons (``<``, ``<=``, ``>``, ``>=``) on text are
    withheld: SOQL compares and orders strings case-insensitively whereas DuckDB
    uses binary UTF-8 collation, so pushing them would drop rows SQL keeps.
    """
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
        if pred.op in ("!=", "<", "<=", ">", ">=") and isinstance(pred.value, str):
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


class SalesforceConnector(HttpCrmConnector):
    product = "Salesforce"
    url_field = "instance_url"

    def scan(self, location: TableLocation, request: ScanRequest) -> Iterator[Any]:
        kind, target = self.require(location, "schema", "table")
        client = self.source.instance()
        session, timeout = self.open_session(client, request)

        if kind == "reports":
            yield from self._scan_report(
                client,
                session,
                report_id=target,
                location=location,
                request=request,
                timeout=timeout,
            )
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
        base_soql = f"SELECT {', '.join(cols)} FROM {target}"
        headers = {"Sforce-Query-Options": f"batchSize={_SOQL_BATCH_SIZE}"}
        query_url = f"{client.api_base()}/query"

        soql = f"{base_soql} WHERE {where_clause}" if where_clause else base_soql
        response = self.http_call(
            session, "get", query_url, request, timeout, params={"q": soql}, headers=headers
        )
        if where_clause and response.status_code == 400:
            # Non-filterable Salesforce field (e.g. textarea/long text): fall back to unfiltered scan.
            where_clause = None
            sent = []
            response = self.http_call(
                session,
                "get",
                query_url,
                request,
                timeout,
                params={"q": base_soql},
                headers=headers,
            )

        self.check_response(response)
        if sent:
            request.sent(sent)

        while True:
            data = response.json()
            raw = data.get("records") if isinstance(data, dict) else None
            if not isinstance(raw, list):
                raise ConnectorError(f"{self.where()} sent records in an unknown form.")
            cleaned = [client.clean_record(r) for r in raw if isinstance(r, dict)]
            if cleaned:
                yield coerce_rows(cleaned, location.columns)
            next_url = data.get("nextRecordsUrl") if isinstance(data, dict) else None
            if not next_url or data.get("done", True):
                return
            url = (
                str(next_url)
                if str(next_url).startswith("http")
                else f"{client.instance_url()}{next_url}"
            )
            response = self.http_call(session, "get", url, request, timeout, headers=headers)
            self.check_response(response)

    def _scan_report(
        self,
        client: Any,
        session: Any,
        *,
        report_id: str,
        location: TableLocation,
        request: ScanRequest,
        timeout: float,
    ) -> Iterator[Any]:
        from ...sources.salesforce.source import parse_report_rows

        url = f"{client.api_base()}/analytics/reports/{report_id}"
        response = self.http_call(
            session, "get", url, request, timeout, params={"includeDetails": "true"}
        )
        self.check_response(response)
        _, rows = parse_report_rows(response.json())
        if rows:
            yield coerce_rows(rows, location.columns)
