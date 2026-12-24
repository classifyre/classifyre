"""A workflow on Spark: what is sent, what comes back, and what is refused
(docs/prd/WF-workflows.md §5b). The server itself is covered by the smoke test."""

from __future__ import annotations

import socket
import sys
import types
from typing import Any

import pytest

pa = pytest.importorskip("pyarrow")
import pyarrow.dataset as ds  # noqa: E402
import pyarrow.parquet as pq  # noqa: E402

from src.sources import get_source  # noqa: E402
from src.sources.spark_connect import source as spark_source  # noqa: E402
from src.workflow import spark  # noqa: E402
from src.workflow.client import WorkflowError  # noqa: E402
from src.workflow.run import (  # noqa: E402
    workflow_context,
    workflow_packages,
    workflow_problem,
    workflow_redactor,
)
from src.workflow.sdk import WorkflowContext  # noqa: E402

SPARK = {"address": "spark.company.com:443", "version": "4.3.0", "token": "spark-token-1"}
RECIPE = {
    "type": "SPARK_CONNECT",
    "required": {"address": "localhost:1", "spark_version": "4.3.0"},
}


class DataFrame:
    """Stands in for pyspark's: the rows, and what was asked of them."""

    def __init__(self, table: Any) -> None:
        self.table = table
        self.sparkSession = self
        self.client = self
        self._plan = self

    def to_proto(self, _client: Any) -> Any:
        return self.table

    def to_table_as_iterator(self, plan: Any, _observations: Any) -> Any:
        yield "the schema"
        for batch in plan.to_batches(max_chunksize=2):
            yield pa.Table.from_batches([batch])

    def limit(self, rows: int) -> DataFrame:
        return DataFrame(self.table.slice(0, rows))

    def toArrow(self) -> Any:  # noqa: N802
        return self.table

    def count(self) -> int:
        return int(self.table.num_rows)


DataFrame.__module__ = "pyspark.sql.connect.dataframe"


def test_only_a_workflow_on_spark_has_a_session() -> None:
    ctx = WorkflowContext(inputs=["orders"])
    with pytest.raises(WorkflowError, match="Runs on"):
        _ = ctx.spark
    with pytest.raises(WorkflowError, match="Runs on"):
        ctx.spark_read("orders")


def test_one_session_and_one_transfer_per_run(monkeypatch: pytest.MonkeyPatch) -> None:
    opened: list[spark.SparkSettings] = []
    closed: list[str] = []
    sent: list[str] = []
    monkeypatch.setattr(spark, "connect", lambda s: opened.append(s) or "session")
    monkeypatch.setattr(spark, "close", closed.append)
    monkeypatch.setattr(spark, "send", lambda _s, name, _d: sent.append(name) or name)
    ctx = workflow_context({"spark": SPARK, "inputs": ["orders"]}, None)
    monkeypatch.setattr(ctx, "open", lambda name: name)
    assert ctx.spark_read("orders") == ctx.spark_read("orders") == "orders"
    assert ctx.spark == "session"
    assert (len(opened), sent) == (1, ["orders"])
    assert opened[0].use_tls
    with pytest.raises(WorkflowError, match="No input named"):
        ctx.spark_read("other")
    ctx._close()
    ctx._close()
    assert closed == ["session"]


def test_the_client_follows_the_source_and_the_token_is_hidden() -> None:
    workflow = {"spark": SPARK, "packages": ["humanize==4.9", "pyspark-client==3.9"]}
    assert workflow_packages(workflow) == (["humanize==4.9"], "pyspark-client==4.3.0")
    assert workflow_packages({"packages": ["humanize"]}) == (["humanize"], None)
    assert "spark-token-1" not in workflow_redactor(workflow).redact("Bearer spark-token-1")


