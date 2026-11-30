"""TLS helpers shared by scans and SQL queries."""

from __future__ import annotations

from pathlib import Path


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
