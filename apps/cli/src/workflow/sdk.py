"""What a workflow's notebook sees: ``ctx``.

This class is also the reference the workflow chat and the editor's completions
are generated from (``scripts/generate_sdk_completions.py``), so its docstrings
are written for authors.
"""

from __future__ import annotations

import os
import re
import shutil
import sys
import tempfile
import types
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from ..notebook.sdk import MODULE_NAME
from ..utils.resources import get_effective_memory_mb
from . import spark as on_spark
from .client import WorkflowClient, WorkflowError

#: ``run`` publishes results, ``cell`` and ``test`` store nothing.
KINDS = ("run", "cell", "test")

#: Rows and bytes of a row group, the least a reader of a result has to fetch.
GROUP_ROWS = 122_880
GROUP_BYTES = 128 * 1024 * 1024
#: Of the job's memory, for tables held as Arrow. The rest is for the work on
#: them: a pandas copy alone is often as large.
MEMORY_SHARE = 0.5
#: Folders of a run carry its process, to tell the ones nobody uses any more.
FOLDER = "workflow-{pid}-"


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
        spark: on_spark.SparkSettings | None = None,
        logger: Callable[[str], None] | None = None,
        max_table_bytes: int | None = None,
    ) -> None:
        self._inputs = list(inputs)
        self._outputs = list(outputs)
        self._variables = dict(variables or {})
        self._secrets = dict(secrets or {})
        self._kind = kind if kind in KINDS else "cell"
        self._client = client
        self._spark = spark
        #: Opened when the code first asks for it; ended with the run.
        self._session: Any = None
        self._frames: dict[str, Any] = {}
        self._logger = logger or print
        self._cache: dict[str, Any] = {}
        self._files: dict[str, Path] = {}
        self._max_table_bytes = max_table_bytes
        #: Rows read so far; deleted with the context.
        self._folder: tempfile.TemporaryDirectory[str] | None = None
        #: Of the output being written, for a run that is stopped meanwhile.
        self._writing: tempfile.TemporaryDirectory[str] | None = None
        #: Bytes of the tables ``ctx.read`` and ``ctx.sql`` hold in memory.
        self._held = 0
        self._written: dict[str, WrittenOutput] = {}

    # -- tables --------------------------------------------------------------

    def read(self, name: str) -> Any:
        """A declared input as an Arrow table, as you may read it.

        Masked columns arrive masked, also on tables you may read in clear, and
        row filters apply. A hashed column can still be joined on; a redacted
        one cannot. A read over the workspace's row limit for workflows fails
        instead of being cut: filter it with ``ctx.sql``. The whole table is
        held in memory; for one that does not fit use ``ctx.open``. In a test
        run it returns at most 1,000 rows::

            orders = ctx.read("orders").to_pandas()
        """
        self._require(name, self._inputs, "input")
        return self._fetch(f"input:{name}", {"input": name})

    def open(self, name: str) -> Any:
        """A declared input on disk, for tables larger than memory.

        The same rows as ``ctx.read``, as a ``pyarrow.dataset.Dataset``: hand
        it to DuckDB or polars, or go through it in batches. In a test run it
        has at most 1,000 rows::

            import duckdb
            orders = ctx.open("orders")
            totals = duckdb.sql("SELECT region, sum(amount) AS total FROM orders GROUP BY 1")
            ctx.write("totals", totals)
        """
        self._require(name, self._inputs, "input")
        import pyarrow.dataset as ds

        file = self._file(f"input:{name}", {"input": name})
        if file.suffix == ".parquet":
            return ds.dataset(file, format="parquet")
        return ds.dataset(self._fetch(f"input:{name}", {"input": name}))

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

    @property
    def spark(self) -> Any:
        """The Spark session of this run (``pyspark.sql.SparkSession``).

        Only in a workflow that runs on a Spark source, chosen under "Runs on".
        The session is this run's own and ends with it, and so do its temporary
        views. The rest of the notebook runs in Classifyre; only DataFrames of
        this session are worked on by Spark::

            ctx.spark_read("orders").createOrReplaceTempView("orders")
            result = ctx.spark.sql("SELECT region, sum(amount) AS total FROM orders GROUP BY region")
        """
        if self._spark is None:
            raise WorkflowError(
                "This workflow runs in Classifyre, not on Spark. Choose a Spark source under "
                "'Runs on' in its settings."
            )
        if self._session is None:
            self._session = on_spark.connect(self._spark)
        return self._session

    def spark_read(self, name: str) -> Any:
        """A declared input as a Spark DataFrame, for ``ctx.spark``.

        The same masked rows as ``ctx.read``, sent to Spark once per run and
        kept there until the run ends. Up to 1 GB: filter or aggregate a larger
        table first with ``ctx.sql``. Sending 1 GB takes some minutes. In a test
        run it has at most 1,000 rows::

            orders = ctx.spark_read("orders")
            ctx.write("revenue", orders.groupBy("region").sum("amount"))
        """
        self._require(name, self._inputs, "input")
        if name not in self._frames:
            session = self.spark
            self._frames[name] = on_spark.send(session, name, self.open(name))
        return self._frames[name]

    def write(self, name: str, table: Any) -> None:
        """Hand over a declared output; it replaces the whole table.

        Takes an Arrow table, a pandas or polars DataFrame, or a list of dicts.
        A DuckDB relation, a polars LazyFrame, a pyarrow Dataset or
        RecordBatchReader is written piece by piece, so it may be larger than
        memory. So is a Spark DataFrame.
        Every declared output must be written once per run. Readers see it only
        after the run finished and it was checked for personal data. Running a
        cell or a test stores nothing and shows the columns and row count::

            ctx.write("monthly_revenue", result)
        """
        self._require(name, self._outputs, "output")
        if name in self._written:
            raise WorkflowError(f"The output {name!r} was already written in this run.")
        self._writing = _new_folder()
        with self._writing as folder:
            count: int | None = None
            if on_spark.is_spark_frame(table):
                if self._kind == "run":
                    table = on_spark.to_reader(table)
                else:
                    # Spark counts: the rows would be sent here to be dropped.
                    columns, count = on_spark.shape(table)
                    table = columns.empty_table()
            rows = to_reader(table, name, Path(folder))
            written = WrittenOutput(
                name=name,
                row_count=0,
                columns=[{"name": f.name, "type": str(f.type)} for f in rows.schema],
            )
            if self._kind == "run":
                self._stage(name, rows, written, Path(folder))
            elif count is not None:
                written.row_count = count
            else:
                written.row_count = sum(batch.num_rows for batch in rows)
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

    def _close(self) -> None:
        """End what the run opened elsewhere, and delete its rows from the disk.
        Safe to call twice."""
        folders = (self._folder, self._writing)
        self._folder = self._writing = None
        self._files.clear()
        for folder in folders:
            if folder is not None:
                shutil.rmtree(folder.name, ignore_errors=True)
                folder.cleanup()
        session, self._session = self._session, None
        if session is not None:
            on_spark.close(session)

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

    def _file(self, key: str, request: dict[str, Any]) -> Path:
        """The rows of one read on disk, asked for once per run."""
        if key not in self._files:
            if self._client is None:
                raise WorkflowError("Tables can only be read while the workflow runs.")
            if self._folder is None:
                self._folder = _new_folder()
            into = Path(self._folder.name) / f"read-{len(self._files)}"
            self._files[key] = self._client.read(request, into)
        return self._files[key]

    def _fetch(self, key: str, request: dict[str, Any]) -> Any:
        if key in self._cache:
            return self._cache[key]
        import pyarrow as pa
        import pyarrow.parquet as pq

        file = self._file(key, request)
        if file.suffix == ".parquet":
            with pq.ParquetFile(file) as parquet:
                table = pa.Table.from_batches(
                    self._that_fit(parquet.iter_batches()), schema=parquet.schema_arrow
                )
        else:
            with pa.ipc.open_stream(file) as reader:
                table = reader.read_all()
        self._cache[key] = table
        return table

    def _that_fit(self, batches: Iterable[Any]) -> Iterator[Any]:
        """Stop with advice where the job would run out of memory and be killed."""
        room = int(get_effective_memory_mb() * 1024 * 1024 * MEMORY_SHARE)
        held = self._held
        for batch in batches:
            held += batch.nbytes
            if held > room:
                raise WorkflowError(
                    "This table does not fit in the memory of the run. Read only what you "
                    "need with ctx.sql, or use ctx.open to work on it from disk."
                )
            yield batch
        self._held = held

    def _stage(self, name: str, rows: Any, written: WrittenOutput, folder: Path) -> None:
        if self._client is None:
            raise WorkflowError("Results can only be written while the workflow runs.")
        file = folder / f"{name}.parquet"
        written.row_count = write_parquet(rows, file, self._max_table_bytes)
        self._client.stage(name, file, written.to_dict())


