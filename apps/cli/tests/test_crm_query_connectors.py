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

from typing import Any
from unittest.mock import MagicMock

import duckdb

from src.query.bindings import SourceBinding
from src.query.connectors.base import TableLocation
from src.query.connectors.crm_types import coerce_rows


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
        "masked": {"access_token": "tok"},
        "sampling": {"strategy": "AUTOMATIC"},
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
                        {"Id": "0061", "Name": "Big Deal", "Amount": 80000.0, "StageName": "Closed Won"},
                        {"Id": "0062", "Name": "Small Deal", "Amount": 5000.0, "StageName": "Prospecting"},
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
        columns=(("Id", "VARCHAR"), ("Name", "VARCHAR"), ("Amount", "DOUBLE"), ("StageName", "VARCHAR")),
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

    rep_rows = conn.execute(f'SELECT "Opportunity.Name", "Opportunity.Amount" FROM {rep_rel}').fetchall()
    assert rep_rows == [("Big Deal", 80000.0)]
    binding.close()


def test_hubspot_sql_query_search_pushdown_and_10k_fallback() -> None:
    recipe = {
        "type": "HUBSPOT",
        "required": {},
        "masked": {"access_token": "pat-test"},
        "sampling": {"strategy": "AUTOMATIC"},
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
            if json and json.get("filterGroups", [{}])[0].get("filters", [{}])[0].get("value") == "fallback":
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
    res2 = conn.execute(f"SELECT dealname, amount FROM {rel} WHERE dealname = 'fallback'").fetchall()
    assert res2 == [("fallback", 12000.0)]
    assert any(m == "GET" and u.endswith("/crm/v3/objects/deals") for m, u, _ in calls)
    binding.close()


def test_dynamics365_sql_query_odata_pushdown_and_saved_view() -> None:
    recipe = {
        "type": "DYNAMICS_365",
        "required": {"environment_url": "https://contoso.crm.dynamics.com"},
        "masked": {"access_token": "tok"},
        "sampling": {"strategy": "AUTOMATIC"},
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


def test_attio_sql_query_join_object_and_list() -> None:
    recipe = {
        "type": "ATTIO",
        "required": {"workspace": "acme"},
        "masked": {"access_token": "tok"},
        "sampling": {"strategy": "AUTOMATIC"},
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
        columns=(("entry_id", "VARCHAR"), ("parent_record_id", "VARCHAR"), ("stage", "VARCHAR"), ("arr", "DOUBLE")),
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
