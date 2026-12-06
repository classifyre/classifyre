"""Unit tests for the four CRM sources: Salesforce, HubSpot, Microsoft Dynamics 365, and Attio.

Covers:
- Connection testing (success & error handling)
- Asset discovery & strict x-asset-metadata catalog conformance
- Typed lineage (FLOW + column-level FieldMappings) and FOREIGN_KEY references
- Out-of-scope upstream preservation via platform URNs
- All three sampling strategies (RANDOM, LATEST, ALL pagination)
- Tabular finding-location enrichment (column + primary key)
"""

from __future__ import annotations

import asyncio
from typing import Any
from unittest.mock import MagicMock, patch

from src.graph.edges import EdgeClass, FieldTransform, FlowType, Method, ReferenceType
from src.models.generated_single_asset_scan_results import DetectionResult
from src.sources.attio.source import AttioSource
from src.sources.dynamics_365.source import Dynamics365Source, parse_fetchxml
from src.sources.hubspot.source import HubSpotSource
from src.sources.salesforce.source import SalesforceSource


def _run(coro: Any) -> Any:
    return asyncio.run(coro)


async def _collect_assets(source: Any) -> list[Any]:
    out: list[Any] = []
    async for batch in source.extract_raw():
        out.extend(batch)
    return out


async def _collect_pages(source: Any, asset_hash: str) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    async for page in source.fetch_content_pages(asset_hash):
        out.append(page)
    return out


def _fake_response(payload: Any, status_code: int = 200, text: str | None = None) -> MagicMock:
    resp = MagicMock()
    resp.status_code = status_code
    resp.headers = {}
    resp.content = b"{}" if payload is not None else b""
    resp.text = text if text is not None else ""
    resp.json.return_value = payload
    resp.raise_for_status.return_value = None
    return resp


# ═══════════════════════════════════════════════════════════════════════════
# Salesforce
# ═══════════════════════════════════════════════════════════════════════════


def _salesforce_recipe(
    strategy: str = "LATEST", rows_per_page: int = 10, **scope: Any
) -> dict[str, Any]:
    return {
        "type": "SALESFORCE",
        "required": {"instance_url": "https://acme.my.salesforce.com"},
        "masked": {"client_id": "3MVG9-test-key", "client_secret": "sf-test-secret"},
        "optional": {
            "connection": {"api_version": "v66.0"},
            "scope": {
                "include_objects": ["Account", "Contact"],
                "include_reports": True,
                "include_dashboards": True,
                "include_relationships": True,
                **scope,
            },
        },
        "sampling": {"strategy": strategy, "rows_per_page": rows_per_page},
    }


def _mock_salesforce_session(responses: dict[str, Any]) -> MagicMock:
    session = MagicMock()
    session.headers = {}

    def _request(
        method: str, url: str, params: dict[str, Any] | None = None, **kwargs: Any
    ) -> MagicMock:
        del method, kwargs
        q = (params or {}).get("q", "")
        if "COUNT()" in q:
            return _fake_response({"totalSize": 12, "records": []})
        if "/query" in url and "FROM Account" in q:
            if "OFFSET" in q:
                return _fake_response(responses["account_offset_records"])
            return _fake_response(responses["account_records"])
        if "/query/next" in url:
            return _fake_response(responses["account_next_records"])
        if "/query" in url and "FROM Contact" in q:
            return _fake_response(responses["contact_records"])
        for suffix, payload in responses.items():
            if suffix.startswith("/") and url.endswith(suffix):
                return _fake_response(payload)
        raise AssertionError(f"Unexpected Salesforce request: {url} params={params}")

    session.request.side_effect = _request
    return session


