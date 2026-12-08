"""Serve Classifyre answers over the Delta Sharing protocol.

A tool that only speaks Delta Sharing (pandas' ``delta_sharing``, Spark, the
Power BI connector) gets its tables from this bridge, and the bridge gets them
from Classifyre through one person's SQL connection. So every rule Classifyre
applies to that person applies here too: masks, row filters, the shared
datasets they may read, the connection's expiry, and the read record.

This is an example you run yourself, not part of Classifyre. It is one file on
purpose: read it before you run it.

How a read goes:

1. The tool sends ``POST …/tables/<t>/query`` with a bearer token the bridge
   issued (``--new-token``).
2. The bridge runs the table's SQL (from the config) over the SQL connection,
   TLS verified, and writes the answer to a Parquet file.
3. It answers with the protocol's NDJSON: the schema and one signed link to
   that file, which works for ``link_seconds`` and needs no token.

Run it::

    uv run --with "psycopg[binary]" --with pyarrow python classifyre_delta_bridge.py \\
        --config bridge.json

Every table is a query, so a table is an answer: its rows are bounded by the
connection's limits (10,000 rows by default), and it is computed again when its
cached answer is older than ``cache_seconds``. No time travel, no change data
feed, no predicate pushdown: hints are ignored, as the protocol allows.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import ssl
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit

import pyarrow as pa
import pyarrow.parquet as pq

log = logging.getLogger("bridge")

PREFIX = "/delta-sharing"


# ── Config ───────────────────────────────────────────────────────────────


@dataclass
class Config:
    listen_host: str
    listen_port: int
    public_url: str
    tls_cert: str | None
    tls_key: str | None
    #: SHA-256 (hex) of each recipient token; the tokens themselves are not kept.
    token_hashes: set[str]
    #: share → schema → table → SQL run over the connection.
    shares: dict[str, dict[str, dict[str, str]]]
    conninfo: dict[str, Any]
    link_seconds: int
    cache_seconds: int
    #: Key for the file links; random per start unless given.
    link_key: bytes

    @classmethod
    def load(cls, path: Path) -> Config:
        raw = json.loads(path.read_text())
        listen = str(raw.get("listen", "0.0.0.0:8443"))
        host, port = listen.rsplit(":", 1)
        sql = raw["classifyre"]
        password = os.environ.get(sql.get("password_env", "CLASSIFYRE_SQL_PASSWORD"), "")
        if not password:
            raise SystemExit(f"Set {sql.get('password_env', 'CLASSIFYRE_SQL_PASSWORD')}.")
        ca = (path.parent / sql["ca"]).resolve()
        tls = raw.get("tls") or {}
        return cls(
            listen_host=host,
            listen_port=int(port),
            public_url=str(raw["public_url"]).rstrip("/"),
            tls_cert=str((path.parent / tls["cert"]).resolve()) if tls.get("cert") else None,
            tls_key=str((path.parent / tls["key"]).resolve()) if tls.get("key") else None,
            token_hashes={str(h).lower() for h in raw.get("recipient_token_sha256", [])},
            shares=raw["shares"],
            conninfo={
                "host": sql["host"],
                "port": int(sql.get("port", 5432)),
                "dbname": sql["database"],
                "user": sql["user"],
                "password": password,
                # verify-ca: the connection's CA, from Classifyre's Connect dialog.
                "sslmode": "verify-ca",
                "sslrootcert": str(ca),
                "connect_timeout": 15,
                "application_name": "classifyre-delta-bridge",
            },
            link_seconds=int(raw.get("link_seconds", 900)),
            cache_seconds=int(raw.get("cache_seconds", 60)),
            link_key=(
                bytes.fromhex(os.environ["BRIDGE_LINK_KEY"])
                if os.environ.get("BRIDGE_LINK_KEY")
                else secrets.token_bytes(32)
            ),
        )


# ── Answers: SQL over the connection → Parquet ───────────────────────────


def spark_type(arrow_type: pa.DataType) -> str:
    """The Delta (Spark JSON) name of an Arrow type; text for anything else."""
    if pa.types.is_int64(arrow_type):
        return "long"
    if pa.types.is_int32(arrow_type):
        return "integer"
    if pa.types.is_int16(arrow_type):
        return "short"
    if pa.types.is_int8(arrow_type):
        return "byte"
    if pa.types.is_float64(arrow_type):
        return "double"
    if pa.types.is_float32(arrow_type):
        return "float"
    if pa.types.is_boolean(arrow_type):
        return "boolean"
    if pa.types.is_date(arrow_type):
        return "date"
    if pa.types.is_timestamp(arrow_type):
        return "timestamp"
    if pa.types.is_decimal(arrow_type):
        return f"decimal({arrow_type.precision},{arrow_type.scale})"
    if pa.types.is_binary(arrow_type):
        return "binary"
    return "string"


def _normalise(table: pa.Table) -> pa.Table:
    """Types every Delta reader knows: text for nulls and odd types, UTC
    microseconds for timestamps (Delta's ``timestamp``)."""
    columns = []
    for field in table.schema:
        column = table[field.name]
        kind = spark_type(field.type)
        if kind == "string" and not pa.types.is_string(field.type):
            column = column.cast(pa.string()) if not pa.types.is_null(field.type) else (
                pa.array([None] * len(table), pa.string())
            )
        elif kind == "timestamp":
            column = column.cast(pa.timestamp("us", tz="UTC"))
        columns.append(column)
    return pa.Table.from_arrays(columns, names=table.column_names)


@dataclass
class Answer:
    version: int
    path: Path
    file_id: str
    size: int
    rows: int
    schema: pa.Schema
    made: float


class Answers:
    """Runs each table's SQL over the connection; keeps the answer a while."""

    def __init__(self, config: Config, folder: Path) -> None:
        self.config = config
        self.folder = folder
        self._cache: dict[tuple[str, str, str], Answer] = {}
        self._lock = threading.Lock()

    def sql(self, share: str, schema: str, table: str) -> str | None:
        return self.config.shares.get(share, {}).get(schema, {}).get(table)

    def get(self, share: str, schema: str, table: str) -> Answer:
        key = (share, schema, table)
        with self._lock:
            cached = self._cache.get(key)
            if cached and time.time() - cached.made < self.config.cache_seconds:
                return cached
            answer = self._run(key)
            self._cache[key] = answer
            self._sweep()
            return answer

    def _run(self, key: tuple[str, str, str]) -> Answer:
        import psycopg

        sql = self.sql(*key)
        assert sql is not None
        with psycopg.connect(**self.config.conninfo) as conn, conn.cursor() as cursor:
            cursor.execute(sql)
            names = [d.name for d in cursor.description or []]
            rows = cursor.fetchall()
        table = _normalise(pa.Table.from_pylist([dict(zip(names, r)) for r in rows]))
        if not names:
            raise RuntimeError("The query returned no columns.")
        if table.num_columns == 0:  # no rows: keep the columns, as text
            table = pa.table({n: pa.array([], pa.string()) for n in names})
        file_id = uuid.uuid4().hex
        path = self.folder / f"{file_id}.parquet"
        pq.write_table(table, path)
        log.info("%s: %d rows over the SQL connection", ".".join(key), table.num_rows)
        return Answer(
            version=int(time.time()),
            path=path,
            file_id=file_id,
            size=path.stat().st_size,
            rows=table.num_rows,
            schema=table.schema,
            made=time.time(),
        )

    def _sweep(self) -> None:
        """Drop files whose links have expired and that no cache entry holds."""
        live = {a.path for a in self._cache.values()}
        horizon = time.time() - self.config.link_seconds - self.config.cache_seconds
        for path in self.folder.glob("*.parquet"):
            if path not in live and path.stat().st_mtime < horizon:
                path.unlink(missing_ok=True)

    def file(self, file_id: str) -> Path | None:
        path = self.folder / f"{file_id}.parquet"
        return path if file_id.isalnum() and path.is_file() else None


# ── Signed file links ────────────────────────────────────────────────────


def sign(key: bytes, file_id: str, expires: int) -> str:
    mac = hmac.new(key, f"{file_id}:{expires}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(mac).decode().rstrip("=")


def check_signature(key: bytes, file_id: str, expires: str, signature: str) -> bool:
    if not expires.isdigit() or int(expires) < time.time():
        return False
    return hmac.compare_digest(sign(key, file_id, int(expires)), signature)


# ── The protocol ─────────────────────────────────────────────────────────


def metadata_line(answer: Answer, name: str) -> dict[str, Any]:
    schema = {
        "type": "struct",
        "fields": [
            {"name": f.name, "type": spark_type(f.type), "nullable": True, "metadata": {}}
            for f in answer.schema
        ],
    }
    return {
        "metaData": {
            "id": hashlib.sha256(name.encode()).hexdigest()[:32],
            "name": name,
            "format": {"provider": "parquet"},
            "schemaString": json.dumps(schema),
            "partitionColumns": [],
            "configuration": {},
            "numFiles": 1,
            "size": answer.size,
        }
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "classifyre-delta-bridge/1"
    config: Config
    answers: Answers

    def log_message(self, fmt: str, *args: Any) -> None:  # one quiet line per call
        log.debug("%s %s", self.address_string(), fmt % args)

    # helpers
    def _send(self, status: int, body: bytes, kind: str, headers: dict[str, str] | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, status: int, value: Any, headers: dict[str, str] | None = None) -> None:
        self._send(status, json.dumps(value).encode(), "application/json", headers)

    def _error(self, status: int, code: str, message: str) -> None:
        self._json(status, {"errorCode": code, "message": message})

    def _ndjson(self, lines: list[dict[str, Any]], version: int) -> None:
        body = "".join(json.dumps(line) + "\n" for line in lines).encode()
        self._send(
            200,
            body,
            "application/x-ndjson; charset=utf-8",
            {"Delta-Table-Version": str(version), "Delta-Sharing-Capabilities": "responseformat=parquet"},
        )

    def _authorised(self) -> bool:
        header = self.headers.get("Authorization", "")
        token = header[7:].strip() if header.lower().startswith("bearer ") else ""
        digest = hashlib.sha256(token.encode()).hexdigest()
        if token and any(hmac.compare_digest(digest, h) for h in self.config.token_hashes):
            return True
        self._error(401, "UNAUTHENTICATED", "Missing or unknown bearer token.")
        return False

    # routing
    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        self._route("GET")

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            self.rfile.read(min(length, 1_000_000))  # hints are ignored
        self._route("POST")

    def _route(self, method: str) -> None:
        url = urlsplit(self.path)
        if not url.path.startswith(PREFIX + "/"):
            return self._error(404, "NOT_FOUND", "Not a Delta Sharing path.")
        parts = [unquote(p) for p in url.path[len(PREFIX) + 1 :].split("/") if p]
        try:
            if parts[:1] == ["files"] and len(parts) == 2 and method == "GET":
                return self._file(parts[1], parse_qs(url.query))
            if not self._authorised():
                return None
            return self._protocol(method, parts)
        except Exception as exc:  # the tool gets a short message, the log the rest
            log.exception("request failed")
            first = str(exc).strip().splitlines()[0][:200] if str(exc).strip() else type(exc).__name__
            return self._error(500, "INTERNAL_ERROR", first)

    def _protocol(self, method: str, parts: list[str]) -> None:
        shares = self.config.shares
        if parts == ["shares"]:
            return self._json(200, {"items": [{"name": s} for s in shares]})
        if len(parts) < 2 or parts[0] != "shares" or parts[1] not in shares:
            return self._error(404, "NOT_FOUND", "No such share.")
        share = parts[1]
        schemas = shares[share]
        rest = parts[2:]
        if rest == []:
            return self._json(200, {"share": {"name": share}})
        if rest == ["schemas"]:
            return self._json(200, {"items": [{"name": s, "share": share} for s in schemas]})
        if rest == ["all-tables"]:
            return self._json(
                200,
                {
                    "items": [
                        {"name": t, "schema": s, "share": share}
                        for s, tables in schemas.items()
                        for t in tables
                    ]
                },
            )
        if len(rest) < 2 or rest[0] != "schemas" or rest[1] not in schemas:
            return self._error(404, "NOT_FOUND", "No such schema.")
        schema = rest[1]
        if rest[2:] == ["tables"]:
            return self._json(
                200, {"items": [{"name": t, "schema": schema, "share": share} for t in schemas[schema]]}
            )
        if len(rest) != 5 or rest[2] != "tables" or rest[3] not in schemas[schema]:
            return self._error(404, "NOT_FOUND", "No such table.")
        table, action = rest[3], rest[4]
        name = f"{share}.{schema}.{table}"
        answer = self.answers.get(share, schema, table)
        if action == "version":
            return self._send(200, b"", "text/plain", {"Delta-Table-Version": str(answer.version)})
        protocol = {"protocol": {"minReaderVersion": 1}}
        if action == "metadata" and method == "GET":
            return self._ndjson([protocol, metadata_line(answer, name)], answer.version)
        if action == "query" and method == "POST":
            expires = int(time.time()) + self.config.link_seconds
            link = (
                f"{self.config.public_url}{PREFIX}/files/{answer.file_id}"
                f"?expires={expires}&sig={sign(self.config.link_key, answer.file_id, expires)}"
            )
            file_line = {
                "file": {
                    "url": link,
                    "id": answer.file_id,
                    "partitionValues": {},
                    "size": answer.size,
                    "stats": json.dumps({"numRecords": answer.rows}),
                    "expirationTimestamp": expires * 1000,
                }
            }
            return self._ndjson([protocol, metadata_line(answer, name), file_line], answer.version)
        return self._error(404, "NOT_FOUND", "Unknown table action.")

    def _file(self, file_id: str, query: dict[str, list[str]]) -> None:
        expires = (query.get("expires") or [""])[0]
        signature = (query.get("sig") or [""])[0]
        if not check_signature(self.config.link_key, file_id, expires, signature):
            return self._error(403, "FORBIDDEN", "The link is wrong or has expired.")
        path = self.answers.file(file_id)
        if path is None:
            return self._error(404, "NOT_FOUND", "The file is gone; ask for the table again.")
        data = path.read_bytes()
        range_header = self.headers.get("Range", "")
        if range_header.startswith("bytes="):
            start_text, _, end_text = range_header[6:].partition("-")
            if start_text:
                start = int(start_text)
                end = min(int(end_text), len(data) - 1) if end_text else len(data) - 1
            else:  # a suffix: the last N bytes (a Parquet footer)
                start, end = max(0, len(data) - int(end_text)), len(data) - 1
            return self._send(
                206,
                data[start : end + 1],
                "application/octet-stream",
                {"Content-Range": f"bytes {start}-{end}/{len(data)}", "Accept-Ranges": "bytes"},
            )
        return self._send(200, data, "application/octet-stream", {"Accept-Ranges": "bytes"})


# ── Command line ─────────────────────────────────────────────────────────


def new_token() -> None:
    token = secrets.token_urlsafe(32)
    print(f"token (give it to the recipient, once): {token}")
    print(f"sha256 (put it in recipient_token_sha256): {hashlib.sha256(token.encode()).hexdigest()}")


def make_cert(folder: Path, hosts: list[str]) -> None:
    """A CA and a server certificate for a lab (needs ``cryptography``)."""
    import datetime
    import ipaddress

    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.x509.oid import NameOID

    folder.mkdir(parents=True, exist_ok=True)
    now = datetime.datetime.now(datetime.UTC)
    ca_key = ec.generate_private_key(ec.SECP256R1())
    ca_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Delta bridge lab CA")])
    ca = (
        x509.CertificateBuilder()
        .subject_name(ca_name)
        .issuer_name(ca_name)
        .public_key(ca_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now)
        .not_valid_after(now + datetime.timedelta(days=90))
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .sign(ca_key, hashes.SHA256())
    )
    key = ec.generate_private_key(ec.SECP256R1())
    names: list[x509.GeneralName] = []
    for host in hosts:
        try:
            names.append(x509.IPAddress(ipaddress.ip_address(host)))
        except ValueError:
            names.append(x509.DNSName(host))
    cert = (
        x509.CertificateBuilder()
        .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, hosts[0])]))
        .issuer_name(ca_name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now)
        .not_valid_after(now + datetime.timedelta(days=90))
        .add_extension(x509.SubjectAlternativeName(names), critical=False)
        .sign(ca_key, hashes.SHA256())
    )
    pem = serialization.Encoding.PEM
    (folder / "ca.pem").write_bytes(ca.public_bytes(pem))
    (folder / "server.pem").write_bytes(cert.public_bytes(pem))
    (folder / "server.key").write_bytes(
        key.private_bytes(
            pem, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
        )
    )
    print(f"wrote {folder}/ca.pem, server.pem, server.key for {', '.join(hosts)}")


