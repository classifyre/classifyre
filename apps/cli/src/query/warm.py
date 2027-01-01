"""What the query worker's fork server holds before it forks a query.

Imported once, by the fork server of ``python -m src.main query-worker``
(:mod:`.worker`, ``multiprocessing.set_forkserver_preload``). Every query
process is a ``fork()`` of that server, so it starts with all of this already
in memory instead of paying for it per query the way a query Job does:

* DuckDB, pyarrow, SQLGlot, query bindings and the semantic metric compiler;
  the dependency groups connectors need (``QueryBinding.dependency_groups``),
  installed when auto-install is enabled;
* scan source modules only when explicitly opted in via
  ``CLASSIFYRE_QUERY_WORKER_WARM_SOURCES=1`` (by default ``get_source`` loads
  connectors lazily on demand so the fork server avoids ~100 MB of unused
  scan-connector RSS);
* the DuckDB extensions configured via ``CLASSIFYRE_QUERY_WORKER_EXTENSIONS``
  (read once into the page cache and closed; when empty, DuckDB connection
  creation is skipped and extensions load lazily on first query).

The fork server must stay single-threaded: a thread holding a lock at
``fork()`` leaves that lock held forever in the child. DuckDB starts a thread
pool per database, so the warm-up database is closed, and so is the module's
default connection.

Nothing here may raise: the fork server imports this module with only
``ImportError`` caught, and any other error would stop it. A failed step is
logged and the query that needs it pays for it as a Job would.
"""

from __future__ import annotations

import gc
import logging
import os
import threading
import time
from pathlib import Path

logger = logging.getLogger("classifyre.query.warm")

#: Extensions loaded during warm-up; ``CLASSIFYRE_QUERY_WORKER_EXTENSIONS``
#: (comma-separated, empty for none) overrides the list.
DEFAULT_EXTENSIONS = (
    "httpfs",
    "azure",
    "delta",
    "iceberg",
    "ducklake",
    "postgres",
    "mysql",
)
EXTENSIONS_ENV = "CLASSIFYRE_QUERY_WORKER_EXTENSIONS"

#: Seconds each step took, for the worker's ready line and metrics.
timings: dict[str, float] = {}


def _step(name: str) -> _Timer:
    return _Timer(name)


class _Timer:
    def __init__(self, name: str) -> None:
        self.name = name
        self.started = 0.0

    def __enter__(self) -> _Timer:
        self.started = time.monotonic()
        return self

    def __exit__(self, exc_type: object, exc: object, tb: object) -> bool:
        timings[self.name] = round(time.monotonic() - self.started, 3)
        if exc is not None:
            logger.warning("Query worker warm-up step %s failed: %s", self.name, exc)
        return True  # never let a warm-up step stop the fork server


def _extensions() -> list[str]:
    raw = os.environ.get(EXTENSIONS_ENV)
    if raw is None:
        return list(DEFAULT_EXTENSIONS)
    return [name.strip() for name in raw.split(",") if name.strip()]


#: Threads that are safe across fork(): jemalloc (DuckDB's allocator) stops
#: and restarts its background purge thread in its own pthread_atfork hooks.
FORK_SAFE_THREADS = frozenset({"jemalloc_bg_thd"})


def _other_threads() -> list[str]:
    """Names of this process's threads other than the calling one and the
    fork-safe ones (Linux reads native threads too; elsewhere Python's)."""
    try:
        names = [(task / "comm").read_text().strip() for task in Path("/proc/self/task").iterdir()]
    except OSError:
        return [t.name for t in threading.enumerate() if t is not threading.current_thread()]
    others = [n for n in names if n not in FORK_SAFE_THREADS]
    return others[1:]  # one of them is this thread


#: How long to wait for threads that are already ending (DuckDB's background
#: threads stop asynchronously after the connection closes, and a loaded host
#: can take a second or two to schedule them out).
THREAD_SETTLE_SECONDS = 5.0


