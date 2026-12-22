"""Every file format SQL claims to read, scanned and queried.

What a query returns and what a scan records are two readings of one file, and
everything downstream trusts the second: the catalog, a SQL connection (which
serves a table only with its recorded columns) and column masks (which go by the
column a finding names). These tests hold the two together for each format in
``FILE_FORMATS``; a new format fails here until it has a case.
"""

from __future__ import annotations

import asyncio
import json
import re
from pathlib import Path
from typing import Any

import duckdb
import pytest

from src.pipeline.detector_pipeline import DetectorPipeline
from src.query.runner import run_query
from src.sources.local_folder.source import LocalFolderSource
from src.utils.sql_files import (
    FILE_FORMATS,
    FORMATS_BY_EXTENSION,
    FORMATS_BY_MIME_TYPE,
    scan_reader_state,
    sql_file_format,
)

SECRET = "AKIAIOSFODNN7EXAMPLE"
_ROWS = f"SELECT * FROM (VALUES (1, '{SECRET}', 12.50::DECIMAL(8,2))) t(id, token, amount)"


def _copy(path: Path, options: str, rows: str = _ROWS, extension: str | None = None) -> None:
    conn = duckdb.connect()
    try:
        if extension:
            conn.execute(f"INSTALL {extension}")
            conn.execute(f"LOAD {extension}")
        conn.execute(f"COPY ({rows}) TO '{path}' ({options})")
    finally:
        conn.close()


def _spatial(path: Path, driver: str) -> None:
    point = f"SELECT 1 AS id, '{SECRET}' AS token, ST_Point(1, 2) AS geom"
    _copy(path, f"FORMAT GDAL, DRIVER '{driver}'", point, extension="spatial")


def _dbf(path: Path) -> None:
    _spatial(path.with_suffix(".shp"), "ESRI Shapefile")
    for part in path.parent.glob(f"{path.stem}.*"):
        if part.suffix != ".dbf":
            part.unlink()


def _geojson(path: Path) -> None:
    feature = {
        "type": "Feature",
        "properties": {"id": 1, "token": SECRET},
        "geometry": {"type": "Point", "coordinates": [1, 2]},
    }
    path.write_text(json.dumps({"type": "FeatureCollection", "features": [feature]}))


def _workbook(path: Path) -> None:
    """A title, two sheets that share a column, a header of two lines."""
    import openpyxl

    book = openpyxl.Workbook()
    book.active.title = "Q1.2026"
    for row in (["Quarterly export"], [], ["id", "Access\nKey"], [1, SECRET], [2, "none"]):
        book.active.append(row)
    book.create_sheet("Late")
    for row in (["ACCESS KEY", "paid"], [SECRET, True]):
        book["Late"].append(row)
    book.save(path)


#: file name → (format, writer, the column the secret is in).
CASES: dict[str, tuple[str, Any, str]] = {
    "plain.csv": ("csv", lambda p: _copy(p, "HEADER"), "token"),
    "colon.csv": ("csv", lambda p: p.write_text(f"id,aws:token\n1,{SECRET}\n"), "aws:token"),
    "semicolon.csv": ("csv", lambda p: p.write_text(f"id;token\n1;{SECRET}\n"), "token"),
    "title.csv": ("csv", lambda p: p.write_text(f"Export\nid,token\n1,{SECRET}\n2,x\n"), "token"),
    "tabs.tsv": ("tsv", lambda p: _copy(p, "HEADER, DELIMITER '\t'"), "token"),
    "lines.jsonl": ("jsonl", lambda p: _copy(p, "FORMAT json"), "token"),
    "lines.ndjson": ("jsonl", lambda p: _copy(p, "FORMAT json"), "token"),
    "array.json": ("json", lambda p: _copy(p, "FORMAT json, ARRAY true"), "token"),
    "object.json": (
        "json",
        lambda p: p.write_text(json.dumps({"id": 1, "token": SECRET})),
        "token",
    ),
    "nested.json": (
        "json",
        lambda p: p.write_text(json.dumps([{"id": 1, "auth": {"token": SECRET}}])),
        "auth",
    ),
    "columns.parquet": ("parquet", lambda p: _copy(p, "FORMAT parquet"), "token"),
    "records.avro": ("avro", lambda p: _copy(p, "FORMAT avro", extension="avro"), "token"),
    "places.geojson": ("geojson", _geojson, "token"),
    "places.fgb": ("fgb", lambda p: _spatial(p, "FlatGeobuf"), "token"),
    "table.dbf": ("dbf", _dbf, "token"),
    "book.xlsx": ("xlsx", _workbook, "Access Key"),
}


