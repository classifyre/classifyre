"""Attio CRM objects and lists, read live via Attio v2 query endpoints.

* ``<source>.objects.<slug>``: ``POST /v2/objects/<slug>/records/query`` with
  ``limit`` / ``offset`` pagination and JSON filter pushdown.
* ``<source>.lists.<slug>``: ``POST /v2/lists/<slug>/entries/query`` with
  ``limit`` / ``offset`` pagination and JSON filter pushdown.
* ``<source>.notes.notes``: ``GET /v2/notes``, 50 at a time; Attio filters
  notes by parent only, so no condition is pushed down.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterator
from typing import Any

from ..predicate import Predicate
from .arrow import ConnectorError, ScanRequest
from .base import TableLocation
from .crm_base import HttpCrmConnector
from .crm_types import coerce_rows

PAGE_SIZE = 500

_ATTIO_OPS = {
    "=": "$eq",
    "<": "$lt",
    "<=": "$lte",
    ">": "$gt",
    ">=": "$gte",
}

_NON_FILTERABLE = frozenset(
    {"record_id", "entry_id", "parent_record_id", "parent_object", "created_at"}
)


def _attio_literal(value: Any) -> Any:
    if isinstance(value, dt.datetime):
        aware = (
            value.astimezone(dt.UTC) if value.tzinfo is not None else value.replace(tzinfo=dt.UTC)
        )
        return aware.isoformat()
    if isinstance(value, dt.date):
        return value.isoformat()
    if isinstance(value, (str, int, float, bool)):
        return value
    return None


def build_attio_filter(
    predicates: tuple[Predicate, ...],
    types: dict[str, str],
) -> tuple[dict[str, Any] | None, list[Predicate]]:
    """Build an Attio v2 ``filter`` payload from DuckDB-pushed predicates.

    Ordering comparisons (``<``, ``<=``, ``>``, ``>=``) and ``!=`` on text are
    withheld so collation differences never drop rows DuckDB SQL keeps.
    """
    clauses: list[dict[str, Any]] = []
    sent: list[Predicate] = []
    for pred in predicates:
        col = pred.column
        if col not in types or col in _NON_FILTERABLE:
            continue
        if types[col].strip().upper().endswith("[]"):
            continue
        if pred.op == "in":
            vals = [_attio_literal(v) for v in pred.value]
            if not vals or any(v is None for v in vals):
                continue
            clauses.append({"$or": [{col: {"$eq": v}} for v in vals]})
            sent.append(pred)
            continue
        if pred.op in ("!=", "<", "<=", ">", ">=") and isinstance(pred.value, str):
            continue
        op = _ATTIO_OPS.get(pred.op)
        if not op:
            continue
        val = _attio_literal(pred.value)
        if val is None:
            continue
        clauses.append({col: {op: val}})
        sent.append(pred)
    if not clauses:
        return None, []
    if len(clauses) == 1:
        return clauses[0], sent
    return {"$and": clauses}, sent


class AttioConnector(HttpCrmConnector):
    product = "Attio"
    default_base_url = "https://api.attio.com"

    def scan(self, location: TableLocation, request: ScanRequest) -> Iterator[Any]:
        kind, target = self.require(location, "schema", "table")
        client = self.source.instance()
        session, timeout = self.open_session(client, request)

        if kind == "notes":
            yield from self._scan_notes(client, session, location, request, timeout)
            return
        if kind == "objects":
            url = f"{client.base_url()}/v2/objects/{target}/records/query"
        elif kind == "lists":
            url = f"{client.base_url()}/v2/lists/{target}/entries/query"
        else:
            raise ConnectorError(f"Attio has no {kind} tables.")

        types = dict(location.columns)
        multiselect = {
            name for name, sql_type in location.columns if sql_type.strip().upper().endswith("[]")
        }
        filter_payload, sent = build_attio_filter(request.predicates, types)

        offset = 0
        use_filter = filter_payload is not None
        first = True
        while True:
            body: dict[str, Any] = {"limit": PAGE_SIZE, "offset": offset}
            if use_filter and filter_payload is not None:
                body["filter"] = filter_payload
            response = self.http_call(session, "post", url, request, timeout, json=body)
            if first and use_filter and response.status_code == 400:
                # Filter rejected by Attio (e.g. non-filterable attribute): fall back cleanly
                use_filter = False
                continue
            if first and response.status_code < 400:
                if use_filter:
                    request.sent(sent)
                first = False
            self.check_response(response)
            data = response.json()
            raw = data.get("data") if isinstance(data, dict) else None
            if not isinstance(raw, list):
                raise ConnectorError(f"{self.where()} sent records in an unknown form.")
            from ...sources.attio.source import flatten_attio_entry, flatten_attio_record

            if kind == "lists":
                rows = [flatten_attio_entry(e, multiselect) for e in raw if isinstance(e, dict)]
            else:
                rows = [flatten_attio_record(r, multiselect) for r in raw if isinstance(r, dict)]
            if rows:
                yield coerce_rows(rows, location.columns)
            if len(raw) < PAGE_SIZE:
                return
            offset += len(raw)

    def _scan_notes(
        self,
        client: Any,
        session: Any,
        location: TableLocation,
        request: ScanRequest,
        timeout: float,
    ) -> Iterator[Any]:
        from ...sources.attio.source import NOTES_PAGE_SIZE, flatten_attio_note

        offset = 0
        while True:
            response = self.http_call(
                session,
                "get",
                f"{client.base_url()}/v2/notes",
                request,
                timeout,
                params={"limit": NOTES_PAGE_SIZE, "offset": offset},
            )
            self.check_response(response)
            data = response.json()
            raw = data.get("data") if isinstance(data, dict) else None
            if not isinstance(raw, list):
                raise ConnectorError(f"{self.where()} sent records in an unknown form.")
            rows = [flatten_attio_note(n) for n in raw if isinstance(n, dict)]
            if rows:
                yield coerce_rows(rows, location.columns)
            if len(raw) < NOTES_PAGE_SIZE:
                return
            offset += len(raw)
