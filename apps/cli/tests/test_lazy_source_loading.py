"""Tests for lazy single-source loading in src.sources."""

from __future__ import annotations

import pytest

import src.sources as sources_mod


def test_get_source_loads_requested_connector_lazily(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sources_mod, "_registry", {})
    monkeypatch.setattr(sources_mod, "_fully_discovered", False)

    called_discover = False
    original_discover = sources_mod._discover_sources

    def spy_discover() -> None:
        nonlocal called_discover
        called_discover = True
        original_discover()

    monkeypatch.setattr(sources_mod, "_discover_sources", spy_discover)

    source = sources_mod.get_source(
        {"type": "local_folder", "required": {"path": "/tmp"}}
    )
    assert source.source_type == "local_folder"
    assert not called_discover
    assert "local_folder" in sources_mod._registry
    # Other unrelated sources were not eagerly walked/registered.
    assert "jira" not in sources_mod._registry


def test_list_available_sources_still_discovers_all(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sources_mod, "_registry", {})
    monkeypatch.setattr(sources_mod, "_fully_discovered", False)

    available = sources_mod.list_available_sources()
    assert "postgresql" in available
    assert "local_folder" in available
    assert len(available) >= 30