def _recipe(path: Path) -> dict[str, Any]:
    return {
        "type": "LOCAL_FOLDER",
        "required": {"path": str(path)},
        "masked": {},
        "optional": {},
        "sampling": {"strategy": "ALL"},
        "detectors": [{"type": "SECRETS", "enabled": True}],
    }


async def _scan(path: Path) -> dict[str, Any]:
    """Two passes, as ``main.py`` runs them; assets by object key."""
    recipe = _recipe(path)
    source = LocalFolderSource(recipe, source_id="s", runner_id="r")
    pipeline = DetectorPipeline.from_recipe(recipe, source, runner_id="r")
    try:
        assert not pipeline.init_warnings, pipeline.init_warnings
        source.set_discovery_only(True)
        stubs: list[Any] = []
        async for batch in source.extract_raw():
            stubs.extend(batch)
        source.set_discovery_only(False)
        done = await pipeline.process(stubs)
        return {asset.metadata["object_key"]: asset for asset in done}
    finally:
        pipeline.close()
        source.cleanup()


def _file_request(
    folder: Path, name: str, fmt: str, optional: dict[str, Any] | None = None
) -> dict[str, Any]:
    recipe = {
        "type": "LOCAL_FOLDER",
        "required": {"path": str(folder)},
        **({"optional": optional} if optional else {}),
    }
    return {
        "runId": "r",
        "sql": "SELECT * FROM files.local.t",
        "maxRows": 10,
        "timeoutSeconds": 60,
        "sources": [{"alias": "files", "sourceId": "s", "recipe": recipe}],
        "tables": [
            {
                "source": "files",
                "schema": "local",
                "table": "t",
                "location": {"kind": "file", "format": fmt, "objectKey": name},
            }
        ],
    }


def _query_columns(
    folder: Path, name: str, fmt: str, optional: dict[str, Any] | None = None
) -> list[str]:
    payload, _ = run_query(_file_request(folder, name, fmt, optional))
    assert payload["status"] == "success", payload
    return [column["name"] for column in payload["columns"]]


@pytest.fixture(scope="module")
def scanned(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict[str, Any]]:
    folder = tmp_path_factory.mktemp("sql-files")
    for name, (_, write, _) in CASES.items():
        write(folder / name)
    return folder, asyncio.run(_scan(folder))


def test_every_format_sql_reads_has_a_case() -> None:
    assert {fmt for fmt, _, _ in CASES.values()} == FILE_FORMATS


@pytest.mark.parametrize("name", CASES)
def test_scan_records_the_columns_a_query_returns(
    scanned: tuple[Path, dict[str, Any]], name: str
) -> None:
    folder, assets = scanned
    recorded = [column["name"] for column in assets[name].metadata.get("columns", [])]
    assert recorded == _query_columns(folder, name, CASES[name][0])


@pytest.mark.parametrize("name", CASES)
def test_a_finding_names_the_column_it_is_in(
    scanned: tuple[Path, dict[str, Any]], name: str
) -> None:
    """What column masks go by: without it a data reader reads the value."""
    _, assets = scanned
    columns = {
        (finding.metadata or {}).get("tabular_column_name") for finding in assets[name].findings
    }
    assert columns == {CASES[name][2]}


def test_a_json_file_that_is_no_table_is_still_scanned(tmp_path: Path) -> None:
    (tmp_path / "broken.json").write_text(f'{{"token": "{SECRET}", oops')
    [asset] = asyncio.run(_scan(tmp_path)).values()
    assert asset.findings
    assert not asset.metadata.get("columns")


