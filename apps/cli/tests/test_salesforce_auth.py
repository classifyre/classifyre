"""Salesforce signs in with a client ID and secret only, and says why when it cannot."""

from __future__ import annotations

from typing import Any
from unittest.mock import MagicMock, patch

import pytest
import requests
from pydantic import ValidationError

from src.sources.salesforce.source import SalesforceSource

INSTANCE = "https://acme.my.salesforce.com"
CLIENT_ID = "3MVG9-test-key"
CLIENT_SECRET = "sf-very-secret-value"


def _recipe(instance_url: str = INSTANCE, masked: dict[str, str] | None = None) -> dict[str, Any]:
    return {
        "type": "SALESFORCE",
        "required": {"instance_url": instance_url},
        "masked": masked or {"client_id": CLIENT_ID, "client_secret": CLIENT_SECRET},
        "sampling": {"strategy": "AUTOMATIC"},
    }


def _response(status: int, payload: Any) -> requests.Response:
    """A real ``Response``, so ``raise_for_status`` behaves as in production."""
    response = requests.Response()
    response.status_code = status
    response.url = f"{INSTANCE}/services/oauth2/token"
    if isinstance(payload, str):
        response._content = payload.encode()
    else:
        response._content = requests.compat.json.dumps(payload).encode()
    return response


def _session(*, post: Any = None, request: Any = None) -> MagicMock:
    session = MagicMock()
    session.headers = {}
    for method, outcome in (("post", post), ("request", request)):
        mock = getattr(session, method)
        if isinstance(outcome, Exception):
            mock.side_effect = outcome
        else:
            mock.return_value = outcome
    return session


def _test_connection(session: MagicMock, instance_url: str = INSTANCE) -> dict[str, Any]:
    source = SalesforceSource(_recipe(instance_url), source_id="sf-auth")
    with patch("requests.Session", return_value=session):
        return source.test_connection()


def test_login_uses_client_credentials_and_the_returned_instance_url() -> None:
    session = _session(
        post=_response(
            200, {"access_token": "tok", "instance_url": "https://other.my.salesforce.com"}
        ),
        request=_response(200, {"sobjects": [{"name": "Account"}]}),
    )

    result = _test_connection(session)

    assert result["status"] == "SUCCESS", result["message"]
    session.post.assert_called_once()
    assert session.post.call_args.args[0] == f"{INSTANCE}/services/oauth2/token"
    assert session.post.call_args.kwargs["data"] == {
        "grant_type": "client_credentials",
        "client_id": CLIENT_ID,
        "client_secret": CLIENT_SECRET,
    }
    assert session.headers["Authorization"] == "Bearer tok"
    assert session.request.call_args.args[1].startswith(
        "https://other.my.salesforce.com/services/data/"
    )


@pytest.mark.parametrize(
    "masked",
    [
        {"access_token": "tok"},
        {"client_id": "cid", "client_secret": "csec", "refresh_token": "rtok"},
        {"client_id": "cid"},
        {"client_secret": "csec"},
        {"client_id": "", "client_secret": "csec"},
    ],
)
def test_only_a_client_id_and_secret_are_accepted(masked: dict[str, str]) -> None:
    with pytest.raises(ValidationError):
        SalesforceSource(_recipe(masked=masked), source_id="sf-auth")


@pytest.mark.parametrize(
    ("error", "description", "expected"),
    [
        ("invalid_client_id", "client identifier invalid", "Consumer Key"),
        ("invalid_client", "invalid client credentials", "client secret does not match"),
        ("invalid_grant", "no client credentials user enabled", "Run As (Username)"),
        ("invalid_grant", "no valid scopes defined", "Manage user data via APIs (api)"),
        ("invalid_grant", "request not supported on this domain", "My Domain URL"),
        ("unsupported_grant_type", "grant type not supported", "Client Credentials Flow is off"),
        ("inactive_user", "user is inactive", "inactive_user: user is inactive"),
    ],
)
def test_a_refused_login_says_what_to_change(error: str, description: str, expected: str) -> None:
    session = _session(post=_response(400, {"error": error, "error_description": description}))

    result = _test_connection(session)

    assert result["status"] == "FAILURE"
    message = result["message"]
    assert message.startswith(
        "Failed to connect to Salesforce. Salesforce refused the login (HTTP 400, "
    )
    assert f"{error}: {description}" in message
    assert expected in message
    assert CLIENT_SECRET not in message
    assert CLIENT_ID not in message


@pytest.mark.parametrize(
    "pasted",
    [
        "https://acme.my.salesforce-setup.com",
        "https://acme.lightning.force.com",
    ],
)
def test_a_pasted_browser_address_names_the_right_one(pasted: str) -> None:
    session = _session(
        post=_response(
            400, {"error": "invalid_client_id", "error_description": "client identifier invalid"}
        )
    )

    message = _test_connection(session, pasted)["message"]

    assert "use https://acme.my.salesforce.com instead" in message


def test_the_shared_login_page_is_not_an_instance_url() -> None:
    session = _session(
        post=_response(
            400,
            {"error": "invalid_grant", "error_description": "request not supported on this domain"},
        )
    )

    message = _test_connection(session, "https://login.salesforce.com")["message"]

    assert "login.salesforce.com is the shared login page" in message


def test_an_answer_that_is_not_salesforce_is_named() -> None:
    session = _session(post=_response(404, "<html>Not Found</html>"))

    message = _test_connection(session)["message"]

    assert "answered HTTP 404 and is not a Salesforce token endpoint" in message
    assert "My Domain URL" in message
    assert "<html>" not in message


@pytest.mark.parametrize(
    ("failure", "expected"),
    [
        (requests.exceptions.ConnectionError("boom"), f"Could not reach {INSTANCE}."),
        (requests.exceptions.SSLError("boom"), "TLS certificate"),
        (requests.exceptions.ConnectTimeout("boom"), "did not answer in time"),
    ],
)
def test_network_failures_are_explained(failure: Exception, expected: str) -> None:
    message = _test_connection(_session(post=failure))["message"]

    assert expected in message
    assert CLIENT_SECRET not in message


def test_a_refused_api_call_repeats_salesforce_error_code() -> None:
    session = _session(
        post=_response(200, {"access_token": "tok"}),
        request=_response(
            403,
            [{"errorCode": "API_DISABLED_FOR_ORG", "message": "The REST API is not enabled"}],
        ),
    )

    message = _test_connection(session)["message"]

    assert "HTTP 403, API_DISABLED_FOR_ORG: The REST API is not enabled." in message
    assert "API Enabled" in message
