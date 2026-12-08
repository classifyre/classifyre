"""Delta Sharing tables, read the way the scan reads them.

The table's current version is asked for with the source's bearer token
(``POST …/query``) and becomes a view over the pre-signed Parquet URLs the
server returns; DuckDB reads only the columns and row groups the query needs.
The view sits in an empty in-memory database under the query's alias, so
several shares, or a share and any other source, fit in one query. Masks and
row filters are applied by the session on top of the view, like on any table.

The file URLs were checked against the source's URL policy before the view
was made (``sources/delta_sharing/client.py``); the session opens only their
directories (``remote_prefixes``). A signed URL is a capability, so it never
appears in an error: ``explain`` drops every query string.
"""

from __future__ import annotations

import math
from typing import Any
from urllib.parse import urlsplit

from ...sources.delta_sharing.client import SharedTable
from ...utils.duckdb_engine import quote_identifier
from ...utils.redaction import without_signatures
from .base import QueryBinding, SourceContext, TableLocation


def url_directory(url: str) -> str | None:
    """``scheme://host/dir/`` of an http(s) file URL, without its query string;
    ``None`` for anything else."""
    parts = urlsplit(url)
    scheme = parts.scheme.lower()
    if scheme not in ("http", "https") or not parts.hostname or parts.username or parts.password:
        return None
    path = parts.path.rsplit("/", 1)[0] + "/"
    return f"{scheme}://{parts.netloc.lower()}{path}"


class DeltaSharingBinding(QueryBinding):
    tier = "native"

    def __init__(self, source: SourceContext) -> None:
        super().__init__(source)
        self._attached = False
        self._prefixes: set[str] = set()

    def label(self) -> str | None:
        endpoint = str(self.source.section("required").get("endpoint") or "").strip()
        return endpoint or None

    def relation(self, conn: Any, location: TableLocation) -> str:
        share, schema, name = self.require(location, "database", "schema", "table")
        table = SharedTable(share, schema, name)
        source = self.source.instance()
        alias = self.source.hidden
        if not self._attached:
            self.load(conn, "httpfs")
            conn.execute(f"ATTACH ':memory:' AS {quote_identifier(alias)}")
            self._attached = True
        deadline = self.source.deadline
        relation = str(
            source.view_for(
                conn, alias, table, deadline=deadline if math.isfinite(deadline) else None
            )
        )
        for file in source.snapshot(table).files:
            directory = url_directory(file.url)
            if directory:
                self._prefixes.add(directory)
        return relation

    def remote_prefixes(self) -> list[str]:
        """The directories the signed files are in: the query may read those,
        and no other path on the provider's storage host."""
        return sorted(self._prefixes)

    def explain(self, exc: Exception) -> str | None:
        text = str(exc)
        if "403" in text and "X-Amz" in text:
            return (
                "The storage refused a file link the sharing server signed. The link may have "
                "expired: run the query again."
            )
        first = text.strip().splitlines()[0][:500] if text.strip() else type(exc).__name__
        return without_signatures(first)
