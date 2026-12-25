"""Large files between a job and the platform's storage, never through the API.

The API names one place per file: a link signed for that object, or a path in
the all-in-one image, where the job and the API share a disk. A link is a key to
the file, so nothing here ever puts one in an error or a log line.
"""

from __future__ import annotations

import logging
import shutil
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import requests

logger = logging.getLogger(__name__)

ATTEMPTS = 4
#: Seconds to connect, and seconds without a single byte moving.
TIMEOUT = (10, 300)
_CHUNK = 4 * 1024 * 1024


class TransferError(RuntimeError):
    """A file did not arrive; says what kind of failure, never the link."""


def put_file(target: Callable[[], dict[str, Any]], file: Path) -> None:
    """Store ``file`` where ``target()`` says, asked again for every attempt:
    a link may expire while an upload is tried again."""

    def attempt() -> None:
        place = target()
        path = place.get("path")
        if path:
            part = Path(f"{path}.part")
            shutil.copyfile(file, part)
            part.replace(path)
            return
        with file.open("rb") as body:
            response = requests.put(
                str(place.get("url")), data=body, timeout=TIMEOUT, allow_redirects=False
            )
        _check(response)

    _retried(attempt, "stored")


def fetch_file(location: str, into: Path) -> Path:
    """The file at a signed link, written to ``into``; a path is used as it is."""
    if "://" not in location:
        return Path(location)

    def attempt() -> None:
        with requests.get(location, stream=True, timeout=TIMEOUT) as response:
            _check(response)
            with into.open("wb") as out:
                for chunk in response.iter_content(_CHUNK):
                    out.write(chunk)
        expected = response.headers.get("Content-Length")
        if expected is not None and into.stat().st_size != int(expected):
            raise requests.ConnectionError("cut short")

    _retried(attempt, "fetched")
    return into


class _RefusedError(Exception):
    pass


def _check(response: requests.Response) -> None:
    if response.status_code >= 500:
        raise requests.ConnectionError(f"HTTP {response.status_code}")
    if response.status_code >= 300:
        raise _RefusedError(f"HTTP {response.status_code}")


def _retried(attempt: Callable[[], None], done: str) -> None:
    for number in range(1, ATTEMPTS + 1):
        try:
            return attempt()
        except _RefusedError as exc:
            raise TransferError(f"The file could not be {done}: storage said {exc}.") from None
        except requests.RequestException as exc:
            problem = type(exc).__name__
        except OSError as exc:
            # Not the exception itself: its text may hold a path or a link.
            raise TransferError(
                f"The file could not be {done}: {exc.strerror or type(exc).__name__}."
            ) from None
        if number < ATTEMPTS:
            logger.info("File not %s yet (%s), trying again", done, problem)
            time.sleep(2.0**number)
    raise TransferError(f"The file could not be {done}: storage did not answer ({problem}).")
