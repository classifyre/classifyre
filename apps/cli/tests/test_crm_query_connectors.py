"""End-to-end DuckDB SQL tests for all four CRM Arrow query connectors.

Verifies that real DuckDB SQL queries execute cleanly against live CRM
bindings (`SalesforceConnector`, `HubSpotConnector`, `Dynamics365Connector`,
`AttioConnector`) with:
- Projection pushdown (only requested fields sent to the CRM API)
- Predicate pushdown (`WHERE` -> SOQL / HubSpot Search / OData `$filter` / Attio filter)
- Masked/withheld column protection (never pushing predicates on masked columns)
- Cross-CRM SQL joins and aggregations on typed numeric/date/timestamp columns
- HubSpot Search 10k-row fallback to uncapped List API
"""

from __future__ import annotations

import datetime as dt
import time
from typing import Any
from unittest.mock import MagicMock, patch

import duckdb
import pytest

from src.query.bindings import SourceBinding
from src.query.connectors.arrow import (
    ConnectorError,
    ScanRequest,
    ScanStats,
    declared_schema,
    to_batch,
)
from src.query.connectors.attio import AttioConnector, build_attio_filter
from src.query.connectors.base import TableLocation
from src.query.connectors.crm_types import coerce_rows
from src.query.connectors.dynamics_365 import Dynamics365Connector, build_odata_filter
from src.query.connectors.hubspot import HubSpotConnector, build_hubspot_filters
from src.query.connectors.salesforce import SalesforceConnector, build_soql_where
from src.query.predicate import Predicate


def _fake_response(payload: Any, status_code: int = 200) -> MagicMock:
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = {}
    resp.content = b"{}"
    resp.json.return_value = payload
    return resp


def test_crm_type_coercion_handles_strings_dates_and_timestamps() -> None:
    cols = (
        ("id", "VARCHAR"),
        ("count", "BIGINT"),
        ("amount", "DOUBLE"),
        ("active", "BOOLEAN"),
        ("close_date", "DATE"),
        ("updated_at", "TIMESTAMP WITH TIME ZONE"),
        ("tags", "VARCHAR[]"),
    )
    rows = coerce_rows(
        [
            {
                "id": "1",
                "count": "42",
                "amount": "15000.50",
                "active": "true",
                "close_date": "2026-03-15",
                "updated_at": "2026-03-15T10:30:00.000+0000",
                "tags": ["vip", "eu"],
            },
            {
                "id": "2",
                "count": "",
                "amount": None,
                "active": "false",
                "close_date": "",
                "updated_at": "1736937000000",  # HubSpot epoch ms
                "tags": [],
            },
        ],
        cols,
    )
    assert rows[0]["count"] == 42
    assert rows[0]["amount"] == 15000.5
    assert rows[0]["active"] is True
    assert rows[0]["close_date"].isoformat() == "2026-03-15"
    assert rows[0]["updated_at"].year == 2026
    assert rows[1]["count"] is None
    assert rows[1]["active"] is False
    assert rows[1]["updated_at"].year == 2025


