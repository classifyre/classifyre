"""Pinned community extensions: baked into the image, checked, never downloaded.

They are third-party native code (docs/prd/QC-query-connectors.md, QC5). The
image build checks each file's hash (``scripts/bake_duckdb_extensions.py``);
a query only ever loads the image's copy.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import pytest
from scripts import bake_duckdb_extensions as bake

from src.utils import duckdb_engine as engine

ROOT = Path(__file__).resolve().parents[3]
CLI = ROOT / "apps" / "cli"


class FakeConn:
    """Records statements; ``INSTALL`` writes a file as DuckDB would."""

    def __init__(self, directory: Path | None = None, content: bytes = b"plugin") -> None:
        self.statements: list[str] = []
        self.directory = directory
        self.content = content

    def execute(self, sql: str) -> FakeConn:
        self.statements.append(sql)
        if self.directory is not None and sql.startswith("INSTALL "):
            name = sql.split()[1]
            folder = self.directory / "v2.0.1" / "linux_amd64"
            folder.mkdir(parents=True, exist_ok=True)
            (folder / f"{name}.duckdb_extension").write_bytes(self.content)
        return self

    def fetchone(self) -> tuple[str]:
        return ("linux_amd64",) if "platform" in self.statements[-1] else ("v2.0.1",)


def _baked(tmp_path: Path, name: str = "mssql", info: bool = True) -> Path:
    folder = tmp_path / "v2.0.1" / "linux_amd64"
    folder.mkdir(parents=True)
    (folder / f"{name}.duckdb_extension").write_bytes(b"x")
    if info:
        (folder / f"{name}.duckdb_extension.info").write_bytes(b"x")
    return tmp_path


# ── loading ────────────────────────────────────────────────────────────


def test_a_pinned_extension_is_loaded_by_name_from_the_image(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(engine.BAKED_EXTENSION_DIR_ENV, str(_baked(tmp_path)))
    conn = FakeConn()
    engine.load_pinned_extension(conn, "mssql")
    # By name: DuckDB 2.0 refuses a community signature when loaded by path.
    assert conn.statements[-4:] == [
        f"SET extension_directory = '{tmp_path}'",
        "SET autoinstall_known_extensions = false",
        "SET autoload_known_extensions = false",
        "LOAD mssql",
    ]
    assert not any("INSTALL " in s or "unsigned" in s for s in conn.statements)


@pytest.mark.parametrize("case", ["no directory", "no file", "no info"])
def test_a_pinned_extension_missing_from_the_image_is_never_downloaded(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, case: str
) -> None:
    if case == "no directory":
        monkeypatch.delenv(engine.BAKED_EXTENSION_DIR_ENV, raising=False)
    else:
        root = _baked(tmp_path, name="other" if case == "no file" else "mssql", info=False)
        monkeypatch.setenv(engine.BAKED_EXTENSION_DIR_ENV, str(root))
    conn = FakeConn()
    with pytest.raises(engine.DuckDBExtensionUnavailableError, match="mssql"):
        engine.load_pinned_extension(conn, "mssql")
    assert not any(s.startswith(("INSTALL", "LOAD")) for s in conn.statements)


def test_the_ordinary_loader_refuses_pinned_extensions_and_the_other_way_round() -> None:
    conn = FakeConn()
    with pytest.raises(engine.DuckDBExtensionUnavailableError, match="mssql"):
        engine.load_extension(conn, "mssql")
    with pytest.raises(ValueError, match="httpfs"):
        engine.load_pinned_extension(conn, "httpfs")
    assert conn.statements == []


# ── the build ──────────────────────────────────────────────────────────


def _lock(content: bytes = b"plugin", **changes: Any) -> dict[str, Any]:
    digest = hashlib.sha256(content).hexdigest()
    lock: dict[str, Any] = {
        "duckdb": "2.0.1",
        "core": ["httpfs"],
        "community": {"mssql": {"version": "v0.3.0", "sha256": {"linux_amd64": digest}}},
    }
    return {**lock, **changes}


def _bake(tmp_path: Path, lock: dict[str, Any], *, version: str = "2.0.1") -> list[FakeConn]:
    made: list[FakeConn] = []

    def connect() -> FakeConn:
        made.append(FakeConn(tmp_path))
        return made[-1]

    bake.bake(lock, tmp_path, connect=connect, duckdb_version=version)
    return made


def test_the_build_installs_checks_and_loads_each_extension(tmp_path: Path) -> None:
    statements = [s for conn in _bake(tmp_path, _lock()) for s in conn.statements]
    assert "INSTALL httpfs" in statements
    assert "INSTALL mssql FROM community" in statements
    assert statements.index("LOAD mssql") > statements.index("INSTALL mssql FROM community")
    assert not any("allow_unsigned" in s for s in statements)


def test_the_build_stops_on_another_hash_before_loading_the_file(tmp_path: Path) -> None:
    lock = _lock(content=b"what was reviewed")
    made: list[FakeConn] = []

    def connect() -> FakeConn:
        made.append(FakeConn(tmp_path))
        return made[-1]

    with pytest.raises(bake.BakeError, match=r"mssql.*linux_amd64"):
        bake.bake(lock, tmp_path, connect=connect, duckdb_version="2.0.1")
    assert not any("LOAD mssql" in conn.statements for conn in made)


def test_the_build_stops_for_another_duckdb_or_an_unpinned_platform(tmp_path: Path) -> None:
    with pytest.raises(bake.BakeError, match=r"2\.0\.2"):
        _bake(tmp_path, _lock(), version="2.0.2")
    other = {"mssql": {"version": "v0.3.0", "sha256": {"linux_arm64": "0" * 64}}}
    with pytest.raises(bake.BakeError, match="linux_amd64"):
        _bake(tmp_path, _lock(community=other))


# ── the lock file and what uses it ─────────────────────────────────────


def test_the_lock_pins_every_pinned_extension_for_both_architectures() -> None:
    lock = json.loads((CLI / "duckdb-extensions.lock.json").read_text("utf-8"))
    assert set(lock["community"]) == engine.PINNED_EXTENSIONS
    for name, entry in lock["community"].items():
        assert entry["version"], name
        assert set(entry["sha256"]) == {"linux_amd64", "linux_arm64"}, name
        for digest in entry["sha256"].values():
            assert len(digest) == 64
            assert set(digest) <= set("0123456789abcdef")


def test_the_lock_is_for_the_locked_duckdb() -> None:
    import tomllib

    lock = json.loads((CLI / "duckdb-extensions.lock.json").read_text("utf-8"))
    packages = tomllib.loads((CLI / "uv.lock").read_text("utf-8"))["package"]
    assert [p["version"] for p in packages if p["name"] == "duckdb"] == [lock["duckdb"]]


@pytest.mark.parametrize("path", ["Dockerfile", "development/cli-dev-image/Dockerfile"])
def test_both_images_bake_with_the_same_script(path: str) -> None:
    text = (ROOT / path).read_text("utf-8")
    assert "scripts/bake_duckdb_extensions.py" in text
    assert "'INSTALL '" not in text


def test_no_pinned_extension_is_loaded_before_a_query_process_is_forked() -> None:
    from src.query.warm import DEFAULT_EXTENSIONS

    assert not engine.PINNED_EXTENSIONS & set(DEFAULT_EXTENSIONS)


def test_all_in_one_docker_image_ships_baked_extensions_and_odbc() -> None:
    import ast
    import re

    dockerfile = (ROOT / "docker/Dockerfile").read_text("utf-8")
    assert "COPY --from=cli-image /opt/duckdb-extensions /opt/duckdb-extensions" in dockerfile
    assert "CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR=/opt/duckdb-extensions" in dockerfile
    assert "unixodbc" in dockerfile
    match = re.search(r'/app/apps/cli/\.venv/bin/python -c "([^"]+)"', dockerfile)
    assert match, "docker/Dockerfile must verify pinned extensions at build time"
    snippet = match.group(1).replace("\\\n", "")
    assert "load_pinned_extension" in snippet
    ast.parse(snippet)

    entrypoint = (ROOT / "docker/entrypoint.sh").read_text("utf-8")
    assert "CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR" in entrypoint


def test_helm_chart_exposes_baked_extensions_dir_by_default() -> None:
    values = (ROOT / "helm/classifyre/values.yaml").read_text("utf-8")
    assert "duckdbBakedExtensionDir: /opt/duckdb-extensions" in values

    for template in (
        "helm/classifyre/templates/deployment-query-worker.yaml",
        "helm/classifyre/templates/api-cli-job-template-configmap.yaml",
    ):
        text = (ROOT / template).read_text("utf-8")
        assert "CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR" in text, template


def test_api_direct_cli_runner_preserves_duckdb_extension_env() -> None:
    notebook_env = (ROOT / "apps/api/src/cli-runner/notebook-env.ts").read_text("utf-8")
    assert "'CLASSIFYRE_DUCKDB_'" in notebook_env
