"""How a PostgreSQL source checks the server, for scans and SQL queries alike.

Both go through libpq (psycopg2, and DuckDB's ``postgres`` scanner), which
reads trusted certificates from a *file* only. One helper decides the
parameters for both, so a query never checks less than the scan did.
"""

from __future__ import annotations

import os
import ssl
import tempfile
import threading
from pathlib import Path

from .tls import system_ca_bundle

#: Modes in which libpq checks the certificate when it has a root. The weaker
#: ones never get one: with a root, ``prefer`` and ``allow`` answer a bad
#: certificate by connecting without TLS.
_CHECKING_MODES = frozenset({"require", "verify-ca", "verify-full"})


class PostgresTlsError(ValueError):
    """The TLS settings of a PostgreSQL source cannot work as they are."""


def _normalised_pem(pem: str | None) -> str | None:
    """A pasted PEM with real newlines, checked to hold certificates."""
    text = (pem or "").replace("\\n", "\n").replace("\r\n", "\n").strip()
    if not text:
        return None
    try:
        ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT).load_verify_locations(cadata=text)
    except (ssl.SSLError, ValueError):
        raise PostgresTlsError(
            "The CA certificate of this PostgreSQL source is not a valid PEM certificate. "
            "Paste the whole block, with its BEGIN CERTIFICATE and END CERTIFICATE lines."
        ) from None
    return text + "\n"


def _operator_root_exists() -> bool:
    """A root libpq finds on its own, mounted by whoever runs the install."""
    if os.environ.get("PGSSLROOTCERT"):
        return True
    return Path("~/.postgresql/root.crt").expanduser().exists()


class PostgresTls:
    """``sslmode`` and ``sslrootcert`` of one source.

    The CA file is private to this process's user and kept until
    :meth:`close`, since parallel readers reconnect.
    """

    def __init__(self, ssl_mode: str | None, ca_pem: str | None) -> None:
        self._mode = str(ssl_mode or "prefer")
        self._ca_pem = ca_pem
        self._ca_path: str | None = None
        self._lock = threading.Lock()

    def params(self) -> dict[str, str]:
        """The libpq parameters; raises :class:`PostgresTlsError`."""
        params = {"sslmode": self._mode}
        if self._mode not in _CHECKING_MODES:
            return params
        root = self._ca_file()
        if root is None and self._mode != "require" and not _operator_root_exists():
            if self._mode == "verify-ca":
                # Public roots without a host name check would accept any
                # certificate anyone can get (libpq refuses that pair too).
                raise PostgresTlsError(
                    "SSL mode verify-ca needs the server's CA certificate. Add it to this "
                    "PostgreSQL source, or use verify-full if a public certificate authority "
                    "issued the server's certificate."
                )
            root = system_ca_bundle()
            if root is None:  # pragma: no cover - certifi is always installed
                raise PostgresTlsError(
                    "SSL mode verify-full found no trusted certificates here. Add the server's "
                    "CA certificate to this PostgreSQL source."
                )
        if root is not None:
            params["sslrootcert"] = root
        return params

    def _ca_file(self) -> str | None:
        with self._lock:
            if self._ca_path is None:
                text = _normalised_pem(self._ca_pem)
                if text is None:
                    return None
                fd, path = tempfile.mkstemp(prefix="classifyre-postgres-ca-", suffix=".pem")
                with os.fdopen(fd, "w", encoding="utf-8") as handle:
                    handle.write(text)
                self._ca_path = path
            return self._ca_path

    def close(self) -> None:
        with self._lock:
            if self._ca_path is not None:
                Path(self._ca_path).unlink(missing_ok=True)
                self._ca_path = None
