"""Turn Salesforce failures into messages that say what to change.

Salesforce explains a refused login or API call in the response body, which
``requests`` drops from its own ``400 Client Error`` text. Only that explanation
and the URL are repeated here, never the credentials that were sent.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

import requests

_MAX_DETAIL = 300

# (OAuth error code, fragment of error_description or "", what to change)
_LOGIN_HINTS: tuple[tuple[str, str, str], ...] = (
    (
        "invalid_client_id",
        "",
        "Salesforce does not know this client ID. Use the app's Consumer Key (a long value "
        "starting with 3MVG, not the app name), check that the app belongs to this org, and "
        "allow up to 10 minutes after creating it.",
    ),
    (
        "invalid_client",
        "",
        "The client secret does not match the client ID. Copy both again from the app's "
        "Consumer Key and Secret page.",
    ),
    (
        "invalid_grant",
        "no client credentials user",
        "The app has no Run As user. Open the app's Policies tab, enable Client Credentials "
        "Flow there and set 'Run As (Username)'.",
    ),
    (
        "invalid_grant",
        "no valid scopes",
        "The app has no usable OAuth scope. Add 'Manage user data via APIs (api)' to the "
        "app's selected scopes; 'Full access' alone is not accepted.",
    ),
    (
        "invalid_grant",
        "not supported on this domain",
        "Use the org's My Domain URL (https://<name>.my.salesforce.com) as the instance URL, "
        "not login.salesforce.com or test.salesforce.com.",
    ),
    (
        "unsupported_grant_type",
        "",
        "Client Credentials Flow is off. Enable it in the app's OAuth settings and again on "
        "its Policies tab.",
    ),
)


class SalesforceAuthError(requests.exceptions.HTTPError):
    """The token request was refused. The message is safe to show and log."""


def instance_url_hint(instance_url: str) -> str:
    """Name the right address when a browser or login URL was pasted, else ``""``."""
    host = (urlsplit(instance_url).hostname or "").lower()
    for suffix, replacement in (
        (".my.salesforce-setup.com", ".my.salesforce.com"),
        (".lightning.force.com", ".my.salesforce.com"),
    ):
        if host.endswith(suffix):
            right = host.removesuffix(suffix) + replacement
            return (
                f"The instance URL {host} only serves the browser UI; use https://{right} instead."
            )
    if host in ("login.salesforce.com", "test.salesforce.com"):
        return (
            f"The instance URL {host} is the shared login page; use the org's My Domain URL "
            "(https://<name>.my.salesforce.com) instead."
        )
    return ""


def _body(response: Any) -> Any:
    try:
        return response.json()
    except ValueError:
        return None


def _sentence(text: str) -> str:
    text = " ".join(text.split())[:_MAX_DETAIL]
    return text if text.endswith((".", "!", "?")) else f"{text}."


def _join(*parts: str) -> str:
    return " ".join(part for part in parts if part)


def login_error(response: Any, *, token_url: str, instance_url: str) -> str:
    """Message for a refused token request."""
    status = getattr(response, "status_code", None)
    body = _body(response)
    url_hint = instance_url_hint(instance_url)
    if not isinstance(body, dict) or not body.get("error"):
        return _join(
            f"{token_url} answered HTTP {status} and is not a Salesforce token endpoint.",
            url_hint or "Check that the instance URL is the org's My Domain URL.",
        )

    code = str(body["error"])
    description = str(body.get("error_description") or "")
    hint = next(
        (
            text
            for error, fragment, text in _LOGIN_HINTS
            if error == code and fragment in description.lower()
        ),
        "",
    )
    said = f"{code}: {description}" if description else code
    return _join(
        f"Salesforce refused the login (HTTP {status}, {_sentence(said).rstrip('.')}).",
        hint,
        url_hint,
    )


def describe_error(exc: Exception, *, instance_url: str) -> str:
    """Message for any failure while connecting to or reading from Salesforce."""
    if isinstance(exc, SalesforceAuthError):
        return str(exc)
    url_hint = instance_url_hint(instance_url)
    if isinstance(exc, requests.exceptions.SSLError):
        return _join(f"The TLS certificate of {instance_url} could not be verified.", url_hint)
    if isinstance(exc, requests.exceptions.Timeout):
        return _join(
            f"{instance_url} did not answer in time.",
            url_hint or "Raise optional.connection.request_timeout_seconds if the org is slow.",
        )
    if isinstance(exc, requests.exceptions.ConnectionError):
        return _join(
            f"Could not reach {instance_url}.",
            url_hint or "Check the instance URL and that this host may open connections to it.",
        )

    response = getattr(exc, "response", None)
    if isinstance(exc, requests.exceptions.HTTPError) and response is not None:
        body = _body(response)
        first = body[0] if isinstance(body, list) and body else body
        if isinstance(first, dict) and first.get("errorCode"):
            code = str(first["errorCode"])
            said = _sentence(f"{code}: {first.get('message') or ''}".rstrip(": "))
            hint = (
                "Give the Run As user the 'API Enabled' permission."
                if code in ("API_DISABLED_FOR_ORG", "API_CURRENTLY_DISABLED")
                else ""
            )
            return _join(f"Salesforce answered HTTP {response.status_code}, {said}", hint, url_hint)
        return _join(f"Salesforce answered HTTP {response.status_code}.", url_hint)
    return _join(_sentence(str(exc) or type(exc).__name__), url_hint)
