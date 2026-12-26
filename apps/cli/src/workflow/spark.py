"""The Spark a workflow runs its heavy work on (docs/prd/WF-workflows.md §5b).

The notebook stays in its own job; only ``ctx.spark`` talks to the server, over
Spark Connect. Tables go there through that connection, already masked: Spark
gets no storage key and nothing of Classifyre's but the rows.
"""

from __future__ import annotations

import ipaddress
import logging
import re
import socket
import ssl
import threading
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

from .client import WorkflowError

logger = logging.getLogger(__name__)

#: What one table may hold in memory on its way to Spark. Tried with 1 GB
#: against a server with a 1.5 GB heap (docs/prd/WF-workflows.md §5b).
MAX_INPUT_BYTES = 1024**3
#: Sent and put on Spark's disk piece by piece, one after the other: the server
#: unpacks a piece into rows of about ten times its size. The whole table at
#: once, or three pieces at a time, ran a 1.5 GB heap out of memory. Rows count
#: too, since narrow ones grow the most.
PIECE_BYTES = 48 * 1024 * 1024
PIECE_ROWS = 1_000_000
#: Above this a client puts a table into the session's cache on the server, which
#: keeps it in memory until the session ends: piece after piece, 1 GB filled a
#: 1.5 GB heap. Below it a piece travels in the request and is gone afterwards.
#: More than a piece, less than the 128 MB a server takes in one message.
INLINE_BYTES = 100 * 1024 * 1024
#: How long a server may take to answer the first call. The client itself would
#: go on trying for ten minutes.
CONNECT_SECONDS = 30
#: Spark drops an idle session by itself; a run does not wait longer to say so.
CLOSE_SECONDS = 20
#: What the client says once the server does not know the session any more.
LOST_SESSION = ("NO_ACTIVE_SESSION", "SESSION_CHANGED", "SESSION_NOT_FOUND", "SESSION_CLOSED")

#: As the schema has them (all_input_sources.json). Checked again here, since
#: each of them becomes part of an address or of an installer's arguments.
ADDRESS = re.compile(r"[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?")
VERSION = re.compile(r"4\.[0-9]{1,2}\.[0-9]{1,2}")
CLUSTER_ID = re.compile(r"[A-Za-z0-9-]{1,64}")
#: Metadata services outside link-local: AWS over IPv6, Alibaba Cloud. The same
#: as in apps/api/src/utils/network-guard.ts.
METADATA_ADDRESSES = {"fd00:ec2::254", "100.100.100.200"}


@dataclass(frozen=True)
class SparkSettings:
    """A ``SPARK_CONNECT`` source's connection, as the API hands it over."""

    address: str
    version: str
    token: str | None = None
    use_tls: bool = True
    ca_certificate: str | None = None
    databricks_cluster_id: str | None = None

    @classmethod
    def from_dict(cls, value: dict[str, Any]) -> SparkSettings:
        return cls(
            address=str(value.get("address") or ""),
            version=str(value.get("version") or ""),
            token=value.get("token") or None,
            use_tls=value.get("useTls") is not False,
            ca_certificate=value.get("caCertificate") or None,
            databricks_cluster_id=value.get("databricksClusterId") or None,
        )

    @property
    def problem(self) -> str | None:
        """Why these settings cannot be used, whatever server is behind them."""
        if not ADDRESS.fullmatch(self.address):
            return "The address of the Spark source is not a host and port."
        if not VERSION.fullmatch(self.version):
            return "The Spark version of the source must look like 4.3.0."
        if self.databricks_cluster_id and not CLUSTER_ID.fullmatch(self.databricks_cluster_id):
            return "The Databricks cluster of the Spark source is not a cluster ID."
        if self.token and not self.use_tls:
            return (
                "This Spark source has a token but no TLS, so the token would travel in clear. "
                "Switch TLS on, or remove the token."
            )
        return None

    @property
    def package(self) -> str:
        """The client that speaks to this server. It is not part of the image:
        few workflows need it, and it follows the server's version."""
        return f"pyspark-client=={self.version}"

    @property
    def host_and_port(self) -> tuple[str, int]:
        host, _, port = self.address.partition(":")
        return host, int(port) if port else (443 if self.use_tls else 15002)


