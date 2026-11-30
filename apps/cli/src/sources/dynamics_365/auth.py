"""Entra ID client credentials sign-in for Dataverse.

The access token lives about an hour (``expires_in``) and the flow issues no
refresh token, so a new one is requested when the old one is about to run out:
scans and queries can take longer than that.

https://learn.microsoft.com/entra/identity-platform/v2-oauth2-client-creds-grant-flow
"""

from __future__ import annotations

import time
from typing import Any
from urllib.parse import urlsplit

import requests

from .errors import DynamicsAuthError, login_error

_RENEW_BEFORE_SECONDS = 300.0
_DEFAULT_LIFETIME_SECONDS = 3600.0

# Environment domain → Entra ID authority, for the national clouds. Every other
# domain (all commercial regions and US GCC) signs in at the global one.
# https://learn.microsoft.com/entra/identity-platform/authentication-national-cloud
_NATIONAL_AUTHORITIES: tuple[tuple[str, str], ...] = (
    (".microsoftdynamics.us", "login.microsoftonline.us"),  # GCC High
    (".appsplatform.us", "login.microsoftonline.us"),  # DoD
    (".dynamics.cn", "login.partner.microsoftonline.cn"),  # operated by 21Vianet
)


def token_endpoint(environment_url: str, tenant_id: str) -> str:
    host = (urlsplit(environment_url).hostname or "").lower()
    authority = next(
        (login for suffix, login in _NATIONAL_AUTHORITIES if host.endswith(suffix)),
        "login.microsoftonline.com",
    )
    return f"https://{authority}/{tenant_id}/oauth2/v2.0/token"


def _unauthenticated(request: requests.PreparedRequest) -> requests.PreparedRequest:
    """Keeps the token request itself from asking this session's auth for a token."""
    return request


class ClientCredentialsAuth(requests.auth.AuthBase):
    def __init__(
        self,
        session: requests.Session,
        *,
        environment_url: str,
        tenant_id: str,
        client_id: str,
        client_secret: str,
        timeout: float,
    ) -> None:
        self._session = session
        self._environment_url = environment_url
        self._url = token_endpoint(environment_url, tenant_id)
        self._form = {
            "grant_type": "client_credentials",
            "client_id": client_id,
            "client_secret": client_secret,
            "scope": f"{environment_url}/.default",
        }
        self._timeout = timeout
        self._token = ""
        self._expires_at = 0.0

    def fetch_token(self, *, timeout: float | None = None) -> None:
        response: Any = self._session.post(
            self._url,
            data=self._form,
            timeout=timeout if timeout is not None else self._timeout,
            auth=_unauthenticated,
        )
        try:
            response.raise_for_status()
            payload = response.json()
            token = str(payload["access_token"])
        except (requests.exceptions.HTTPError, ValueError, KeyError, TypeError):
            raise DynamicsAuthError(
                login_error(response, environment_url=self._environment_url),
                response=response,
            ) from None
        self._token = token
        try:
            lifetime = float(payload.get("expires_in") or _DEFAULT_LIFETIME_SECONDS)
        except (TypeError, ValueError):
            lifetime = _DEFAULT_LIFETIME_SECONDS
        self._expires_at = time.time() + lifetime

    def __call__(self, request: requests.PreparedRequest) -> requests.PreparedRequest:
        if time.time() >= self._expires_at - _RENEW_BEFORE_SECONDS:
            self.fetch_token()
        request.headers["Authorization"] = f"Bearer {self._token}"
        return request