def test_salesforce_discovery_lineage_and_urns() -> None:
    responses = {
        "/sobjects/": {
            "sobjects": [
                {"name": "Account", "label": "Account", "custom": False, "queryable": True},
                {"name": "Contact", "label": "Contact", "custom": False, "queryable": True},
                {"name": "Opportunity", "label": "Opportunity", "custom": False, "queryable": True},
            ]
        },
        "/sobjects/Account/describe": {
            "name": "Account",
            "label": "Account",
            "custom": False,
            "keyPrefix": "001",
            "queryable": True,
            "fields": [
                {"name": "Id", "type": "id"},
                {"name": "Name", "type": "string"},
                {"name": "AnnualRevenue", "type": "currency"},
                {"name": "LastModifiedDate", "type": "datetime"},
                {
                    "name": "Total_Opp_Amount__c",
                    "type": "currency",
                    "calculated": True,
                    "summarizedObject": "Opportunity",
                    "summarizedField": "Amount",
                    "summaryOperation": "SUM",
                },
            ],
            "childRelationships": [],
        },
        "/sobjects/Contact/describe": {
            "name": "Contact",
            "label": "Contact",
            "custom": False,
            "keyPrefix": "003",
            "queryable": True,
            "fields": [
                {"name": "Id", "type": "id"},
                {"name": "Email", "type": "email"},
                {"name": "LastModifiedDate", "type": "datetime"},
                {
                    "name": "AccountId",
                    "type": "reference",
                    "referenceTo": ["Account"],
                    "relationshipName": "Account",
                },
                {
                    "name": "Billing_Account__c",
                    "type": "reference",
                    "referenceTo": ["Account"],
                    "relationshipName": "Billing_Account__r",
                },
                {
                    "name": "Account_Name_Formula__c",
                    "type": "string",
                    "calculated": True,
                    "calculatedFormula": "Account.Name",
                },
            ],
            "childRelationships": [],
        },
        "/analytics/reports": [
            {"id": "00O0001", "name": "Q4 Contacts Report", "folderName": "Sales"}
        ],
        "/analytics/reports/00O0001/describe": {
            "reportMetadata": {
                "name": "Q4 Contacts Report",
                "reportType": {"type": "ContactList"},
                "reportFormat": "TABULAR",
                "detailColumns": ["Contact.Email", "Account.Name"],
                "reportFilters": [
                    {"column": "Account.AnnualRevenue", "operator": "greaterThan", "value": "1000"}
                ],
            },
            "reportExtendedMetadata": {
                "detailColumnInfo": {
                    "Contact.Email": {"dataType": "email"},
                    "Account.Name": {"dataType": "string"},
                }
            },
        },
        "/analytics/dashboards": [{"id": "01Z0001", "title": "Exec CRM Dashboard"}],
        "/analytics/dashboards/01Z0001/describe": {
            "name": "Exec CRM Dashboard",
            "folderName": "Executive",
            "components": [{"header": "Contacts", "reportId": "00O0001"}],
        },
        "account_records": {
            "done": True,
            "records": [{"Id": "001A", "Name": "Acme", "AnnualRevenue": 50000}],
        },
        "account_offset_records": {"done": True, "records": []},
        "contact_records": {
            "done": True,
            "records": [{"Id": "003A", "Email": "ada@acme.com", "AccountId": "001A"}],
        },
    }
    src = SalesforceSource(_salesforce_recipe(), source_id="sf-1")
    src._http_session = _mock_salesforce_session(responses)

    conn = src.test_connection()
    assert conn["status"] == "SUCCESS"

    assets = _run(_collect_assets(src))
    by_kind = {a.asset_kind: [x for x in assets if x.asset_kind == a.asset_kind] for a in assets}
    assert len(by_kind["object"]) == 2
    assert len(by_kind["report"]) == 1
    assert len(by_kind["dashboard"]) == 1

    account = next(a for a in by_kind["object"] if a.name == "Account")
    contact = next(a for a in by_kind["object"] if a.name == "Contact")
    report = by_kind["report"][0]
    dashboard = by_kind["dashboard"][0]

    assert account.urn == "salesforce://acme.my.salesforce.com/object/account"
    assert report.urn == "salesforce://acme.my.salesforce.com/report/00o0001"
    assert dashboard.urn == "salesforce://acme.my.salesforce.com/dashboard/01z0001"

    edges = src.drain_edges()

    # 1) Lookup Contact.AccountId -> Account is REFERENCE (FOREIGN_KEY), NOT FLOW
    fk_edges = [
        e
        for e in edges
        if e.relation_class == EdgeClass.REFERENCE and e.relation_type == ReferenceType.FOREIGN_KEY
    ]
    # One edge for the pair of objects, naming every field that links them.
    contact_to_account = [
        e for e in fk_edges if e.from_hash == contact.hash and e.to_hash == account.hash
    ]
    assert [e.evidence for e in contact_to_account] == [
        {
            "foreign_keys": [
                {"fromColumn": "AccountId", "toColumn": "Id"},
                {"fromColumn": "Billing_Account__c", "toColumn": "Id"},
            ]
        }
    ]

    # 2) Roll-up summary Opportunity.Amount -> Account.Total_Opp_Amount__c survives as URN!
    flow_edges = [e for e in edges if e.relation_class == EdgeClass.FLOW]
    opp_rollup = [
        e
        for e in flow_edges
        if e.from_urn == "salesforce://acme.my.salesforce.com/object/opportunity"
        and e.to_hash == account.hash
    ]
    assert len(opp_rollup) == 1
    assert opp_rollup[0].relation_type == FlowType.TRANSFORM
    assert opp_rollup[0].method == str(Method.SYSTEM_CATALOG)
    assert opp_rollup[0].field_mappings is not None
    assert opp_rollup[0].field_mappings[0]["downstream"] == "Total_Opp_Amount__c"
    assert opp_rollup[0].field_mappings[0]["type"] == str(FieldTransform.AGGREGATED)

    # 3) Cross-object formula Account.Name -> Contact.Account_Name_Formula__c (regex parse => HEURISTIC)
    formula_edge = [
        e for e in flow_edges if e.from_hash == account.hash and e.to_hash == contact.hash
    ]
    assert len(formula_edge) == 1
    assert formula_edge[0].method == str(Method.HEURISTIC)
    assert formula_edge[0].field_mappings is not None
    assert formula_edge[0].field_mappings[0]["downstream"] == "Account_Name_Formula__c"
    assert formula_edge[0].field_mappings[0]["upstreams"] == ["Name"]

    # 4) SObject -> Report (VIEW) with direct + filter indirect column mappings (inferred by name => HEURISTIC)
    acc_to_rep = [e for e in flow_edges if e.from_hash == account.hash and e.to_hash == report.hash]
    assert len(acc_to_rep) == 1
    assert acc_to_rep[0].relation_type == FlowType.VIEW
    assert acc_to_rep[0].method == str(Method.HEURISTIC)
    assert acc_to_rep[0].field_mappings is not None
    assert any(
        m["downstream"] == "Account.Name" and m["upstreams"] == ["Name"]
        for m in acc_to_rep[0].field_mappings
    )
    assert any(
        m["downstream"] is None
        and m["upstreams"] == ["AnnualRevenue"]
        and m["type"] == str(FieldTransform.INDIRECT)
        for m in acc_to_rep[0].field_mappings
    )

    # 5) Report -> Dashboard (VIEW)
    rep_to_dash = [
        e for e in flow_edges if e.from_hash == report.hash and e.to_hash == dashboard.hash
    ]
    assert len(rep_to_dash) == 1
    assert rep_to_dash[0].method == str(Method.SYSTEM_CATALOG)

    # 6) Tabular finding location enrichment
    content = _run(src.fetch_content(contact.hash))
    assert content is not None
    finding = DetectionResult(
        detector_type="PII",
        finding_type="EMAIL_ADDRESS",
        category="pii",
        severity="high",
        matched_content="ada@acme.com",
        confidence=0.95,
        metadata={"tabular_row_index": 1, "tabular_column_name": "Email"},
    )
    src.enrich_finding_location(finding, contact, content[1])
    assert finding.location is not None
    assert "Id=003A" in (finding.location.path or "")
    assert finding.location.description == "column Email"


