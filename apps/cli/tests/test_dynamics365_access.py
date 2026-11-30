"""Dynamics 365 asks Dataverse only for what it accepts, as Microsoft documents
it, and says what to change when it cannot sign in or read.

No live environment: the answers follow the shapes in Microsoft's Web API and
Entra ID documentation.
"""

from __future__ import annotations

import asyncio
import json
import time
from typing import Any
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, urlsplit

import pytest
import requests
from pydantic import ValidationError

from src.sources.dynamics_365.auth import ClientCredentialsAuth, token_endpoint
from src.sources.dynamics_365.source import (
    MAX_SELECT_LENGTH,
    Dynamics365Source,
    environment_origin,
    is_selectable,
)

ENV = "https://contoso.crm4.dynamics.com"
API = f"{ENV}/api/data/v9.2"
SECRET = "very-secret-client-value"


def _recipe(environment_url: str = ENV, **scope: Any) -> dict[str, Any]:
    return {
        "type": "DYNAMICS_365",
        "required": {"environment_url": environment_url},
        "masked": {"tenant_id": "tid", "client_id": "cid", "client_secret": SECRET},
        "optional": {"scope": {"include_views": False, "include_relationships": False, **scope}},
        "sampling": {"strategy": "AUTOMATIC", "rows_per_page": 10},
    }


def _response(status: int, payload: Any) -> requests.Response:
    response = requests.Response()
    response.status_code = status
    response.url = API
    response._content = (payload if isinstance(payload, str) else json.dumps(payload)).encode()
    return response


def _dataverse_error(status: int, message: str) -> requests.Response:
    return _response(status, {"error": {"code": "", "message": message}})


class FakeDataverse:
    def __init__(
        self,
        *,
        rows: int = 3,
        attributes: list[dict[str, Any]] | None = None,
        refuse: tuple[str, ...] = (),
        whoami: requests.Response | None = None,
        count: int = 3,
    ) -> None:
        self.rows = [{"accountid": f"a{i}", "name": f"Corp {i}"} for i in range(rows)]
        self.attributes = attributes or [
            {"LogicalName": "accountid", "AttributeType": "Uniqueidentifier"},
            {"LogicalName": "name", "AttributeType": "String"},
        ]
        self.refuse = refuse
        self.whoami = whoami
        self.count = count
        self.calls: list[tuple[str, dict[str, Any], str]] = []

    def request(
        self, method: str, url: str, params: dict[str, Any] | None = None, **kwargs: Any
    ) -> requests.Response:
        del method
        parts = urlsplit(url)
        path = parts.path.removeprefix("/api/data/v9.2/")
        query = {**{k: v[0] for k, v in parse_qs(parts.query).items()}, **(params or {})}
        prefer = (kwargs.get("headers") or {}).get("Prefer", "")
        self.calls.append((path, query, prefer))
        if path == "WhoAmI":
            # An error Response is falsy, so compare with None.
            if self.whoami is not None:
                return self.whoami
            return _response(200, {"OrganizationId": "org-1"})
        if path == "EntityDefinitions":
            return _response(
                200,
                {
                    "value": [
                        {"LogicalName": n, "EntitySetName": f"{n}s", "PrimaryIdAttribute": f"{n}id"}
                        for n in ("account", "contact")
                    ]
                },
            )
        if path.endswith("/Attributes"):
            return _response(200, {"value": self.attributes})
        if path.split("/")[0] in self.refuse:
            return _dataverse_error(403, "Principal user is missing prvReadContact privilege")
        if path.endswith("$count"):
            return _response(200, str(self.count))
        # Rows: $skip does not exist; pages follow @odata.nextLink.
        assert "$skip" not in query and "$top" not in query
        size = int(prefer.rsplit("=", 1)[1])
        assert 1 <= size <= 5000
        start = int(query.get("$skiptoken", 0))
        page: dict[str, Any] = {"value": self.rows[start : start + size]}
        if start + size < len(self.rows):
            page["@odata.nextLink"] = f"{API}/{path}?$skiptoken={start + size}"
        return _response(200, page)

    def source(self, **scope: Any) -> Dynamics365Source:
        source = Dynamics365Source(_recipe(**scope), source_id="d365")
        session = MagicMock()
        session.headers = {}
        session.request.side_effect = self.request
        source._http_session = session
        return source


