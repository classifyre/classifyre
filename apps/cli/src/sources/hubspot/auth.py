"""Personal access key sign-in.

A personal access key is not accepted by the API itself: it is exchanged for an
access token that lives for about half an hour, the way HubSpot's command line
tool does it. Scans and queries can outlive that, so the token is renewed on
the request that needs it.
"""

from __future__ import annotations

import time
from typing import Any

import requests

from .errors import HubSpotAuthError, personal_key_refused

_RENEW_BEFORE_SECONDS = 120.0
_FALLBACK_LIFETIME_SECONDS = 25 * 60.0


def _unauthenticated(request: requests.PreparedRequest) -> requests.PreparedRequest:
    """Keeps the exchange itself from asking this session's auth for a token."""
    return request


class PersonalAccessKeyAuth(requests.auth.AuthBase):
    def __init__(
        self,
        session: requests.Session,
        key: str,
        *,
        base_url: str,
        timeout: float,
    ) -> None:
        self._session = session
        self._key = key
        self._url = f"{base_url}/localdevauth/v1/auth/refresh"
        self._timeout = timeout
        self._token = ""
        self._expires_at = 0.0
        self.scopes: list[str] = []

    def exchange(self, *, timeout: float | None = None) -> None:
        response: Any = self._session.post(
            self._url,
            json={"encodedOAuthRefreshToken": self._key},
            timeout=timeout if timeout is not None else self._timeout,
            auth=_unauthenticated,
        )
        try:
            response.raise_for_status()
            payload = response.json()
            token = str(payload["oauthAccessToken"])
        except (requests.exceptions.HTTPError, ValueError, KeyError, TypeError):
            raise HubSpotAuthError(
                personal_key_refused(response, self._key), response=response
            ) from None
        self._token = token
        expires_ms = payload.get("expiresAtMillis")
        self._expires_at = (
            float(expires_ms) / 1000.0
            if isinstance(expires_ms, (int, float))
            else time.time() + _FALLBACK_LIFETIME_SECONDS
        )
        self.scopes = sorted(str(s) for s in payload.get("scopeGroups") or [])

    def __call__(self, request: requests.PreparedRequest) -> requests.PreparedRequest:
        if time.time() >= self._expires_at - _RENEW_BEFORE_SECONDS:
            self.exchange()
        request.headers["Authorization"] = f"Bearer {self._token}"
        return request
