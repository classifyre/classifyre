"""Databases that speak PostgreSQL's protocol: TimescaleDB, CockroachDB.

They keep internals in ordinary schemas, which look like the user's own. Two
of them hold people's data: TimescaleDB stores a hypertable's rows in
``_timescaledb_internal._hyper_*_chunk``, the same rows without the masks and
row rules of the table; CockroachDB's ``crdb_internal`` has the texts of the
statements others ran. They are never scanned and never queried, whatever a
source's own exclude list says.
"""

from __future__ import annotations

import json
from functools import cache
from pathlib import Path

#: CockroachDB's own database: users, password hashes, sessions.
INTERNAL_DATABASES = frozenset({"system"})


@cache
def _internal() -> tuple[frozenset[str], tuple[str, ...]]:
    """``packages/schemas/src/schemas/internal_database_schemas.json``: the one
    list the API reads too (``apps/api/src/data-query/sql-names.ts``)."""
    import schemas

    path = Path(schemas.__file__).parent / "internal_database_schemas.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    return frozenset(data["schemas"]), tuple(data["prefixes"])


def is_internal_schema(name: str) -> bool:
    """Whether a schema is the database's own, never the user's."""
    names, prefixes = _internal()
    lowered = name.lower()
    return lowered in names or lowered.startswith(prefixes)


def is_cockroachdb(version: str) -> bool:
    """From ``SELECT version()``."""
    return version.startswith("CockroachDB")
