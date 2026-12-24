"""Notebook code must not reach what the process that started it holds."""

from __future__ import annotations

import os
import subprocess
import sys
from argparse import Namespace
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


def test_programs_started_from_here_get_no_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HF_TOKEN", "hf-secret")
    monkeypatch.setenv("CLASSIFYRE_INTERNAL_KEY", "job-key")
    monkeypatch.setenv("UV_CACHE_DIR", "/cache")
    environment = process_secrets.child_environment()
    assert "hf-secret" not in environment.values()
    assert "job-key" not in environment.values()
    assert environment["UV_CACHE_DIR"] == "/cache"
    # The libraries in this process still find it.
    assert os.environ["HF_TOKEN"] == "hf-secret"


def test_tokens_come_back_after_something_was_started(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HF_TOKEN", "hf-secret")
    with pytest.raises(RuntimeError), process_secrets.tokens_out_of_environment():
        assert "HF_TOKEN" not in os.environ
        raise RuntimeError
    assert os.environ["HF_TOKEN"] == "hf-secret"


def test_evaluation_deletes_its_detectors_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from src.main import run_evaluate_file_command

    sample = tmp_path / "sample.txt"
    sample.write_text("nothing here")
    detectors = tmp_path / "detectors.json"
    detectors.write_text("[]")
    monkeypatch.setenv(process_secrets.CONSUME_REQUEST_FILE_ENV, "1")
    run_evaluate_file_command(Namespace(recipe=str(sample), detectors_file=str(detectors)))
    assert not detectors.exists()
    assert sample.exists()


#: What a scan does: hold a token, start the pool, and let notebook code look at
#: every process of the same user while a worker runs.
SCAN = """
import os, subprocess, sys
from src.pipeline import worker_pool
from src.utils.process_secrets import protect_process

LOOK = r'''
import os
for pid in filter(str.isdigit, os.listdir("/proc")):
    try:
        seen = open(f"/proc/{pid}/environ", "rb").read()
        name = open(f"/proc/{pid}/cmdline", "rb").read()
    except OSError:
        continue
    if b"hf-secret" in seen:
        print("LEAK", pid, name)
'''

if __name__ == "__main__":
    protect_process()
    pool = worker_pool.DetectorWorkerPool(1)
    token = pool._pool.submit(os.getenv, "HF_TOKEN").result(timeout=60)
    print("worker has it:", token == "hf-secret", flush=True)
    subprocess.run([sys.executable, "-c", LOOK], env={"PATH": os.environ["PATH"]}, check=True)
    pool.shutdown()
"""


@linux_only
def test_no_process_of_a_scan_shows_its_token(tmp_path: Path) -> None:
    script = tmp_path / "scan.py"
    script.write_text(SCAN)
    root = str(Path(__file__).resolve().parents[1])
    out = subprocess.run(
        [sys.executable, str(script)],
        cwd=root,
        env={**os.environ, "HF_TOKEN": "hf-secret", "PYTHONPATH": root},
        capture_output=True,
        text=True,
        check=False,
        timeout=120,
    )
    assert out.returncode == 0, out.stderr
    assert "worker has it: True" in out.stdout
    assert "LEAK" not in out.stdout
