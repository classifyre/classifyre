"""Turn Entra ID and Dataverse failures into messages that say what to change.

Both explain a refusal in the response body, which ``requests`` drops from its
own ``401 Client Error`` text. Only that explanation and the URL are repeated
here, never the secret or token that was sent.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit

import requests

_MAX_DETAIL = 300

# Entra ID error number → what to change.
# https://learn.microsoft.com/entra/identity-platform/reference-error-codes
_ENTRA_HINTS: dict[str, str] = {
    "AADSTS7000215": "The client secret is wrong. Enter the secret's Value, not its Secret ID.",
    "AADSTS7000222": "The client secret has expired. Create a new one in the app registration.",
    "AADSTS700016": (
        "No app with this client ID exists in that tenant. Copy the Application (client) ID "
        "and Directory (tenant) ID from the app registration."
    ),
    "AADSTS90002": "The tenant ID is wrong. Copy the Directory (tenant) ID.",
    "AADSTS900023": "The tenant ID is not a tenant. Copy the Directory (tenant) ID.",
    "AADSTS500011": (
        "Entra ID does not know the environment URL in this tenant. Copy the environment URL "
        "from Power Apps and check that the app registration is in the same tenant."
    ),
}

APPLICATION_USER_HINT = (
    "Add the app as an application user of this environment: Power Platform admin center > "
    "Environments > Settings > Users + permissions > Application users, and give it a security "
    "role."
)
ROLE_HINT = (
    "Give the application user a security role with Read access to the tables you want scanned."
)

#: Addresses people paste instead of the environment URL.
_NOT_ENVIRONMENTS = (
    "login.microsoftonline.com",
    "make.powerapps.com",
    "make.powerautomate.com",
    "admin.powerplatform.microsoft.com",
    "entra.microsoft.com",
    "portal.azure.com",
)


class DynamicsAuthError(requests.exceptions.HTTPError):
    """Sign-in was refused. The message is safe to show and log."""


def is_forbidden(exc: BaseException) -> bool:
    response = getattr(exc, "response", None)
    return response is not None and response.status_code == 403


def _body(response: Any) -> dict[str, Any]:
    try:
        body = response.json()
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def _short(text: str) -> str:
    # Entra appends trace and correlation IDs on further lines.
    first = text.strip().split("\n")[0].split(" Trace ID:")[0]
    return " ".join(first.split())[:_MAX_DETAIL].rstrip(".")


def said(response: Any) -> str:
    """``HTTP <status>, <what the service said>``."""
    body = _body(response)
    error = body.get("error")
    if isinstance(error, dict):  # Dataverse: {"error": {"code", "message"}}
        text = str(error.get("message") or error.get("code") or "")
    else:  # Entra ID: {"error", "error_description"}
        text = str(body.get("error_description") or error or "")
    text = _short(text)
    return f"HTTP {response.status_code}, {text}" if text else f"HTTP {response.status_code}"


def environment_url_hint(environment_url: str) -> str:
    host = (urlsplit(environment_url).hostname or "").lower()
    if host in _NOT_ENVIRONMENTS:
        return (
            f"{host} is not an environment URL. In Power Apps open Settings > Developer "
            "resources; the environment URL looks like https://contoso.crm.dynamics.com."
        )
    return ""


def _join(*parts: str) -> str:
    return " ".join(part for part in parts if part)


def login_error(response: Any, *, environment_url: str) -> str:
    """Message for a refused token request."""
    description = str(_body(response).get("error_description") or "")
    hint = next(
        (text for code, text in _ENTRA_HINTS.items() if f"{code}:" in description),
        "",
    )
    return _join(
        f"Entra ID refused the sign-in ({said(response)}).",
        hint,
        environment_url_hint(environment_url),
    )


def describe_error(exc: Exception, *, environment_url: str) -> str:
    """Message for any failure while connecting to or reading from Dataverse."""
    if isinstance(exc, DynamicsAuthError):
        return str(exc)
    url_hint = environment_url_hint(environment_url)
    if isinstance(exc, requests.exceptions.SSLError):
        return _join(f"The TLS certificate of {environment_url} could not be verified.", url_hint)
    if isinstance(exc, requests.exceptions.Timeout):
        return _join(f"{environment_url} did not answer in time.", url_hint or "Try again.")
    if isinstance(exc, requests.exceptions.ConnectionError):
        return _join(
            f"Could not reach {environment_url}.",
            url_hint or "Check the environment URL and that this host may connect to it.",
        )
    response = getattr(exc, "response", None)
    if isinstance(exc, requests.exceptions.HTTPError) and response is not None:
        answer = f"Dataverse refused the request ({said(response)})."
        text = answer.lower()
        if "not a member of the organization" in text or response.status_code == 401:
            return _join(answer, APPLICATION_USER_HINT, url_hint)
        if response.status_code == 403:
            return _join(answer, ROLE_HINT)
        if response.status_code == 404:
            return _join(answer, url_hint or "Check that the environment URL is right.")
        if response.status_code == 429:
            return _join(answer, "The environment's request limit was reached; try again later.")
        return _join(answer, url_hint)
    return _join(str(exc) or type(exc).__name__, url_hint)
