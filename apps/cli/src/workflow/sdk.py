"""What a workflow's notebook sees: ``ctx``.

This class is also the reference the workflow chat and the editor's completions
are generated from (``scripts/generate_sdk_completions.py``), so its docstrings
are written for authors.
"""

from __future__ import annotations

import sys
import tempfile
import types
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ..notebook.sdk import MODULE_NAME
from .client import WorkflowClient, WorkflowError

#: ``run`` publishes results, ``cell`` and ``test`` store nothing.
KINDS = ("run", "cell", "test")


@dataclass
class WrittenOutput:
    """What ``ctx.write`` was given: its shape, never its rows."""

    name: str
    row_count: int
    columns: list[dict[str, str]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {"name": self.name, "rowCount": self.row_count, "columns": self.columns}


class WorkflowContext:
    """The workflow's window onto its inputs, outputs and settings.

    Inputs and outputs are declared in the workflow's settings and used by
    name. Tables come and go as Arrow tables (``pyarrow.Table``); call
    ``.to_pandas()`` on one for a pandas DataFrame.
    """

    def __init__(
        self,
        *,
        inputs: Sequence[str] = (),
        outputs: Sequence[str] = (),
        variables: Mapping[str, str] | None = None,
        secrets: Mapping[str, str] | None = None,
        kind: str = "cell",
        client: WorkflowClient | None = None,
        logger: Callable[[str], None] | None = None,
    ) -> None:
        self._inputs = list(inputs)
        self._outputs = list(outputs)
        self._variables = dict(variables or {})
        self._secrets = dict(secrets or {})
        self._kind = kind if kind in KINDS else "cell"
        self._client = client
        self._logger = logger or print
        self._cache: dict[str, Any] = {}
        self._written: dict[str, WrittenOutput] = {}

    # -- tables --------------------------------------------------------------

    def read(self, name: str) -> Any:
        """A declared input as an Arrow table, as you may read it.

        Masked columns arrive masked, also on tables you may read in clear, and
        row filters apply. A hashed column can still be joined on; a redacted
        one cannot. A read over the workspace's export limit fails instead of
        being cut: filter it with ``ctx.sql``. In a test run it returns at most
        1,000 rows::

            orders = ctx.read("orders").to_pandas()
        """
        self._require(name, self._inputs, "input")
        return self._fetch(f"input:{name}", {"input": name})

    def sql(self, query: str) -> Any:
        """The result of one SELECT over the declared inputs, as an Arrow table.

        DuckDB SQL. Name the inputs directly (``FROM orders``); other tables
        are refused. Filter and aggregate here rather than in Python: the work
        happens next to the data and only the result is sent. In a test run the
        result has at most 1,000 rows::

            totals = ctx.sql("SELECT region, sum(amount) AS total FROM orders GROUP BY region")
        """
        text = str(query or "").strip().rstrip(";").strip()
        if not text:
            raise WorkflowError("ctx.sql() needs a SELECT statement.")
        return self._fetch(f"sql:{text}", {"sql": text})

    def write(self, name: str, table: Any) -> None:
        """Hand over a declared output; it replaces the whole table.

        Takes an Arrow table, a pandas or polars DataFrame, or a list of dicts.
        Every declared output must be written once per run. Readers see it only
        after the run finished and it was checked for personal data. Running a
        cell or a test stores nothing and shows the columns and row count::

            ctx.write("monthly_revenue", result)
        """
        self._require(name, self._outputs, "output")
        if name in self._written:
            raise WorkflowError(f"The output {name!r} was already written in this run.")
        arrow = to_arrow(table, name)
        written = WrittenOutput(
            name=name,
            row_count=arrow.num_rows,
            columns=[{"name": f.name, "type": str(f.type)} for f in arrow.schema],
        )
        if self._kind == "run":
            self._stage(name, arrow, written)
        self._written[name] = written
        self.log(
            f"{'Wrote' if self._kind == 'run' else 'Would write'} {name}: "
            f"{written.row_count:,} rows, {len(written.columns)} columns"
        )

    # -- settings ------------------------------------------------------------

    def var(self, name: str, default: str | None = None) -> str:
        """A variable from the workflow's settings. Values are always text."""
        return _lookup(self._variables, "variable", name, default)

    def secret(self, name: str, default: str | None = None) -> str:
        """A secret from the workflow's settings. It is removed from output and logs."""
        return _lookup(self._secrets, "secret", name, default)

    # -- this run ------------------------------------------------------------

    def log(self, message: object) -> None:
        """Write one line to the run's output."""
        self._logger(str(message))

    @property
    def inputs(self) -> list[str]:
        """The names of the declared inputs."""
        return list(self._inputs)

    @property
    def outputs(self) -> list[str]:
        """The names of the declared outputs."""
        return list(self._outputs)

    @property
    def is_test(self) -> bool:
        """True in a test run, where inputs are cut to 1,000 rows.

        Skip calls that change something outside Classifyre when it is true.
        """
        return self._kind == "test"

    # -- runtime -------------------------------------------------------------

    def _written_outputs(self) -> list[dict[str, Any]]:
        return [output.to_dict() for output in self._written.values()]

    def _missing_outputs(self) -> list[str]:
        return [name for name in self._outputs if name not in self._written]

    def _require(self, name: str, declared: list[str], what: str) -> None:
        if name not in declared:
            raise WorkflowError(
                f"No {what} named {name!r}. Declared {what}s: "
                f"{', '.join(declared) or '(none)'}. Add it to the workflow's settings."
            )

    def _fetch(self, key: str, request: dict[str, Any]) -> Any:
        if key in self._cache:
            return self._cache[key]
        if self._client is None:
            raise WorkflowError("Tables can only be read while the workflow runs.")
        import pyarrow as pa

        with pa.ipc.open_stream(self._client.read(request)) as reader:
            table = reader.read_all()
        self._cache[key] = table
        return table

    def _stage(self, name: str, arrow: Any, written: WrittenOutput) -> None:
        if self._client is None:
            raise WorkflowError("Results can only be written while the workflow runs.")
        import pyarrow.parquet as pq

        with tempfile.TemporaryDirectory(prefix="workflow-") as folder:
            file = Path(folder) / f"{name}.parquet"
            pq.write_table(arrow, file, compression="zstd")
            self._client.stage(name, file, written.to_dict())


def _lookup(values: dict[str, str], what: str, name: str, default: str | None) -> str:
    if name in values:
        return values[name]
    if default is not None:
        return default
    raise KeyError(
        f"No {what} named {name!r}. Configured {what}s: {', '.join(sorted(values)) or '(none)'}"
    )


def to_arrow(table: Any, name: str) -> Any:
    """Any of the accepted shapes as an Arrow table with usable column names."""
    import pyarrow as pa

    if isinstance(table, pa.RecordBatchReader):
        arrow = table.read_all()
    elif isinstance(table, pa.Table):
        arrow = table
    elif isinstance(table, list):
        if not table or not all(isinstance(row, Mapping) for row in table):
            raise WorkflowError(f"{name}: a list must hold at least one row, each a dict.")
        # Every key, not only those of the first row, which Arrow goes by.
        keys = list(dict.fromkeys(str(key) for row in table for key in row))
        arrow = pa.Table.from_pylist([{k: row.get(k) for k in keys} for row in table])
    elif hasattr(table, "to_arrow"):  # polars, DuckDB relations
        arrow = table.to_arrow()
    elif type(table).__module__.split(".")[0] == "pandas" and hasattr(table, "columns"):
        arrow = pa.Table.from_pandas(table, preserve_index=False)
    else:
        raise WorkflowError(
            f"{name}: ctx.write() takes an Arrow table, a pandas or polars DataFrame, "
            f"or a list of dicts, not {type(table).__name__}."
        )
    if isinstance(arrow, pa.RecordBatchReader):
        arrow = arrow.read_all()
    names = [str(column).strip() for column in arrow.column_names]
    if not names:
        raise WorkflowError(f"{name}: the table has no columns.")
    folded = [column.lower() for column in names]
    if "" in folded or len(set(folded)) != len(folded):
        raise WorkflowError(
            f"{name}: every column needs its own name (upper and lower case count as the same)."
        )
    # pandas adds its own schema notes; readers have no use for them.
    return arrow.rename_columns(names).replace_schema_metadata(None)


def workflow_namespace(context: WorkflowContext) -> dict[str, Any]:
    """Globals of the notebook: ``ctx``, importable from ``classifyre`` too."""
    module = types.ModuleType(MODULE_NAME)
    module.__doc__ = "Runtime helpers available to a Classifyre workflow."
    module.ctx = context  # type: ignore[attr-defined]
    module.WorkflowError = WorkflowError  # type: ignore[attr-defined]
    module.__all__ = ["WorkflowError", "ctx"]  # type: ignore[attr-defined]
    sys.modules[MODULE_NAME] = module
    return {
        "__name__": "classifyre_workflow",
        "__builtins__": __builtins__,
        "ctx": context,
        "WorkflowError": WorkflowError,
    }
