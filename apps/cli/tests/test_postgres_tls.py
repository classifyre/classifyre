"""PostgreSQL TLS: a scan and a query must verify the server the same way."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import certifi
import pytest

from src.utils.postgres_tls import PostgresTls, PostgresTlsError


def _ca_pem() -> str:
    """Any readable CA certificate: here, the first public one."""
    end = "-----END CERTIFICATE-----"
    bundle = Path(certifi.where()).read_text()
    start = bundle.index("-----BEGIN CERTIFICATE-----")
    return bundle[start : bundle.index(end) + len(end)] + "\n"


@pytest.fixture(autouse=True)
def _no_ambient_root(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.delenv("PGSSLROOTCERT", raising=False)
    monkeypatch.setenv("HOME", str(tmp_path))


@pytest.mark.parametrize("mode", ["require", "verify-ca", "verify-full"])
def test_a_stored_ca_becomes_a_private_file_until_close(mode: str) -> None:
    pem = _ca_pem()
    tls = PostgresTls(mode, pem)
    params = tls.params()
    path = Path(params["sslrootcert"])
    assert params["sslmode"] == mode
    assert path.read_text() == pem
    assert path.stat().st_mode & 0o077 == 0
    # Parallel readers reconnect: every connection uses the same file.
    assert tls.params() == params
    tls.close()
    assert not path.exists()
    # A scan that reconnects after cleanup gets a new file, not a missing one.
    again = Path(tls.params()["sslrootcert"])
    assert again.exists()
    tls.close()


def test_pasted_newlines_are_normalised() -> None:
    pem = _ca_pem()
    for pasted in (pem.replace("\n", "\\n"), pem.replace("\n", "\r\n"), f"\n  {pem}\n"):
        tls = PostgresTls("verify-full", pasted)
        assert Path(tls.params()["sslrootcert"]).read_text() == pem
        tls.close()


@pytest.mark.parametrize("mode", [None, "", "disable", "allow", "prefer"])
def test_modes_that_may_fall_back_to_plain_text_never_claim_a_check(mode: str | None) -> None:
    # With a root, libpq's `prefer` answers a bad certificate by retrying
    # without TLS: a check that silently turns encryption off.
    assert PostgresTls(mode, _ca_pem()).params() == {"sslmode": mode or "prefer"}


def test_verify_full_without_a_ca_uses_the_public_roots() -> None:
    assert PostgresTls("verify-full", None).params() == {
        "sslmode": "verify-full",
        "sslrootcert": certifi.where(),
    }


def test_verify_ca_without_a_ca_is_refused_in_plain_words() -> None:
    # Public roots without a host name check accept anyone's certificate.
    with pytest.raises(PostgresTlsError) as error:
        PostgresTls("verify-ca", "  ").params()
    assert "CA certificate" in str(error.value)
    assert "verify-full" in str(error.value)
    assert "/" not in str(error.value)  # no file path


@pytest.mark.parametrize(
    "pasted",
    [
        "not a certificate",
        "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----",
        "-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----",
    ],
)
def test_an_unreadable_ca_is_refused_in_plain_words(pasted: str) -> None:
    with pytest.raises(PostgresTlsError, match="not a valid PEM certificate") as error:
        PostgresTls("verify-full", pasted).params()
    assert "MIIB" not in str(error.value)


@pytest.mark.parametrize("mode", ["verify-ca", "verify-full"])
def test_a_root_the_operator_mounted_keeps_working(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, mode: str
) -> None:
    mounted = tmp_path / ".postgresql" / "root.crt"
    mounted.parent.mkdir()
    mounted.write_text(_ca_pem())
    # libpq finds it on its own, exactly as before.
    assert PostgresTls(mode, None).params() == {"sslmode": mode}
    mounted.unlink()
    monkeypatch.setenv("PGSSLROOTCERT", "/etc/corp/root.crt")
    assert PostgresTls(mode, None).params() == {"sslmode": mode}
    # A CA stored on the source is more specific, so it wins.
    tls = PostgresTls(mode, _ca_pem())
    assert "sslrootcert" in tls.params()
    tls.close()


def _recipe(mode: str | None, ca: str | None) -> dict[str, Any]:
    return {
        "type": "POSTGRESQL",
        "required": {"host": "pg.example.test", "port": 5432},
        "masked": {"username": "reader", "password": "s3cret", **({"ssl_ca": ca} if ca else {})},
        "optional": {"connection": {"ssl_mode": mode} if mode else {}, "scope": {}},
        "sampling": {"strategy": "RANDOM"},
    }


def test_the_scan_connects_with_the_stored_ca(monkeypatch: pytest.MonkeyPatch) -> None:
    from src.sources.postgresql.source import PostgreSQLSource

    seen: dict[str, Any] = {}

    class _Connection:
        autocommit = False

        def close(self) -> None:
            return None

    class _Psycopg2:
        def connect(self, **kwargs: Any) -> _Connection:
            seen.update(kwargs)
            return _Connection()

    monkeypatch.setattr(
        "src.sources.postgresql.source.require_module", lambda **_kwargs: _Psycopg2()
    )
    pem = _ca_pem()
    source = PostgreSQLSource(_recipe("verify-full", pem))
    source._get_cached_connection("shop")
    ca_file = Path(seen["sslrootcert"])
    assert seen["sslmode"] == "verify-full"
    assert ca_file.read_text() == pem
    source.cleanup()
    assert not ca_file.exists()


class _RecordingConn:
    def __init__(self) -> None:
        self.statements: list[str] = []

    def execute(self, sql: str) -> _RecordingConn:
        self.statements.append(sql)
        return self

    def fetchall(self) -> list[tuple[str]]:
        # What a new attachment asks: the query mode, then the server's version.
        return [("COPY" if "current_setting" in self.statements[-1] else "PostgreSQL 17.2",)]


def _attach(
    monkeypatch: pytest.MonkeyPatch, mode: str | None, ca: str | None
) -> tuple[Any, list[str]]:
    from src.query.bindings import SourceBinding, TableLocation
    from src.query.connectors import base as connectors_base

    monkeypatch.setattr(connectors_base, "load_extension", lambda *_args: None)
    binding = SourceBinding("shop_db", 0, _recipe(mode, ca), "src-1")
    conn = _RecordingConn()
    for database in ("shop", "crm"):
        location = TableLocation(kind="catalog", database=database, schema="public", table="orders")
        binding.relation(conn, location)
    return binding, [sql for sql in conn.statements if sql.startswith("ATTACH")]


def test_the_query_attaches_with_the_stored_ca(monkeypatch: pytest.MonkeyPatch) -> None:
    pem = _ca_pem()
    binding, statements = _attach(monkeypatch, "verify-full", pem)
    files = {
        match.group(1)
        for statement in statements
        if (match := re.search(r"sslrootcert=''([^']+)''", statement))
    }
    assert len(statements) == 2 and len(files) == 1  # one file for every database
    assert all("sslmode=''verify-full''" in statement for statement in statements)
    ca_file = Path(files.pop())
    assert ca_file.read_text() == pem
    binding.close()
    assert not ca_file.exists()


def test_the_query_says_what_is_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    from src.query.bindings import BindingError

    with pytest.raises(BindingError, match="needs the server's CA certificate"):
        _attach(monkeypatch, "verify-ca", None)


def test_the_default_mode_is_unchanged(monkeypatch: pytest.MonkeyPatch) -> None:
    binding, statements = _attach(monkeypatch, None, None)
    assert "sslmode=''prefer''" in statements[0]
    assert "sslrootcert" not in statements[0]
    binding.close()


class _RefusingConn:
    """Fails as DuckDB does: the whole connection string, then libpq's reason."""

    # A host with several addresses: one reason each, and any may be the one
    # that matters.
    reasons = (
        'connection to server at "pg.example.test" (::1) failed: Connection refused',
        'server certificate for "db" does not match host name "pg.example.test"',
    )

    def execute(self, sql: str) -> None:
        dsn = sql.removeprefix("ATTACH '").rsplit("' AS ", 1)[0].replace("''", "'")
        raise RuntimeError(
            f'IO Error: Unable to connect to Postgres at "{dsn}": {chr(10).join(self.reasons)}'
        )