def test_salesforce_sql_query_with_soql_pushdown_and_report() -> None:
    recipe = {
        "type": "SALESFORCE",
        "required": {"instance_url": "https://acme.my.salesforce.com"},
        "masked": {"client_id": "cid", "client_secret": "csec"},
        "sampling": {"strategy": "LATEST"},
    }
    binding = SourceBinding("sf", 0, recipe, "sf-1")
    client = binding.instance()
    seen_soql: list[str] = []

    session = MagicMock()

    def _get(url: str, params: dict[str, Any] | None = None, **kwargs: Any) -> MagicMock:
        del kwargs
        if "/query" in url:
            q = (params or {}).get("q", "")
            seen_soql.append(q)
            return _fake_response(
                {
                    "done": True,
                    "records": [
                        {
                            "Id": "0061",
                            "Name": "Big Deal",
                            "Amount": 80000.0,
                            "StageName": "Closed Won",
                        },
                        {
                            "Id": "0062",
                            "Name": "Small Deal",
                            "Amount": 5000.0,
                            "StageName": "Prospecting",
                        },
                    ],
                }
            )
        if "/analytics/reports/00O1" in url:
            return _fake_response(
                {
                    "reportMetadata": {"detailColumns": ["Opportunity.Name", "Opportunity.Amount"]},
                    "factMap": {
                        "T!T": {
                            "rows": [
                                {"dataCells": [{"value": "Big Deal"}, {"value": 80000.0}]},
                            ]
                        }
                    },
                }
            )
        raise AssertionError(f"Unexpected URL: {url}")

    session.get.side_effect = _get
    client._http_session = session

    opp_loc = TableLocation(
        kind="connector",
        schema="objects",
        table="Opportunity",
        columns=(
            ("Id", "VARCHAR"),
            ("Name", "VARCHAR"),
            ("Amount", "DOUBLE"),
            ("StageName", "VARCHAR"),
        ),
        withheld=frozenset({"name"}),
    )
    rep_loc = TableLocation(
        kind="connector",
        schema="reports",
        table="00O1",
        columns=(("Opportunity.Name", "VARCHAR"), ("Opportunity.Amount", "DOUBLE")),
    )

    conn = duckdb.connect()
    opp_rel = binding.relation(conn, opp_loc)
    rep_rel = binding.relation(conn, rep_loc)

    rows = conn.execute(
        f"SELECT Name, Amount FROM {opp_rel} WHERE StageName = 'Closed Won' AND Name = 'Big Deal' AND Amount > 50000"
    ).fetchall()
    assert rows == [("Big Deal", 80000.0)]
    assert seen_soql
    # StageName is pushed to SOQL; Name is withheld (masked) so NEVER pushed to Salesforce!
    assert "StageName = 'Closed Won'" in seen_soql[0]
    assert "Big Deal" not in seen_soql[0]
    assert "Id" not in seen_soql[0].split("FROM")[0]  # projection pushdown

    rep_rows = conn.execute(
        f'SELECT "Opportunity.Name", "Opportunity.Amount" FROM {rep_rel}'
    ).fetchall()
    assert rep_rows == [("Big Deal", 80000.0)]
    binding.close()


def test_hubspot_sql_query_search_pushdown_and_10k_fallback() -> None:
    recipe = {
        "type": "HUBSPOT",
        "required": {},
        "masked": {"service_key": "pat-test"},
        "sampling": {"strategy": "LATEST"},
    }
    binding = SourceBinding("hs", 0, recipe, "hs-1")
    client = binding.instance()
    calls: list[tuple[str, str, Any]] = []

    session = MagicMock()

    def _post(url: str, json: Any = None, **kwargs: Any) -> MagicMock:
        del kwargs
        calls.append(("POST", url, json))
        if url.endswith("/crm/v3/objects/deals/search"):
            # Simulate >= 10,000 hits to verify automatic fallback to uncapped List API
            if (
                json
                and json.get("filterGroups", [{}])[0].get("filters", [{}])[0].get("value")
                == "fallback"
            ):
                return _fake_response({"total": 12000, "results": []})
            return _fake_response(
                {
                    "total": 1,
                    "results": [
                        {"id": "d1", "properties": {"dealname": "Enterprise", "amount": "95000.50"}}
                    ],
                }
            )
        raise AssertionError(f"Unexpected POST: {url}")

    def _get(url: str, params: dict[str, Any] | None = None, **kwargs: Any) -> MagicMock:
        del kwargs
        calls.append(("GET", url, params))
        return _fake_response(
            {
                "results": [
                    {"id": "d2", "properties": {"dealname": "fallback", "amount": "12000"}},
                ]
            }
        )

    session.post.side_effect = _post
    session.get.side_effect = _get
    client._http_session = session

    loc = TableLocation(
        kind="connector",
        schema="objects",
        table="deals",
        columns=(("id", "VARCHAR"), ("dealname", "VARCHAR"), ("amount", "DOUBLE")),
    )
    conn = duckdb.connect()
    rel = binding.relation(conn, loc)

    # Pushdown on dealname through HubSpot Search API + string->DOUBLE SUM()
    res = conn.execute(
        f"SELECT dealname, SUM(amount) FROM {rel} WHERE dealname = 'Enterprise' AND amount > 50000 GROUP BY dealname"
    ).fetchall()
    assert res == [("Enterprise", 95000.5)]
    assert calls[0][0] == "POST"
    assert calls[0][1].endswith("/crm/v3/objects/deals/search")

    # Fallback to uncapped List API when Search hits 10,000 cap
    res2 = conn.execute(
        f"SELECT dealname, amount FROM {rel} WHERE dealname = 'fallback'"
    ).fetchall()
    assert res2 == [("fallback", 12000.0)]
    assert any(m == "GET" and u.endswith("/crm/v3/objects/deals") for m, u, _ in calls)
    binding.close()


