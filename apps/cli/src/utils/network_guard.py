"""Shared SSRF / private-network IP guard for outbound CLI HTTP requests."""

from __future__ import annotations

import ipaddress
import socket

# RFC 6598 Carrier-Grade NAT / Shared Address Space (used by Tailscale, EKS pod
# networks, and internal cloud fabrics; not always covered by `is_private`).
_CGNAT_NETWORK = ipaddress.IPv4Network("100.64.0.0/10")


def is_blocked_ip(raw_ip: str) -> bool:
    """Return True if *raw_ip* is invalid or not a globally routable unicast address."""
    cleaned = raw_ip.partition("%")[0].strip()
    try:
        addr = ipaddress.ip_address(cleaned)
    except ValueError:
        return True
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    if isinstance(addr, ipaddress.IPv4Address) and addr in _CGNAT_NETWORK:
        return True
    return bool(
        not addr.is_global
        or addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    )


def resolve_public_ips(host: str, port: int) -> list[str]:
    """Resolve *host* once and return validated public IPs.

    Raises:
        ValueError: if *host* is a blocked hostname or resolves to any blocked IP.
        OSError: if DNS resolution itself fails.
    """
    normalized = host.strip().lower().rstrip(".")
    if not normalized:
        raise ValueError("Empty host")
    if normalized in {"localhost", "localhost.localdomain"} or normalized.endswith(".internal"):
        raise ValueError(f"Blocked internal hostname: {host}")

    try:
        ipaddress.ip_address(normalized.partition("%")[0])
        if is_blocked_ip(normalized):
            raise ValueError(f"Blocked non-public IP literal: {host}")
        return [normalized]
    except ValueError as exc:
        if "Blocked" in str(exc):
            raise

    infos = socket.getaddrinfo(normalized, port, type=socket.SOCK_STREAM)
    if not infos:
        raise ValueError(f"Host {host} resolved to no addresses")

    ips: list[str] = []
    for info in infos:
        ip = str(info[4][0])
        if is_blocked_ip(ip):
            raise ValueError(f"Host {host} resolved to blocked address {ip}")
        if ip not in ips:
            ips.append(ip)
    return ips
