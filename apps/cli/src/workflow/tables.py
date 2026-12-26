"""Results of workflows that are kept as tables of a database.

The job holds no sign-in to that database: it sends its rows to the API in the
format the API asks for (:func:`rows_as`), which writes them. A scan and the
test of a storage do hold one, and read a table as a query does
(:func:`read_table`).
"""

from __future__ import annotations

import io
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

from ..utils.duckdb_engine import connect, quote_identifier, sql_literal

_BATCH_ROWS = 20_000


def rows_as(rows_format: str, file: Path) -> Callable[[], Any]:
    """What to send of a result's Parquet file: a body to be opened for each try."""
    if rows_format == "csv":
        return lambda: _csv(file)
    if rows_format == "parquet":
        ready = _for_databricks(file)
        return lambda: ready.open("rb")
    raise ValueError(f"Rows cannot be sent as {rows_format!r}.")


def _columns(conn: Any, file: Path) -> list[tuple[str, str]]:
    relation = f"read_parquet({sql_literal(str(file))})"
    return [
        (str(row[0]), str(row[1]))
        for row in conn.execute(f"DESCRIBE SELECT * FROM {relation}").fetchall()
    ]


def _csv(file: Path) -> Iterator[bytes]:
    """The rows as PostgreSQL's ``COPY`` reads them, a piece at a time.

    Every value is quoted and a missing one is not, which is how it tells an
    empty text from none.
    """
    import pyarrow as pa
    import pyarrow.csv as pa_csv

    conn = connect()
    try:
        conn.execute("SET TimeZone = 'UTC'")
        selected = ", ".join(
            f"{_as_text(quote_identifier(name), kind)} AS {quote_identifier(name)}"
            for name, kind in _columns(conn, file)
        )
        reader = conn.sql(
            f"SELECT {selected} FROM read_parquet({sql_literal(str(file))})"
        ).to_arrow_reader(_BATCH_ROWS)
        options = pa_csv.WriteOptions(include_header=False, quoting_style="all_valid")
        for batch in reader:
            piece = io.BytesIO()
            pa_csv.write_csv(pa.Table.from_batches([batch]), piece, options)
            if piece.tell():
                yield piece.getvalue()
    finally:
        conn.close()


def _as_text(column: str, kind: str) -> str:
    if kind == "VARCHAR":
        return column
    if kind == "BLOB":
        return f"'\\x' || hex({column})"
    if kind.endswith("]") or kind.startswith(("STRUCT", "MAP")):
        return f"CAST(to_json({column}) AS VARCHAR)"
    if kind == "TIMESTAMP_NS":
        return f"CAST(CAST({column} AS TIMESTAMP) AS VARCHAR)"
    return f"CAST({column} AS VARCHAR)"


def _for_databricks(file: Path) -> Path:
    """The file with what Spark cannot read changed: times of day become text,
    and nanoseconds microseconds. The same file when there is nothing to change."""
    conn = connect()
    try:
        columns = _columns(conn, file)
        changed = {
            "TIMESTAMP_NS": "TIMESTAMP",
            "TIME": "VARCHAR",
            "TIME WITH TIME ZONE": "VARCHAR",
            "INTERVAL": "VARCHAR",
        }
        casts = [
            f"CAST({quote_identifier(name)} AS {changed[kind]}) AS {quote_identifier(name)}"
            for name, kind in columns
            if kind in changed
        ]
        if not casts:
            return file
        ready = file.with_suffix(".spark.parquet")
        conn.execute(
            f"COPY (SELECT * REPLACE ({', '.join(casts)}) "
            f"FROM read_parquet({sql_literal(str(file))})) "
            f"TO {sql_literal(str(ready))} (FORMAT parquet, COMPRESSION zstd)"
        )
        return ready
    finally:
        conn.close()


def read_table(recipe: dict[str, Any], place: dict[str, Any], into: Path) -> Path:
    """One table, read with the sign-in of the source it is kept in, as a file."""
    from ..query.bindings import SourceBinding
    from ..query.connectors.base import BindingError, TableLocation

    binding = SourceBinding("results", 0, recipe, "")
    conn = connect()
    try:
        relation = binding.relation(
            conn, TableLocation.from_dict({"kind": "catalog", "storedIn": "results", **place})
        )
        conn.execute(
            f"COPY (SELECT * FROM {relation}) TO {sql_literal(str(into))} "
            "(FORMAT parquet, COMPRESSION zstd)"
        )
        return into
    except BindingError as exc:
        raise RuntimeError(f"{binding.label()}: {exc}") from None
    except Exception as exc:
        raise RuntimeError(
            f"{binding.label()}: {binding.explain(exc) or _first_line(exc)}"
        ) from None
    finally:
        conn.close()
        binding.close()


def _first_line(exc: Exception) -> str:
    return (str(exc).strip().splitlines() or [type(exc).__name__])[0][:500]