def test_dynamics365_sql_query_odata_pushdown_and_saved_view() -> None:
    recipe = {
        "type": "DYNAMICS_365",
        "required": {"environment_url": "https://contoso.crm.dynamics.com"},
        "masked": {"tenant_id": "tid", "client_id": "cid", "client_secret": "csec"},
        "sampling": {"strategy": "LATEST"},
    }
    binding = SourceBinding("d365", 0, recipe, "d365-1")
    client = binding.instance()
    seen_params: list[dict[str, Any]] = []

    session = MagicMock()

    def _get(url: str, params: dict[str, Any] | None = None, **kwargs: Any) -> MagicMock:
        del url, kwargs
        seen_params.append(dict(params or {}))
        return _fake_response(
            {
                "value": [
                    {
                        "@odata.etag": "W/1",
                        "accountid": "a1",
                        "name": "Contoso",
                        "statecode": 0,
                        "revenue": 250000.0,
                    },
                ]
            }
        )

    session.get.side_effect = _get
    client._http_session = session

    obj_loc = TableLocation(
        kind="connector",
        schema="objects",
        table="accounts",
        columns=(
            ("accountid", "VARCHAR"),
            ("name", "VARCHAR"),
            ("statecode", "BIGINT"),
            ("revenue", "DOUBLE"),
        ),
    )
    view_loc = TableLocation(
        kind="connector",
        schema="views",
        table="view-guid-1",
        database="accounts",
        columns=(("accountid", "VARCHAR"), ("name", "VARCHAR")),
    )

    conn = duckdb.connect()
    obj_rel = binding.relation(conn, obj_loc)
    view_rel = binding.relation(conn, view_loc)

    rows = conn.execute(
        f"SELECT name, revenue FROM {obj_rel} WHERE statecode = 0 AND revenue >= 100000"
    ).fetchall()
    assert rows == [("Contoso", 250000.0)]
    assert set(seen_params[0]["$select"].split(",")) == {"name", "revenue", "statecode"}
    assert seen_params[0]["$filter"] == "statecode eq 0"

    vrows = conn.execute(f"SELECT name FROM {view_rel}").fetchall()
    assert vrows == [("Contoso",)]
    assert seen_params[1]["savedQuery"] == "view-guid-1"
    binding.close()


