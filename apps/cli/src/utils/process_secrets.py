"""Keep what this process holds away from the notebook code it starts.

Notebook code runs in a child process with a scrubbed environment
(``sources/custom/env.py``), but as the same user. On Linux that is enough to
read another process's environment and memory through ``/proc``, and any file
that user may read. So the process that holds credentials also:

- keeps the callback key in memory and takes it out of ``os.environ``, so no
  process it starts inherits it;
- is marked not dumpable, which closes its ``/proc/<pid>`` to the same user;
- deletes the request file it was started with, once read: that file holds
  source credentials (the API asks for this where it wrote the file itself).

A shell that starts the CLI has the same environment, so it must ``exec`` it
(``buildJobCommand`` in kubernetes-cli-job.service.ts).
"""

from __future__ import annotations

import logging
import os
import sys
from pathlib import Path

logger = logging.getLogger(__name__)

INTERNAL_KEY_ENV = "CLASSIFYRE_INTERNAL_KEY"
#: Set by the API when the request file is its own copy, to be read once.
CONSUME_REQUEST_FILE_ENV = "CLASSIFYRE_CONSUME_REQUEST_FILE"

#: The key once taken out of the environment (absent until then).
_held: dict[str, str] = {}


def set_not_dumpable() -> None:
    """``prctl(PR_SET_DUMPABLE, 0)``: other processes of this user can no
    longer read this one's memory, environment or open files through /proc
    (or attach to it). Linux only; a no-op elsewhere. ``exec`` resets it, so
    every process that holds something sets it for itself."""
    if not sys.platform.startswith("linux"):
        return
    try:
        import ctypes

        pr_set_dumpable = 4
        ctypes.CDLL(None, use_errno=True).prctl(pr_set_dumpable, 0, 0, 0, 0)
    except Exception as exc:  # pragma: no cover - libc without prctl
        logger.warning("prctl(PR_SET_DUMPABLE) failed: %s", exc)


def internal_key() -> str:
    """The API's callback key, or an empty string."""
    return _held.get("key") or os.environ.get(INTERNAL_KEY_ENV, "").strip()


def protect_process(key: str | None = None) -> None:
    """Take the callback key out of the environment and close /proc.

    ``key`` is for a worker process: its parent no longer has the key in its
    environment and hands it over instead.
    """
    set_not_dumpable()
    from_env = os.environ.pop(INTERNAL_KEY_ENV, "").strip()
    held = key or from_env
    if held:
        _held["key"] = held


def consume_request_file(path: str | Path) -> None:
    """Delete the request file just read, where the API asked for it."""
    if os.environ.get(CONSUME_REQUEST_FILE_ENV) != "1":
        return
    try:
        Path(path).unlink(missing_ok=True)
    except OSError as exc:
        # Running on would leave credentials where notebook code can read them.
        raise RuntimeError(f"Could not remove the request file: {exc.strerror}") from None
