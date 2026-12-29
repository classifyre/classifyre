"""Tests for shared SSRF IP guard (src/utils/network_guard.py) and broken-links guard."""

from __future__ import annotations

import socket

import pytest

from src.detectors.broken_links.detector import BrokenLinksDetector
from src.utils.network_guard import is_blocked_ip, resolve_public_ips


@pytest.mark.parametrize(
    "ip",
    [
        "127.0.0.1",
        "10.0.0.1",
        "172.16.0.1",
        "192.168.1.1",
        "169.254.169.254",
        "100.64.0.1",  # RFC 6598 CGNAT / Tailscale / internal fabrics
        "100.127.255.254",
        "0.0.0.0",
        "224.0.0.1",
        "::1",
        "fe80::1%eth0",
        "::ffff:127.0.0.1",
        "::ffff:100.64.0.5",
        "not-an-ip",
    ],
)
def test_is_blocked_ip_blocks_non_public_addresses(ip: str) -> None:
    assert is_blocked_ip(ip) is True


@pytest.mark.parametrize("ip", ["93.184.216.34", "1.1.1.1", "2606:2800:220:1:248:1893:25c8:1946"])
def test_is_blocked_ip_allows_public_addresses(ip: str) -> None:
    assert is_blocked_ip(ip) is False


def test_resolve_public_ips_rejects_cgnat_and_internal_hosts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with pytest.raises(ValueError, match="Blocked"):
        resolve_public_ips("localhost", 80)
    with pytest.raises(ValueError, match="Blocked"):
        resolve_public_ips("metadata.google.internal", 80)
    with pytest.raises(ValueError, match="Blocked"):
        resolve_public_ips("100.64.0.10", 80)

    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda *_a, **_kw: [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("100.64.1.2", 80))],
    )
    with pytest.raises(ValueError, match="blocked address"):
        resolve_public_ips("rebind.example.com", 80)


def test_broken_links_opt_in_allows_private_when_configured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CLASSIFYRE_BROKEN_LINKS_ALLOW_PRIVATE", "1")
    detector = BrokenLinksDetector()
    assert detector._is_public_url("http://10.0.0.5/internal") is True
