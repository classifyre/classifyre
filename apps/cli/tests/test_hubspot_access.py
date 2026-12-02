"""HubSpot signs in with a service key or a personal access key, reads every
property it may, and says what to change when it cannot."""

from __future__ import annotations

import asyncio
import json
import time
from typing import Any
from unittest.mock import MagicMock, patch

import pytest
import requests
from pydantic import ValidationError

from src.sources.hubspot.auth import PersonalAccessKeyAuth
from src.sources.hubspot.source import MAX_QUERY_PROPERTIES, HubSpotSource

SERVICE_KEY = "pat-eu1-very-secret-service-key"
PERSONAL_KEY = "CiRldTEtvery-secret-personal-key"
API = "https://api.hubapi.com"


def _recipe(masked: dict[str, str] | None = None, **scope: Any) -> dict[str, Any]:
    return {
        "type": "HUBSPOT",
        "required": {},
        "masked": masked or {"service_key": SERVICE_KEY},
        "optional": {"scope": {"include_custom_objects": False, **scope}},
        "sampling": {"strategy": "LATEST", "rows_per_page": 10},
    }


def _response(status: int, payload: Any) -> requests.Response:
    response = requests.Response()
    response.status_code = status
    response.url = API
    response._content = json.dumps(payload).encode()
    return response


def _forbidden() -> requests.Response:
    return _response(403, {"category": "MISSING_SCOPES", "message": "missing scopes"})


class FakeHubSpot:
    """Answers the calls the source makes; ``readable`` objects exist."""

    def __init__(
        self,
        readable: dict[str, list[str]],
        *,
        sensitive: dict[str, list[str]] | None = None,
        refuse_sensitive_values: bool = False,
        lists_readable: bool = True,
        account_status: int = 200,
    ) -> None:
        self.readable = readable
        self.sensitive = sensitive or {}
        self.refuse_sensitive_values = refuse_sensitive_values
        self.lists_readable = lists_readable
        self.account_status = account_status
        self.calls: list[tuple[str, str, Any, Any]] = []

    def session(self) -> MagicMock:
        session = MagicMock()
        session.headers = {}
        session.request.side_effect = self.request
        return session

    def request(
        self,
        method: str,
        url: str,
        params: dict[str, Any] | None = None,
        json: Any = None,
        **kwargs: Any,
    ) -> requests.Response:
        del kwargs
        params = params or {}
        path = url.removeprefix(API)
        self.calls.append((method, path, params, json))
        if path == "/account-info/v3/details":
            if self.account_status != 200:
                return _response(self.account_status, {"category": "INVALID_AUTHENTICATION"})
            return _response(200, {"portalId": 149, "uiDomain": "app-eu1.hubspot.com"})
        if path == "/oauth/v2/private-apps/get/access-token-info":
            return _response(200, {"scopes": ["oauth", "reporting.full.read"]})
        if path == "/crm/v3/lists/search":
            if not self.lists_readable:
                return _forbidden()
            first = json["offset"] == 0
            return _response(
                200,
                {
                    "lists": [
                        {
                            "listId": "1" if first else "2",
                            "name": "a" if first else "b",
                            "additionalProperties": {"hs_list_size": "3"},
                        }
                    ],
                    "hasMore": first,
                    "offset": 250,
                },
            )
        if path.startswith("/crm/v3/properties/"):
            name = path.rsplit("/", 1)[1]
            if name not in self.readable:
                return _forbidden()
            if params.get("dataSensitivity") == "sensitive":
                return _response(
                    200,
                    {
                        "results": [
                            {"name": p, "dataSensitivity": "sensitive"}
                            for p in self.sensitive.get(name, [])
                        ]
                    },
                )
            if params.get("dataSensitivity"):
                return _forbidden()
            return _response(
                200, {"results": [{"name": p, "type": "string"} for p in self.readable[name]]}
            )
        if path.startswith("/crm/v4/associations/"):
            return _response(200, {"results": []})
        name = path.split("/")[4]
        if name not in self.readable:
            return _forbidden()
        if path.endswith("/search"):
            return _response(200, {"total": 1, "results": []})
        if path.endswith("/batch/read"):
            values = {p: f"{p}-value" for p in json["properties"]}
            return _response(
                200, {"results": [{"id": i["id"], "properties": values} for i in json["inputs"]]}
            )
        asked = [p for p in str(params.get("properties") or "").split(",") if p]
        if self.refuse_sensitive_values and set(asked) & set(self.sensitive.get(name, [])):
            return _forbidden()
        return _response(
            200, {"results": [{"id": "7", "properties": {p: f"{p}-value" for p in asked}}]}
        )


