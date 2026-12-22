"""Databases that speak PostgreSQL's protocol: TimescaleDB, CockroachDB.

They keep internals in ordinary schemas, which look like the user's own. Two
of them hold people's data: TimescaleDB stores a hypertable's rows in
``_timescaledb_internal._hyper_*_chunk``, the same rows without the masks and
row rules of the table; CockroachDB's ``crdb_internal`` has the texts of the
statements others ran. They are never scanned and never queried, whatever a
source's own exclude list says.
"""

from __future__ import annotations

_INTERNAL = frozenset(
    {
        "information_schema",
        "pg_catalog",
        "pg_toast",
        # CockroachDB
        "crdb_internal",
        "pg_extension",
        # TimescaleDB
        "timescaledb_information",
        "timescaledb_experimental",
        "toolkit_experimental",
    }
)
_INTERNAL_PREFIXES = ("_timescaledb_", "pg_temp_", "pg_toast_temp_")

#: CockroachDB's own database: users, password hashes, sessions.
INTERNAL_DATABASES = frozenset({"system"})


def is_internal_schema(name: str) -> bool:
    """Whether a schema is the database's own, never the user's."""
    lowered = name.lower()
    return lowered in _INTERNAL or lowered.startswith(_INTERNAL_PREFIXES)


def is_cockroachdb(version: str) -> bool:
    """From ``SELECT version()``."""
    return version.startswith("CockroachDB")
