"""Attio says why a token cannot be used, and values are text, not API objects."""

from __future__ import annotations

import asyncio
import json
from typing import Any
from unittest.mock import MagicMock

import pytest
import requests
from pydantic import ValidationError

from src.sources.attio.source import AttioSource, extract_attio_value

TOKEN = "very-secret-attio-token"
API = "https://api.attio.com"


def _recipe(connection: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "type": "ATTIO",
        "required": {},
        "masked": {"access_token": TOKEN},
        "optional": {"connection": connection or {}},
        "sampling": {"strategy": "LATEST"},
    }


def _response(status: int, payload: Any) -> requests.Response:
    response = requests.Response()
    response.status_code = status
    response.url = API
    response._content = json.dumps(payload).encode()
    return response


def _source(
    *,
    active: bool = True,
    refuse: tuple[str, ...] = (),
    failure: Exception | None = None,
) -> AttioSource:
    def request(method: str, url: str, **kwargs: Any) -> requests.Response:
        del method, kwargs
        if failure:
            raise failure
        path = url.removeprefix(API)
        if any(path.endswith(suffix) for suffix in refuse):
            return _response(403, {"code": "unauthorized", "message": "missing scope"})
        if path == "/v2/self":
            if not active:
                return _response(200, {"active": False})
            return _response(200, {"active": True, "workspace_slug": "acme", "scope": "note:read"})
        if path == "/v2/objects":
            return _response(200, {"data": [{"api_slug": "companies"}, {"api_slug": "people"}]})
        return _response(200, {"data": []})

    source = AttioSource(_recipe(), source_id="attio")
    session = MagicMock()
    session.headers = {}
    session.request.side_effect = request
    source._http_session = session
    return source


@pytest.mark.parametrize("setting", ["base_url", "verify_ssl", "request_timeout_seconds"])
def test_the_address_tls_and_timeout_are_not_settings(setting: str) -> None:
    with pytest.raises(ValidationError):
        AttioSource(_recipe({setting: 1}), source_id="attio")


def test_the_default_timeout_is_generous() -> None:
    assert AttioSource(_recipe(), source_id="attio").request_timeout() == 120.0


def test_an_unknown_token_is_not_a_success() -> None:
    result = _source(active=False).test_connection()

    assert result["status"] == "FAILURE"
    assert "does not recognise this access token" in result["message"]
    assert TOKEN not in result["message"]


def test_the_test_names_what_is_readable_and_what_is_skipped() -> None:
    result = _source(refuse=("/people/records/query", "/v2/lists")).test_connection()

    assert result["status"] == "SUCCESS", result["message"]
    assert "(workspace=acme). Readable: companies, notes." in result["message"]
    assert "people (record_permission:read)" in result["message"]
    assert "lists (list_configuration:read and list_entry:read)" in result["message"]


@pytest.mark.parametrize(
    ("refused", "named"),
    [
        (("/v2/objects",), "objects (object_configuration:read)"),
        (("/records/query",), "companies (record_permission:read)"),
    ],
)
def test_a_token_that_reads_nothing_says_which_scopes(refused: tuple[str, ...], named: str) -> None:
    result = _source(refuse=refused).test_connection()

    assert result["status"] == "FAILURE"
    assert "cannot read any records" in result["message"]
    assert "Its scopes: note:read." in result["message"]
    assert named in result["message"]


def test_a_network_failure_is_explained() -> None:
    message = _source(failure=requests.exceptions.ConnectionError("boom")).test_connection()[
        "message"
    ]

    assert message.startswith(f"Failed to connect to Attio. Could not reach {API}.")


def test_a_broken_list_listing_does_not_retire_lists() -> None:
    source = _source()
    request = source._http_session.request.side_effect  # type: ignore[union-attr]

    def broken(method: str, url: str, **kwargs: Any) -> requests.Response:
        if url.endswith("/v2/lists"):
            return _response(500, {"message": "boom"})
        if url.endswith("/attributes"):
            return _response(200, {"data": []})
        return request(method, url, **kwargs)

    source._http_session.request.side_effect = broken  # type: ignore[union-attr]

    async def collect() -> list[Any]:
        return [a async for batch in source.extract_raw() for a in batch]

    assert [a.name for a in asyncio.run(collect())] == ["companies", "people", "notes"]
    assert source.partial_coverage