def serve(config: Config) -> None:
    folder = Path(tempfile.mkdtemp(prefix="delta-bridge-"))
    Handler.config = config
    Handler.answers = Answers(config, folder)
    server = ThreadingHTTPServer((config.listen_host, config.listen_port), Handler)
    scheme = "http"
    if config.tls_cert and config.tls_key:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(config.tls_cert, config.tls_key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        scheme = "https"
    else:
        log.warning("No TLS configured: bearer tokens travel in clear. Use it only in a lab.")
    log.info(
        "Serving %d share(s) at %s://%s:%d%s (public: %s%s)",
        len(config.shares),
        scheme,
        config.listen_host,
        config.listen_port,
        PREFIX,
        config.public_url,
        PREFIX,
    )
    server.serve_forever()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--config", type=Path, help="bridge.json")
    parser.add_argument("--new-token", action="store_true", help="print a recipient token")
    parser.add_argument("--make-cert", type=Path, metavar="DIR", help="write a lab CA and cert")
    parser.add_argument("--host", action="append", default=[], help="name for --make-cert")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if args.new_token:
        return new_token()
    if args.make_cert:
        return make_cert(args.make_cert, args.host or ["localhost"])
    if not args.config:
        parser.error("--config is required")
    serve(Config.load(args.config))


if __name__ == "__main__":
    main()