def _settled_other_threads(timeout: float = THREAD_SETTLE_SECONDS, poll: float = 0.05) -> list[str]:
    """`_other_threads()`, once the threads that are on their way out are gone."""
    deadline = time.monotonic() + timeout
    others = _other_threads()
    while others and time.monotonic() < deadline:
        time.sleep(poll)
        others = _other_threads()
    return others


def warm_up() -> dict[str, float]:
    """Run every warm-up step once; return how long each took."""
    if timings:
        return timings
    # exec reset the main process's setting: this process is not dumpable
    # either, and every query process forked from it starts that way.
    from ..utils.process_secrets import set_not_dumpable

    set_not_dumpable()
    with _step("dependencies"):
        from ..utils.uv_sync import warm_groups
        from .connectors import query_dependency_groups
        from .runner import ensure_dependencies

        ensure_dependencies()
        # Every source client a query may import. The image has them (and the
        # chart turns installing off and the root filesystem read-only); a
        # dev or slim image installs them now, since a query that installed
        # one would re-sync the environment every other query is running from.
        groups = query_dependency_groups()
        warm_groups(groups)
    with _step("imports"):
        import pyarrow
        import pyarrow.ipc  # noqa: F401
        import sqlglot  # noqa: F401

        from . import bindings, describe, gate, masks, rows, session  # noqa: F401
        from .connectors import binding_class, declared_sources

        # Every declared type's binding module, so a query never imports one.
        for source_type in declared_sources():
            binding_class(source_type)
    with _step("metrics"):
        from .semantic import compile as _compile  # noqa: F401
    # ``get_source()`` resolves each connector lazily by type, so walking all
    # 44+ scan connectors (Jira, Confluence, Slack, PowerBI, ...) during query
    # worker boot wastes startup CPU and ~100 MB of forkserver RSS. Opt in with
    # CLASSIFYRE_QUERY_WORKER_WARM_SOURCES=1 only if eager discovery is desired.
    if os.environ.get("CLASSIFYRE_QUERY_WORKER_WARM_SOURCES", "").strip().lower() in {
        "1",
        "true",
        "yes",
    }:
        with _step("sources"):
            from ..sources import _discover_sources

            _discover_sources()
    with _step("extensions"):
        extensions_to_load = _extensions()
        if extensions_to_load:
            from ..utils.duckdb_engine import connect, load_extension, require_duckdb

            # Loaded once to put the files in the page cache and map the libraries;
            # then closed. A database cannot be kept open for the query processes
            # to inherit: DuckDB 2.0 starts some 48 background threads per database
            # even at threads = 1, and they end only when it is closed.
            conn = connect(require_duckdb(), config={"threads": 1})
            try:
                for name in extensions_to_load:
                    try:
                        load_extension(conn, name)
                    except Exception as exc:
                        logger.warning("Query worker: extension %s not preloaded: %s", name, exc)
            finally:
                conn.close()
    with _step("single_thread"):
        import duckdb as _duckdb

        try:
            _duckdb.default_connection().close()
        except Exception:  # older DuckDB: no default connection to close
            pass
        others = _settled_other_threads()
        if others:
            logger.warning(
                "Query worker fork server has other threads before forking (%s); "
                "a query process could inherit a lock one of them holds",
                ", ".join(others),
            )
        timings["other_threads"] = float(len(others))
    with _step("gc_freeze"):
        # Preserve Linux Copy-on-Write page sharing across forked query
        # processes (docs/prd/SG-sql-gateway-native-catalog.md §6.1): moving
        # preloaded objects into CPython's permanent generation stops cyclic GC
        # from mutating their refcount/GC headers in every forked child.
        gc.collect()
        gc.freeze()
        timings["gc_frozen_objects"] = float(gc.get_freeze_count())
    return timings


if os.environ.get("CLASSIFYRE_QUERY_WORKER_FORKSERVER") == "1":
    # Imported by the fork server (set_forkserver_preload): log like the CLI
    # and warm up. Imported anywhere else (tests, mypy), do nothing.
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    )
    warm_up()
