"""Install the DuckDB extensions an image ships with (``duckdb-extensions.lock.json``).

    python scripts/bake_duckdb_extensions.py /opt/duckdb-extensions

Used by the root ``Dockerfile`` and ``development/cli-dev-image/Dockerfile``, so
both ship the same files. Core extensions come from DuckDB's own repository.
Community extensions are third-party native code: each one's file must have the
SHA-256 that was reviewed, for this architecture, or the build stops before
anything loads it. DuckDB checks every signature as well; unsigned extensions
are never allowed.

They are installed with ``INSTALL … FROM community``, not downloaded: DuckDB 2.0
trusts a community signature only with the ``.info`` file that writes, and only
when the extension is loaded by name (checked on 2.0.1: ``LOAD '<path>'`` is
refused even for a file it installed itself).

Upstream can rebuild a file under the same URL. The build then stops here: test
the new build, then update its hash. ``CLASSIFYRE_DUCKDB_COMMUNITY_REPOSITORY``
installs from a mirror instead; the same hashes and signatures must hold.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

LOCK = Path(__file__).resolve().parents[1] / "duckdb-extensions.lock.json"
COMMUNITY_REPOSITORY_ENV = "CLASSIFYRE_DUCKDB_COMMUNITY_REPOSITORY"


class BakeError(RuntimeError):
    """The image must not be built with these extensions."""


def bake(
    lock: dict[str, Any],
    directory: Path,
    *,
    connect: Callable[[], Any],
    duckdb_version: str,
) -> None:
    if duckdb_version != lock["duckdb"]:
        raise BakeError(
            f"The extensions are pinned for DuckDB {lock['duckdb']}, not {duckdb_version}: "
            "test them on the new version, then update duckdb-extensions.lock.json."
        )
    conn = _open(connect, directory)
    platform = str(conn.execute("PRAGMA platform").fetchone()[0])
    for name in lock["core"]:
        conn.execute(f"INSTALL {name}")
    mirror = os.environ.get(COMMUNITY_REPOSITORY_ENV, "").strip()
    repository = "'" + mirror.replace("'", "''") + "'" if mirror else "community"
    for name, entry in lock["community"].items():
        expected = entry["sha256"].get(platform)
        if not expected:
            raise BakeError(f"{name} has no pinned hash for {platform}.")
        conn.execute(f"INSTALL {name} FROM {repository}")
        path = directory / f"v{duckdb_version}" / platform / f"{name}.duckdb_extension"
        actual = hashlib.sha256(path.read_bytes()).hexdigest()
        if actual != expected:
            raise BakeError(
                f"{name} for {platform} is not the reviewed build ({entry['version']}): "
                f"expected SHA-256 {expected}, got {actual}."
            )
    # Each in a database of its own, as a query loads it.
    for name in (*lock["core"], *lock["community"]):
        _open(connect, directory).execute(f"LOAD {name}")


def _open(connect: Callable[[], Any], directory: Path) -> Any:
    conn = connect()
    quoted = str(directory).replace("'", "''")
    conn.execute(f"SET extension_directory = '{quoted}'")
    conn.execute("SET autoinstall_known_extensions = false")
    return conn


def main() -> None:
    import duckdb

    if len(sys.argv) != 2:
        raise SystemExit("usage: bake_duckdb_extensions.py <directory>")
    lock = json.loads(LOCK.read_text("utf-8"))
    try:
        bake(
            lock, Path(sys.argv[1]), connect=duckdb.connect, duckdb_version=str(duckdb.__version__)
        )
    except BakeError as exc:
        raise SystemExit(str(exc)) from None


if __name__ == "__main__":
    main()