def _assets(source: Dynamics365Source) -> list[Any]:
    async def collect() -> list[Any]:
        return [a async for batch in source.extract_raw() for a in batch]

    return asyncio.run(collect())


@pytest.mark.parametrize(
    "masked",
    [
        {"access_token": "t"},
        {"tenant_id": "t", "client_id": "c"},
        {"tenant_id": "t", "client_id": "c", "client_secret": ""},
    ],
)
def test_only_an_app_registration_signs_in(masked: dict[str, str]) -> None:
    with pytest.raises(ValidationError):
        Dynamics365Source({**_recipe(), "masked": masked}, source_id="d365")


@pytest.mark.parametrize(
    "pasted",
    [
        f"{ENV}/",
        f"{ENV}/main.aspx?appid=1&pagetype=entitylist",
        "https://contoso.api.crm4.dynamics.com/api/data/v9.2/",
        "https://Contoso.crm4.dynamics.com",
    ],
)
def test_whatever_was_pasted_names_the_environment(pasted: str) -> None:
    assert environment_origin(pasted) == ENV


@pytest.mark.parametrize(
    ("environment", "authority"),
    [
        (ENV, "login.microsoftonline.com"),
        ("https://x.crm9.dynamics.com", "login.microsoftonline.com"),
        ("https://x.crm.microsoftdynamics.us", "login.microsoftonline.us"),
        ("https://x.crm.appsplatform.us", "login.microsoftonline.us"),
        ("https://x.crm.dynamics.cn", "login.partner.microsoftonline.cn"),
    ],
)
def test_the_token_comes_from_the_clouds_own_entra_id(environment: str, authority: str) -> None:
    assert token_endpoint(environment, "tid") == f"https://{authority}/tid/oauth2/v2.0/token"


def test_the_token_is_requested_for_the_environment_and_renewed() -> None:
    session = MagicMock()
    session.post.return_value = _response(200, {"access_token": "one", "expires_in": 3599})
    auth = ClientCredentialsAuth(
        session,
        environment_url=ENV,
        tenant_id="tid",
        client_id="cid",
        client_secret=SECRET,
        timeout=5.0,
    )
    request = requests.Request("GET", API).prepare()

    auth(request)
    auth(request)

    assert session.post.call_count == 1
    assert session.post.call_args.kwargs["data"] == {
        "grant_type": "client_credentials",
        "client_id": "cid",
        "client_secret": SECRET,
        "scope": f"{ENV}/.default",
    }
    auth._expires_at = time.time() + 60  # about to run out
    session.post.return_value = _response(200, {"access_token": "two", "expires_in": 3599})
    auth(request)
    assert request.headers["Authorization"] == "Bearer two"


@pytest.mark.parametrize(
    ("code", "expected"),
    [
        ("AADSTS7000215", "not its Secret ID"),
        ("AADSTS700016", "Application (client) ID"),
        ("AADSTS90002", "Directory (tenant) ID"),
        ("AADSTS500011", "environment URL"),
    ],
)
def test_a_refused_sign_in_says_what_to_change(code: str, expected: str) -> None:
    session = MagicMock()
    session.headers = {}
    session.post.return_value = _response(
        401,
        {"error": "invalid_client", "error_description": f"{code}: refused.\r\nTrace ID: abc"},
    )
    source = Dynamics365Source(_recipe(), source_id="d365")

    with patch("requests.Session", return_value=session):
        result = source.test_connection()

    assert result["status"] == "FAILURE"
    assert f"Entra ID refused the sign-in (HTTP 401, {code}: refused)" in result["message"]
    assert expected in result["message"]
    assert "Trace ID" not in result["message"]
    assert SECRET not in result["message"]


