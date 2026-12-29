"""The embedded DuckDB the CLI reads table-shaped files and lakehouse tables with.

DuckDB is a query engine, not a connector library: it is used here for what it is
good at — reading files that are tables (CSV/TSV, JSON lines, Avro, SQLite and
DuckDB database files) and lakehouse tables (Delta, Iceberg) — and for nothing
else. Documents, images and media keep their own parsers.

Two things every caller needs are kept in one place:

* **Extensions.** ``excel``-style readers, ``avro``, ``sqlite``, ``delta``,
  ``iceberg`` and ``httpfs`` are extensions DuckDB downloads on first ``INSTALL``.
  Scan pods already install their optional Python groups at run time into the
  persisted ``UV_CACHE_DIR`` volume, so extensions go next to them
  (``$UV_CACHE_DIR/duckdb-extensions``) and are downloaded once per volume, not
  once per scan. ``CLASSIFYRE_DUCKDB_EXTENSION_DIR`` overrides the location and
  ``CLASSIFYRE_DUCKDB_EXTENSION_REPOSITORY`` points at a mirror for clusters
  without internet access.
* **Paths.** DuckDB reads part of a file only when it is given a path or URL.
  Handed a Python file object it reads the object end to end, so payloads are
  materialized to a temporary file first (see :func:`materialized_path`).
"""

from __future__ import annotations

import logging
import os
import shutil
import tempfile
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from .payload import BinarySource, as_binary_io, is_bytes

logger = logging.getLogger(__name__)

EXTENSION_DIR_ENV = "CLASSIFYRE_DUCKDB_EXTENSION_DIR"
#: Extensions the CLI image ships with (Dockerfile, cli-builder), read-only.
BAKED_EXTENSION_DIR_ENV = "CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR"
EXTENSION_REPOSITORY_ENV = "CLASSIFYRE_DUCKDB_EXTENSION_REPOSITORY"

_COPY_CHUNK_BYTES = 1024 * 1024

# INSTALL writes into the shared extension directory; two threads installing the
# same extension at once race on the same file.
_install_lock = threading.Lock()
_installed: set[str] = set()


class DuckDBExtensionUnavailableError(RuntimeError):
    """A DuckDB extension could neither be loaded nor installed.

    The message carries "unavailable" on purpose: ``iter_file_pages`` maps that
    word to ``ENGINE_UNAVAILABLE`` coverage, which tells the operator the file was
    fine and the engine was missing, rather than that the file failed to parse.
    """


def require_duckdb() -> Any:
    """Import duckdb from the file-processing group (installed on demand)."""
    from ..detectors.dependencies import require_module

    return require_module("duckdb", "file parser", ["file-processing"])


def extension_directory() -> str | None:
    """Where extensions are installed, or None for DuckDB's own default."""
    explicit = os.environ.get(EXTENSION_DIR_ENV, "").strip()
    if explicit:
        return explicit
    uv_cache = os.environ.get("UV_CACHE_DIR", "").strip()
    if uv_cache:
        return str(Path(uv_cache) / "duckdb-extensions")
    return None


def _scan_duckdb_defaults() -> dict[str, Any]:
    """Bounded defaults for scan-side DuckDB connections.

    DuckDB 2.0 otherwise spawns dozens of threads and defaults memory_limit to
    80% of host RAM, which OOMs scan pods running a detector process pool.
    """
    from .resources import get_effective_cpu_count, get_effective_memory_mb

    defaults: dict[str, Any] = {}
    threads_raw = os.environ.get("CLASSIFYRE_SCAN_DUCKDB_THREADS", "").strip()
    if threads_raw.isdigit() and int(threads_raw) > 0:
        defaults["threads"] = min(int(threads_raw), 16)
    else:
        defaults["threads"] = max(1, min(2, get_effective_cpu_count()))

    mem_raw = os.environ.get("CLASSIFYRE_SCAN_DUCKDB_MEMORY_LIMIT", "").strip()
    if mem_raw:
        defaults["memory_limit"] = mem_raw
    else:
        mem_mb = get_effective_memory_mb()
        if mem_mb and mem_mb > 0:
            # Cap scan-side DuckDB to 25% of cgroup memory (clamped to 256MB..2048MB)
            # so detector workers and Python retain safe headroom.
            mb = max(256, min(2048, int(mem_mb * 0.25)))
            defaults["memory_limit"] = f"{mb}MB"
        else:
            defaults["memory_limit"] = "512MB"

    spill_raw = os.environ.get("CLASSIFYRE_SCAN_DUCKDB_MAX_SPILL", "").strip() or "2GiB"
    defaults["max_temp_directory_size"] = spill_raw
    temp_dir = Path(tempfile.gettempdir()) / "classifyre-duckdb-tmp"
    try:
        temp_dir.mkdir(parents=True, exist_ok=True)
        defaults["temp_directory"] = str(temp_dir)
    except OSError:
        pass
    return defaults


