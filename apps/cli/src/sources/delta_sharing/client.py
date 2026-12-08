"""A small client for the Delta Sharing REST protocol (recipient side).

Only what reading a table's current version needs: list shares and their
tables, and ``POST …/query`` for the Parquet files of the current version. The
server answers the query with newline-delimited JSON: a ``protocol`` line, a
``metaData`` line (schema, partition columns) and one ``file`` line per
Parquet file, each with a pre-signed URL that is valid for a while (an hour on
most servers) and needs no token.

Every call has a timeout and TLS is verified (unlike the reference Python
connector, which sets no timeout and skips verification for ``localhost``).
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import quote

import requests

USER_AGENT = "classifyre-delta-sharing/1"


class DeltaSharingError(RuntimeError):
    """The sharing server refused a call or answered something unreadable."""


@dataclass(frozen=True)
class SharedTable:
    share: str
    schema: str
    name: str


@dataclass
class SharedFile:
    url: str
    size: int
    partition_values: dict[str, str | None]
    num_records: int | None
    expires_at_ms: int | None


@dataclass
class TableSnapshot:
    """What ``POST …/query`` returned for a table's current version."""

    version: int | None
    schema_fields: list[dict[str, Any]]
    partition_columns: list[str]
    files: list[SharedFile] = field(default_factory=list)
    min_reader_version: int | None = None

    @property
    def num_records(self) -> int | None:
        counts = [f.num_records for f in self.files]
        if any(c is None for c in counts):
            return None
        return sum(c for c in counts if c is not None)


class DeltaSharingClient:
    def __init__(
        self,
        endpoint: str,
        bearer_token: str,
        *,
        timeout: float = 60.0,
        verify_tls: bool = True,
        session: requests.Session | None = None,
    ) -> None:
        self.endpoint = endpoint.rstrip("/")
        self._timeout = timeout
        self._verify = verify_tls
        self._session = session or requests.Session()
        self._session.headers.update(
            {
                "Authorization": f"Bearer {bearer_token}",
                "User-Agent": USER_AGENT,
                # Plain Parquet files: what DuckDB reads. A table that only a
                # Delta-format reader can serve (deletion vectors, column
                # mapping) is refused by the server with a clear message.
                "delta-sharing-capabilities": "responseformat=parquet",
            }
        )

    # ── Calls ────────────────────────────────────────────────────────────

    def _url(self, *parts: str) -> str:
        return self.endpoint + "/" + "/".join(quote(p, safe="") for p in parts)

    def _check(self, response: requests.Response, what: str) -> None:
        if response.status_code < 400:
            return
        detail = ""
        try:
            body = response.json()
            detail = str(body.get("message") or body.get("errorCode") or "")
        except ValueError:
            detail = response.text[:200]
        if response.status_code in (401, 403):
            raise DeltaSharingError(
                f"The sharing server refused the token ({response.status_code}) for {what}. "
                "It may have expired, been rotated, or lost access to the share."
                + (f" {detail}" if detail else "")
            )
        raise DeltaSharingError(
            f"The sharing server answered {response.status_code} for {what}"
            + (f": {detail}" if detail else ".")
        )

    def _get(self, *parts: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        what = "/".join(parts)
        response = self._session.get(
            self._url(*parts), params=params, timeout=self._timeout, verify=self._verify
        )
        self._check(response, what)
        try:
            return dict(response.json())
        except ValueError as exc:
            raise DeltaSharingError(f"The sharing server sent no JSON for {what}.") from exc

    def _paged(self, *parts: str) -> Iterator[dict[str, Any]]:
        token: str | None = None
        while True:
            params: dict[str, Any] = {"maxResults": 500}
            if token:
                params["pageToken"] = token
            body = self._get(*parts, params=params)
            yield from body.get("items") or []
            token = body.get("nextPageToken") or None
            if not token:
                return

    def list_shares(self) -> list[str]:
        return [str(item["name"]) for item in self._paged("shares") if item.get("name")]

    def list_all_tables(self, share: str) -> list[SharedTable]:
        return [
            SharedTable(share=share, schema=str(item["schema"]), name=str(item["name"]))
            for item in self._paged("shares", share, "all-tables")
            if item.get("name") and item.get("schema")
        ]

    def query(
        self,
        table: SharedTable,
        *,
        json_predicate_hints: dict[str, Any] | None = None,
        limit_hint: int | None = None,
    ) -> TableSnapshot:
        body: dict[str, Any] = {}
        if json_predicate_hints:
            body["jsonPredicateHints"] = json.dumps(json_predicate_hints)
        if limit_hint is not None:
            body["limitHint"] = int(limit_hint)
        what = f"{table.share}.{table.schema}.{table.name}"
        response = self._session.post(
            self._url(
                "shares", table.share, "schemas", table.schema, "tables", table.name, "query"
            ),
            json=body,
            timeout=self._timeout,
            verify=self._verify,
        )
        self._check(response, what)
        version_header = response.headers.get("Delta-Table-Version")
        return parse_query_response(
            response.text,
            int(version_header) if version_header and version_header.isdigit() else None,
        )


def parse_query_response(text: str, version: int | None = None) -> TableSnapshot:
    """The NDJSON answer of ``POST …/query`` (parquet response format)."""
    snapshot = TableSnapshot(version=version, schema_fields=[], partition_columns=[])
    for raw in text.splitlines():
        if not raw.strip():
            continue
        line = json.loads(raw)
        if "protocol" in line:
            snapshot.min_reader_version = line["protocol"].get("minReaderVersion")
        elif "metaData" in line:
            meta = line["metaData"]
            schema = json.loads(meta.get("schemaString") or "{}")
            snapshot.schema_fields = list(schema.get("fields") or [])
            snapshot.partition_columns = list(meta.get("partitionColumns") or [])
        elif "file" in line:
            entry = line["file"]
            if entry.get("deletionVector"):
                raise DeltaSharingError(
                    "The table has deletion vectors, which only a Delta-format reader can apply."
                )
            stats = entry.get("stats")
            records = None
            if isinstance(stats, str) and stats:
                try:
                    records = json.loads(stats).get("numRecords")
                except ValueError:
                    records = None
            snapshot.files.append(
                SharedFile(
                    url=str(entry["url"]),
                    size=int(entry.get("size") or 0),
                    partition_values=dict(entry.get("partitionValues") or {}),
                    num_records=int(records) if records is not None else None,
                    expires_at_ms=entry.get("expirationTimestamp"),
                )
            )
    return snapshot
