"""A small client for the Delta Sharing REST protocol (recipient side).

Only what reading a table's current version needs: list shares and their
tables, and ``POST …/query`` for the Parquet files of the current version. The
server answers the query with newline-delimited JSON: a ``protocol`` line, a
``metaData`` line (schema, partition columns) and one ``file`` line per
Parquet file, each with a pre-signed URL that is valid for a while (an hour on
most servers) and needs no token.

The sharing server is not trusted further than its protocol: every URL it
hands back (and the endpoint itself) must be ``https://`` with no user info,
and must not point at loopback, link-local or private addresses, unless the
source allows it (``allow_http``, ``allow_private_network``: a lab, or a
server on the provider's own network). Redirects are not followed, answers are
read as a stream with a size and file cap, and an error never quotes the
server's response body. Every call has a timeout and TLS is verified (unlike
the reference Python connector, which sets no timeout and skips verification
for ``localhost``).
"""

from __future__ import annotations

import ipaddress
import json
import socket
import time
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import quote, urlsplit

import requests
from requests.auth import AuthBase

USER_AGENT = "classifyre-delta-sharing/1"

#: The most pages a listing may take (500 items each): a server that never
#: stops paging is refused rather than followed forever.
MAX_PAGES = 1000
#: The most bytes a ``POST …/query`` answer may have (one line per file).
MAX_QUERY_RESPONSE_BYTES = 64 * 1024 * 1024


class DeltaSharingError(RuntimeError):
    """The sharing server refused a call or answered something unreadable."""


@dataclass(frozen=True)
class SharedTable:
    share: str
    schema: str
    name: str

    def __str__(self) -> str:
        return f"{self.share}.{self.schema}.{self.name}"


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
    #: Where the table is stored (``metaData.location``), when the server says.
    location: str | None = None

    @property
    def num_records(self) -> int | None:
        counts = [f.num_records for f in self.files]
        if any(c is None for c in counts):
            return None
        return sum(c for c in counts if c is not None)


