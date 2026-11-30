"""How a PostgreSQL source checks the server, for scans and SQL queries alike.

Both go through libpq (psycopg2, and DuckDB's ``postgres`` scanner), which
reads trusted certificates from a *file* only. One helper decides the
parameters for both, so a query never checks less than the scan did.
"""

from __future__ import annotations

import os
import ssl
from pathlib import Path

from .tls import CaFile, system_ca_bundle

#: Modes in which libpq checks the certificate when it has a root. The weaker
#: ones never get one: with a root, ``prefer`` and ``allow`` answer a bad
#: certificate by connecting without TLS.
_CHECKING_MODES = frozenset({"require", "verify-ca", "verify-full"})


class PostgresTlsError(ValueError):
    """The TLS settings of a PostgreSQL source cannot work as they are."""


def _check_pem(pem: str) -> None:
    """Refuses what libpq could not read, without naming its file."""
    try:
        ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT).load_verify_locations(cadata=pem)
    except (ssl.SSLError, ValueError):
        raise PostgresTlsError(
            "The CA certificate of this PostgreSQL source is not a valid PEM certificate. "
            "Paste the whole block, with its BEGIN CERTIFICATE and END CERTIFICATE lines."
        ) from None


def _operator_root_exists() -> bool:
    """A root libpq finds on its own, mounted by whoever runs the install."""
    if os.environ.get("PGSSLROOTCERT"):
        return True
    return Path("~/.postgresql/root.crt").expanduser().exists()


class PostgresTls:
    """``sslmode`` and ``sslrootcert`` of one source, until :meth:`close`."""

    def __init__(self, ssl_mode: str | None, ca_pem: str | None) -> None:
        self._mode = str(ssl_mode or "prefer")
        self._ca = CaFile("postgres", ca_pem)

    def params(self) -> dict[str, str]:
        """The libpq parameters; raises :class:`PostgresTlsError`."""
        params = {"sslmode": self._mode}
        if self._mode not in _CHECKING_MODES:
            return params
        if self._ca.pem:
            _check_pem(self._ca.pem)
        root = self._ca.path()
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

    def close(self) -> None:
        self._ca.close()