def test_salesforce_fetch_content_pages_batches_for_all_strategy() -> None:
    page1 = [{"Id": f"001{i:02d}", "Name": f"Acct {i}"} for i in range(10)]
    page2 = [{"Id": f"001{i:02d}", "Name": f"Acct {i}"} for i in range(10, 12)]
    responses = {
        "/sobjects/": {"sobjects": [{"name": "Account", "label": "Account", "queryable": True}]},
        "/sobjects/Account/describe": {
            "name": "Account",
            "label": "Account",
            "queryable": True,
            "fields": [{"name": "Id", "type": "id"}, {"name": "Name", "type": "string"}],
        },
        "account_records": {
            "done": False,
            "nextRecordsUrl": "/services/data/v66.0/query/next",
            "records": page1,
        },
        "account_next_records": {"done": True, "records": page2},
        "account_offset_records": {"done": True, "records": []},
        "contact_records": {"done": True, "records": []},
    }
    src = SalesforceSource(
        _salesforce_recipe(
            strategy="ALL",
            rows_per_page=10,
            include_objects=["Account"],
            include_reports=False,
            include_dashboards=False,
        ),
        source_id="sf-all",
    )
    src._http_session = _mock_salesforce_session(responses)
    assets = _run(_collect_assets(src))
    pages = _run(_collect_pages(src, assets[0].hash))
    assert len(pages) == 2
    assert "Acct 0" in pages[0][1]
    assert "Acct 11" in pages[1][1]


# ═══════════════════════════════════════════════════════════════════════════
# HubSpot
# ═══════════════════════════════════════════════════════════════════════════


def test_hubspot_discovery_lineage_and_pagination() -> None:
    recipe = {
        "type": "HUBSPOT",
        "required": {},
        "masked": {"service_key": "pat-na1-test"},
        "optional": {
            "scope": {
                "include_objects": ["contacts", "deals"],
                "include_custom_objects": False,
                "include_lists": True,
                "include_associations": True,
            }
        },
        "sampling": {"strategy": "ALL", "rows_per_page": 10},
    }
    session = MagicMock()
    session.headers = {}

    contact_rows_1 = [
        {"id": str(i), "properties": {"email": f"u{i}@acme.com", "firstname": f"User{i}"}}
        for i in range(10)
    ]
    contact_rows_2 = [
        {"id": str(i), "properties": {"email": f"u{i}@acme.com", "firstname": f"User{i}"}}
        for i in range(10, 12)
    ]

    def _request(
        method: str, url: str, params: dict[str, Any] | None = None, json: Any = None, **kwargs: Any
    ) -> MagicMock:
        del kwargs
        if url.endswith("/account-info/v3/details"):
            return _fake_response({"portalId": 998877})
        if url.endswith("/crm/v3/properties/contacts"):
            return _fake_response(
                {
                    "results": [
                        {"name": "email", "type": "string"},
                        {"name": "firstname", "type": "string"},
                        {"name": "hs_lastmodifieddate", "type": "datetime"},
                    ]
                }
            )
        if url.endswith("/crm/v3/properties/deals"):
            return _fake_response(
                {
                    "results": [
                        {"name": "dealname", "type": "string"},
                        {"name": "amount", "type": "number"},
                        {
                            "name": "company_arr_rollup",
                            "type": "number",
                            "calculated": True,
                            "referencedObjectType": "COMPANY",
                            "referencedPropertyName": "annualrevenue",
                            "calculationFormula": "SUM(companies.annualrevenue)",
                        },
                    ]
                }
            )
        if "/crm/v3/objects/" in url and url.endswith("/search"):
            return _fake_response({"total": 12, "results": []})
        if method == "GET" and (params or {}).get("limit") == 1:
            return _fake_response({"results": []})  # access probe
        if "/crm/v4/associations/deals/contacts/labels" in url:
            return _fake_response(
                {
                    "results": [
                        {"typeId": 3, "category": "HUBSPOT_DEFINED", "label": "Deal to Contact"}
                    ]
                }
            )
        if "/crm/v4/associations/" in url:
            return _fake_response({"results": []})
        if url.endswith("/crm/v3/lists/search"):
            return _fake_response(
                {
                    "lists": [
                        {
                            "listId": "42",
                            "name": "VIP Contacts",
                            "objectTypeId": "0-1",
                            "processingType": "DYNAMIC",
                            "size": 2,
                        }
                    ]
                }
            )
        if url.endswith("/crm/v3/objects/contacts") and method == "GET":
            after = (params or {}).get("after")
            if not after:
                return _fake_response(
                    {"results": contact_rows_1, "paging": {"next": {"after": "10"}}}
                )
            return _fake_response({"results": contact_rows_2})
        raise AssertionError(
            f"Unexpected HubSpot request: {method} {url} params={params} json={json}"
        )

    session.request.side_effect = _request
    src = HubSpotSource(recipe, source_id="hs-1")
    src._http_session = session

    assert src.test_connection()["status"] == "SUCCESS"
    assets = _run(_collect_assets(src))
    contacts = next(a for a in assets if a.name == "contacts")
    deals = next(a for a in assets if a.name == "deals")
    vip_list = next(a for a in assets if a.asset_kind == "list")

    assert contacts.urn == "hubspot://998877/object/contacts"
    assert vip_list.urn == "hubspot://998877/list/42"

    edges = src.drain_edges()
    # Deals -> Contacts association (FOREIGN_KEY)
    assert any(
        e.relation_class == EdgeClass.REFERENCE
        and e.relation_type == ReferenceType.FOREIGN_KEY
        and e.from_hash == deals.hash
        and e.to_hash == contacts.hash
        for e in edges
    )
    # Out-of-scope Companies -> Deals rollup property (FLOW with URN)
    assert any(
        e.relation_class == EdgeClass.FLOW
        and e.relation_type == FlowType.TRANSFORM
        and e.from_urn == "hubspot://998877/object/companies"
        and e.to_hash == deals.hash
        and e.field_mappings
        and e.field_mappings[0]["downstream"] == "company_arr_rollup"
        for e in edges
    )
    # Contacts -> VIP Contacts list (FLOW VIEW)
    assert any(
        e.relation_class == EdgeClass.FLOW
        and e.relation_type == FlowType.VIEW
        and e.from_hash == contacts.hash
        and e.to_hash == vip_list.hash
        for e in edges
    )

    # ALL pagination over 12 rows with rows_per_page=10 yields 2 pages
    pages = _run(_collect_pages(src, contacts.hash))
    assert len(pages) == 2
    assert "u0@acme.com" in pages[0][1]
    assert "u11@acme.com" in pages[1][1]


