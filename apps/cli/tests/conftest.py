from __future__ import annotations

import os
from collections.abc import Iterator

import pytest


def _env_flag(name: str) -> bool:
    value = os.environ.get(name, "").strip().lower()
    return value in {"1", "true", "yes", "on"}


def pytest_configure(config: pytest.Config) -> None:  # noqa: ARG001
    # Keep unit tests from running `uv sync --no-dev` mid-session, which removes
    # `pytest` itself from the active venv before forkserver tests run. Tests
    # that specifically exercise uv auto-install opt back in via monkeypatch.
    os.environ.setdefault("CLASSIFYRE_CLI_AUTO_INSTALL_OPTIONAL_DEPS", "0")


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:  # noqa: ARG001
    run_integration = _env_flag("RUN_INTEGRATION_TESTS")
    run_e2e = _env_flag("RUN_E2E_TESTS")

    for item in items:
        if "integration" in item.keywords and not run_integration:
            item.add_marker(pytest.mark.skip(reason="Integration tests disabled"))
        if "e2e" in item.keywords and not run_e2e:
            item.add_marker(pytest.mark.skip(reason="E2E tests disabled"))


@pytest.fixture(autouse=True)
def _restore_process_environment() -> Iterator[None]:
    """Undo environment writes a test made outside ``monkeypatch``.

    ``run_command_async`` exports ``SOURCE_ID`` and the REST URL into the process
    for the sources it starts. A test that runs it leaves them behind, and every
    later test that resolves output settings then picks the REST sink.
    """
    before = dict(os.environ)
    yield
    if dict(os.environ) != before:
        os.environ.clear()
        os.environ.update(before)