def test_attio_sql_query_reads_every_note() -> None:
    recipe = {
        "type": "ATTIO",
        "required": {},
        "masked": {"access_token": "tok"},
        "sampling": {"strategy": "LATEST"},
    }
    binding = SourceBinding("attio", 0, recipe, "attio-notes")
    client = binding.instance()
    notes = [
        {"id": {"note_id": f"n-{i}"}, "title": f"t{i}", "content_plaintext": f"c{i}"}
        for i in range(60)
    ]
    offsets: list[int] = []

    def _get(url: str, params: dict[str, Any] | None = None, **kwargs: Any) -> MagicMock:
        del kwargs
        assert url.endswith("/v2/notes")
        assert params is not None and params["limit"] == 50
        offsets.append(params["offset"])
        return _fake_response({"data": notes[params["offset"] : params["offset"] + 50]})

    session = MagicMock()
    session.get.side_effect = _get
    client._http_session = session
    location = TableLocation(
        kind="connector",
        schema="notes",
        table="notes",
        columns=(("note_id", "VARCHAR"), ("title", "VARCHAR"), ("content", "VARCHAR")),
    )
    request = ScanRequest(
        columns=None, predicates=(), deadline=time.monotonic() + 30, stats=ScanStats()
    )

    batches = list(AttioConnector(binding).scan(location, request))

    assert sum(len(batch) for batch in batches) == 60
    assert offsets == [0, 50]
    binding.close()


def test_attio_sql_query_join_object_and_list() -> None:
    recipe = {
        "type": "ATTIO",
        "required": {},
        "masked": {"access_token": "tok"},
        "optional": {"connection": {"workspace": "acme"}},
        "sampling": {"strategy": "LATEST"},
    }
    binding = SourceBinding("attio", 0, recipe, "attio-1")
    client = binding.instance()
    seen_bodies: list[dict[str, Any]] = []

    session = MagicMock()

    def _post(url: str, json: Any = None, **kwargs: Any) -> MagicMock:
        del kwargs
        seen_bodies.append(dict(json or {}))
        if "/objects/companies/records/query" in url:
            return _fake_response(
                {
                    "data": [
                        {
                            "id": {"record_id": "rec-1"},
                            "created_at": "2026-01-10T00:00:00Z",
                            "values": {"name": [{"value": "Acme Corp"}]},
                        }
                    ]
                }
            )
        if "/lists/sales_pipeline/entries/query" in url:
            return _fake_response(
                {
                    "data": [
                        {
                            "id": {"entry_id": "ent-1"},
                            "parent_record_id": "rec-1",
                            "parent_object": "companies",
                            "created_at": "2026-01-11T00:00:00Z",
                            "entry_values": {
                                "stage": [{"status": {"title": "Won"}}],
                                "arr": [{"currency_value": 120000.0}],
                            },
                        }
                    ]
                }
            )
        raise AssertionError(f"Unexpected URL: {url}")

    session.post.side_effect = _post
    client._http_session = session

    co_loc = TableLocation(
        kind="connector",
        schema="objects",
        table="companies",
        columns=(("record_id", "VARCHAR"), ("name", "VARCHAR")),
    )
    list_loc = TableLocation(
        kind="connector",
        schema="lists",
        table="sales_pipeline",
        database="companies",
        columns=(
            ("entry_id", "VARCHAR"),
            ("parent_record_id", "VARCHAR"),
            ("stage", "VARCHAR"),
            ("arr", "DOUBLE"),
        ),
    )

    conn = duckdb.connect()
    co_rel = binding.relation(conn, co_loc)
    list_rel = binding.relation(conn, list_loc)

    rows = conn.execute(
        f"""
        SELECT c.name, l.stage, l.arr
        FROM {co_rel} c
        JOIN {list_rel} l ON l.parent_record_id = c.record_id
        WHERE l.stage = 'Won'
        """
    ).fetchall()
    assert rows == [("Acme Corp", "Won", 120000.0)]
    assert any(b.get("filter") == {"stage": {"$eq": "Won"}} for b in seen_bodies)
    binding.close()


# ═══════════════════════════════════════════════════════════════════════════
# Code-review regression tests: schema drift, OAuth deadlines, text !=, HTTP 400
# ═══════════════════════════════════════════════════════════════════════════