def test_a_refused_connection_says_why_without_the_connection_string(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from src.query.bindings import BindingError, SourceBinding, TableLocation
    from src.query.connectors import base as connectors_base

    monkeypatch.setattr(connectors_base, "load_extension", lambda *_args: None)
    binding = SourceBinding("shop_db", 0, _recipe("verify-full", _ca_pem()), "src-1")
    location = TableLocation(kind="catalog", database="shop", schema="public", table="orders")
    with pytest.raises(BindingError) as error:
        binding.relation(_RefusingConn(), location)
    assert str(error.value) == "; ".join(_RefusingConn.reasons)
    binding.close()


def test_any_other_attach_error_is_left_as_it_is(monkeypatch: pytest.MonkeyPatch) -> None:
    from src.query.bindings import SourceBinding, TableLocation
    from src.query.connectors import base as connectors_base

    class _Broken:
        def execute(self, sql: str) -> None:
            raise RuntimeError("Catalog Error: something else")

    monkeypatch.setattr(connectors_base, "load_extension", lambda *_args: None)
    binding = SourceBinding("shop_db", 0, _recipe(None, None), "src-1")
    location = TableLocation(kind="catalog", database="shop", schema="public", table="orders")
    with pytest.raises(RuntimeError, match="something else"):
        binding.relation(_Broken(), location)