def _note(i: int) -> dict[str, Any]:
    return {
        "id": {"workspace_id": "w", "note_id": f"n-{i}"},
        "parent_object": "companies",
        "parent_record_id": f"c-{i}",
        "title": f"Call {i}",
        "content_plaintext": f"Spoke to person{i}@acme.com",
        "content_markdown": f"**Spoke** to person{i}@acme.com",
        "meeting_id": None,
        "tags": [],
        "created_by_actor": {"type": "workspace-member", "id": "m-1"},
        "created_at": "2026-01-02T03:04:05Z",
    }


class _Notes:
    """Attio's notes endpoint: never more than 50 for one request."""

    def __init__(self, count: int, *, refused: bool = False) -> None:
        self.notes = [_note(i) for i in range(count)]
        self.refused = refused
        self.asked: list[tuple[int, int]] = []

    def request(
        self, method: str, url: str, params: Any = None, **kwargs: Any
    ) -> requests.Response:
        del method, kwargs
        path = url.removeprefix(API)
        if path == "/v2/self":
            return _response(200, {"active": True, "workspace_slug": "acme"})
        if path == "/v2/objects":
            return _response(200, {"data": [{"api_slug": "companies"}]})
        if path == "/v2/notes":
            if self.refused:
                return _response(403, {"code": "unauthorized", "message": "missing scope"})
            limit, offset = params["limit"], params["offset"]
            assert limit <= 50, "Attio refuses larger pages"
            self.asked.append((limit, offset))
            return _response(200, {"data": self.notes[offset : offset + limit]})
        return _response(200, {"data": []})

    def source(self, strategy: str = "ALL") -> AttioSource:
        recipe = _recipe()
        recipe["sampling"] = {"strategy": strategy, "rows_per_page": 100}
        recipe["optional"]["scope"] = {"include_lists": False}
        source = AttioSource(recipe, source_id="attio")
        session = MagicMock()
        session.headers = {}
        session.request.side_effect = self.request
        source._http_session = session
        return source


def _scan(source: AttioSource) -> tuple[list[Any], str]:
    async def run() -> tuple[list[Any], str]:
        assets = [a async for batch in source.extract_raw() for a in batch]
        notes = next((a for a in assets if a.asset_kind == "note"), None)
        text = ""
        if notes is not None:
            text = "\n".join([page[1] async for page in source.fetch_content_pages(notes.hash)])
        return assets, text

    return asyncio.run(run())


def test_every_note_is_read_in_pages_attio_accepts() -> None:
    attio = _Notes(120)
    source = attio.source()

    assets, text = _scan(source)

    notes = next(a for a in assets if a.asset_kind == "note")
    assert notes.name == "notes"
    assert notes.urn == "attio://acme/note/notes"
    assert [c["name"] for c in notes.metadata["columns"]][:5] == [
        "note_id",
        "parent_object",
        "parent_record_id",
        "title",
        "content",
    ]
    assert "person0@acme.com" in text and "person119@acme.com" in text
    assert "**Spoke**" not in text
    assert (50, 100) in attio.asked
    companies = next(a for a in assets if a.name == "companies")
    assert any(
        e.from_hash == notes.hash and e.to_hash == companies.hash for e in source.drain_edges()
    )


def test_notes_without_the_scope_are_skipped_and_named() -> None:
    attio = _Notes(3, refused=True)
    source = attio.source()

    result = source.test_connection()
    assets, _ = _scan(source)

    assert result["status"] == "SUCCESS"
    assert "notes (note:read)" in result["message"]
    assert [a.name for a in assets] == ["companies"]
    assert not source.partial_coverage


@pytest.mark.parametrize(
    ("entry", "expected"),
    [
        (
            {
                "line_1": "1 Main St",
                "line_2": None,
                "locality": "Linz",
                "region": None,
                "postcode": "4020",
                "country_code": "AT",
                "latitude": "48.3",
            },
            "1 Main St, Linz, 4020, AT",
        ),
        ({"line_1": None, "locality": "Linz", "country_code": "AT"}, "Linz, AT"),
        ({"line_1": None, "locality": None}, None),
        ({"referenced_actor_type": "system", "referenced_actor_id": None}, "system"),
        ({"referenced_actor_type": "workspace-member", "referenced_actor_id": "m-1"}, "m-1"),
        (
            {
                "interaction_type": "email",
                "interacted_at": "2026-01-02T03:04:05Z",
                "owner_actor": {},
            },
            "email 2026-01-02T03:04:05Z",
        ),
    ],
)
def test_values_are_text_not_api_objects(entry: dict[str, Any], expected: str | None) -> None:
    assert extract_attio_value(entry) == expected