@pytest.mark.parametrize(
    ("col_name", "col_type", "bad_value"),
    [
        ("count", "BIGINT", True),
        ("count", "BIGINT", 3.5),
        ("count", "BIGINT", "not-an-int"),
        ("amount", "DOUBLE", False),
        ("amount", "DOUBLE", "not-a-float"),
        ("active", "BOOLEAN", 1),
        ("active", "BOOLEAN", "maybe"),
        ("close_date", "DATE", "2026-99-99"),
        ("close_date", "DATE", dt.datetime(2026, 1, 1, tzinfo=dt.UTC)),
        ("updated_at", "TIMESTAMP WITH TIME ZONE", "not-a-ts"),
        ("updated_at", "TIMESTAMP WITH TIME ZONE", 42),  # non-epoch integer magnitude
        ("updated_at", "TIMESTAMP WITH TIME ZONE", dt.datetime(2026, 1, 1)),  # naive datetime
        ("tags", "VARCHAR[]", "scalar-instead-of-list"),
    ],
)
def test_crm_schema_drift_raises_connector_error_naming_column(
    col_name: str,
    col_type: str,
    bad_value: Any,
) -> None:
    cols = ((col_name, col_type),)
    coerced = coerce_rows([{col_name: bad_value}], cols)
    with pytest.raises(ConnectorError) as exc:
        to_batch(coerced, declared_schema(cols))
    assert col_name in str(exc.value)


def test_crm_text_neq_and_ranges_withheld_from_case_insensitive_apis() -> None:
    text_preds = (
        Predicate("StageName", "!=", "closed won"),
        Predicate("StageName", "<", "a"),
        Predicate("StageName", "<=", "m"),
        Predicate("StageName", ">", "Z"),
        Predicate("StageName", ">=", "A"),
    )
    num_neq = Predicate("Amount", "!=", 100)
    num_gt = Predicate("Amount", ">=", 50)
    all_preds = (*text_preds, num_neq, num_gt)
    types = {"StageName": "VARCHAR", "Amount": "BIGINT"}

    soql_where, soql_sent = build_soql_where(all_preds, types)
    assert soql_sent == [num_neq, num_gt]
    assert soql_where is not None
    assert "StageName" not in soql_where
    assert "Amount != 100" in soql_where and "Amount >= 50" in soql_where

    hs_filters, hs_sent = build_hubspot_filters(all_preds, types)
    assert hs_sent == [num_neq, num_gt]
    assert [f["propertyName"] for f in hs_filters] == ["Amount", "Amount"]

    odata_filter, odata_sent = build_odata_filter(all_preds, types)
    assert odata_sent == [num_neq, num_gt]
    assert odata_filter is not None
    assert "StageName" not in odata_filter
    assert "Amount ne 100" in odata_filter and "Amount ge 50" in odata_filter

    attio_filter, attio_sent = build_attio_filter(all_preds, types)
    assert attio_sent == [num_gt]
    assert attio_filter == {"Amount": {"$gte": 50}}

    # End-to-end DuckDB check: both != and binary-collation range ('Z' < 'a') keep valid rows!
    recipe = {
        "type": "SALESFORCE",
        "required": {"instance_url": "https://acme.my.salesforce.com"},
        "masked": {"client_id": "cid", "client_secret": "csec"},
        "sampling": {"strategy": "LATEST"},
    }
    binding = SourceBinding("sf_neq", 0, recipe, "sf-neq")
    client = binding.instance()
    seen_soql: list[str] = []
    session = MagicMock()

    def _get(url: str, params: dict[str, Any] | None = None, **kwargs: Any) -> MagicMock:
        del url, kwargs
        seen_soql.append((params or {}).get("q", ""))
        return _fake_response(
            {
                "done": True,
                "records": [
                    {"Name": "Zebra", "StageName": "Closed Won"},
                    {"Name": "beta", "StageName": "closed won"},
                ],
            }
        )

    session.get.side_effect = _get
    client._http_session = session

    loc = TableLocation(
        kind="connector",
        schema="objects",
        table="Opportunity",
        columns=(("Name", "VARCHAR"), ("StageName", "VARCHAR")),
    )
    conn = duckdb.connect()
    rel = binding.relation(conn, loc)
    rows = conn.execute(f"SELECT Name FROM {rel} WHERE StageName != 'closed won'").fetchall()
    assert rows == [("Zebra",)]
    range_rows = conn.execute(f"SELECT Name FROM {rel} WHERE Name < 'a'").fetchall()
    assert range_rows == [("Zebra",)]
    assert all("WHERE" not in q for q in seen_soql)
    binding.close()