def _blocked_address(address: str) -> bool:
    ip = ipaddress.ip_address(address)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return bool(
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


class UrlPolicy:
    """Which URLs a sharing server may send this source to."""

    def __init__(self, *, allow_http: bool = False, allow_private_network: bool = False) -> None:
        self.allow_http = allow_http
        self.allow_private_network = allow_private_network
        self._hosts: dict[str, bool] = {}

    def _host_blocked(self, host: str) -> bool:
        if host not in self._hosts:
            try:
                ipaddress.ip_address(host)
                addresses = [host]
            except ValueError:
                try:
                    addresses = [str(info[4][0]) for info in socket.getaddrinfo(host, None)]
                except OSError:
                    # Unresolvable here: the read itself will fail, and say so.
                    addresses = []
            self._hosts[host] = any(_blocked_address(a.split("%")[0]) for a in addresses)
        return self._hosts[host]

    def check(self, url: str, what: str) -> str:
        """Return ``url`` if this source may read it, else raise."""
        parts = urlsplit(url)
        scheme = parts.scheme.lower()
        if scheme != "https" and not (scheme == "http" and self.allow_http):
            raise DeltaSharingError(
                f"The {what} is not an https:// URL. Set optional.connection.allow_http only "
                "for a server on your own network."
                if scheme in ("http", "https")
                else f"The {what} is not an http(s) URL; the source reads only those."
            )
        if parts.username or parts.password:
            raise DeltaSharingError(f"The {what} carries a user name or password; refused.")
        host = (parts.hostname or "").strip().lower()
        if not host:
            raise DeltaSharingError(f"The {what} names no host.")
        if ".." in parts.path.split("/"):
            raise DeltaSharingError(f"The {what} has '..' in its path; refused.")
        if not self.allow_private_network and self._host_blocked(host):
            raise DeltaSharingError(
                f"The {what} points at a private, loopback or link-local address. Set "
                "optional.connection.allow_private_network if the server is on your own network."
            )
        return url


class _Bearer(AuthBase):
    """The token as requests auth: set, ``requests`` reads no ``.netrc`` that
    could replace it with another host's password."""

    def __init__(self, token: str) -> None:
        self._token = token

    def __call__(self, request: requests.PreparedRequest) -> requests.PreparedRequest:
        request.headers["Authorization"] = f"Bearer {self._token}"
        return request


class DeltaSharingClient:
    def __init__(
        self,
        endpoint: str,
        bearer_token: str,
        *,
        timeout: float = 60.0,
        verify_tls: bool = True,
        policy: UrlPolicy | None = None,
        session: requests.Session | None = None,
    ) -> None:
        self.policy = policy or UrlPolicy()
        self.endpoint = self.policy.check(endpoint.strip().rstrip("/"), "sharing endpoint")
        self._timeout = timeout
        self._verify = verify_tls
        self._session = session or requests.Session()
        self._session.auth = _Bearer(bearer_token)
        self._session.headers.update(
            {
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

    def _wait(self, deadline: float | None) -> float:
        if deadline is None:
            return self._timeout
        left = deadline - time.monotonic()
        if left <= 0:
            raise DeltaSharingError("Out of time before the sharing server answered.")
        return max(1.0, min(self._timeout, left))

    @staticmethod
    def _check(response: requests.Response, what: str) -> None:
        if 300 <= response.status_code < 400:
            raise DeltaSharingError(
                f"The sharing server redirected the call for {what} "
                f"({response.status_code}); redirects are not followed."
            )
        if response.status_code < 400:
            return
        detail = ""
        try:
            body = response.json()
            # The protocol's error code and message: short, and the server's
            # own words. Never the raw body (it may echo the request).
            detail = str(body.get("errorCode") or body.get("message") or "")[:200]
        except ValueError:
            detail = ""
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
            self._url(*parts),
            params=params,
            timeout=self._timeout,
            verify=self._verify,
            allow_redirects=False,
        )
        self._check(response, what)
        try:
            return dict(response.json())
        except ValueError as exc:
            raise DeltaSharingError(f"The sharing server sent no JSON for {what}.") from exc

    def _paged(self, *parts: str) -> Iterator[dict[str, Any]]:
        token: str | None = None
        seen: set[str] = set()
        for _ in range(MAX_PAGES):
            params: dict[str, Any] = {"maxResults": 500}
            if token:
                params["pageToken"] = token
            body = self._get(*parts, params=params)
            yield from body.get("items") or []
            token = body.get("nextPageToken") or None
            if not token:
                return
            if token in seen:
                raise DeltaSharingError(
                    f"The sharing server repeated a page token listing {'/'.join(parts)}."
                )
            seen.add(token)
        raise DeltaSharingError(
            f"The sharing server listed more than {MAX_PAGES} pages for {'/'.join(parts)}."
        )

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
        max_files: int | None = None,
        deadline: float | None = None,
    ) -> TableSnapshot:
        """The table's current version: its schema and file links."""
        what = str(table)
        with self._session.post(
            self._url(
                "shares", table.share, "schemas", table.schema, "tables", table.name, "query"
            ),
            json={},
            timeout=self._wait(deadline),
            verify=self._verify,
            allow_redirects=False,
            stream=True,
        ) as response:
            self._check(response, what)
            version_header = response.headers.get("Delta-Table-Version")
            return parse_query_lines(
                _capped_lines(response, deadline),
                int(version_header) if version_header and version_header.isdigit() else None,
                max_files=max_files,
                policy=self.policy,
            )


def _capped_lines(response: requests.Response, deadline: float | None) -> Iterator[str]:
    read = 0
    for raw in response.iter_lines(chunk_size=64 * 1024):
        read += len(raw) + 1
        if read > MAX_QUERY_RESPONSE_BYTES:
            raise DeltaSharingError(
                "The sharing server's answer is larger than "
                f"{MAX_QUERY_RESPONSE_BYTES // (1024 * 1024)} MB; refused."
            )
        if deadline is not None and time.monotonic() > deadline:
            raise DeltaSharingError("Out of time reading the sharing server's answer.")
        yield raw.decode("utf-8") if isinstance(raw, bytes) else str(raw)


def parse_query_lines(
    lines: Iterable[str],
    version: int | None = None,
    *,
    max_files: int | None = None,
    policy: UrlPolicy | None = None,
) -> TableSnapshot:
    """The NDJSON answer of ``POST …/query`` (parquet response format).

    With a ``policy``, every file URL is checked against it; with
    ``max_files``, a table with more files is refused while reading, before
    the rest of the answer is held in memory.
    """
    snapshot = TableSnapshot(version=version, schema_fields=[], partition_columns=[])
    for raw in lines:
        if not raw.strip():
            continue
        try:
            line = json.loads(raw)
        except ValueError as exc:
            raise DeltaSharingError("The sharing server sent a line that is not JSON.") from exc
        if "protocol" in line:
            snapshot.min_reader_version = line["protocol"].get("minReaderVersion")
        elif "metaData" in line:
            meta = line["metaData"]
            schema = json.loads(meta.get("schemaString") or "{}")
            snapshot.schema_fields = list(schema.get("fields") or [])
            snapshot.partition_columns = list(meta.get("partitionColumns") or [])
            location = meta.get("location")
            snapshot.location = str(location) if isinstance(location, str) and location else None
        elif "file" in line:
            entry = line["file"]
            if entry.get("deletionVector"):
                raise DeltaSharingError(
                    "The table has deletion vectors, which only a Delta-format reader can apply."
                )
            if max_files is not None and len(snapshot.files) >= max_files:
                raise DeltaSharingError(
                    f"The table has more than {max_files} files, the most this source reads "
                    "(optional.connection.max_files_per_table)."
                )
            url = str(entry["url"])
            if policy is not None:
                policy.check(url, "file link the sharing server sent")
            stats = entry.get("stats")
            records = None
            if isinstance(stats, str) and stats:
                try:
                    records = json.loads(stats).get("numRecords")
                except ValueError:
                    records = None
            snapshot.files.append(
                SharedFile(
                    url=url,
                    size=int(entry.get("size") or 0),
                    partition_values=dict(entry.get("partitionValues") or {}),
                    num_records=int(records) if records is not None else None,
                    expires_at_ms=entry.get("expirationTimestamp"),
                )
            )
    return snapshot


def parse_query_response(
    text: str,
    version: int | None = None,
    *,
    max_files: int | None = None,
    policy: UrlPolicy | None = None,
) -> TableSnapshot:
    """:func:`parse_query_lines` over a whole answer held as text."""
    return parse_query_lines(text.splitlines(), version, max_files=max_files, policy=policy)