def test_a_large_line_file_is_described_from_whole_lines(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(LocalFolderSource, "SCHEMA_HEAD_BYTES", 64)
    rows = "".join(f"{i},value-{i}\n" for i in range(500))
    (tmp_path / "big.csv").write_text("id,name\n" + rows)
    [asset] = asyncio.run(_scan(tmp_path)).values()
    assert [(c["name"], c["type"]) for c in asset.metadata["columns"]] == [
        ("id", "BIGINT"),
        ("name", "VARCHAR"),
    ]


def test_files_scanned_before_are_read_again_once() -> None:
    """Else the scan cache skips an unchanged file and it never gets columns."""
    assert scan_reader_state({"object_key": "a.csv", "mime_type": "text/csv"})
    assert scan_reader_state({"object_key": "a.json", "mime_type": "application/json"})
    assert not scan_reader_state({"object_key": "a.parquet"})
    assert not scan_reader_state({"object_key": "a.pdf", "mime_type": "application/pdf"})
    assert not scan_reader_state({"object_key": "a.zip#b.csv"})
    assert not scan_reader_state({"table_name": "orders"})


@pytest.mark.parametrize(
    ("constant", "expected"),
    [("FILE_FORMATS", FORMATS_BY_MIME_TYPE), ("FILE_FORMATS_BY_EXTENSION", FORMATS_BY_EXTENSION)],
)
def test_api_and_cli_agree_on_which_files_sql_reads(
    constant: str, expected: dict[str, str]
) -> None:
    source = (Path(__file__).parents[2] / "api" / "src" / "data-query" / "sql-names.ts").read_text(
        encoding="utf-8"
    )
    block = re.search(rf"const {constant}: Record<string, string> = \{{(.*?)\}};", source, re.S)
    assert block, constant
    entries = re.findall(r"^\s*'?([^':\n]+)'?:\s*'([^']+)',", block.group(1), re.M)
    assert dict(entries) == expected


#: Each reads the first of the two names as a pattern the second one matches.
PATTERN_NAMES = [("report_[2026]", "report_2"), ("a*c", "abc"), ("a?c", "abc")]


@pytest.mark.parametrize("name", ["plain.csv", "tabs.tsv", "array.json", "lines.jsonl"])
@pytest.mark.parametrize(("asked", "other"), PATTERN_NAMES)
def test_a_file_name_is_never_a_pattern(tmp_path: Path, name: str, asked: str, other: str) -> None:
    _, write, _ = CASES[name]
    suffix = Path(name).suffix
    write(tmp_path / f"{asked}{suffix}")
    (tmp_path / f"{other}{suffix}").write_text('{"wrong": 1}\n')
    fmt = sql_file_format(None, name)
    assert fmt is not None
    assert _query_columns(tmp_path, f"{asked}{suffix}", fmt) != ["wrong"]
    (tmp_path / f"{asked}{suffix}").unlink()
    with pytest.raises(AssertionError):
        _query_columns(tmp_path, f"{asked}{suffix}", fmt)


@pytest.mark.parametrize(("asked", "other"), PATTERN_NAMES)
def test_a_workbook_name_is_never_a_pattern(tmp_path: Path, asked: str, other: str) -> None:
    _, write, _ = CASES["book.xlsx"]
    write(tmp_path / f"{other}.xlsx")
    with pytest.raises(AssertionError, match="could not be found"):
        _query_columns(tmp_path, f"{asked}.xlsx", "xlsx")
    write(tmp_path / f"{asked}.xlsx")
    assert _query_columns(tmp_path, f"{asked}.xlsx", "xlsx")


@pytest.mark.parametrize("name", ["book.xlsx", "plain.csv", "places.geojson"])
def test_a_file_outside_the_folder_is_refused(tmp_path: Path, name: str) -> None:
    folder = tmp_path / "in"
    folder.mkdir()
    CASES[name][1](tmp_path / name)
    (folder / name).symlink_to(tmp_path / name)
    fmt = sql_file_format(None, name)
    assert fmt is not None
    for key in (name, f"../{name}"):
        with pytest.raises(AssertionError, match="outside the source's folder"):
            _query_columns(folder, key, fmt)


@pytest.mark.parametrize("name", ["book.xlsx", "plain.csv", "columns.parquet", "lines.jsonl"])
@pytest.mark.parametrize("root", ["dir_[1]", "all*", "what?"])
def test_a_folder_s_own_name_is_no_pattern_either(tmp_path: Path, name: str, root: str) -> None:
    folder, other = tmp_path / root, tmp_path / {"dir_[1]": "dir_1"}.get(root, f"{root[:-1]}x")
    fmt = sql_file_format(None, name)
    assert fmt is not None
    for made in (folder, other):
        made.mkdir()
    (other / name).write_text("wrong\n1\n")
    CASES[name][1](folder / name)
    assert _query_columns(folder, name, fmt) != ["wrong"]


@pytest.mark.parametrize("name", ["book.xlsx", "plain.csv"])
def test_a_link_out_of_the_folder_leads_only_where_a_folder_may_be(
    tmp_path: Path, name: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    mounted, private = tmp_path / "data", tmp_path / "private"
    folder = mounted / "in"
    fmt = sql_file_format(None, name)
    assert fmt is not None
    for made in (mounted, folder, mounted / "shared", private):
        made.mkdir()
    for place in (mounted / "shared", private):
        CASES[name][1](place / name)
    (folder / f"shared-{name}").symlink_to(mounted / "shared" / name)
    (folder / f"private-{name}").symlink_to(private / name)
    monkeypatch.setenv("CLASSIFYRE_QUERY_LOCAL_ROOTS", str(mounted))
    follow = {"traversal": {"follow_symlinks": True}}
    if name == "book.xlsx":  # read before DuckDB's own wall is up
        assert _query_columns(folder, f"shared-{name}", fmt, follow)
    with pytest.raises(AssertionError, match="a link to a folder that queries may not read"):
        _query_columns(folder, f"private-{name}", fmt, follow)


@pytest.mark.parametrize("key", ["sales_[2026]", "a*/orders", "what?"])
def test_an_iceberg_folder_that_reads_as_a_pattern_is_refused(tmp_path: Path, key: str) -> None:
    from src.query.connectors import object_storage
    from src.query.connectors.base import BindingError, TableLocation
    from src.utils.lakehouse_storage import local_table_storage

    class _Source:
        def instance(self) -> Any:
            return self

        def _lakehouse_storage(self) -> Any:
            return local_table_storage(tmp_path)

    binding = object_storage.ObjectStorageBinding(_Source())  # type: ignore[arg-type]
    binding.load = lambda *_: None  # type: ignore[method-assign]
    location = TableLocation(kind="lakehouse", format="iceberg", object_key=key)
    with pytest.raises(BindingError, match="Iceberg table in a folder with"):
        binding.relation(None, location)
    # Delta's reader takes the folder as it is.
    delta = TableLocation(kind="lakehouse", format="delta", object_key=key)
    assert binding.relation(None, delta) == f"delta_scan('{tmp_path / key}')"


def test_a_workbook_over_a_limit_is_not_read_twice(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from src.query.connectors import object_storage
    from src.query.connectors.arrow import ConnectorError
    from src.query.session import (
        QueryRequest,
        QuerySession,
        QueryTimeoutError,
        StickyDuckDbState,
    )
    from src.utils.workbook import WorkbookError, WorkbookLimitError, WorkbookTimeoutError

    CASES["book.xlsx"][1](tmp_path / "book.xlsx")
    raised: list[WorkbookError] = []
    read: list[str] = []
    original = object_storage.workbook_relation

    def relation(conn: Any, uri: str, *rest: Any) -> str:
        read.append(uri)
        if raised:
            raise raised[0]
        return original(conn, uri, *rest)

    monkeypatch.setattr(object_storage, "workbook_relation", relation)
    sticky = StickyDuckDbState()

    def ask() -> Any:
        request = QueryRequest.from_dict(_file_request(tmp_path, "book.xlsx", "xlsx"))
        with QuerySession(request, sticky=sticky) as session:
            return session.run()

    try:
        ask()
        for error, code, reads in (
            (WorkbookLimitError("It has too many rows."), "connector_limit", 1),
            (WorkbookTimeoutError("It took too long."), "timeout", 1),
            # What may be the connection's fault gets a new one, once.
            (WorkbookError("It is damaged."), "source_unavailable", 2),
        ):
            raised[:] = [error]
            read.clear()
            with pytest.raises((ConnectorError, QueryTimeoutError)) as failed:
                ask()
            assert len(read) == reads
            if code == "timeout":
                assert isinstance(failed.value, QueryTimeoutError)
            else:
                assert isinstance(failed.value, ConnectorError)
                assert failed.value.code == code
                assert str(error) in str(failed.value)
                named = str(failed.value).startswith("Failed to read files.local.t: ")
                assert named is (code == "connector_limit")
            raised.clear()
            ask()
    finally:
        sticky.close()