def test_salesforce_and_dynamics365_http_400_filter_fallback() -> None:
    # 1) Salesforce: filtered SOQL returns 400 -> retries unfiltered and returns matching rows
    sf_recipe = {
        "type": "SALESFORCE",
        "required": {"instance_url": "https://acme.my.salesforce.com"},
        "masked": {"client_id": "cid", "client_secret": "csec"},
        "sampling": {"strategy": "LATEST"},
    }
    sf_binding = SourceBinding("sf_400", 0, sf_recipe, "sf-400")
    sf_client = sf_binding.instance()
    sf_queries: list[str] = []
    sf_session = MagicMock()

    def _sf_get(url: str, params: dict[str, Any] | None = None, **kwargs: Any) -> MagicMock:
        del url, kwargs
        q = (params or {}).get("q", "")
        sf_queries.append(q)
        if "WHERE" in q:
            return _fake_response(
                {"message": "field cannot be filtered in a query call"}, status_code=400
            )
        return _fake_response(
            {
                "done": True,
                "records": [
                    {"Id": "1", "Description": "match"},
                    {"Id": "2", "Description": "other"},
                ],
            }
        )

    sf_session.get.side_effect = _sf_get
    sf_client._http_session = sf_session

    sf_loc = TableLocation(
        kind="connector",
        schema="objects",
        table="Account",
        columns=(("Id", "VARCHAR"), ("Description", "VARCHAR")),
    )
    conn = duckdb.connect()
    sf_rel = sf_binding.relation(conn, sf_loc)
    assert conn.execute(f"SELECT Id FROM {sf_rel} WHERE Description = 'match'").fetchall() == [
        ("1",)
    ]
    assert len(sf_queries) == 2
    assert "WHERE" in sf_queries[0] and "WHERE" not in sf_queries[1]
    sf_binding.close()

    # 2) Dynamics 365: filtered OData returns 400 -> retries without $filter
    d365_recipe = {
        "type": "DYNAMICS_365",
        "required": {"environment_url": "https://contoso.crm.dynamics.com"},
        "masked": {"tenant_id": "tid", "client_id": "cid", "client_secret": "csec"},
        "sampling": {"strategy": "LATEST"},
    }
    d365_binding = SourceBinding("d365_400", 0, d365_recipe, "d365-400")
    d365_client = d365_binding.instance()
    d365_params: list[dict[str, Any]] = []
    d365_session = MagicMock()

    def _d365_get(url: str, params: dict[str, Any] | None = None, **kwargs: Any) -> MagicMock:
        del url, kwargs
        p = dict(params or {})
        d365_params.append(p)
        if "$filter" in p:
            return _fake_response({"error": {"message": "not filterable"}}, status_code=400)
        return _fake_response(
            {
                "value": [
                    {"accountid": "a1", "description": "match"},
                    {"accountid": "a2", "description": "other"},
                ]
            }
        )

    d365_session.get.side_effect = _d365_get
    d365_client._http_session = d365_session

    d365_loc = TableLocation(
        kind="connector",
        schema="objects",
        table="accounts",
        columns=(("accountid", "VARCHAR"), ("description", "VARCHAR")),
    )
    d365_rel = d365_binding.relation(conn, d365_loc)
    assert conn.execute(
        f"SELECT accountid FROM {d365_rel} WHERE description = 'match'"
    ).fetchall() == [("a1",)]
    assert len(d365_params) == 2
    assert "$filter" in d365_params[0] and "$filter" not in d365_params[1]
    d365_binding.close()