# ═══════════════════════════════════════════════════════════════════════════
# Microsoft Dynamics 365 / Dataverse
# ═══════════════════════════════════════════════════════════════════════════


def test_dynamics365_fetchxml_parser_and_discovery() -> None:
    fetchxml = """
    <fetch version="1.0">
      <entity name="account">
        <attribute name="accountid" />
        <attribute name="name" />
        <attribute name="revenue" />
        <filter type="and">
          <condition attribute="statecode" operator="eq" value="0" />
        </filter>
        <link-entity name="contact" from="contactid" to="primarycontactid" alias="primary">
          <attribute name="emailaddress1" />
        </link-entity>
      </entity>
    </fetch>
    """
    parsed = parse_fetchxml(fetchxml)
    assert parsed.primary_entity == "account"
    assert ("name", "name") in parsed.entity_columns["account"]
    assert ("primary.emailaddress1", "emailaddress1") in parsed.entity_columns["contact"]
    assert "statecode" in parsed.filter_columns["account"]
    assert "primarycontactid" in parsed.filter_columns["account"]

    recipe = {
        "type": "DYNAMICS_365",
        "required": {"environment_url": "https://contoso.crm.dynamics.com"},
        "masked": {"tenant_id": "tid", "client_id": "cid", "client_secret": "csec"},
        "optional": {
            "scope": {
                "include_entities": ["account"],
                "include_views": True,
                "include_relationships": True,
            }
        },
        "sampling": {"strategy": "ALL", "rows_per_page": 10},
    }
    session = MagicMock()
    session.headers = {}

    rows_p1 = [{"accountid": f"a-{i}", "name": f"Corp {i}", "revenue": 1000 * i} for i in range(10)]
    rows_p2 = [
        {"accountid": f"a-{i}", "name": f"Corp {i}", "revenue": 1000 * i} for i in range(10, 12)
    ]

    def _request(
        method: str, url: str, params: dict[str, Any] | None = None, **kwargs: Any
    ) -> MagicMock:
        del method, kwargs
        if url.endswith("/WhoAmI"):
            return _fake_response({"OrganizationId": "org-123"})
        if url.endswith("/EntityDefinitions"):
            return _fake_response(
                {
                    "value": [
                        {
                            "LogicalName": "account",
                            "EntitySetName": "accounts",
                            "SchemaName": "Account",
                            "DisplayName": {"UserLocalizedLabel": {"Label": "Account"}},
                            "IsCustomEntity": False,
                            "PrimaryIdAttribute": "accountid",
                            "ObjectTypeCode": 1,
                        }
                    ]
                }
            )
        if "EntityDefinitions(LogicalName='account')/Attributes" in url:
            return _fake_response(
                {
                    "value": [
                        {"LogicalName": "accountid", "AttributeType": "Uniqueidentifier"},
                        {"LogicalName": "name", "AttributeType": "String"},
                        {"LogicalName": "revenue", "AttributeType": "Money"},
                        {"LogicalName": "primarycontactid", "AttributeType": "Lookup"},
                        {"LogicalName": "modifiedon", "AttributeType": "DateTime"},
                    ]
                }
            )
        if "EntityDefinitions(LogicalName='account')/ManyToOneRelationships" in url:
            return _fake_response(
                {
                    "value": [
                        {
                            "ReferencedEntity": "contact",
                            "ReferencingAttribute": "primarycontactid",
                            "ReferencedAttribute": "contactid",
                            "SchemaName": "account_primary_contact",
                        },
                        {
                            "ReferencedEntity": "contact",
                            "ReferencingAttribute": "new_billingcontactid",
                            "ReferencedAttribute": "contactid",
                            "SchemaName": "new_account_billing_contact",
                        },
                    ]
                }
            )
        if url.endswith("/accounts/$count"):
            return _fake_response(None, text="12")
        if url.endswith("/savedqueries"):
            return _fake_response(
                {
                    "value": [
                        {
                            "savedqueryid": "view-1",
                            "name": "Active Accounts",
                            "returnedtypecode": "account",
                            "fetchxml": fetchxml,
                            "isdefault": True,
                            "querytype": 0,
                        }
                    ]
                }
            )
        if url.endswith("/accounts"):
            return _fake_response(
                {
                    "value": rows_p1,
                    "@odata.nextLink": "https://contoso.crm.dynamics.com/api/data/v9.2/accounts?$skiptoken=p2",
                }
            )
        if "$skiptoken=p2" in url:
            return _fake_response({"value": rows_p2})
        raise AssertionError(f"Unexpected Dynamics 365 request: {url} params={params}")

    session.request.side_effect = _request
    src = Dynamics365Source(recipe, source_id="d365-1")
    src._http_session = session

    assert src.test_connection()["status"] == "SUCCESS"
    assets = _run(_collect_assets(src))
    account = next(a for a in assets if a.asset_kind == "object")
    view = next(a for a in assets if a.asset_kind == "view")

    assert account.urn == "dynamics365://contoso.crm.dynamics.com/entity/account"
    assert view.urn == "dynamics365://contoso.crm.dynamics.com/view/view-1"
    # Lookup column uses OData _<logical>_value convention
    col_names = [c["name"] for c in account.metadata["columns"]]
    assert "_primarycontactid_value" in col_names

    edges = src.drain_edges()
    # Lookups to the out-of-scope contact survive as one edge to its dynamics365://
    # URN, with the column names SQL uses.
    assert [
        e.evidence
        for e in edges
        if e.relation_class == EdgeClass.REFERENCE
        and e.relation_type == ReferenceType.FOREIGN_KEY
        and e.from_hash == account.hash
        and e.to_urn == "dynamics365://contoso.crm.dynamics.com/entity/contact"
    ] == [
        {
            "foreign_keys": [
                {
                    "fromColumn": "_primarycontactid_value",
                    "toColumn": "contactid",
                    "constraintName": "account_primary_contact",
                },
                {
                    "fromColumn": "_new_billingcontactid_value",
                    "toColumn": "contactid",
                    "constraintName": "new_account_billing_contact",
                },
            ]
        }
    ]
    # Account -> Active Accounts View (FLOW VIEW with direct + indirect fields)
    acc_to_view = [
        e
        for e in edges
        if e.relation_class == EdgeClass.FLOW
        and e.from_hash == account.hash
        and e.to_hash == view.hash
    ]
    assert len(acc_to_view) == 1
    assert acc_to_view[0].field_mappings is not None
    assert any(
        m["downstream"] == "name" and m["upstreams"] == ["name"]
        for m in acc_to_view[0].field_mappings
    )
    assert any(
        m["downstream"] is None
        and m["upstreams"] == ["statecode"]
        and m["type"] == str(FieldTransform.INDIRECT)
        for m in acc_to_view[0].field_mappings
    )

    # Linked entity (contact, out-of-scope) -> View also survives as URN FLOW!
    assert any(
        e.relation_class == EdgeClass.FLOW
        and e.from_urn == "dynamics365://contoso.crm.dynamics.com/entity/contact"
        and e.to_hash == view.hash
        for e in edges
    )

    pages = _run(_collect_pages(src, account.hash))
    assert len(pages) == 2
    assert "Corp 0" in pages[0][1]
    assert "Corp 11" in pages[1][1]


