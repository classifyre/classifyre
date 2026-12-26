"""Results of workflows that are kept as tables of a database."""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Any

import pytest

pa = pytest.importorskip("pyarrow")
import pyarrow.parquet as pq  # noqa: E402

from src import main  # noqa: E402
from src.notebook.cli import run_request  # noqa: E402
from src.query.connectors.base import BindingError, TableLocation  # noqa: E402
from src.query.connectors.postgres import PostgresBinding  # noqa: E402
from src.sources.databricks.source import DatabricksSource  # noqa: E402
from src.sources.workflow import source as workflow_source  # noqa: E402
from src.utils.duckdb_engine import connect  # noqa: E402
from src.workflow import tables  # noqa: E402

from .test_query_postgres_relatives import _Source  # noqa: E402
from .test_workflow import BUILD, Api, api, request  # noqa: E402, F401


def _sent(rows_format: str, file: Path) -> bytes:
    body = tables.rows_as(rows_format, file)()
    return b"".join(body) if rows_format == "csv" else body.read()


def test_rows_for_postgres_keep_empty_texts_and_missing_values_apart(tmp_path: Path) -> None:
    file = tmp_path / "t.parquet"
    pq.write_table(
        pa.table(
            {
                "text": ["", None, 'say "hi"\nthere'],
                "n": pa.array([1, None, 3], pa.int64()),
                "at": pa.array([dt.datetime(2026, 1, 2, 3, 4, tzinfo=dt.UTC), None, None]),
                "raw": [b"\x01\xff", None, b""],
                "tags": [["a", "b"], None, []],
            }
        ),
        file,
    )
    lines = _sent("csv", file).decode()
    assert lines.startswith('"","1","2026-01-02 03:04:00+00","\\x01FF","[""a"",""b""]"\n,,,,\n')
    assert lines.endswith('"say ""hi""\nthere","3",,"\\x","[]"\n')


def test_rows_are_sent_again_from_the_start(tmp_path: Path) -> None:
    file = tmp_path / "t.parquet"
    pq.write_table(pa.table({"n": [1, 2]}), file)
    opened = tables.rows_as("csv", file)
    assert b"".join(opened()) == b"".join(opened()) == b'"1"\n"2"\n'


def test_databricks_gets_only_types_spark_reads(tmp_path: Path) -> None:
    plain = tmp_path / "plain.parquet"
    pq.write_table(pa.table({"n": [1]}), plain)
    assert _sent("parquet", plain) == plain.read_bytes()

    file = tmp_path / "t.parquet"
    pq.write_table(
        pa.table(
            {
                "n": [1],
                "time": pa.array([dt.time(1, 2, 3)]),
                "ns": pa.array([1_700_000_000_000_000_000], pa.timestamp("ns")),
            }
        ),
        file,
    )
    sent = pq.read_table(pa.BufferReader(_sent("parquet", file)))
    assert sent.column_names == ["n", "time", "ns"]
    assert sent.column("time").to_pylist() == ["01:02:03"]
    assert sent.schema.field("ns").type.unit == "us"


def test_an_unknown_format_is_refused(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="xml"):
        tables.rows_as("xml", tmp_path / "t")


@pytest.mark.usefixtures("api")
def test_a_run_sends_its_rows_to_the_api_when_a_database_keeps_them(
    api: Api,  # noqa: F811
) -> None:
    api.rows = "csv"
    response = run_request(request(api, BUILD))
    assert response.error is None
    # The table is made from these columns before any row is sent.
    assert [c["name"] for c in api.announced[0]["columns"]] == ["region", "amount"]
    assert api.sent == [b'"EU","1"\n"US","2"\n']
    assert api.uploads == {}
    assert api.staged["totals"][0]["rowCount"] == 2


RESULT = {"database": "shop", "schema": "classifyre_results", "table": "t_1"}


def test_only_the_api_opens_tables_of_the_results_schema() -> None:
    binding = PostgresBinding(_Source())  # type: ignore[arg-type]
    binding._attached["shop"] = "pg"
    place = {"kind": "catalog", **RESULT}
    with pytest.raises(BindingError, match="cannot be queried"):
        binding.relation(None, TableLocation.from_dict(place))
    stored = TableLocation.from_dict({**place, "storedIn": "results"})
    assert '"classifyre_results"."t_1"' in binding.relation(None, stored)


def test_a_scan_copies_a_table_once_and_cleans_up(monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[tuple[dict[str, Any], dict[str, Any]]] = []

    def copy(recipe: dict[str, Any], place: dict[str, Any], into: Path) -> Path:
        asked.append((recipe, place))
        pq.write_table(pa.table({"email": ["a@example.com"]}), into)
        return into

    monkeypatch.setattr(workflow_source, "read_table", copy)
    source = workflow_source.WorkflowSource(
        {
            "type": "WORKFLOW",
            "required": {
                "files": [{"name": "totals", "table": RESULT, "version": "1"}],
                "storage": {"type": "POSTGRESQL", "required": {"host": "db"}},
            },
            "masked": {"password": "pw"},
        },
        source_id="s",
        runner_id="r",
    )
    refs = list(source._list_objects())
    assert refs[0].size > 0
    with source._open_object_range_reader(refs[0]) as reader:
        assert pq.read_table(reader).num_rows == 1
    assert asked == [
        (
            {
                "type": "POSTGRESQL",
                "required": {"host": "db"},
                "masked": {"password": "pw"},
            },
            RESULT,
        )
    ]
    folder = Path(source._copies.name)
    source.cleanup()
    assert not folder.exists()


def test_the_storage_test_reads_its_table_back(monkeypatch: pytest.MonkeyPatch) -> None:
    def refused(*_: Any) -> Path:
        raise RuntimeError("Shop: permission denied")

    monkeypatch.setattr(tables, "read_table", refused)
    result: dict[str, Any] = {"status": "SUCCESS", "message": "ok"}
    main._check_storage({"table": RESULT}, {"type": "POSTGRESQL"}, result)
    assert result["status"] == "FAILURE"
    assert "permission denied" in result["message"]


def test_databricks_scans_leave_results_of_workflows_out() -> None:
    source = object.__new__(DatabricksSource)
    source._schema_denylist = set  # type: ignore[method-assign]
    source._schema_allowlist = set  # type: ignore[method-assign]
    assert source._schema_allowed("main", "sales")
    assert not source._schema_allowed("main", "classifyre_results")


def test_a_table_is_read_by_its_own_name(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    places: list[TableLocation] = []

    def relation(_self: Any, _conn: Any, place: TableLocation) -> str:
        places.append(place)
        return "(SELECT 1 AS n)"

    monkeypatch.setattr(PostgresBinding, "relation", relation)
    recipe = {"type": "POSTGRESQL", "required": {"host": "db", "port": 5432}, "masked": {}}
    file = tables.read_table(recipe, RESULT, tmp_path / "t.parquet")
    assert connect().execute(f"SELECT n FROM '{file}'").fetchall() == [(1,)]
    assert (places[0].schema, places[0].stored_in) == ("classifyre_results", "results")