@pytest.mark.parametrize(
    ("connector_cls", "recipe", "loc", "data_payload"),
    [
        (
            SalesforceConnector,
            {
                "type": "SALESFORCE",
                "required": {"instance_url": "https://acme.my.salesforce.com"},
                "masked": {"client_id": "cid", "client_secret": "csec"},
                "sampling": {"strategy": "LATEST"},
            },
            TableLocation(
                kind="connector", schema="objects", table="Account", columns=(("Id", "VARCHAR"),)
            ),
            {"done": True, "records": [{"Id": "001"}]},
        ),
        (
            HubSpotConnector,
            {
                "type": "HUBSPOT",
                "required": {},
                "masked": {"personal_access_key": "pak"},
                "sampling": {"strategy": "LATEST"},
            },
            TableLocation(
                kind="connector", schema="objects", table="contacts", columns=(("id", "VARCHAR"),)
            ),
            {"results": [{"id": "1", "properties": {}}]},
        ),
        (
            Dynamics365Connector,
            {
                "type": "DYNAMICS_365",
                "required": {"environment_url": "https://contoso.crm.dynamics.com"},
                "masked": {"tenant_id": "tid", "client_id": "cid", "client_secret": "csec"},
                "sampling": {"strategy": "LATEST"},
            },
            TableLocation(
                kind="connector",
                schema="objects",
                table="accounts",
                columns=(("accountid", "VARCHAR"),),
            ),
            {"value": [{"accountid": "a1"}]},
        ),
    ],
)
def test_crm_oauth_token_exchange_enforces_deadline_and_counts_request(
    connector_cls: type[Any],
    recipe: dict[str, Any],
    loc: TableLocation,
    data_payload: dict[str, Any],
) -> None:
    seen_token_timeouts: list[float] = []

    def _fake_session_post(
        url: str, *, data: Any = None, timeout: float | None = None, **kwargs: Any
    ) -> MagicMock:
        del data, kwargs
        if "token" in url or "/localdevauth/" in url:
            assert timeout is not None
            seen_token_timeouts.append(timeout)
            return _fake_response(
                {"access_token": "live-oauth-tok", "oauthAccessToken": "live-pak-tok"}
            )
        return _fake_response(data_payload)

    fake_session = MagicMock()
    fake_session.headers = {}
    fake_session.get.return_value = _fake_response(data_payload)
    fake_session.post.side_effect = _fake_session_post

    binding = SourceBinding("crm_oauth", 0, recipe, "src-oauth")
    connector = connector_cls(binding)

    # 1) Tight deadline (2s) caps the OAuth token POST timeout and counts it in stats.requests
    req = ScanRequest(
        columns=tuple(name for name, _ in loc.columns),
        predicates=(),
        deadline=time.monotonic() + 2.0,
        stats=ScanStats(),
    )
    with patch("requests.Session", return_value=fake_session):
        batches = list(connector.scan(loc, req))
    assert len(batches) == 1
    assert len(seen_token_timeouts) == 1
    assert 0 < seen_token_timeouts[0] <= 2.0
    assert req.stats.requests == 2  # 1 OAuth token POST + 1 data GET

    # 2) Expired deadline raises ConnectorError(code="timeout") BEFORE making an OAuth POST
    binding2 = SourceBinding("crm_oauth_expired", 0, recipe, "src-oauth-expired")
    connector2 = connector_cls(binding2)
    expired_req = ScanRequest(
        columns=tuple(name for name, _ in loc.columns),
        predicates=(),
        deadline=time.monotonic() - 1.0,
        stats=ScanStats(),
    )
    failing_session = MagicMock()
    failing_session.headers = {}
    failing_session.post.side_effect = AssertionError("must not call token endpoint when expired")
    with patch("requests.Session", return_value=failing_session):
        with pytest.raises(ConnectorError) as exc:
            list(connector2.scan(loc, expired_req))
    assert exc.value.code == "timeout"