def _lookup(values: dict[str, str], what: str, name: str, default: str | None) -> str:
    if name in values:
        return values[name]
    if default is not None:
        return default
    raise KeyError(
        f"No {what} named {name!r}. Configured {what}s: {', '.join(sorted(values)) or '(none)'}"
    )


def _new_folder() -> tempfile.TemporaryDirectory[str]:
    return tempfile.TemporaryDirectory(
        prefix=FOLDER.format(pid=os.getpid()), ignore_cleanup_errors=True
    )


def sweep_folders() -> None:
    """Delete what runs left that were killed without a chance to clean up. In
    the all-in-one image they share a disk, which would fill up."""
    for folder in Path(tempfile.gettempdir()).glob(FOLDER.format(pid="*") + "*"):
        owner = re.match(FOLDER.format(pid=r"(\d+)"), folder.name)
        if not owner:
            continue
        try:
            os.kill(int(owner[1]), 0)
        except ProcessLookupError:
            shutil.rmtree(folder, ignore_errors=True)
        except OSError:
            continue  # Alive, and somebody else's.


def write_parquet(rows: Any, file: Path, most: int | None = None) -> int:
    """Write batches as they come, in row groups a reader can skip; count them.
    Stops at ``most`` bytes: storage would refuse the file, after it had filled
    the disk."""
    import pyarrow as pa
    import pyarrow.parquet as pq

    count = 0
    waiting: list[Any] = []
    with pq.ParquetWriter(file, rows.schema, compression="zstd") as writer:

        def flush() -> None:
            if waiting:
                # Twice: a little over one group stays one, not one and a crumb.
                writer.write_table(
                    pa.Table.from_batches(waiting, schema=rows.schema),
                    row_group_size=2 * GROUP_ROWS,
                )
                waiting.clear()
                if most is not None and file.stat().st_size > most:
                    raise WorkflowError(
                        f"This table is larger than {most // 1_000_000:,} MB as a file, the most "
                        "one output may be. Write fewer rows or columns, or split it."
                    )

        for batch in rows:
            count += batch.num_rows
            waiting.append(batch)
            if (
                sum(b.num_rows for b in waiting) >= GROUP_ROWS
                or sum(b.nbytes for b in waiting) >= GROUP_BYTES
            ):
                flush()
        flush()
    return count