def test_a_table_goes_in_pieces_and_none_is_lost(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    file = tmp_path / "rows.parquet"
    pq.write_table(pa.table({"n": pa.array(range(1000))}), file, row_group_size=100)
    monkeypatch.setattr(spark, "PIECE_ROWS", 250)
    parts = list(spark.pieces("rows", ds.dataset(file)))
    assert len(parts) > 1
    assert max(part.num_rows for part in parts) < 500
    assert pa.concat_tables(parts)["n"].to_pylist() == list(range(1000))


@pytest.mark.parametrize("may_set", [True, False])
def test_a_piece_is_not_left_in_the_memory_of_the_server(
    may_set: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Spark Connect caches what is above its limit until the session ends.
    monkeypatch.setitem(sys.modules, "pyspark", types.ModuleType("pyspark"))
    monkeypatch.setitem(
        sys.modules,
        "pyspark.storagelevel",
        types.SimpleNamespace(StorageLevel=types.SimpleNamespace(DISK_ONLY="disk")),
    )
    settings: dict[str, str] = {}
    sent: list[int] = []

    class Session:
        class conf:  # noqa: N801
            @staticmethod
            def set(key: str, value: str) -> None:
                if not may_set:
                    raise RuntimeError("CONFIG_NOT_AVAILABLE")
                settings[key] = value

        def createDataFrame(self, piece: Any) -> Any:  # noqa: N802
            sent.append(piece.num_rows)
            return types.SimpleNamespace(localCheckpoint=lambda **_: "frame")

    table = pa.table({"id": [1, 2, 3]})
    assert spark.send(Session(), "orders", ds.dataset(table)) == "frame"
    assert sent == [3]
    if may_set:
        limit = int(settings["spark.sql.session.localRelationCacheThreshold"])
        assert 2 * spark.PIECE_BYTES < limit < 128 * 1024 * 1024


def test_an_empty_table_keeps_its_columns(tmp_path: Any) -> None:
    file = tmp_path / "none.parquet"
    pq.write_table(pa.table({"n": pa.array([], pa.int64())}), file)
    (only,) = spark.pieces("none", ds.dataset(file))
    assert (only.num_rows, only.schema.names) == (0, ["n"])


@pytest.mark.parametrize("on_disk", [True, False])
def test_a_table_over_the_limit_is_refused(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch, on_disk: bool
) -> None:
    table = pa.table({"n": pa.array(range(100_000))})
    dataset = ds.dataset(table)
    if on_disk:
        pq.write_table(table, tmp_path / "big.parquet")
        dataset = ds.dataset(tmp_path / "big.parquet")
    monkeypatch.setattr(spark, "MAX_INPUT_BYTES", 1000)
    with pytest.raises(WorkflowError, match=r"big is larger than 1 GB.*ctx\.sql"):
        list(spark.pieces("big", dataset))


def test_types_spark_does_not_have() -> None:
    before = pa.schema(
        [
            ("a", pa.uint64()),
            ("b", pa.time64("us")),
            ("c", pa.timestamp("ns", tz="UTC")),
            ("d", pa.dictionary(pa.int32(), pa.string())),
            ("e", pa.decimal128(38, 2)),
        ]
    )
    assert [str(kind) for kind in spark.spark_schema(before).types] == [
        "decimal128(20, 0)",
        "string",
        "timestamp[us, tz=UTC]",
        "string",
        "decimal128(38, 2)",
    ]


def test_a_result_of_spark_is_streamed_and_a_test_only_counts() -> None:
    table = pa.table({"region": ["EU", "US", "EU"], "n": [1, 2, 3]})
    assert spark.to_reader(DataFrame(table)).read_all().equals(table)

    class Client:
        file: Any = None

        def stage(self, _name: str, file: Any, _written: Any) -> None:
            self.file = pq.read_table(file)

    client = Client()
    ctx = WorkflowContext(outputs=["totals"], kind="run", client=client)  # type: ignore[arg-type]
    ctx.write("totals", DataFrame(table))
    assert client.file.equals(table)

    frame = DataFrame(table)
    frame.to_table_as_iterator = None  # type: ignore[assignment]
    cell = WorkflowContext(outputs=["totals"], kind="cell")
    cell.write("totals", frame)
    assert cell._written_outputs()[0]["rowCount"] == 3


def test_why_a_server_cannot_be_used() -> None:
    with socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        port = server.getsockname()[1]
        address = f"127.0.0.1:{port}"
        plain = spark.SparkSettings(address, "4.3.0", use_tls=False)
        assert "cannot be reached" in spark._why_unreachable(plain)
        server.listen()
        assert "expect TLS" in spark._why_unreachable(plain)


@pytest.mark.parametrize(
    ("over", "says"),
    [
        ({"address": "spark:443/;token=x"}, "not a host and port"),
        ({"version": "4.3.0 --index-url"}, "must look like"),
        ({"databricksClusterId": "a;user_id=b"}, "not a cluster ID"),
        ({"useTls": False}, "in clear"),
    ],
)
def test_settings_that_cannot_be_used_reach_no_server(over: dict[str, Any], says: str) -> None:
    workflow = {"spark": {**SPARK, **over}}
    assert says in str(workflow_problem(workflow))
    with pytest.raises(WorkflowError, match=says):
        spark.connect(spark.SparkSettings.from_dict(workflow["spark"]))
    assert workflow_problem({"spark": SPARK}) is None
    assert workflow_problem({}) is None


@pytest.mark.parametrize(
    ("address", "refused"),
    [
        ("169.254.169.254", True),
        ("::ffff:169.254.169.254", True),
        ("fe80::1%eth0", True),
        ("100.100.100.200", True),
        ("0.0.0.0", True),
        ("10.0.0.7", False),
        ("127.0.0.1", False),
        ("93.184.215.14", False),
    ],
)
def test_a_name_that_leads_to_a_metadata_service_is_refused(
    address: str, refused: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    found = [(0, 0, 0, "", ("10.0.0.1", 0)), (0, 0, 0, "", (address, 0))]
    monkeypatch.setattr(spark.socket, "getaddrinfo", lambda *_a, **_k: found)
    if refused:
        with pytest.raises(WorkflowError, match="cannot be the address"):
            spark._assert_a_server("spark.company.com")
    else:
        spark._assert_a_server("spark.company.com")


def test_a_server_that_restarted_is_named() -> None:
    settings = spark.SparkSettings.from_dict(SPARK)
    lost = "[NO_ACTIVE_SESSION] No active Spark session found. Please create a new Spark session"
    assert "spark.company.com:443 no longer has this run's session" in spark.explain(settings, lost)
    assert spark.explain(settings, "division by zero") == "division by zero"
    # Code without a Spark source may say so for reasons of its own.
    assert spark.explain(None, lost) == lost


def test_the_source_is_tested_but_never_scanned(monkeypatch: pytest.MonkeyPatch) -> None:
    class Session:
        version = "4.1.2"

        def sql(self, _query: str) -> Any:
            return self

        def collect(self) -> None: ...

        def stop(self) -> None: ...

    installed: list[Any] = []

    class Report:
        error = skipped_reason = None

    monkeypatch.setattr(
        spark_source, "install", lambda _p, beside: installed.append(beside) or Report
    )
    monkeypatch.setattr(spark_source, "connect", lambda _s: Session())
    source = get_source(RECIPE)
    result = source.test_connection()
    assert installed == ["pyspark-client==4.3.0"]
    assert result["status"] == "FAILURE"
    assert "runs Spark 4.1.2, the source says 4.3.0" in result["message"]
    Session.version = "4.3.1"
    assert source.test_connection()["status"] == "SUCCESS"

    def refuse(_settings: Any) -> Any:
        raise WorkflowError("Spark refused the token of the source.")

    monkeypatch.setattr(spark_source, "connect", refuse)
    assert source.test_connection()["message"] == "Spark refused the token of the source."

    async def scan() -> None:
        async for _ in source.extract_raw():
            pass

    import asyncio

    with pytest.raises(RuntimeError, match="nothing to scan"):
        asyncio.run(scan())
