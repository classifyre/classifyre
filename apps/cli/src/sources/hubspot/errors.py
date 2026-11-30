"""Turn HubSpot failures into messages that say what to change.

HubSpot explains a refusal in the response body, which ``requests`` drops from
its own ``401 Client Error`` text. Only that explanation and the URL are
repeated here, never the key that was sent.
"""

from __future__ import annotations

from typing import Any

import requests

_MAX_DETAIL = 300


class HubSpotAuthError(requests.exceptions.HTTPError):
    """The key was refused. The message is safe to show and log."""


def _body(response: Any) -> dict[str, Any]:
    try:
        body = response.json()
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def _said(response: Any) -> str:
    body = _body(response)
    parts = [str(body.get(key) or "") for key in ("category", "message")]
    text = ": ".join(part for part in parts if part)
    text = " ".join(text.split())[:_MAX_DETAIL].rstrip(".")
    return f"HTTP {response.status_code}, {text}" if text else f"HTTP {response.status_code}"


def is_forbidden(exc: BaseException) -> bool:
    """True when HubSpot refused this one thing: a missing scope or product."""
    response = getattr(exc, "response", None)
    return response is not None and response.status_code == 403


def service_key_refused(response: Any, key: str) -> str:
    hint = (
        "Copy the key again from Development > Keys > Service keys; a rotated or deleted key "
        "stops working."
        if key.startswith("pat-")
        else "This does not look like a service key (they start with 'pat-'). If it is a "
        "personal access key, choose Personal Access Key."
    )
    return f"HubSpot does not accept this service key ({_said(response)}). {hint}"


def personal_key_refused(response: Any, key: str) -> str:
    hint = (
        "This is a service key (it starts with 'pat-'): choose Service Key."
        if key.startswith("pat-")
        else "Copy it again from Development > Keys > Personal Access Key; a rotated or "
        "deactivated key stops working."
    )
    return f"HubSpot does not accept this personal access key ({_said(response)}). {hint}"


def records_refused(object_name: str, response: Any) -> str:
    return (
        f"HubSpot refused to read the records of {object_name} ({_said(response)}). Check that "
        "the key has the read scope for it. Newly added scopes can take a few minutes to apply, "
        "so then run the scan again."
    )


def describe_error(exc: Exception, *, base_url: str) -> str:
    """Message for any failure while connecting to or reading from HubSpot."""
    if isinstance(exc, HubSpotAuthError):
        return str(exc)
    if isinstance(exc, requests.exceptions.SSLError):
        return f"The TLS certificate of {base_url} could not be verified."
    if isinstance(exc, requests.exceptions.Timeout):
        return (
            f"{base_url} did not answer in time. Raise "
            "optional.connection.request_timeout_seconds if this keeps happening."
        )
    if isinstance(exc, requests.exceptions.ConnectionError):
        return f"Could not reach {base_url}. Check that this host may open connections to it."
    response = getattr(exc, "response", None)
    if isinstance(exc, requests.exceptions.HTTPError) and response is not None:
        if response.status_code == 429:
            return f"HubSpot's rate limit was reached ({_said(response)}). Try again shortly."
        return f"HubSpot refused the request ({_said(response)})."
    return str(exc) or type(exc).__name__