def connect(duckdb_module: Any | None = None, config: dict[str, Any] | None = None) -> Any:
    """A fresh in-memory DuckDB connection with resource bounds and extension settings applied.

    Fresh rather than shared: an ``ATTACH`` is visible to every cursor of a
    database, and a payload's temporary file should not outlive its read.
    Opening one costs about a millisecond. ``config`` is applied when the
    database is created (``threads`` there means no thread pool is started at
    all, where ``SET threads`` later leaves the started threads running).
    """
    duckdb = duckdb_module or require_duckdb()
    merged_config = _scan_duckdb_defaults()
    if config:
        merged_config.update(config)
    conn = duckdb.connect(config=merged_config)
    conn.execute("SET enable_progress_bar = false")
    directory = extension_directory()
    if directory:
        try:
            Path(directory).mkdir(parents=True, exist_ok=True)
            conn.execute(f"SET extension_directory = {sql_literal(directory)}")
        except Exception as exc:
            logger.debug("DuckDB extension directory %s unusable: %s", directory, exc)
    repository = os.environ.get(EXTENSION_REPOSITORY_ENV, "").strip()
    if repository:
        conn.execute(f"SET custom_extension_repository = {sql_literal(repository)}")
    return conn


#: Community extensions (DuckDB's community repository, not its core one).
COMMUNITY_EXTENSIONS = frozenset({"paimon", "hudi"})
COMMUNITY_REPOSITORY_ENV = "CLASSIFYRE_DUCKDB_COMMUNITY_REPOSITORY"


#: Community extensions a query loads only from the image, where the build
#: checked their hash (``duckdb-extensions.lock.json``): never downloaded, and
#: only into a database of their own (:func:`load_pinned_extension`).
PINNED_EXTENSIONS = frozenset({"mssql", "oracle_scanner"})


#: Extensions DuckDB publishes only from its nightly repository, under the name
#: INSTALL takes (``odbc``) when LOAD takes another (``odbc_scanner``). The ODBC
#: scanner's binary is built on the stable C API and runs on any DuckDB >= 1.2.
NIGHTLY_EXTENSIONS = {"odbc_scanner": "odbc"}
NIGHTLY_REPOSITORY_ENV = "CLASSIFYRE_DUCKDB_NIGHTLY_REPOSITORY"


#: Extensions another one needs loaded first. DuckDB would otherwise autoload
#: it from the extension directory, or install it there, and so never from the
#: image's own copy: iceberg's start-up fails when that directory is not
#: writable and the network is out of reach.
_DEPENDENCIES: dict[str, tuple[str, ...]] = {"iceberg": ("avro",)}


#: Extensions whose file is named differently from what LOAD takes.
_EXTENSION_FILES = {
    "postgres": "postgres_scanner",
    "mysql": "mysql_scanner",
    "sqlite": "sqlite_scanner",
}


def baked_extension_path(conn: Any, name: str) -> str | None:
    """The image's own copy of an extension for this DuckDB, if it has one.

    Laid out as INSTALL lays it out: ``<dir>/<version>/<platform>/<name>.duckdb_extension``.
    """
    root = os.environ.get(BAKED_EXTENSION_DIR_ENV, "").strip()
    if not root:
        return None
    try:
        version = conn.execute("SELECT version()").fetchone()[0]
        platform = conn.execute("PRAGMA platform").fetchone()[0]
    except Exception:
        return None
    folder = Path(root) / str(version) / str(platform)
    for file_name in (name, _EXTENSION_FILES.get(name, name)):
        path = folder / f"{file_name}.duckdb_extension"
        if path.is_file():
            return str(path)
    return None


def load_extension(conn: Any, name: str) -> None:
    """Load ``name`` into ``conn``, installing it first when it is not on disk.

    The image's own copy comes first (no download, no shared volume needed),
    then the extension directory, then an INSTALL. Community extensions install
    from DuckDB's community repository, or from
    ``CLASSIFYRE_DUCKDB_COMMUNITY_REPOSITORY`` where a mirror stands in for it;
    the nightly ones (``odbc_scanner``) from ``core_nightly`` or
    ``CLASSIFYRE_DUCKDB_NIGHTLY_REPOSITORY``. What an extension needs
    (:data:`_DEPENDENCIES`) is loaded the same way first. Pinned extensions
    are refused: see :func:`load_pinned_extension`.
    """
    if name in PINNED_EXTENSIONS:
        raise DuckDBExtensionUnavailableError(
            f"DuckDB extension '{name}' unavailable here: it loads only into a database of its own."
        )
    for dependency in _DEPENDENCIES.get(name, ()):
        load_extension(conn, dependency)
    # The image's copy before `LOAD <name>`: with DuckDB's default
    # autoinstall, `LOAD delta` on an empty extension directory does not fail
    # over, it downloads the extension (100 MB for delta) -- in every fresh
    # pod, and not at all without internet access.
    baked = baked_extension_path(conn, name)
    if baked:
        try:
            conn.execute(f"LOAD {sql_literal(baked)}")
            return
        except Exception as exc:
            logger.debug("Baked DuckDB extension %s did not load: %s", baked, exc)
    try:
        conn.execute(f"LOAD {name}")
        return
    except Exception as first_error:
        load_error: Exception = first_error
    with _install_lock:
        try:
            if name not in _installed:
                if name in NIGHTLY_EXTENSIONS:
                    mirror = os.environ.get(NIGHTLY_REPOSITORY_ENV, "").strip()
                    repository = sql_literal(mirror) if mirror else "core_nightly"
                    conn.execute(f"INSTALL {NIGHTLY_EXTENSIONS[name]} FROM {repository}")
                elif name in COMMUNITY_EXTENSIONS:
                    mirror = os.environ.get(COMMUNITY_REPOSITORY_ENV, "").strip()
                    repository = sql_literal(mirror) if mirror else "community"
                    conn.execute(f"INSTALL {name} FROM {repository}")
                else:
                    conn.execute(f"INSTALL {name}")
                _installed.add(name)
            conn.execute(f"LOAD {name}")
            return
        except Exception as exc:
            load_error = exc
    raise DuckDBExtensionUnavailableError(
        f"DuckDB extension '{name}' unavailable: {load_error}. Set "
        f"{EXTENSION_REPOSITORY_ENV} to a reachable extension mirror, or pre-install "
        f"it into {extension_directory() or '~/.duckdb/extensions'}."
    ) from load_error


