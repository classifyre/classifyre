"""Tables and table files in buckets (S3-compatible, Azure, GCS, a local folder).

The source gives its :class:`~src.utils.lakehouse_tables.TableStorage`: the URI
of a key and the body of the DuckDB secret its scans use. Delta and Iceberg are
read through their scanners, so a query obeys the table's log, never a glob of
its files.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from ...utils.duckdb_engine import quote_identifier, sql_literal
from ...utils.local_roots import LocalRootRefusedError, refuse_local_root
from ...utils.sql_files import FILE_FORMATS, file_relation, workbook_relation
from ...utils.workbook import WorkbookError, WorkbookLimits
from .arrow import ConnectorError, connector_max_rows
from .base import BindingError, QueryBinding, SourceContext, TableLocation

#: Formats DuckDB reads natively, by the ``format`` of a location.
#: Keep in sync with ``LAKEHOUSE_FORMATS`` in apps/api/src/data-query/sql-names.ts.
LAKEHOUSE_FORMATS = frozenset({"delta", "iceberg"})


class ObjectStorageBinding(QueryBinding):
    tier = "native"

    def __init__(self, source: SourceContext) -> None:
        super().__init__(source)
        self._storage: Any = None
        self._iceberg_version_guessing = False
        #: Workbooks this query has read: the next one reads them again.
        self._workbooks: list[str] = []

    def relation(self, conn: Any, location: TableLocation) -> str:
        (key,) = self.require(location, "object_key")
        fmt = location.format or ""
        if self._storage is None:
            storage = self.source.instance()._lakehouse_storage()
            if storage is None:
                raise BindingError("This source does not give table access to its storage.")
            for extension in storage.duckdb_extensions:
                self.load(conn, extension)
            if storage.duckdb_secret:
                scope = storage.uri("")
                conn.execute(
                    f"CREATE OR REPLACE SECRET {quote_identifier(self.source.hidden + '_storage')} "
                    f"({storage.duckdb_secret}, SCOPE {sql_literal(scope)})"
                )
            self._storage = storage
        uri = str(self._storage.uri(key))
        self._check_local(uri)
        if location.kind == "lakehouse":
            if fmt not in LAKEHOUSE_FORMATS:
                raise BindingError(f"{fmt or 'This'} tables cannot be queried with SQL yet.")
            self.load(conn, fmt)
            if fmt == "delta":
                return f"delta_scan({sql_literal(uri)})"
            if any(character in uri for character in "*?["):
                # Its reader lists the table's folder by a pattern.
                raise BindingError(
                    "An Iceberg table in a folder with *, ? or [ in its name cannot be queried."
                )
            # A query reads the table as it is now, not as the last scan saw
            # it: the version a scan recorded is gone once the table moves on.
            # Without a version-hint file DuckDB finds the newest metadata by
            # listing the root, which it calls "unsafe" because a writer could
            # be mid-commit; for a read-only query that is the right trade.
            if not self._iceberg_version_guessing:
                row = conn.execute(
                    "SELECT current_setting('unsafe_enable_version_guessing')"
                ).fetchone()
                if not (row and bool(row[0])):
                    conn.execute("SET unsafe_enable_version_guessing = true")
                self._iceberg_version_guessing = True
            return f"iceberg_scan({sql_literal(uri)}, allow_moved_paths = true)"
        if location.kind == "file":
            if fmt not in FILE_FORMATS:
                raise BindingError(f"{fmt or 'These'} files cannot be queried with SQL yet.")
            if fmt == "xlsx":
                name = f"__book_{self.source.index}_{len(self._workbooks)}"
                limits = WorkbookLimits(rows=connector_max_rows(), deadline=self.source.deadline)
                try:
                    relation = workbook_relation(conn, uri, name, limits)
                except WorkbookError as exc:
                    raise ConnectorError(str(exc), exc.code) from None
                self._workbooks.append(name)
                return relation
            return file_relation(conn, fmt, uri)
        raise BindingError(f"Unknown table location kind '{location.kind}'.")

    def _check_local(self, uri: str) -> None:
        """A file of a local folder is inside it, and the folder one queries
        may read: a workbook is read here, before the session is locked down."""
        for root in self.local_paths():
            try:
                refuse_local_root(root, "queries")
            except LocalRootRefusedError as exc:
                raise BindingError(str(exc)) from None
            # As the scan: a link out of the folder only where the source says
            # so, and then only to where a folder of its own could be.
            follows = self._storage.follow_symlinks
            real = os.path.abspath if follows else os.path.realpath
            if os.path.commonpath([real(uri), real(root)]) != real(root):
                raise BindingError("This file is outside the source's folder.")
            target = Path(os.path.realpath(uri))
            try:
                refuse_local_root(str(target if target.is_dir() else target.parent))
            except LocalRootRefusedError:
                raise BindingError(
                    "This file is a link to a folder that queries may not read."
                ) from None

    def reset_query(self, conn: Any) -> None:
        for name in self._workbooks:
            try:
                conn.unregister(name)
            except Exception:  # pragma: no cover - best effort
                pass
        self._workbooks.clear()

    def local_paths(self) -> list[str]:
        """A local folder's root; a bucket's URL is remote, so not listed."""
        if self._storage is None:
            return []
        root = str(self._storage.uri(""))
        return [] if "://" in root else [root]
