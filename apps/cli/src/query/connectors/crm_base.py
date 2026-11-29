"""Shared HTTP base for live CRM Arrow query connectors.

Centralizes:
- Deadline-bounded OAuth/session acquisition via ``client.open_session(...)``,
  counting token requests in ``request.stats.requests`` (QC R5 & §5.2).
- Deadline-bounded HTTP calls with safe, secret-free error messages.
- Common ``label()`` resolution for CRM sources whose base URL lives in
  ``optional.connection.base_url`` (HubSpot, Attio) or ``required.<url_field>``
  (Salesforce, Dynamics 365).
"""

from __future__ import annotations

from typing import Any, ClassVar
from urllib.parse import urlsplit

import requests

from .arrow import ArrowConnector, ConnectorError, ScanRequest


class HttpCrmConnector(ArrowConnector):
    """Shared HTTP transport and auth-deadline base for CRM Arrow connectors."""

    #: When set, ``label()`` reads ``optional.connection.base_url`` falling back to this URL.
    default_base_url: ClassVar[str] = ""

    def label(self) -> str | None:
        if self.default_base_url:
            raw_url = str(self.source.connection_option("base_url") or self.default_base_url)
            parts = urlsplit(raw_url)
            if not parts.hostname:
                return None
            port = f":{parts.port}" if parts.port else ""
            return f"{parts.scheme}://{parts.hostname}{port}/"
        return super().label()

    def open_session(self, client: Any, request: ScanRequest) -> tuple[Any, float]:
        """Acquire an authenticated session obeying ``request.deadline`` and counting OAuth calls."""
        default_timeout = float(client.request_timeout())
        auth_timeout = request.timeout(default_timeout)

        def _count_auth_request() -> None:
            request.stats.requests += 1

        try:
            session = client.open_session(timeout=auth_timeout, on_request=_count_auth_request)
        except ConnectorError:
            raise
        except requests.exceptions.Timeout:
            raise ConnectorError(f"{self.where()} did not answer in time.", "timeout") from None
        except requests.exceptions.RequestException:
            raise ConnectorError(f"{self.where()} could not authenticate.") from None
        except Exception:
            raise ConnectorError(f"{self.where()} refused the source's credentials.") from None
        return session, default_timeout

    def http_call(
        self,
        session: Any,
        method: str,
        url: str,
        request: ScanRequest,
        timeout: float,
        **kwargs: Any,
    ) -> Any:
        try:
            response = getattr(session, method)(url, timeout=request.timeout(timeout), **kwargs)
        except requests.exceptions.Timeout:
            raise ConnectorError(f"{self.where()} did not answer in time.", "timeout") from None
        except requests.exceptions.RequestException:
            raise ConnectorError(f"{self.where()} is unreachable.") from None
        request.stats.requests += 1
        return response

    def check_response(self, response: Any) -> None:
        if response.status_code in (401, 403):
            raise ConnectorError(f"{self.where()} refused the source's credentials.")
        if response.status_code >= 400:
            raise ConnectorError(f"{self.where()} returned HTTP {response.status_code}.")