def to_reader(table: Any, name: str, folder: Path) -> Any:
    """Any of the accepted shapes as a stream of batches with usable column
    names. What can be larger than memory is never loaded whole."""
    import pyarrow as pa
    import pyarrow.dataset as ds

    if type(table).__name__ == "LazyFrame" and hasattr(table, "collect_batches"):
        table = _lazy_reader(table)
    elif type(table).__name__ == "LazyFrame" and hasattr(table, "sink_parquet"):
        # An older polars streams only to disk, where the rows then lie twice.
        lazy = folder / "lazy.parquet"
        table.sink_parquet(lazy)
        table = ds.dataset(lazy, format="parquet")
    if isinstance(table, pa.RecordBatchReader):
        reader = table
    elif isinstance(table, ds.Dataset):
        reader = table.scanner().to_reader()
    elif hasattr(table, "to_arrow_reader"):  # a DuckDB relation
        reader = table.to_arrow_reader(GROUP_ROWS)
    else:
        reader = to_arrow(table, name).to_reader()
    names = _column_names(reader.schema.names, name)
    # pandas adds its own schema notes; readers have no use for them.
    schema = pa.schema(
        [column.with_name(new) for column, new in zip(reader.schema, names, strict=True)]
    )
    return pa.RecordBatchReader.from_batches(
        schema,
        (pa.RecordBatch.from_arrays(batch.columns, schema=schema) for batch in reader),
    )


def _lazy_reader(table: Any) -> Any:
    """The streaming result of a polars LazyFrame, piece by piece."""
    import pyarrow as pa

    # Of a frame without rows: every piece then has the same types.
    schema = table.limit(0).collect().to_arrow().schema
    return pa.RecordBatchReader.from_batches(
        schema,
        (
            batch
            for piece in table.collect_batches(chunk_size=GROUP_ROWS)
            for batch in piece.to_arrow().cast(schema).to_batches()
        ),
    )


def _column_names(raw: Iterable[Any], name: str) -> list[str]:
    names = [str(column).strip() for column in raw]
    if not names:
        raise WorkflowError(f"{name}: the table has no columns.")
    folded = [column.lower() for column in names]
    if "" in folded or len(set(folded)) != len(folded):
        raise WorkflowError(
            f"{name}: every column needs its own name (upper and lower case count as the same)."
        )
    return names


def to_arrow(table: Any, name: str) -> Any:
    """A table held in memory, in any of the accepted shapes, as Arrow."""
    import pyarrow as pa

    if isinstance(table, pa.Table):
        arrow = table
    elif isinstance(table, list):
        if not table or not all(isinstance(row, Mapping) for row in table):
            raise WorkflowError(f"{name}: a list must hold at least one row, each a dict.")
        # Every key, not only those of the first row, which Arrow goes by.
        keys = list(dict.fromkeys(str(key) for row in table for key in row))
        arrow = pa.Table.from_pylist([{k: row.get(k) for k in keys} for row in table])
    elif hasattr(table, "to_arrow"):  # polars
        arrow = table.to_arrow()
    elif type(table).__module__.split(".")[0] == "pandas" and hasattr(table, "columns"):
        arrow = pa.Table.from_pandas(table, preserve_index=False)
    else:
        raise WorkflowError(
            f"{name}: ctx.write() takes an Arrow table, a pandas or polars DataFrame, "
            f"a DuckDB relation, a Spark DataFrame, or a list of dicts, not {type(table).__name__}."
        )
    return arrow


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
