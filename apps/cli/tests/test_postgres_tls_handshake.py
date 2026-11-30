"""Real TLS handshakes by both PostgreSQL clients: psycopg2 (scans) and DuckDB (queries).

The server speaks just enough of the protocol: it answers the TLS request,
makes the handshake, and then refuses the sign-in with a message of its own.
A client that gets that message accepted the certificate.
"""

from __future__ import annotations

import shutil
import socket
import ssl
import struct
import subprocess
import threading
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import pytest

pytestmark = pytest.mark.skipif(shutil.which("openssl") is None, reason="needs openssl")

ACCEPTED = "the certificate was accepted"
REFUSED = "certificate verify failed"
WRONG_HOST = "does not match host name"


def _error_response(message: str) -> bytes:
    fields = (("S", "FATAL"), ("V", "FATAL"), ("C", "28000"), ("M", message))
    body = b"".join(key.encode() + value.encode() + b"\0" for key, value in fields) + b"\0"
    return b"E" + struct.pack("!I", len(body) + 4) + body


class _Server:
    """A PostgreSQL server as far as its certificate, for ``localhost`` only."""

    def __init__(self, certificate: Path, key: Path) -> None:
        self._context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self._context.load_cert_chain(certificate, key)
        self._listener = socket.create_server(("127.0.0.1", 0))
        self.port = int(self._listener.getsockname()[1])
        threading.Thread(target=self._serve, daemon=True).start()

    def _serve(self) -> None:
        while True:
            try:
                connection, _ = self._listener.accept()
            except OSError:
                return
            with connection:
                connection.settimeout(10)
                try:
                    self._answer(connection)
                except OSError:  # the client refused the certificate (ssl.SSLError too)
                    pass

    def _answer(self, connection: socket.socket) -> None:
        connection.recv(8)  # SSLRequest
        connection.sendall(b"S")
        with self._context.wrap_socket(connection, server_side=True) as secure:
            secure.recv(4096)  # the startup message
            secure.sendall(_error_response(ACCEPTED))

    def close(self) -> None:
        self._listener.close()


@pytest.fixture(scope="module")
def certificates(tmp_path_factory: pytest.TempPathFactory) -> Path:
    folder = tmp_path_factory.mktemp("tls")

    def openssl(*args: str) -> None:
        subprocess.run(["openssl", *args], cwd=folder, check=True, capture_output=True)

    (folder / "openssl.cnf").write_text(
        "[req]\ndistinguished_name=dn\n[dn]\n[ca]\nbasicConstraints=critical,CA:TRUE\n"
        "keyUsage=critical,keyCertSign,cRLSign\n[server]\nsubjectAltName=DNS:localhost\n"
    )
    new_key = ["-newkey", "rsa:2048", "-nodes", "-config", "openssl.cnf"]
    for name in ("ca", "other"):
        files = ["-keyout", f"{name}.key", "-out", f"{name}.crt"]
        subject = ["-subj", f"/CN=Test {name}", "-extensions", "ca", "-days", "2"]
        openssl("req", "-x509", *new_key, *subject, *files)
    openssl("req", *new_key, "-subj", "/CN=localhost", "-keyout", "tls.key", "-out", "tls.csr")
    signed_by = ["-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-days", "2"]
    extensions = ["-extfile", "openssl.cnf", "-extensions", "server"]
    openssl("x509", "-req", "-in", "tls.csr", *signed_by, *extensions, "-out", "tls.crt")
    return folder


@pytest.fixture
def server(certificates: Path) -> Iterator[_Server]:
    running = _Server(certificates / "tls.crt", certificates / "tls.key")
    yield running
    running.close()


def _scan(recipe: dict[str, Any]) -> str:
    """What a scan's connection ends with."""
    pytest.importorskip("psycopg2")
    from src.sources.postgresql.source import PostgreSQLSource

    source = PostgreSQLSource(recipe)
    try:
        source._connect("shop")
    except Exception as exc:
        return str(exc)
    finally:
        source.cleanup()
    raise AssertionError("the server never lets anyone in")


def _query(recipe: dict[str, Any]) -> str:
    """What a query's connection ends with."""
    duckdb = pytest.importorskip("duckdb")
    from src.query.bindings import SourceBinding, TableLocation
    from src.utils.duckdb_engine import load_extension

    with duckdb.connect() as conn:
        try:
            load_extension(conn, "postgres")
        except Exception as exc:
            pytest.skip(f"DuckDB's postgres extension is unavailable here: {exc}")
        binding = SourceBinding("shop_db", 0, recipe, "src-1")
        location = TableLocation(kind="catalog", database="shop", schema="public", table="t")
        try:
            binding.relation(conn, location)
        except Exception as exc:
            return str(exc)
        finally:
            binding.close()
    raise AssertionError("the server never lets anyone in")


@pytest.mark.parametrize("connect", [_scan, _query], ids=["scan", "query"])
@pytest.mark.parametrize(
    "case",
    [
        ("verify-full", "ca", "localhost", ACCEPTED),
        ("verify-full", "ca", "127.0.0.1", WRONG_HOST),
        ("verify-full", "other", "localhost", REFUSED),
        ("verify-full", None, "localhost", REFUSED),  # public roots only
        ("verify-ca", "ca", "localhost", ACCEPTED),
        ("verify-ca", "ca", "127.0.0.1", ACCEPTED),  # does not check the name
        ("verify-ca", "other", "localhost", REFUSED),
        ("require", "ca", "localhost", ACCEPTED),
        ("require", "other", "localhost", REFUSED),
        ("require", None, "localhost", ACCEPTED),  # only encrypts
    ],
)
def test_both_clients_check_the_server_the_same_way(
    server: _Server,
    certificates: Path,
    monkeypatch: pytest.MonkeyPatch,
    connect: Callable[[dict[str, Any]], str],
    case: tuple[str, str | None, str, str],
) -> None:
    mode, ca, host, expected = case
    monkeypatch.delenv("PGSSLROOTCERT", raising=False)
    monkeypatch.setattr("src.utils.postgres_tls._operator_root_exists", lambda: False)
    pem = (certificates / f"{ca}.crt").read_text() if ca else ""
    recipe = {
        "type": "POSTGRESQL",
        "required": {"host": host, "port": server.port},
        "masked": {"username": "reader", "password": "s3cret", "ssl_ca": pem},
        "optional": {"connection": {"ssl_mode": mode}, "scope": {}},
        "sampling": {"strategy": "RANDOM"},
    }
    message = connect(recipe)
    assert expected in message
    assert "s3cret" not in message
    assert "classifyre-postgres-ca-" not in message  # nor the CA's file