# ═══════════════════════════════════════════════════════════════════════════
# Attio
# ═══════════════════════════════════════════════════════════════════════════


def test_attio_discovery_lineage_and_pagination() -> None:
    recipe = {
        "type": "ATTIO",
        "required": {},
        "masked": {"access_token": "attio-test-token"},
        "optional": {"scope": {"include_lists": True, "include_relationships": True}},
        "sampling": {"strategy": "ALL", "rows_per_page": 10},
    }
    session = MagicMock()
    session.headers = {}

    people_p1 = [
        {
            "id": {"record_id": f"p-{i}"},
            "created_at": "2026-01-01T00:00:00Z",
            "values": {
                "email_addresses": [{"email_address": f"p{i}@acme.com"}],
                "name": [{"full_name": f"Person {i}"}],
            },
        }
        for i in range(10)
    ]
    people_p2 = [
        {
            "id": {"record_id": f"p-{i}"},
            "created_at": "2026-01-01T00:00:00Z",
            "values": {
                "email_addresses": [{"email_address": f"p{i}@acme.com"}],
                "name": [{"full_name": f"Person {i}"}],
            },
        }
        for i in range(10, 12)
    ]

    def _request(method: str, url: str, json: Any = None, **kwargs: Any) -> MagicMock:
        del kwargs
        if url.endswith("/v2/self"):
            return _fake_response({"active": True, "workspace_slug": "acme-hq"})
        if url.endswith("/v2/objects"):
            return _fake_response(
                {
                    "data": [
                        {
                            "id": {"object_id": "obj-co"},
                            "api_slug": "companies",
                            "plural_noun": "Companies",
                            "singular_noun": "Company",
                        },
                        {
                            "id": {"object_id": "obj-pe"},
                            "api_slug": "people",
                            "plural_noun": "People",
                            "singular_noun": "Person",
                        },
                    ]
                }
            )
        if url.endswith("/v2/objects/companies/attributes"):
            return _fake_response(
                {
                    "data": [
                        {"api_slug": "name", "type": "text", "is_multiselect": False},
                        {"api_slug": "domains", "type": "domain", "is_multiselect": True},
                    ]
                }
            )
        if url.endswith("/v2/objects/people/attributes"):
            return _fake_response(
                {
                    "data": [
                        {"api_slug": "name", "type": "personal-name", "is_multiselect": False},
                        {
                            "api_slug": "email_addresses",
                            "type": "email-address",
                            "is_multiselect": True,
                        },
                        {
                            "api_slug": "company",
                            "type": "record-reference",
                            "is_multiselect": False,
                            "config": {"record_reference": {"allowed_objects": ["companies"]}},
                        },
                    ]
                }
            )
        if url.endswith("/v2/lists"):
            return _fake_response(
                {
                    "data": [
                        {
                            "id": {"list_id": "lst-1"},
                            "api_slug": "sales_pipeline",
                            "name": "Sales Pipeline",
                            "parent_object": ["companies"],
                        }
                    ]
                }
            )
        if url.endswith("/v2/lists/sales_pipeline/attributes"):
            return _fake_response(
                {
                    "data": [
                        {"api_slug": "stage", "type": "status", "is_multiselect": False},
                        {"api_slug": "arr", "type": "currency", "is_multiselect": False},
                    ]
                }
            )
        if url.endswith("/v2/objects/companies/records/query"):
            return _fake_response({"data": []})
        if url.endswith("/v2/objects/people/records/query") and method == "POST":
            offset = (json or {}).get("offset", 0)
            return _fake_response({"data": people_p1 if offset == 0 else people_p2})
        if url.endswith("/v2/notes"):
            return _fake_response({"data": []})
        raise AssertionError(f"Unexpected Attio request: {method} {url} json={json}")

    session.request.side_effect = _request
    src = AttioSource(recipe, source_id="attio-1")
    src._http_session = session

    assert src.test_connection()["status"] == "SUCCESS"
    assets = _run(_collect_assets(src))
    companies = next(a for a in assets if a.name == "companies")
    people = next(a for a in assets if a.name == "people")
    pipeline = next(a for a in assets if a.asset_kind == "list")

    assert companies.urn == "attio://acme-hq/object/companies"
    assert pipeline.urn == "attio://acme-hq/list/sales_pipeline"

    edges = src.drain_edges()
    # People.company -> Companies (FOREIGN_KEY)
    assert any(
        e.relation_class == EdgeClass.REFERENCE
        and e.relation_type == ReferenceType.FOREIGN_KEY
        and e.from_hash == people.hash
        and e.to_hash == companies.hash
        for e in edges
    )
    # Companies -> Sales Pipeline list (FLOW VIEW with record_id -> parent_record_id)
    assert any(
        e.relation_class == EdgeClass.FLOW
        and e.relation_type == FlowType.VIEW
        and e.from_hash == companies.hash
        and e.to_hash == pipeline.hash
        and e.field_mappings
        and e.field_mappings[0]["downstream"] == "parent_record_id"
        and e.field_mappings[0]["upstreams"] == ["record_id"]
        for e in edges
    )

    pages = _run(_collect_pages(src, people.hash))
    assert len(pages) == 2
    assert "p0@acme.com" in pages[0][1]
    assert "p11@acme.com" in pages[1][1]