def _assets(source: HubSpotSource) -> list[Any]:
    async def collect() -> list[Any]:
        return [asset async for batch in source.extract_raw() for asset in batch]

    return asyncio.run(collect())


def _source(fake: FakeHubSpot, **scope: Any) -> HubSpotSource:
    source = HubSpotSource(_recipe(**scope), source_id="hs")
    source._http_session = fake.session()
    return source


def _content(source: HubSpotSource, asset: Any) -> str:
    result = asyncio.run(source.fetch_content(asset.hash))
    assert result is not None
    return result[1]


@pytest.mark.parametrize(
    "masked",
    [
        {"access_token": "pat-x"},
        {"client_id": "a", "client_secret": "b", "refresh_token": "c"},
        {"service_key": "pat-x", "personal_access_key": "Ci"},
        {"service_key": ""},
    ],
)
def test_only_a_service_key_or_a_personal_access_key_is_accepted(masked: dict[str, str]) -> None:
    with pytest.raises(ValidationError):
        HubSpotSource(_recipe(masked), source_id="hs")


def test_a_key_without_read_scopes_fails_the_test_and_says_which_to_add() -> None:
    result = _source(FakeHubSpot({})).test_connection()

    assert result["status"] == "FAILURE"
    message = result["message"]
    assert "cannot read any CRM data" in message
    assert "Its scopes: oauth, reporting.full.read." in message
    assert "contacts (crm.objects.contacts.read)" in message
    assert "tickets (crm.objects.tickets.read)" in message
    assert SERVICE_KEY not in message


def test_the_test_names_what_is_readable_and_what_is_skipped() -> None:
    fake = FakeHubSpot({"contacts": ["email"], "calls": ["hs_call_body"]}, lists_readable=False)

    result = _source(fake).test_connection()

    assert result["status"] == "SUCCESS", result["message"]
    assert "Readable: contacts, calls." in result["message"]
    assert "companies (crm.objects.companies.read)" in result["message"]
    assert "lists (crm.lists.read)" in result["message"]


def test_a_refused_service_key_is_named() -> None:
    message = _source(FakeHubSpot({}, account_status=401)).test_connection()["message"]

    assert "does not accept this service key (HTTP 401, INVALID_AUTHENTICATION)" in message
    assert SERVICE_KEY not in message


def test_scan_reads_every_readable_object_and_its_sensitive_properties() -> None:
    fake = FakeHubSpot(
        {"contacts": ["email", "phone"], "notes": ["hs_note_body"]}, sensitive={"contacts": ["ssn"]}
    )
    source = _source(fake)

    assets = _assets(source)

    objects = {a.name: a for a in assets if a.asset_kind == "object"}
    assert set(objects) == {"contacts", "notes"}
    columns = [c["name"] for c in objects["contacts"].metadata["columns"]]
    assert columns == ["id", "createdAt", "updatedAt", "email", "phone", "ssn"]
    assert "ssn-value" in _content(source, objects["contacts"])
    assert objects["contacts"].external_url == (
        "https://app-eu1.hubspot.com/contacts/149/objects/0-1/views/all/list"
    )
    # Both pages of lists, not only the first.
    assert [a.name for a in assets if a.asset_kind == "list"] == ["a", "b"]
    assert [a.metadata["row_count"] for a in assets if a.asset_kind == "list"] == [3, 3]
    # A missing scope is not a broken listing.
    assert not source.partial_coverage


def test_refused_sensitive_values_leave_the_other_properties() -> None:
    fake = FakeHubSpot(
        {"contacts": ["email"]}, sensitive={"contacts": ["ssn"]}, refuse_sensitive_values=True
    )
    source = _source(fake, include_objects=["contacts"], include_lists=False)

    content = _content(source, _assets(source)[0])

    assert "email-value" in content
    assert "ssn-value" not in content


