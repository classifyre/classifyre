"""Tests for bounded DuckDB scan-side resource limits (src/utils/duckdb_engine.py)."""

from __future__ import annotations

import pytest

from src.utils import duckdb_engine, resources

duckdb = pytest.importorskip("duckdb")


def test_connect_applies_memory_threads_temp_and_progress_bar_limits(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(resources, "get_effective_cpu_count", lambda: 8)
    monkeypatch.setattr(resources, "get_effective_memory_mb", lambda: 4096)

    conn = duckdb_engine.connect(duckdb)
    try:
        threads = conn.execute(
            "SELECT value FROM duckdb_settings() WHERE name = 'threads'"
        ).fetchone()[0]
        mem = conn.execute(
            "SELECT value FROM duckdb_settings() WHERE name = 'memory_limit'"
        ).fetchone()[0]
        progress = conn.execute(
            "SELECT value FROM duckdb_settings() WHERE name = 'enable_progress_bar'"
        ).fetchone()[0]
        max_temp = conn.execute(
            "SELECT value FROM duckdb_settings() WHERE name = 'max_temp_directory_size'"
        ).fetchone()[0]

        assert int(threads) == 2  # bounded scan-side DuckDB thread cap
        assert "1024" in str(mem) or "1.0 GiB" in str(mem) or "976" in str(mem)
        assert str(progress).lower() == "false"
        assert "2" in str(max_temp)
    finally:
        conn.close()


def test_connect_clamps_memory_limit_floor_and_ceiling(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(resources, "get_effective_cpu_count", lambda: 2)
    monkeypatch.setattr(resources, "get_effective_memory_mb", lambda: 256)
    low_conn = duckdb_engine.connect(duckdb)
    try:
        low_mem = str(
            low_conn.execute(
                "SELECT value FROM duckdb_settings() WHERE name = 'memory_limit'"
            ).fetchone()[0]
        )
        assert "256" in low_mem or "244" in low_mem
    finally:
        low_conn.close()

    monkeypatch.setattr(resources, "get_effective_memory_mb", lambda: 65536)
    high_conn = duckdb_engine.connect(duckdb)
    try:
        high_mem = str(
            high_conn.execute(
                "SELECT value FROM duckdb_settings() WHERE name = 'memory_limit'"
            ).fetchone()[0]
        )
        assert "2048" in high_mem or "2.0 GiB" in high_mem or "1.9 GiB" in high_mem
    finally:
        high_conn.close()