# ═══════════════════════════════════════════════════════════════════════════
# Dedicated ALL-strategy pagination & sampling.fallback_to_random tests
# ═══════════════════════════════════════════════════════════════════════════


def test_hubspot_fetch_content_pages_batches_for_all_strategy() -> None:
    recipe = {
        "type": "HUBSPOT",
        "required": {},
        "masked": {"service_key": "pat-na1-test"},
        "optional": {
            "scope": {
                "include_objects": ["contacts"],
                "include_custom_objects": False,
                "include_lists": False,
                "include_associations": False,
            },
        },
        "sampling": {"strategy": "ALL", "rows_per_page": 10},
    }
    session = MagicMock()
    session.headers = {}
    p1 = [{"id": str(i), "properties": {"email": f"h{i}@acme.com"}} for i in range(10)]
    p2 = [{"id": str(i), "properties": {"email": f"h{i}@acme.com"}} for i in range(10, 12)]
    page_calls = 0

    def _request(
        method: str, url: str, params: dict[str, Any] | None = None, **kwargs: Any
    ) -> MagicMock:
        nonlocal page_calls
        del method, kwargs
        if url.endswith("/crm/v3/properties/contacts"):
            return _fake_response({"results": [{"name": "email", "type": "string"}]})
        if url.endswith("/search"):
            return _fake_response({"total": 12, "results": []})
        if url.endswith("/crm/v3/objects/contacts"):
            if (params or {}).get("limit") == 1:
                return _fake_response({"results": []})  # access probe
            page_calls += 1
            if not (params or {}).get("after"):
                return _fake_response({"results": p1, "paging": {"next": {"after": "10"}}})
            return _fake_response({"results": p2})
        raise AssertionError(f"Unexpected HubSpot request: {url}")

    session.request.side_effect = _request
    src = HubSpotSource(recipe, source_id="hs-all")
    src._http_session = session
    assets = _run(_collect_assets(src))
    pages = _run(_collect_pages(src, assets[0].hash))
    assert len(pages) == 2
    assert page_calls == 2
    assert "h0@acme.com" in pages[0][1]
    assert "h11@acme.com" in pages[1][1]


