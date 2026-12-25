"""Tables a workflow built: one published Parquet file each.

The API resolves which run is published and gives the job a link signed for
that one object (or a path in the all-in-one image) as the location's
``object_key``; the source itself has no credentials (docs/prd/WF-workflows.md).

The all-in-one image keeps results in Classifyre's own data folder, which no
other source may read (``src.utils.local_roots``). So a path is taken only from
the results folder, and only that one file is opened, never its folder.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from ...utils.duckdb_engine import sql_literal
from ...utils.redaction import without_signatures
from .base import BindingError, QueryBinding, SourceContext, TableLocation
from .delta_sharing import url_directory

#: As in ``workflow-result.store.ts``.
RESULTS_DIR_ENV = "WORKFLOW_RESULTS_DIR"
DEFAULT_RESULTS_DIR = "/var/lib/classifyre/workflows"


def _result_file(path: str) -> str:
    root = Path(
        os.path.realpath(os.environ.get(RESULTS_DIR_ENV, "").strip() or DEFAULT_RESULTS_DIR)
    )
    file = Path(os.path.realpath(path))
    if root not in file.parents or file.suffix != ".parquet":
        raise BindingError("This is not the result of a workflow.")
    return str(file)


class WorkflowBinding(QueryBinding):
    tier = "native"

    def __init__(self, source: SourceContext) -> None:
        super().__init__(source)
        self._prefixes: set[str] = set()
        self._files: set[str] = set()

    def relation(self, conn: Any, location: TableLocation) -> str:
        (uri,) = self.require(location, "object_key")
        directory = url_directory(uri)
        if directory:
            self.load(conn, "httpfs")
            self._prefixes.add(directory)
        else:
            uri = _result_file(uri)
            self._files.add(uri)
        return f"read_parquet({sql_literal(uri)})"

    def remote_prefixes(self) -> list[str]:
        return sorted(self._prefixes)

    def local_files(self) -> list[str]:
        return sorted(self._files)

    def explain(self, exc: Exception) -> str | None:
        text = str(exc).strip()
        if "403" in text or "404" in text:
            return "This result was replaced while the query ran. Run it again."
        return without_signatures(text.splitlines()[0][:500] if text else type(exc).__name__)
