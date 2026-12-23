"""Where an Oracle database is, checked before it becomes part of an address.

The driver and the DuckDB extension both build a connect string from these
fields, and a connect string has options of its own: a service name of
``PROD?ssl_server_dn_match=off`` would turn the check of the server's
certificate off.
"""

from __future__ import annotations

import re

#: Names, IPv4 and IPv6 addresses.
_HOST = re.compile(r"[A-Za-z0-9._:-]+|\[[0-9A-Fa-f:.]+\]")
_SERVICE = re.compile(r"[A-Za-z0-9._$#-]+")


def check_oracle_address(host: str, service_name: str) -> None:
    """Raise ``ValueError`` for a host or service name that is more than a name."""
    if not _HOST.fullmatch(host):
        raise ValueError("The Oracle host is not a host name or address.")
    if not _SERVICE.fullmatch(service_name):
        raise ValueError(
            "The Oracle service name has characters a service name cannot have: "
            "enter the name alone, without options."
        )
