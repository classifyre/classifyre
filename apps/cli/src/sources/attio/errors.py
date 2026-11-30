"""Turn Attio failures into messages that say what to change.

Attio explains a refusal in the response body, which ``requests`` drops from its
own ``401 Client Error`` text. Only that explanation and the URL are repeated
here, never the token that was sent.
"""

from __future__ import annotations

from typing import Any

import requests

_MAX_DETAIL = 300

UNKNOWN_TOKEN = (
    "Attio does not recognise this access token. Copy it again from Workspace settings > "
    "Developers; a deleted or revoked token stops working."
)
OBJECT_SCOPE = "object_configuration:read"
RECORD_SCOPE = "record_permission:read"
LIST_SCOPES = "list_configuration:read and list_entry:read"
NOTE_SCOPE = "note:read"


class AttioAuthError(requests.exceptions.HTTPError):
    """The token was refused. The message is safe to show and log."""


def is_forbidden(exc: BaseException) -> bool:
    response = getattr(exc, "response", None)
    return response is not None and response.status_code == 403


def said(response: Any) -> str:
    try:
        body = response.json()
    except ValueError:
        body = None
    parts = (
        [str(body.get(key) or "") for key in ("code", "message")] if isinstance(body, dict) else []
    )
    text = ": ".join(part for part in parts if part)
    text = " ".join(text.split())[:_MAX_DETAIL].rstrip(".")
    return f"HTTP {response.status_code}, {text}" if text else f"HTTP {response.status_code}"


def describe_error(exc: Exception, *, base_url: str) -> str:
    """Message for any failure while connecting to or reading from Attio."""
    if isinstance(exc, AttioAuthError):
        return str(exc)
    if isinstance(exc, requests.exceptions.SSLError):
        return f"The TLS certificate of {base_url} could not be verified."
    if isinstance(exc, requests.exceptions.Timeout):
        return f"{base_url} did not answer in time. Try again."
    if isinstance(exc, requests.exceptions.ConnectionError):
        return f"Could not reach {base_url}. Check that this host may open connections to it."
    response = getattr(exc, "response", None)
    if isinstance(exc, requests.exceptions.HTTPError) and response is not None:
        if response.status_code == 401:
            return f"{UNKNOWN_TOKEN} ({said(response)})"
        if response.status_code == 429:
            return f"Attio's rate limit was reached ({said(response)}). Try again shortly."
        return f"Attio refused the request ({said(response)})."
    return str(exc) or type(exc).__name__
