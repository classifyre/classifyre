"""Unit tests for query-worker warm-up (lazy sources & optional extension preload)."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from src.query import warm


@pytest.fixture(autouse=True)
def reset_warm_timings():
    warm.timings.clear()
    yield
    warm.timings.clear()


def _patch_common(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("src.utils.process_secrets.set_not_dumpable", lambda: None)
    monkeypatch.setattr("src.query.runner.ensure_dependencies", lambda: None)
    monkeypatch.setattr("src.query.connectors.query_dependency_groups", lambda: [])
    monkeypatch.setattr("src.query.connectors.declared_sources", lambda: [])
    monkeypatch.setattr("src.utils.uv_sync.warm_groups", lambda _g: (True, None))
    monkeypatch.setattr(warm, "_settled_other_threads", lambda: [])


def test_warm_up_skips_source_discovery_and_duckdb_connect_when_extensions_empty(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _patch_common(monkeypatch)
    monkeypatch.delenv("CLASSIFYRE_QUERY_WORKER_WARM_SOURCES", raising=False)
    monkeypatch.setenv("CLASSIFYRE_QUERY_WORKER_EXTENSIONS", "")

    with (
        patch("src.sources._discover_sources") as discover,
        patch("src.utils.duckdb_engine.connect") as connect,
        patch("src.utils.duckdb_engine.load_extension") as load_ext,
    ):
        timings = warm.warm_up()

    discover.assert_not_called()
    connect.assert_not_called()
    load_ext.assert_not_called()
    assert "sources" not in timings
    assert "extensions" in timings


def test_warm_up_discovers_sources_when_opted_in_and_preloads_configured_extensions(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _patch_common(monkeypatch)
    monkeypatch.setenv("CLASSIFYRE_QUERY_WORKER_WARM_SOURCES", "1")
    monkeypatch.setenv("CLASSIFYRE_QUERY_WORKER_EXTENSIONS", "httpfs, postgres")

    fake_conn = MagicMock()
    with (
        patch("src.sources._discover_sources") as discover,
        patch("src.utils.duckdb_engine.require_duckdb", return_value=object()),
        patch("src.utils.duckdb_engine.connect", return_value=fake_conn) as connect,
        patch("src.utils.duckdb_engine.load_extension") as load_ext,
    ):
        timings = warm.warm_up()

    discover.assert_called_once()
    assert "sources" in timings
    connect.assert_called_once()
    assert [call.args[1] for call in load_ext.call_args_list] == ["httpfs", "postgres"]
    fake_conn.close.assert_called_once()