def test_refused_records_are_explained_without_the_long_address() -> None:
    fake = FakeHubSpot({"contacts": ["email"]})
    source = _source(fake, include_objects=["contacts"], include_lists=False)
    asset = _assets(source)[0]
    del fake.readable["contacts"]  # the scope is gone by the time records are read

    with pytest.raises(requests.exceptions.HTTPError) as refused:
        _content(source, asset)

    message = str(refused.value)
    assert message.startswith(
        "HubSpot refused to read the records of contacts (HTTP 403, MISSING_SCOPES"
    )
    assert "run the scan again" in message
    assert "properties=" not in message


def test_many_properties_are_read_by_id_instead_of_in_the_address() -> None:
    names = [f"custom_property_number_{i:04d}" for i in range(600)]
    assert len(",".join(names)) > MAX_QUERY_PROPERTIES
    fake = FakeHubSpot({"contacts": names})
    source = _source(fake, include_objects=["contacts"], include_lists=False)

    content = _content(source, _assets(source)[0])

    assert f"{names[-1]}-value" in content
    batch = [c for c in fake.calls if c[1].endswith("/batch/read")]
    assert batch and batch[0][3]["properties"] == names
    assert all(
        "properties" not in c[2] for c in fake.calls if c[0] == "GET" and c[1].endswith("/contacts")
    )


def test_a_broken_listing_does_not_retire_what_was_not_listed() -> None:
    fake = FakeHubSpot({"contacts": ["email"]})
    session = fake.session()

    def request(method: str, url: str, **kwargs: Any) -> requests.Response:
        if url.endswith("/crm/v3/objects/companies"):
            return _response(500, {"message": "boom"})
        return fake.request(method, url, **kwargs)

    session.request.side_effect = request
    source = HubSpotSource(
        _recipe(include_objects=["contacts", "companies"], include_lists=False), source_id="hs"
    )
    source._http_session = session

    assert [a.name for a in _assets(source)] == ["contacts"]
    assert source.partial_coverage


def _exchange(status: int, payload: Any) -> MagicMock:
    session = MagicMock()
    session.headers = {}
    session.post.return_value = _response(status, payload)
    return session


def test_a_personal_access_key_is_exchanged_and_renewed() -> None:
    expires = (time.time() + 1800) * 1000
    session = _exchange(200, {"oauthAccessToken": "tok-1", "expiresAtMillis": expires})
    auth = PersonalAccessKeyAuth(session, PERSONAL_KEY, base_url=API, timeout=5.0)
    request = requests.Request("GET", API).prepare()

    auth(request)
    auth(request)

    assert request.headers["Authorization"] == "Bearer tok-1"
    assert session.post.call_count == 1
    assert session.post.call_args.args[0] == f"{API}/localdevauth/v1/auth/refresh"
    assert session.post.call_args.kwargs["json"] == {"encodedOAuthRefreshToken": PERSONAL_KEY}

    auth._expires_at = time.time() + 30  # about to run out
    session.post.return_value = _response(
        200, {"oauthAccessToken": "tok-2", "expiresAtMillis": expires}
    )
    auth(request)
    assert request.headers["Authorization"] == "Bearer tok-2"


@pytest.mark.parametrize(
    ("key", "expected"),
    [
        (PERSONAL_KEY, "does not accept this personal access key"),
        (SERVICE_KEY, "choose Service Key"),
    ],
)
def test_a_refused_personal_access_key_says_why(key: str, expected: str) -> None:
    session = _exchange(401, {"category": "INVALID_AUTHENTICATION", "message": "malformed"})
    source = HubSpotSource(_recipe({"personal_access_key": key}), source_id="hs")

    with patch("requests.Session", return_value=session):
        result = source.test_connection()

    assert result["status"] == "FAILURE"
    assert expected in result["message"]
    assert key not in result["message"]


def test_a_network_failure_is_explained() -> None:
    session = MagicMock()
    session.headers = {}
    session.request.side_effect = requests.exceptions.ConnectionError("boom")
    source = HubSpotSource(_recipe(), source_id="hs")
    source._http_session = session

    message = source.test_connection()["message"]

    assert message.startswith(f"Failed to connect to HubSpot. Could not reach {API}.")