def connect(settings: SparkSettings) -> Any:
    """A session of its own on the server. Fails with what to correct."""
    if settings.problem:
        raise WorkflowError(settings.problem)
    host, port = settings.host_and_port
    _assert_a_server(host)

    import grpc
    from pyspark.sql.connect.client import DefaultChannelBuilder
    from pyspark.sql.connect.session import SparkSession

    class Channel(DefaultChannelBuilder):  # type: ignore[misc]
        """The stock builder trusts public certificates only."""

        def toChannel(self) -> Any:  # noqa: N802 - the client's name
            if settings.use_tls:
                own = settings.ca_certificate
                credentials = grpc.ssl_channel_credentials(own.encode() if own else None)
                if settings.token:
                    credentials = grpc.composite_channel_credentials(
                        credentials, grpc.access_token_call_credentials(settings.token)
                    )
                channel = self._secure_channel(self.endpoint, credentials)
            else:
                channel = self._insecure_channel(self.endpoint)
            try:
                grpc.channel_ready_future(channel).result(timeout=CONNECT_SECONDS)
            except grpc.FutureTimeoutError:
                channel.close()
                raise WorkflowError(_why_unreachable(settings)) from None
            return channel

    url = f"sc://{host}:{port}/;user_agent=classifyre;user_id=classifyre"
    if settings.use_tls:
        url += ";use_ssl=true"
    if settings.databricks_cluster_id:
        url += f";x-databricks-cluster-id={settings.databricks_cluster_id}"
    session = SparkSession.builder.channelBuilder(Channel(url)).create()
    try:
        # The first real call: a refused token shows here, not in a cell.
        session.version  # noqa: B018
    except Exception as exc:
        close(session)
        if "UNAUTHENTICATED" in str(exc) or "PERMISSION_DENIED" in str(exc):
            raise WorkflowError(
                f"Spark at {host}:{port} refused the token of the source."
            ) from None
        raise
    return session


def _assert_a_server(host: str) -> None:
    """Refuse the addresses no Spark has, above all a cloud's metadata service.
    One in a private network is fine: that is where most Spark servers are."""
    try:
        found = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        return  # Connecting says better what is wrong with the name.
    for *_, address in found:
        ip = ipaddress.ip_address(str(address[0]).partition("%")[0])
        ip = getattr(ip, "ipv4_mapped", None) or ip
        if (
            ip.is_link_local
            or ip.is_multicast
            or ip.is_unspecified
            or str(ip) in METADATA_ADDRESSES
        ):
            raise WorkflowError(f"{host} ({ip}) cannot be the address of a Spark server.")


def _why_unreachable(settings: SparkSettings) -> str:
    host, port = settings.host_and_port
    where = f"Spark at {host}:{port}"
    try:
        with socket.create_connection((host, port), timeout=5) as plain:
            if not settings.use_tls:
                return f"{where} does not answer as Spark Connect. Does it expect TLS?"
            context = ssl.create_default_context(cadata=settings.ca_certificate)
            context.minimum_version = ssl.TLSVersion.TLSv1_2
            context.set_alpn_protocols(["h2"])
            with context.wrap_socket(plain, server_hostname=host):
                return f"{where} answers, but not as Spark Connect."
    except ssl.SSLCertVerificationError as exc:
        return (
            f"The certificate of {where} is not trusted: {exc.verify_message}. "
            "For a private CA, add its certificate to the source."
        )
    except ssl.SSLError:
        return f"{where} does not speak TLS. Correct the address, or switch TLS off."
    except (OSError, ValueError) as exc:
        return f"{where} cannot be reached ({exc}). Check the address, and that the server runs."


def explain(settings: SparkSettings | None, message: str) -> str:
    """An error of the code; in plain words when the server lost the session,
    which the client reports as if the code had forgotten to open one."""
    if settings is None or not any(code in message for code in LOST_SESSION):
        return message
    host, port = settings.host_and_port
    return (
        f"Spark at {host}:{port} no longer has this run's session. Its server was restarted, "
        "often because it ran out of memory. Run the workflow again; if this happens again, "
        "give the Spark server more memory."
    )


def close(session: Any) -> None:
    """End the session and all it still does. Never holds a run up: a server
    that is gone would be called again and again."""

    def stop() -> None:
        try:
            session.stop()
        except Exception as exc:
            logger.warning("The Spark session could not be closed (%s).", type(exc).__name__)

    thread = threading.Thread(target=stop, daemon=True)
    thread.start()
    thread.join(CLOSE_SECONDS)