def load_pinned_extension(conn: Any, name: str) -> None:
    """Load the image's copy of a pinned community extension, or fail.

    ``conn`` must be a database of its own, never the one a person's SQL runs
    in: this changes its extension settings, and the extension adds functions
    that run any SQL at the source (``mssql_exec``). Loaded by name, beside the
    ``.info`` file its install wrote: DuckDB 2.0 refuses a community signature
    when the file is loaded by path.
    """
    if name not in PINNED_EXTENSIONS:
        raise ValueError(f"{name} is not a pinned extension")
    path = baked_extension_path(conn, name)
    if path is None or not Path(f"{path}.info").is_file():
        raise DuckDBExtensionUnavailableError(
            f"DuckDB extension '{name}' unavailable: this image does not include it for "
            "this DuckDB version and platform (scripts/bake_duckdb_extensions.py)."
        )
    root = os.environ.get(BAKED_EXTENSION_DIR_ENV, "").strip()
    conn.execute(f"SET extension_directory = {sql_literal(root)}")
    conn.execute("SET autoinstall_known_extensions = false")
    conn.execute("SET autoload_known_extensions = false")
    try:
        conn.execute(f"LOAD {name}")
    except Exception as exc:
        raise DuckDBExtensionUnavailableError(
            f"DuckDB extension '{name}' unavailable: the image's copy did not load: {exc}"
        ) from exc


def sql_literal(value: str) -> str:
    """A single-quoted SQL string literal."""
    return "'" + value.replace("'", "''") + "'"


def quote_identifier(identifier: str) -> str:
    """A double-quoted SQL identifier."""
    return '"' + identifier.replace('"', '""') + '"'


def _existing_path(source: BinarySource) -> str | None:
    """The on-disk path behind a plain file handle, when there is one.

    Only an ordinary opened file qualifies (a local-folder scan hands those over).
    A rolled-over ``SpooledTemporaryFile`` has no usable name on Linux, and a
    range reader has no file at all; both are copied.
    """
    if is_bytes(source):
        return None
    name = getattr(source, "name", None)
    if isinstance(name, str) and name and Path(name).is_file():
        mode = str(getattr(source, "mode", "rb"))
        if "w" not in mode and "a" not in mode and "+" not in mode:
            return name
    return None


@contextmanager
def materialized_path(
    source: BinarySource,
    *,
    suffix: str = "",
    transcode_from: str | None = None,
) -> Iterator[str]:
    """A filesystem path holding ``source``'s bytes, removed afterwards.

    ``transcode_from`` names a text encoding to re-encode as UTF-8 while copying,
    which is how CSV and JSON lines in any encoding chardet recognises reach
    DuckDB without its 100 MB ``encodings`` extension.
    """
    if transcode_from is None:
        existing = _existing_path(source)
        if existing is not None:
            yield existing
            return

    handle = tempfile.NamedTemporaryFile(prefix="classifyre-duck-", suffix=suffix, delete=False)
    path = handle.name
    try:
        with handle:
            if is_bytes(source) and transcode_from is None:
                handle.write(bytes(source))
            else:
                reader = as_binary_io(source)
                if transcode_from is None:
                    shutil.copyfileobj(reader, handle, _COPY_CHUNK_BYTES)
                else:
                    _transcode(reader, handle, transcode_from)
        yield path
    finally:
        Path(path).unlink(missing_ok=True)


def _transcode(reader: Any, writer: Any, encoding: str) -> None:
    import codecs

    decoder = codecs.getincrementaldecoder(encoding)(errors="replace")
    while True:
        chunk = reader.read(_COPY_CHUNK_BYTES)
        if not chunk:
            writer.write(decoder.decode(b"", final=True).encode("utf-8"))
            return
        writer.write(decoder.decode(chunk).encode("utf-8"))