def test_dynamics_365_fetch_content_pages_batches_for_all_strategy() -> None:
    recipe = {
        "type": "DYNAMICS_365",
        "required": {"environment_url": "https://contoso.crm.dynamics.com"},
        "masked": {"tenant_id": "tid", "client_id": "cid", "client_secret": "csec"},
        "optional": {
            "scope": {
                "include_entities": ["account"],
                "include_views": False,
                "include_relationships": False,
            }
        },
        "sampling": {"strategy": "ALL", "rows_per_page": 10},
    }
    session = MagicMock()
    session.headers = {}
    rows_p1 = [{"accountid": f"a-{i}", "name": f"Acct {i}"} for i in range(10)]
    rows_p2 = [{"accountid": f"a-{i}", "name": f"Acct {i}"} for i in range(10, 12)]
    page_calls = 0

    def _request(
        method: str, url: str, params: dict[str, Any] | None = None, **kwargs: Any
    ) -> MagicMock:
        nonlocal page_calls
        del method, params
        if (kwargs.get("headers") or {}).get("Prefer") == "odata.maxpagesize=1":
            return _fake_response({"value": []})  # access probe
        if url.endswith("/EntityDefinitions"):
            return _fake_response(
                {
                    "value": [
                        {
                            "LogicalName": "account",
                            "EntitySetName": "accounts",
                            "SchemaName": "Account",
                            "PrimaryIdAttribute": "accountid",
                        }
                    ]
                }
            )
        if "/Attributes" in url:
            return _fake_response(
                {
                    "value": [
                        {"LogicalName": "accountid", "AttributeType": "Uniqueidentifier"},
                        {"LogicalName": "name", "AttributeType": "String"},
                    ]
                }
            )
        if url.endswith("/accounts/$count"):
            return _fake_response(None, text="12")
        if url.endswith("/accounts"):
            page_calls += 1
            return _fake_response(
                {
                    "value": rows_p1,
                    "@odata.nextLink": "https://contoso.crm.dynamics.com/api/data/v9.2/accounts?$skiptoken=p2",
                }
            )
        if "$skiptoken=p2" in url:
            page_calls += 1
            return _fake_response({"value": rows_p2})
        raise AssertionError(f"Unexpected Dynamics 365 request: {url}")

    session.request.side_effect = _request
    src = Dynamics365Source(recipe, source_id="d365-all")
    src._http_session = session
    assets = _run(_collect_assets(src))
    pages = _run(_collect_pages(src, assets[0].hash))
    assert len(pages) == 2
    assert page_calls == 2
    assert "Acct 0" in pages[0][1]
    assert "Acct 11" in pages[1][1]


def test_attio_fetch_content_pages_batches_for_all_strategy() -> None:
    recipe = {
        "type": "ATTIO",
        "required": {},
        "masked": {"access_token": "attio-test-token"},
        "optional": {
            "connection": {"workspace": "acme-hq"},
            "scope": {
                "include_objects": ["people"],
                "include_lists": False,
                "include_notes": False,
                "include_relationships": False,
            },
        },
        "sampling": {"strategy": "ALL", "rows_per_page": 10},
    }
    session = MagicMock()
    session.headers = {}
    p1 = [
        {"id": {"record_id": f"r-{i}"}, "values": {"name": [{"full_name": f"N {i}"}]}}
        for i in range(10)
    ]
    p2 = [
        {"id": {"record_id": f"r-{i}"}, "values": {"name": [{"full_name": f"N {i}"}]}}
        for i in range(10, 12)
    ]
    page_calls = 0

    def _request(method: str, url: str, json: Any = None, **kwargs: Any) -> MagicMock:
        nonlocal page_calls
        del method, kwargs
        if url.endswith("/v2/objects"):
            return _fake_response(
                {
                    "data": [
                        {"id": {"object_id": "o1"}, "api_slug": "people", "plural_noun": "People"}
                    ]
                }
            )
        if url.endswith("/v2/objects/people/attributes"):
            return _fake_response(
                {"data": [{"api_slug": "name", "type": "personal-name", "is_multiselect": False}]}
            )
        if url.endswith("/v2/objects/people/records/query"):
            page_calls += 1
            return _fake_response({"data": p1 if (json or {}).get("offset", 0) == 0 else p2})
        raise AssertionError(f"Unexpected Attio request: {url}")

    session.request.side_effect = _request
    src = AttioSource(recipe, source_id="attio-all")
    src._http_session = session
    assets = _run(_collect_assets(src))
    pages = _run(_collect_pages(src, assets[0].hash))
    assert len(pages) == 2
    assert page_calls == 2
    assert "N 0" in pages[0][1]
    assert "N 11" in pages[1][1]