def is_spark_frame(table: Any) -> bool:
    return type(table).__name__ == "DataFrame" and type(table).__module__.startswith("pyspark.")


def send(session: Any, name: str, dataset: Any) -> Any:
    """A table on disk as a Spark DataFrame, kept on Spark's disk for the session."""
    from pyspark.storagelevel import StorageLevel

    try:
        session.conf.set("spark.sql.session.localRelationCacheThreshold", str(INLINE_BYTES))
    except Exception as exc:
        # A managed Spark may not let a session choose. It has the memory.
        logger.info("Spark keeps its own cache setting (%s).", type(exc).__name__)
    frame = None
    for piece in pieces(name, dataset):
        part = session.createDataFrame(piece).localCheckpoint(
            eager=True, storageLevel=StorageLevel.DISK_ONLY
        )
        frame = part if frame is None else frame.unionAll(part)
    return frame


def pieces(name: str, dataset: Any) -> Iterator[Any]:
    """The table as Arrow tables of a size a small server takes; one empty
    table when it has no rows, for its columns."""
    import pyarrow as pa

    # Said before minutes of sending, where the file leaves no doubt: its own
    # figure can be well above what the rows take.
    known = sum(
        group.total_byte_size
        for fragment in dataset.get_fragments()
        for group in getattr(fragment, "row_groups", None) or []
    )
    if known > 2 * MAX_INPUT_BYTES:
        raise WorkflowError(_too_large(name))
    schema = spark_schema(dataset.schema)
    waiting: list[Any] = []
    held = rows = total = 0
    sent = False
    # Without reading ahead: Spark is slower than the disk, and most of the file
    # would wait in this job's memory.
    for batch in dataset.to_batches(batch_readahead=0, fragment_readahead=0, use_threads=False):
        if not batch.num_rows:
            continue
        waiting.append(batch)
        held += batch.nbytes
        total += batch.nbytes
        if total > MAX_INPUT_BYTES:
            raise WorkflowError(_too_large(name))
        rows += batch.num_rows
        if held >= PIECE_BYTES or rows >= PIECE_ROWS:
            yield pa.Table.from_batches(waiting, schema=dataset.schema).cast(schema)
            waiting, held, rows, sent = [], 0, 0, True
    if waiting or not sent:
        yield pa.Table.from_batches(waiting, schema=dataset.schema).cast(schema)


def _too_large(name: str) -> str:
    return (
        f"{name} is larger than 1 GB, the most ctx.spark_read sends to Spark. Filter or "
        "aggregate it first with ctx.sql, or work on it with ctx.open."
    )


def spark_schema(schema: Any) -> Any:
    """The column types Spark has: it knows no unsigned numbers, no times of
    day and nothing finer than a microsecond."""
    import pyarrow as pa
    import pyarrow.types as t

    def of(kind: Any) -> Any:
        if t.is_uint8(kind):
            return pa.int16()
        if t.is_uint16(kind):
            return pa.int32()
        if t.is_uint32(kind):
            return pa.int64()
        if t.is_uint64(kind):
            return pa.decimal128(20, 0)
        if t.is_time(kind):
            return pa.string()
        if t.is_timestamp(kind) and kind.unit != "us":
            return pa.timestamp("us", tz=kind.tz)
        if t.is_dictionary(kind):
            return of(kind.value_type)
        return kind

    return pa.schema([field.with_type(of(field.type)) for field in schema])


def shape(frame: Any) -> tuple[Any, int]:
    """Columns and row count of a Spark DataFrame, without its rows."""
    return frame.limit(0).toArrow().schema, int(frame.count())


def to_reader(frame: Any) -> Any:
    """The rows of a Spark DataFrame as a stream, so a result may be larger
    than this job's memory."""
    import pyarrow as pa

    schema = frame.limit(0).toArrow().schema
    client = frame.sparkSession.client
    plan = frame._plan.to_proto(client)

    def batches() -> Iterator[Any]:
        for part in client.to_table_as_iterator(plan, {}):
            if isinstance(part, pa.Table):  # the schema comes along as well
                yield from part.cast(schema).to_batches()

    return pa.RecordBatchReader.from_batches(schema, batches())
