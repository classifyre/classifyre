"""TLS helpers shared by scans and SQL queries."""

from __future__ import annotations

import os
import tempfile
import threading
from pathlib import Path


def normalise_pem(pem: str | None) -> str:
    """A pasted PEM with real newlines and one at the end; empty without one."""
    text = (pem or "").replace("\\n", "\n").replace("\r\n", "\n").strip()
    return f"{text}\n" if text else ""


class CaFile:
    """A source's CA certificate as a file, for clients that only read files.

    Private to this process's user, and kept until :meth:`close`, since
    parallel readers reconnect. After that, :meth:`path` writes a new one.
    """

    def __init__(self, label: str, pem: str | None) -> None:
        self.pem = normalise_pem(pem)
        self._prefix = f"classifyre-{label}-ca-"
        self._path: str | None = None
        self._lock = threading.Lock()

    def path(self) -> str | None:
        """The file, or None without a certificate."""
        with self._lock:
            if self._path is None and self.pem:
                fd, path = tempfile.mkstemp(prefix=self._prefix, suffix=".pem")
                with os.fdopen(fd, "w", encoding="utf-8") as handle:
                    handle.write(self.pem)
                self._path = path
            return self._path

    def close(self) -> None:
        with self._lock:
            if self._path is not None:
                Path(self._path).unlink(missing_ok=True)
                self._path = None


def system_ca_bundle() -> str | None:
    """The system's trusted roots as one PEM file, as the scan's TLS uses them."""
    try:
        import certifi

        return str(certifi.where())
    except ImportError:  # pragma: no cover - certifi ships with requests
        pass
    for path in (
        "/etc/ssl/certs/ca-certificates.crt",
        "/etc/pki/tls/certs/ca-bundle.crt",
        "/etc/ssl/cert.pem",
    ):
        if Path(path).exists():
            return path
    return None