def test_crm_sampling_latest_respects_fallback_to_random() -> None:
    def _run_case(fallback_to_random: bool) -> list[str]:
        seen_soql: list[str] = []
        session = MagicMock()
        session.headers = {}

        def _request(
            method: str, url: str, params: dict[str, Any] | None = None, **kwargs: Any
        ) -> MagicMock:
            del method, kwargs
            if url.endswith("/sobjects/"):
                return _fake_response(
                    {"sobjects": [{"name": "Note__c", "label": "Note", "queryable": True}]}
                )
            if url.endswith("/sobjects/Note__c/describe"):
                # Deliberately no datetime/ordering column
                return _fake_response(
                    {
                        "name": "Note__c",
                        "label": "Note",
                        "queryable": True,
                        "fields": [
                            {"name": "Id", "type": "id"},
                            {"name": "Body__c", "type": "string"},
                        ],
                    }
                )
            if "/query" in url:
                q = (params or {}).get("q", "")
                seen_soql.append(q)
                if "COUNT()" in q:
                    return _fake_response({"totalSize": 100, "records": []})
                return _fake_response({"done": True, "records": [{"Id": "n1", "Body__c": "hi"}]})
            raise AssertionError(f"Unexpected request: {url}")

        session.request.side_effect = _request
        recipe = _salesforce_recipe(
            strategy="LATEST",
            include_objects=["Note__c"],
            include_reports=False,
            include_dashboards=False,
        )
        recipe["sampling"] = {
            "strategy": "LATEST",
            "rows_per_page": 10,
            "fallback_to_random": fallback_to_random,
        }
        src = SalesforceSource(recipe, source_id="sf-fb")
        src._http_session = session
        assets = _run(_collect_assets(src))
        seen_soql.clear()
        # Pin the random offset: an offset of 0 emits no OFFSET clause.
        with patch("src.sources.crm_base.random.randint", return_value=42):
            _run(src.fetch_content(assets[0].hash))
        return seen_soql

    with_fallback = _run_case(True)
    without_fallback = _run_case(False)
    # fallback_to_random=True invokes random sampling (OFFSET queries); False reads first page without OFFSET
    assert any("OFFSET" in q for q in with_fallback)
    assert without_fallback and all("OFFSET" not in q for q in without_fallback)


def _salesforce_listing_source(answers: dict[str, Any], calls: list[tuple[str, Any]]) -> Any:
    source = SalesforceSource(
        {
            "type": "SALESFORCE",
            "required": {"instance_url": "https://acme.my.salesforce.com"},
            "masked": {"client_id": "cid", "client_secret": "csec"},
            "sampling": {"strategy": "ALL"},
        },
        source_id="s1",
    )

    def request_json(_method: str, url: str, *, params: Any = None, **_: Any) -> Any:
        calls.append((url, params))
        answer = answers["query" if url.endswith("/query") else url.rsplit("/", 1)[-1]]
        if isinstance(answer, Exception):
            raise answer
        return answer

    source._request_json = request_json  # type: ignore[method-assign]
    return source


def test_salesforce_lists_reports_and_dashboards_the_user_never_opened() -> None:
    """The Analytics lists hold only what their user opened lately: nothing,
    for the dedicated integration user the docs recommend."""
    calls: list[tuple[str, Any]] = []
    records = [{"attributes": {}, "Id": "00O1", "Name": "Renewals", "FolderName": "Sales"}]
    source = _salesforce_listing_source(
        {"query": {"records": records}, "reports": [], "dashboards": {"dashboards": []}}, calls
    )
    assert [r["Id"] for r in source._list_reports()] == ["00O1"]
    assert [d["Id"] for d in source._list_dashboards()] == ["00O1"]
    assert all(url.endswith("/query") for url, _ in calls)
    # Bounded as before (each one costs API calls), the ones in use first.
    for _, params in calls:
        assert "ORDER BY" in params["q"]
        assert params["q"].endswith("LIMIT 200")


def test_salesforce_report_listing_falls_back_to_the_recent_list() -> None:
    calls: list[tuple[str, Any]] = []
    source = _salesforce_listing_source(
        {
            "query": RuntimeError("INVALID_TYPE"),
            "reports": [{"id": "00O9", "name": "Recent"}],
            "dashboards": {"dashboards": [{"id": "01Z9", "name": "Recent"}]},
        },
        calls,
    )
    assert [r["id"] for r in source._list_reports()] == ["00O9"]
    assert [d["id"] for d in source._list_dashboards()] == ["01Z9"]


def test_salesforce_report_salesforce_refuses_to_run_reads_as_empty() -> None:
    """A report saved with no columns cannot be run (400, code 203). It holds no
    rows to scan, so it must not fail the asset and turn the whole scan into a warning."""
    import requests

    from src.sources.crm_base import CrmAssetHandle

    refused = _fake_response(
        [{"errorCode": "BAD_REQUEST", "message": "no columns", "specificErrorCode": 203}],
        status_code=400,
    )
    refused.raise_for_status.side_effect = requests.HTTPError("400 Client Error", response=refused)
    session = MagicMock()
    session.headers = {}
    session.request.return_value = refused
    src = SalesforceSource(_salesforce_recipe(), source_id="sf-1")
    src._http_session = session
    handle = CrmAssetHandle(kind="report", identifier="00O1", display_name="Empty report")

    assert src._fetch_records_page(handle, limit=10) == []
    assert list(src._iter_all_records(handle, page_size=10)) == []


def test_salesforce_report_other_errors_still_fail() -> None:
    import pytest
    import requests

    from src.sources.crm_base import CrmAssetHandle

    denied = _fake_response([{"errorCode": "FORBIDDEN"}], status_code=403)
    denied.raise_for_status.side_effect = requests.HTTPError("403 Client Error", response=denied)
    session = MagicMock()
    session.headers = {}
    session.request.return_value = denied
    src = SalesforceSource(_salesforce_recipe(), source_id="sf-1")
    src._http_session = session
    handle = CrmAssetHandle(kind="report", identifier="00O1", display_name="Secret report")

    with pytest.raises(requests.HTTPError):
        src._fetch_records_page(handle, limit=10)