def test_a_missing_application_user_is_named() -> None:
    fake = FakeDataverse(
        whoami=_dataverse_error(403, "The user is not a member of the organization.")
    )

    message = fake.source().test_connection()["message"]

    assert "not a member of the organization" in message
    assert "Application users" in message


def test_signing_in_without_a_role_is_not_a_success() -> None:
    result = FakeDataverse(refuse=("accounts", "contacts")).source().test_connection()

    assert result["status"] == "FAILURE"
    assert "no table can be read" in result["message"]
    assert "Refused: account, contact." in result["message"]
    assert "security role" in result["message"]


def test_unreadable_tables_are_skipped_not_fatal() -> None:
    fake = FakeDataverse(refuse=("contacts",))

    result = fake.source().test_connection()
    source = fake.source()
    assets = _assets(source)

    assert result["status"] == "SUCCESS", result["message"]
    assert "Readable: account." in result["message"]
    assert "No access, so not scanned: contact." in result["message"]
    assert [a.name for a in assets] == ["account"]
    assert not source.partial_coverage


@pytest.mark.parametrize(
    ("attribute", "selectable"),
    [
        ({"AttributeType": "String"}, True),
        ({"AttributeType": "Lookup"}, True),
        ({"AttributeType": "String", "AttributeOf": "primarycontactid"}, False),
        ({"AttributeType": "String", "IsValidODataAttribute": False}, False),
        ({"AttributeType": "String", "IsValidForRead": False}, False),
        ({"AttributeType": "PartyList"}, False),
        ({"AttributeType": "CalendarRules"}, False),
        ({"AttributeType": "Virtual"}, False),
        (
            {"AttributeType": "Virtual", "AttributeTypeName": {"Value": "MultiSelectPicklistType"}},
            True,
        ),
        ({"AttributeType": "Memo", "LogicalName": "documentbody"}, False),
    ],
)
def test_only_selectable_columns_are_asked_for(attribute: dict[str, Any], selectable: bool) -> None:
    assert is_selectable({"LogicalName": "x", **attribute}) is selectable


def test_rows_past_the_first_page_are_reached_without_skip() -> None:
    fake = FakeDataverse(rows=12_000)
    source = fake.source(include_entities=["account"])
    asset = _assets(source)[0]
    handle = source._handles[asset.hash]

    rows = source._fetch_records_page(handle, limit=10, offset=7_000)

    assert [r["accountid"] for r in rows] == [f"a{i}" for i in range(7_000, 7_010)]


@pytest.mark.parametrize(("count", "recorded"), [(4_999, 4_999), (5_000, None)])
def test_a_capped_count_is_not_recorded(count: int, recorded: int | None) -> None:
    source = FakeDataverse(count=count).source(include_entities=["account"])

    assert _assets(source)[0].metadata.get("row_count") == recorded


def test_a_column_list_too_long_for_the_address_is_left_out() -> None:
    names = [f"new_custom_column_with_a_long_name_{i:05d}" for i in range(700)]
    assert len(",".join(names)) > MAX_SELECT_LENGTH
    fake = FakeDataverse(attributes=[{"LogicalName": n, "AttributeType": "String"} for n in names])
    source = fake.source(include_entities=["account"])
    asset = _assets(source)[0]

    source._fetch_records_page(source._handles[asset.hash], limit=5)

    assert "$select" not in fake.calls[-1][1]


def test_linked_columns_of_a_view_are_named_with_a_dot() -> None:
    cleaned = Dynamics365Source.clean_record(
        {
            "@odata.etag": "W/1",
            "primary_x002e_emailaddress1": "a@b.c",
            "_ownerid_value": "g",
            "_ownerid_value@OData.Community.Display.V1.FormattedValue": "Name",
        }
    )

    assert cleaned == {"primary.emailaddress1": "a@b.c", "_ownerid_value": "g"}
