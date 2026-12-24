"""Notebook code must not reach what the process that started it holds."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

from src.outputs.rest import INTERNAL_KEY_HEADER, internal_key_headers
from src.utils import process_secrets

linux_only = pytest.mark.skipif(not sys.platform.startswith("linux"), reason="Linux /proc")


@pytest.fixture(autouse=True)
def _forget_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(process_secrets, "_held", {})
    # protect_process() would mark the test process itself.
    monkeypatch.setattr(process_secrets, "set_not_dumpable", lambda: None)


def test_the_key_leaves_the_environment_and_still_signs_requests(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CLASSIFYRE_INTERNAL_KEY", "job-key")
    process_secrets.protect_process()
    assert "CLASSIFYRE_INTERNAL_KEY" not in os.environ
    assert internal_key_headers() == {INTERNAL_KEY_HEADER: "job-key"}


def test_protecting_twice_keeps_the_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("CLASSIFYRE_INTERNAL_KEY", "job-key")
    process_secrets.protect_process()
    process_secrets.protect_process()
    assert process_secrets.internal_key() == "job-key"


def test_a_worker_process_is_handed_the_key() -> None:
    process_secrets.protect_process("from-parent")
    assert internal_key_headers() == {INTERNAL_KEY_HEADER: "from-parent"}


def test_a_request_file_is_deleted_only_when_asked(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    request = tmp_path / "request.json"
    request.write_text("{}")
    monkeypatch.delenv(process_secrets.CONSUME_REQUEST_FILE_ENV, raising=False)
    process_secrets.consume_request_file(request)
    assert request.exists()
    monkeypatch.setenv(process_secrets.CONSUME_REQUEST_FILE_ENV, "1")
    process_secrets.consume_request_file(request)
    assert not request.exists()


@linux_only
def test_a_child_cannot_read_the_parents_environment() -> None:
    child = (
        "import os\n"
        "try:\n"
        "    print(b'job-key' in open(f'/proc/{os.getppid()}/environ', 'rb').read())\n"
        "except PermissionError:\n"
        "    print('refused')\n"
    )
    parent = (
        "import subprocess, sys\n"
        "from src.utils.process_secrets import protect_process\n"
        "protect_process()\n"
        f"subprocess.run([sys.executable, '-c', {child!r}], check=True)\n"
    )
    out = subprocess.run(
        [sys.executable, "-c", parent],
        env={**os.environ, "CLASSIFYRE_INTERNAL_KEY": "job-key"},
        capture_output=True,
        text=True,
        check=True,
        timeout=60,
    )
    assert out.stdout.strip() == "refused"
