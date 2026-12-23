"""12 · Data Products: Bergfeld Outdoor serves its numbers as governed Data Products.

Every Data Product feature, from a one-table product to a chain of products over
a dbt mart, each in the state a real company would have it in. One step per
scenario, simple to complex; ../DATA-PRODUCTS.md tells the story. Run it all, or
the steps you name:

    development/showcase/run.sh dataproducts.py [step…]

Steps can be repeated: a product that exists is left as it is, and a step that
moves a product along checks where it stands first. `check` asserts the result
as the people it is about (SQL, versions, masks, consent, health, lifecycle).

To grow it: a new step function (make → add ports → publish → decide), its name
in the list at the bottom, and its assertions in `check`. Data:
seed/dataproducts.py, dbt models: seed/dbt/bergfeld.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

from sc import (HASH, INTERNAL, LAST_FOUR, PERSONAL, PUBLIC, REDACT, RESTRICT, SCRUB, ApiError, Assistant, KIT,
                Workspace, groups, iceberg, postgres, s3, steps)

ws = Workspace(
    "data-products", "Data Products",
    "A retailer serves its numbers as Data Products: owners, versions, approvals, dbt marts, BI and AI agents on one SQL address.",
    ["Data Products"],
    [("Data Products on classifyre.com", "https://www.classifyre.com/data-products"),
     ("Case study: Data Products at a retailer", "https://www.classifyre.com/blog/cases/data-products/"),
     ("Data Products documentation", "https://docs.classifyre.com/data-products/"),
     ("Talk about your own data products", "https://www.classifyre.com/support")])

# SQL names of the sources (source.schema.table)
SHOP, MARTS = "commerce.shop", "commerce.marts"
SUPPORT = "support_desk.support"
PAY = "payments.dp_payments"
SUPPLY = "supply_chain.dp_supply"
WEB = "marketing_events.dp_marketing"

# The people (setup/iam.sh) and what they do here.
FELIX = "felix.auer"          # commerce analytics: builds the shop products
MAJA = "maja.lindqvist"       # marketing analytics
TOBIAS = "tobias.hagen"       # supply chain
CLARA = "clara.hofer"         # revenue operations: Customer 360
MARKUS = "markus.ebner"       # group controlling, owner of the payments data
JAKOB = "jakob.lindner"       # data platform: runs dbt, publishes the marts
KARIN = "karin.schubert"      # owner of the shop system's data
MIRIAM = "miriam.adler"       # privacy office: steward everywhere
DAVID = "david.okafor"        # customer care, owner of the support desk
SOFIA = "sofia.marino"        # procurement, owner of the supply data
ANA = "ana.petrovic"          # BI analyst: Metabase, proposals
VERA = "vera.holzer"          # executive office: reads the KPI pack
YUSUF = "yusuf.demir"         # AI enablement: assistants over MCP
RUTH = "ruth.keller"          # external audit
ERIK = "erik.solberg"         # logistics partner: is refused customer data
OLIVER = "oliver.grant"       # sales UK: sees UK rows only

REPO = "https://github.com/classifyre/classifyre/blob/develop/development/showcase/seed/dbt/bergfeld/models/marts"


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


# ── sources ─────────────────────────────────────────────────────────────────
# Detectors read a row at a time: a sample of 200 rows per table finds the personal data in
# minutes, where every row (ALL) would take two hours on the 50,000 rows here.
SAMPLE = {"sampling": {"strategy": "RANDOM", "rows_per_page": 200}}


def sources() -> None:
    ws.sources([
        postgres("Commerce", "dp_commerce", **SAMPLE),
        postgres("Support desk", "dp_support", **SAMPLE),
        iceberg("Payments", "dp_payments", **SAMPLE),
        iceberg("Supply chain", "dp_supply", **SAMPLE),
        s3("Marketing events", "dp-marketing", **SAMPLE),
    ])


# ── who may do what ─────────────────────────────────────────────────────────
TEAMS = ("/commerce-analytics", "/marketing-analytics", "/supply-chain", "/revenue-operations",
         "/finance/group-controlling", "/data-platform", "/customer-care")
CONSUMERS = ("/bi-analysts", "/sales", "/executive-office", "/ai-enablement", "/external-audit",
             "/partner-nordicfreight")


def govern() -> None:
    # Teams that build products see the catalog and publish; everybody else only sees products.
    ws.grants([(g, role) for g in TEAMS for role in ("viewer", "data-product-publisher")]
              + [(g, "data-consumer") for g in CONSUMERS]
              + [("/commercial-data-owners", "viewer"), ("/procurement", "viewer"), ("/bi-analysts", "agent-author")])
    # Each system has an owner, the privacy office as steward, and the team that runs it as custodian.
    ws.roles([
        ("commerce", "OWNER", KARIN), ("commerce", "STEWARD", "/privacy-office"), ("commerce", "CUSTODIAN", "/commerce-analytics"),
        ("support_desk", "OWNER", DAVID), ("support_desk", "STEWARD", "/privacy-office"),
        ("payments", "OWNER", MARKUS), ("payments", "STEWARD", "/privacy-office"), ("payments", "CUSTODIAN", "/data-platform"),
        ("supply_chain", "OWNER", SOFIA), ("supply_chain", "CUSTODIAN", "/supply-chain"),
        ("marketing_events", "OWNER", MAJA), ("marketing_events", "STEWARD", "/privacy-office"),
        ("marketing_events", "CUSTODIAN", "/marketing-analytics"),
    ])
    ws.describe({
        f"{SHOP}.customers": {"description": "Every customer of the shops and the web shop. One row per customer.",
                              "legalBasis": "CONTRACT", "retention": "Three years after the last order"},
        f"{SHOP}.orders": {"description": "Orders from shops, web and app. net_amount is after discounts, in the order's currency."},
        f"{SHOP}.order_lines": {"description": "What each order contained."},
        f"{SHOP}.products": {"description": "The assortment: list and cost price per article."},
        f"{SHOP}.stores": {"description": "The nine shops and the web shop (WEB)."},
        f"{MARTS}.daily_revenue": {"description": "dbt model marts.daily_revenue: net revenue per day, store and channel."},
        f"{MARTS}.customer_lifetime_value": {"description": "dbt model: lifetime revenue and value band per customer."},
        f"{MARTS}.store_scorecard": {"description": "dbt model (table): the last 90 days per store."},
        f"{MARTS}.weekly_category_sales": {"description": "dbt model (table): the old weekly category report."},
        f"{SUPPORT}.tickets": {"description": "Support tickets. The message is what the customer wrote.", "legalBasis": "CONTRACT"},
        f"{PAY}.payments": {"description": "Payments per order, with card number or IBAN.", "legalBasis": "LEGAL_OBLIGATION"},
        f"{PAY}.refunds": {"description": "Refunds of returned orders."},
        f"{SUPPLY}.stock_levels": {"description": "Stock per article and warehouse, counted every night."},
        f"{WEB}.web_sessions": {"description": "Web shop visits with their campaign. One row per session.", "legalBasis": "CONSENT"},
    })
    ws.columns({
        f"{SHOP}.customers": {"full_name": REDACT, "email": HASH, "phone": LAST_FOUR, "birth_date": RESTRICT,
                              "postcode": INTERNAL, "country": PUBLIC, "segment": PUBLIC},
        f"{SHOP}.stores": {"manager_name": PERSONAL, "manager_email": HASH, "manager_phone": LAST_FOUR},
        f"{SHOP}.products": {"cost_price": {"classification": "confidential"}},
        f"{SUPPORT}.tickets": {"message": SCRUB},
        f"{PAY}.payments": {"card_number": RESTRICT, "iban": LAST_FOUR},
        f"{WEB}.web_sessions": {"email": HASH, "ip_address": {"classification": "personal", "access": "hide"}},
    })
    # The few who query tables directly (everybody else reads products).
    ws.grants([(g, "data-reader", "source", s) for g, s in (
        ("/commerce-analytics", "commerce"), ("/marketing-analytics", "marketing_events"),
        ("/supply-chain", "supply_chain"), ("/data-platform", "commerce"), ("/data-platform", "payments"))])
    ws.certify(f"{SHOP}.orders", f"{SHOP}.customers", f"{SHOP}.products", f"{SHOP}.stores", f"{PAY}.payments")
    ws.quality(f"{SHOP}.orders", [
        {"name": "Every order has a customer", "dimension": "completeness", "type": "library", "metric": "nullValues",
         "columnName": "customer_id", "operator": "mustBe", "threshold": 0, "severity": "HIGH"}])
    # The stock check that fails comes in `health`, after Inventory Health is certified.


# ── helpers for Data Products ─────────────────────────────────────────────────
DAY = dt.date(2026, 12, 21)


def iso(days: int) -> str:
    return f"{DAY + dt.timedelta(days=days)}T00:00:00.000Z"


def domains(names: list[str]) -> list[str]:
    have = {d["term"]: d["id"] for d in ws.admin.get("data-products/options")["domains"]}
    for name in names:
        if name not in have:
            have[name] = ws.admin.post("data-products/domains", {"name": name})["id"]
    return [have[n] for n in names]


def find(slug: str) -> dict[str, Any] | None:
    try:
        return dict(ws.admin.get(f"data-products/{slug}"))
    except ApiError as error:
        if error.status == 404:
            return None
        raise


def table(sql_name: str) -> str:
    return ws.asset(sql_name)


def port_of(product: dict[str, Any], name: str = "main") -> dict[str, Any]:
    return next(p for p in product["outputPorts"] if p["portName"] == name)


def sql_port(name: str, display: str, description: str, sql: str, required: bool = True) -> dict[str, Any]:
    return {"portName": name, "displayName": display, "description": description, "sqlDefinition": sql.strip(),
            "isRequiredForHealth": required}


def external_port(name: str, display: str, description: str, target: str, columns: list[str], model: str) -> dict[str, Any]:
    return {"portName": name, "displayName": display, "description": description, "portType": "external_table",
            "external": {"targetAssetId": table(target), "columns": columns, "transformationUrl": f"{REPO}/{model}.sql"}}


def make(who: str, slug: str, name: str, domain: list[str], group: str | None, description: str,
         port: dict[str, Any] | None = None, *, external: bool = False, audience: tuple[str, ...] = (),
         context: dict[str, Any] | None = None, sla: dict[str, Any] | None = None, tags: tuple[str, ...] = (),
         audience_text: str = "") -> dict[str, Any]:
    """Creates the product once; later runs return it as it is."""
    found = find(slug)
    if found:
        return found
    body: dict[str, Any] = {
        "name": name, "slug": slug, "domainIds": domains(domain), "description": description,
        "buildKind": "external" if external else "live_sql", "tags": list(tags),
        "audience": [{"groupId": groups()[g], "role": "data-reader"} for g in audience]}
    if group:
        body["owningGroupId"] = groups()[group]
    if port:
        body["initialPort"] = port
    if context:
        body["context"] = context
    if sla:
        body["slaMetadata"] = sla
    if audience_text:
        body["intendedAudience"] = audience_text
    made = ws.as_(who).post("data-products", body)
    print(f"product {slug}: {made['lifecycleStatus']}, ports "
          + ", ".join(f"{p['portName']}={'published' if p['isPublished'] else 'draft'}" for p in made["outputPorts"]))
    return dict(made)


def add_port(who: str, product: dict[str, Any], port: dict[str, Any]) -> dict[str, Any]:
    if any(p["portName"] == port["portName"] for p in product["outputPorts"]):
        return product
    made = ws.as_(who).post(f"data-products/{product['id']}/output-ports", port)
    print(f"  port {product['slug']}.{port['portName']}")
    return dict(made)


def publish_ports(who: str, product: dict[str, Any]) -> dict[str, Any]:
    """Publishes every unpublished port: done, or the owners who still have to agree are asked."""
    for port in product["outputPorts"]:
        if port["isPublished"] and not port["hasUnpublishedChanges"]:
            continue
        result = ws.as_(who).post(f"data-products/{product['id']}/output-ports/{port['id']}/publish")
        product = result["product"]
        print(f"  publish {product['slug']}.{port['portName']}: "
              + ("published" if result["published"] else "waiting for " + ", ".join(result["waitingFor"])))
    return product


def decide(who: str, product: dict[str, Any], sql_name: str, decision: str, note: str, days: int | None = 365) -> None:
    """An owner or steward answers a product's request to use their table."""
    product = refresh(product)
    inputs = [*product["inputPorts"], *(i for port in product["outputPorts"]
                                        for i in [*port["inputs"], *((port.get("draft") or {}).get("inputs") or [])])]
    pending = [i for i in inputs if i["sqlName"] == sql_name and i["consent"]["status"] == "pending"]
    current = pending[0] if pending else next((i for i in inputs if i["sqlName"] == sql_name), None)
    if current is None:
        sys.exit(f"{product['slug']} does not read {sql_name}: " + ", ".join(i["sqlName"] for i in product["inputPorts"]))
    if current["consent"]["status"] != "pending":
        return
    asset = current["assetId"]
    body: dict[str, Any] = {"decision": decision, "note": note}
    if decision == "approve" and days:
        body["expiresAt"] = iso(days)
    try:
        ws.as_(who).post(f"data-products/{product['id']}/input-consents/{asset}/decide", body)
        print(f"  {who} {decision}s {sql_name} for {product['slug']}")
    except ApiError as error:
        print(f"  {who} cannot {decision} {sql_name} for {product['slug']}: {error.text[:200]}")


def lifecycle(who: str, product: dict[str, Any], **body: Any) -> dict[str, Any]:
    return dict(ws.as_(who).post(f"data-products/{product['id']}/lifecycle", body))


def refresh(product: dict[str, Any]) -> dict[str, Any]:
    return dict(ws.admin.get(f"data-products/{product['id']}"))


def state(product: dict[str, Any]) -> str:
    p = refresh(product)
    return (f"{p['slug']}: {p['lifecycleStatus']}, {p['healthStatus']}, badge={p['badge']}, v{p['currentVersion']}"
            + (f", certification={p['certification']['state']}" if p.get("certification") else ""))



def port_details(who: str, product: dict[str, Any], name: str, samples: list[tuple[str, str]],
                 instructions: str = "", limits: tuple[str, ...] = ()) -> None:
    """Sample questions and what AI agents should know, on one port."""
    port = port_of(refresh(product), name)
    body: dict[str, Any] = {"sampleQueries": [{"title": title, "sql": sql.strip()} for title, sql in samples]}
    if instructions or limits:
        body["context"] = {"instructions": instructions, "constraints": list(limits)}
    ws.as_(who).call("PATCH", f"data-products/{product['id']}/output-ports/{port['id']}", body)


def quality_as(who: str, asset: str, rules: list[dict[str, Any]]) -> None:
    """Quality rules read every row in clear: set by someone who does (on a port with row rules, not the admin)."""
    api = ws.as_(who)
    have = {r["name"]: r for r in ws._items(api.get(f"assets/{asset}/quality"))}
    for rule in rules:
        rule = {**rule, "schedule": "weekly"}
        if rule["name"] in have:
            api.call("PUT", f"quality-rules/{have[rule['name']]['id']}", rule)
        else:
            api.post(f"assets/{asset}/quality/rules", rule)
    api.post(f"assets/{asset}/quality/run")


def certify(product: dict[str, Any], badge: str = "certified") -> dict[str, Any]:
    product = refresh(product)
    if product["badge"] == badge and (product.get("certification") or {}).get("state") in (None, "active"):
        return product
    try:
        return lifecycle(ws.admin.username, product, badge=badge)
    except ApiError as error:
        gate = product.get("certificationGate")
        print(f"  {product['slug']} not {badge}: {error.text[:300]}\n  gate: {json.dumps(gate)[:600]}")
        return product


# ── level 1 · one table, nobody to ask ────────────────────────────────────────
CATALOG_SQL = f"""
SELECT p.sku, p.product_name, p.category, p.brand, p.list_price, p.launched_on, p.is_active
FROM {SHOP}.products AS p
"""
STORES_SQL = f"""
SELECT s.store_id, s.store_name, s.country, s.city, s.region, s.opened_on, s.manager_name, s.manager_email,
       s.floor_space_m2
FROM {SHOP}.stores AS s
"""
DAILY_SQL = f"""
WITH lines AS (
  SELECT order_id, sum(quantity) AS units FROM {SHOP}.order_lines GROUP BY order_id
)
SELECT CAST(o.ordered_at AS DATE) AS sales_date, o.store_id, s.store_name, s.country, s.region, o.channel, o.currency,
       count(*) AS orders, sum(l.units) AS units, sum(o.net_amount) AS net_revenue, sum(o.discount_amount) AS discounts,
       sum(CASE WHEN o.status = 'returned' THEN 1 ELSE 0 END) AS returned_orders
FROM {SHOP}.orders AS o
JOIN {SHOP}.stores AS s ON s.store_id = o.store_id
JOIN lines AS l ON l.order_id = o.order_id
WHERE o.status <> 'cancelled'
GROUP BY ALL
"""
EVERYBODY = ("/bi-analysts", "/sales", "/customer-care", "/marketing-analytics", "/executive-office", "/ai-enablement",
             "/revenue-operations", "/finance")


def basics() -> None:
    """Three products by the team that runs the shop system: approved automatically (it is the custodian)."""
    catalog = make(FELIX, "product_catalog", "Product Catalog", ["Merchandising"], "/commerce-analytics",
                   "Every article Bergfeld sells, with category, brand and list price. The reference other products join to.",
                   sql_port("main", "Articles", "One row per article (SKU).", CATALOG_SQL), audience=EVERYBODY,
                   tags=("reference", "assortment"), sla={"freshnessTarget": "Daily", "supportChannel": "#commerce-data"},
                   audience_text="Anyone who needs article names, categories or list prices.",
                   context={"instructions": "Join on sku. list_price is the price before discounts, in EUR.",
                            "constraints": ["Cost prices are not part of this product."]})
    publish_ports(FELIX, catalog)
    port_details(FELIX, catalog, "main", [("Articles per category", "SELECT category, count(*) AS articles FROM "
                                           "products.product_catalog.main GROUP BY 1 ORDER BY 2 DESC")])
    print(" ", state(certify(catalog)))

    stores = make(FELIX, "store_directory", "Store Directory", ["Retail operations"], "/commerce-analytics",
                  "The nine shops and the web shop: address, region, opening date and who runs each shop. "
                  "The manager's e-mail stays hashed for every reader.",
                  sql_port("main", "Stores", "One row per shop; WEB is the web shop.", STORES_SQL),
                  audience=("/customer-care", "/bi-analysts", "/sales", "/executive-office"), tags=("reference",),
                  sla={"supportChannel": "#commerce-data"})
    publish_ports(FELIX, stores)
    print(" ", state(certify(stores, "promoted")))

    daily = make(FELIX, "daily_store_sales", "Daily Store Sales", ["Sales", "Retail operations"], "/commerce-analytics",
                 "Orders, units and net revenue per day, shop and channel. Cancelled orders are left out; returns are "
                 "counted where they were bought.",
                 sql_port("main", "Daily sales", "One row per day, shop, channel and currency.", DAILY_SQL),
                 audience=("/sales", "/finance", "/bi-analysts", "/executive-office", "/ai-enablement"),
                 tags=("sales", "daily"), audience_text="Shop managers, sales leads, controlling.",
                 sla={"freshnessTarget": "Next morning, 06:00", "supportChannel": "#commerce-data", "reviewCycleDays": 90},
                 context={"instructions": "net_revenue is in the currency column's currency: do not add EUR, GBP and CHF.",
                          "constraints": ["Not for judging individual sales staff."]})
    daily = publish_ports(FELIX, daily)
    port_details(FELIX, daily, "main", [
        ("Revenue per country, last 30 days", "SELECT country, currency, sum(net_revenue) AS net_revenue FROM "
         "products.daily_store_sales.main WHERE sales_date >= current_date - 30 GROUP BY 1, 2 ORDER BY 3 DESC"),
        ("Web against shops", "SELECT channel, sum(orders) AS orders FROM products.daily_store_sales.main GROUP BY 1")],
        "Use net_revenue for revenue. Group by currency before you sum.", ("Not for judging individual sales staff.",))
    port = port_of(refresh(daily))
    # Rows: the UK sales team sees the UK shops; everyone else every row. Fails closed for anyone left out.
    ws.as_(FELIX).call("PUT", f"assets/{port['backingAssetId']}/rows", {"enabled": True, "rules": [
        {"principalRef": f"group:{groups()['/sales/sales-uk']}", "conditions": [{"column": "country", "op": "in", "values": ["UK"]}]},
        *({"principalRef": f"group:{groups()[g]}", "conditions": []} for g in
          ("/sales/sales-west", "/sales/sales-france", "/finance", "/finance/group-controlling", "/bi-analysts",
           "/executive-office", "/ai-enablement", "/commerce-analytics"))]})
    quality_as(FELIX, port["backingAssetId"], [
        {"name": "A full year of days", "dimension": "completeness", "type": "library", "metric": "rowCount",
         "operator": "mustBeGreaterOrEqualTo", "threshold": 1000, "severity": "HIGH"},
        {"name": "Every row has a date", "dimension": "completeness", "type": "library", "metric": "nullValues",
         "columnName": "sales_date", "operator": "mustBe", "threshold": 0, "severity": "HIGH"}])
    print(" ", state(certify(daily)))



# ── level 2 · another team's tables: the owner decides ───────────────────────
C360_V1 = f"""
SELECT c.customer_id, c.full_name, c.email, c.phone, c.country, c.segment, c.loyalty_member,
       count(o.order_id) AS orders, coalesce(sum(o.net_amount), 0) AS net_revenue, max(o.ordered_at) AS last_order_at
FROM {SHOP}.customers AS c
LEFT JOIN {SHOP}.orders AS o ON o.customer_id = c.customer_id AND o.status <> 'cancelled'
GROUP BY ALL
"""
CONTACTS_SQL = f"""
SELECT c.customer_id, c.full_name, c.email, c.phone, c.country, c.segment
FROM {SHOP}.customers AS c
WHERE c.marketing_consent
"""


def consent() -> None:
    """Revenue Operations builds Customer 360 on the shop's customers; Karin (owner) agrees for a year.
    Marketing asks for a contact list; the privacy office says no, with a reason."""
    c360 = make(CLARA, "customer_360", "Customer 360", ["Customer"], "/revenue-operations",
                "One row per customer: segment, loyalty, orders and revenue, for account planning and service. "
                "Names are redacted, e-mails hashed and phone numbers cut to the last four digits, for every reader.",
                sql_port("main", "Customers", "One row per customer.", C360_V1),
                audience=("/revenue-operations", "/bi-analysts"), tags=("customer", "crm"),
                audience_text="Account managers, service leads, BI.",
                sla={"freshnessTarget": "Live", "supportChannel": "#revops-data", "reviewCycleDays": 180},
                context={"instructions": "Match customers on customer_id or on the hashed e-mail; never try to reverse it.",
                         "constraints": ["Not for individual credit scoring.", "Not for marketing without consent."]})
    c360 = publish_ports(CLARA, c360)
    for table_ in (f"{SHOP}.customers", f"{SHOP}.orders"):
        decide(KARIN, c360, table_, "approve", "Fine for account planning: names and contacts stay masked.", 365)
    c360 = publish_ports(CLARA, refresh(c360))
    print(" ", state(c360))

    contacts = make(MAJA, "customer_contact_list", "Customer Contact List", ["Marketing"], "/marketing-analytics",
                    "Customers who agreed to marketing, with their contacts, for campaign lists.",
                    sql_port("main", "Contacts", "One row per customer with marketing consent.", CONTACTS_SQL),
                    tags=("campaigns",))
    contacts = publish_ports(MAJA, contacts)
    decide(MIRIAM, contacts, f"{SHOP}.customers", "reject",
           "Campaign lists go through the newsletter tool, which keeps its own consent records. Use the hashed e-mail "
           "from Customer 360 as the match key instead of contacts in clear.")
    print(" ", state(contacts))


# ── level 3 · built elsewhere: dbt marts as External Data Products ──────────
def external() -> None:
    """The data platform team publishes what dbt builds. Lineage decides how far the product can be trusted:
    materialized views carry column lineage, plain tables none."""
    revenue = make(JAKOB, "daily_revenue_mart", "Daily Revenue (dbt)", ["Finance"], "/data-platform",
                   "Net revenue per day, shop and channel from the dbt model marts.daily_revenue, rebuilt every night. "
                   "The finance team's reconciled number.",
                   external_port("main", "Daily revenue", "One row per day, shop, channel and currency.",
                                 f"{MARTS}.daily_revenue",
                                 ["order_date", "store_id", "country", "region", "channel", "currency", "orders",
                                  "gross_revenue", "discounts", "net_revenue"], "daily_revenue"),
                   external=True, audience=("/finance", "/bi-analysts", "/executive-office"), tags=("dbt", "finance"),
                   sla={"freshnessTarget": "Daily by 05:00 (dbt run)", "supportChannel": "#data-platform"})
    revenue = publish_ports(JAKOB, revenue)
    decide(KARIN, revenue, f"{MARTS}.daily_revenue", "approve", "Aggregated revenue, no customer in it.", 730)
    revenue = publish_ports(JAKOB, refresh(revenue))
    # The external auditor reads it until the audit ends.
    have = {g["group"]["id"] for g in refresh(revenue)["grants"]}
    if groups()["/external-audit"] not in have:
        ws.admin.post(f"data-products/{revenue['id']}/grants",
                      {"groupId": groups()["/external-audit"], "role": "data-reader", "expiresAt": iso(100)})
    print(" ", state(certify(revenue)))

    scorecard = make(FELIX, "store_scorecard", "Store Scorecard (dbt)", ["Retail operations"], "/commerce-analytics",
                     "The last 90 days per shop: orders, revenue, basket and return rate. A dbt table: Classifyre "
                     "cannot see how it is built, so it can be promoted but not certified.",
                     external_port("main", "Scorecard", "One row per shop.", f"{MARTS}.store_scorecard",
                                   ["store_id", "store_name", "country", "region", "orders_90d", "net_revenue_90d",
                                    "avg_basket", "return_rate"], "store_scorecard"),
                     external=True, audience=("/sales", "/executive-office"), tags=("dbt",))
    scorecard = publish_ports(FELIX, scorecard)
    print(" ", state(certify(scorecard, "promoted")))
    print("  certify a product with unknown lineage:", certify(scorecard)["badge"])

    weekly = make(FELIX, "weekly_category_sales", "Weekly Category Sales (dbt)", ["Merchandising"], "/commerce-analytics",
                  "Units, revenue and margin per week and category, from the old weekly dbt report.",
                  external_port("main", "Weekly", "One row per week and category.", f"{MARTS}.weekly_category_sales",
                                ["week_start", "category", "units_sold", "revenue", "gross_margin"], "weekly_category_sales"),
                  external=True, audience=("/bi-analysts",), tags=("dbt", "weekly"))
    print(" ", state(publish_ports(FELIX, weekly)))

    ltv = make(CLARA, "customer_ltv", "Customer Lifetime Value (dbt)", ["Customer"], "/revenue-operations",
               "Lifetime revenue and value band (A, B, C) per customer, from the dbt model marts.customer_lifetime_value. "
               "The e-mail is hashed here because it is hashed in the shop's customers table, two models upstream.",
               external_port("main", "Lifetime value", "One row per customer who ordered.",
                             f"{MARTS}.customer_lifetime_value",
                             ["customer_id", "email", "country", "segment", "orders", "lifetime_net_revenue", "ltv_band"],
                             "customer_lifetime_value"),
               external=True, audience=("/revenue-operations",), tags=("dbt", "customer"))
    ltv = publish_ports(CLARA, ltv)
    decide(KARIN, ltv, f"{MARTS}.customer_lifetime_value", "approve", "Value bands only, e-mail stays hashed.", 365)
    print(" ", state(publish_ports(CLARA, refresh(ltv))))


# ── level 4 · products on products ───────────────────────────────────────────
REGIONAL_V1 = """
SELECT date_trunc('month', r.order_date) AS month, r.region, r.country, r.currency,
       sum(r.orders) AS orders, sum(r.net_revenue) AS net_revenue
FROM products.daily_revenue_mart.main AS r
GROUP BY ALL
"""
# v2: one currency. Rates are the group's planning rates for 2026.
REGIONAL_V2 = """
SELECT date_trunc('month', r.order_date) AS month, r.region, r.country,
       sum(r.orders) AS orders,
       round(sum(r.net_revenue * CASE r.currency WHEN 'GBP' THEN 1.17 WHEN 'CHF' THEN 1.06 ELSE 1 END), 2) AS net_revenue_eur
FROM products.daily_revenue_mart.main AS r
GROUP BY ALL
"""


def chain() -> None:
    """Controlling builds Regional Revenue on the dbt product; the data platform (its owner) agrees."""
    regional = make(MARKUS, "regional_revenue", "Regional Revenue", ["Finance"], "/finance/group-controlling",
                    "Monthly net revenue per region and country, built on Daily Revenue (dbt). The number the board sees.",
                    sql_port("main", "Monthly", "One row per month, region and country.", REGIONAL_V1),
                    audience=("/executive-office", "/finance", "/bi-analysts"), tags=("finance", "monthly"),
                    sla={"freshnessTarget": "Daily", "supportChannel": "#controlling"},
                    context={"instructions": "Revenue is net of discounts and before returns.",
                             "constraints": ["Planning rates, not booked rates: not for statutory reporting."]})
    regional = publish_ports(MARKUS, regional)
    decide(JAKOB, regional, "products.daily_revenue_mart.main", "approve", "Yes: built for exactly this.", 365)
    regional = publish_ports(MARKUS, refresh(regional))
    print(" ", state(certify(regional)))



# ── level 5 · versions ───────────────────────────────────────────────────────
C360_V11 = f"""
WITH tickets AS (
  SELECT customer_id, count(*) AS tickets, avg(satisfaction) AS satisfaction
  FROM {SUPPORT}.tickets GROUP BY customer_id
)
SELECT c.customer_id, c.full_name, c.email, c.phone, c.country, c.segment, c.loyalty_member,
       count(o.order_id) AS orders, coalesce(sum(o.net_amount), 0) AS net_revenue, max(o.ordered_at) AS last_order_at,
       coalesce(max(t.tickets), 0) AS support_tickets, round(max(t.satisfaction), 1) AS avg_satisfaction
FROM {SHOP}.customers AS c
LEFT JOIN {SHOP}.orders AS o ON o.customer_id = c.customer_id AND o.status <> 'cancelled'
LEFT JOIN tickets AS t ON t.customer_id = c.customer_id
GROUP BY ALL
"""
# v2: no names or phone numbers at all, segment renamed: breaks queries that use them.
C360_V2 = f"""
WITH tickets AS (
  SELECT customer_id, count(*) AS tickets, avg(satisfaction) AS satisfaction
  FROM {SUPPORT}.tickets GROUP BY customer_id
)
SELECT c.customer_id, c.email, c.country, c.segment AS customer_segment, c.loyalty_member,
       count(o.order_id) AS orders, coalesce(sum(o.net_amount), 0) AS net_revenue, max(o.ordered_at) AS last_order_at,
       coalesce(max(t.tickets), 0) AS support_tickets, round(max(t.satisfaction), 1) AS avg_satisfaction
FROM {SHOP}.customers AS c
LEFT JOIN {SHOP}.orders AS o ON o.customer_id = c.customer_id AND o.status <> 'cancelled'
LEFT JOIN tickets AS t ON t.customer_id = c.customer_id
GROUP BY ALL
"""


def save_draft(who: str, product: dict[str, Any], port_name: str, sql: str) -> None:
    port = port_of(refresh(product), port_name)
    base = (port.get("draft") or {}).get("version", 0)
    ws.as_(who).call("PUT", f"data-products/{product['id']}/output-ports/{port['id']}/draft",
                     {"baseVersion": base, "spec": {}, "sql": sql.strip(), "sqlEdited": True})


def versions_of(product: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {v["version"]: v for v in refresh(product)["versions"]}


def publish_version(who: str, product: dict[str, Any], **body: Any) -> dict[str, Any]:
    nxt = ws.as_(who).get(f"data-products/{product['id']}/versions/next")
    result = ws.as_(who).post(f"data-products/{product['id']}/publish-version", body)
    print(f"  {product['slug']} v{nxt['version']} ({nxt['bump']}{', breaking' if nxt['breaking'] else ''}): "
          + ("published" if result["published"] else "waiting for " + ", ".join(result["waitingFor"])))
    return dict(result["product"])


def versions() -> None:
    """Customer 360 grows: 1.1.0 adds support tickets (a new table, so its owner is asked), 2.0.0 drops names and
    phone numbers (breaking: published beside 1.1.0, which stays main). Regional Revenue 2.0.0 moves to one currency
    and becomes main at once, so its certificate needs a review."""
    c360 = find("customer_360")
    have = versions_of(c360)
    if "1.1.0" not in have:
        save_draft(CLARA, c360, "main", C360_V11)
        c360 = publish_version(CLARA, c360, bump="minor", previous="retire",
                               changeSummary="Adds support tickets and average satisfaction per customer.")
        decide(DAVID, c360, f"{SUPPORT}.tickets", "approve", "Counts and scores only, the messages stay out.", 365)
        c360 = publish_version(CLARA, refresh(c360), bump="minor", previous="retire",
                               changeSummary="Adds support tickets and average satisfaction per customer.")
    if "2.0.0" not in versions_of(c360):
        save_draft(CLARA, c360, "main", C360_V2)
        c360 = publish_version(CLARA, refresh(c360), bump="major", makeMain=False,
                               changeSummary="No names or phone numbers any more; segment is now customer_segment.")
    print("  customer_360 versions:", {v: s["state"] for v, s in versions_of(c360).items()})

    regional = find("regional_revenue")
    if "2.0.0" not in versions_of(regional):
        save_draft(MARKUS, regional, "main", REGIONAL_V2)
        regional = publish_version(MARKUS, regional, bump="major", makeMain=True, previous="keep",
                                   changeSummary="One currency: net_revenue_eur at the 2026 planning rates; currency is gone.")
    print("  regional_revenue versions:", {v: s["state"] for v, s in versions_of(regional).items()})
    print(" ", state(regional))


# ── level 6 · several ports, and the top of the chain ────────────────────────
SESSIONS_SQL = f"""
SELECT w.session_id, w.customer_id, w.email, w.utm_source, w.utm_campaign, w.landing_page, w.device, w.country,
       w.started_at, w.pages_viewed, w.converted_order_id
FROM {WEB}.web_sessions AS w
"""
CAMPAIGNS_SQL = f"""
WITH spend AS (
  SELECT campaign_id, sum(spend_eur) AS spend_eur, sum(clicks) AS clicks FROM {WEB}.ad_spend GROUP BY campaign_id
), conv AS (
  SELECT w.utm_campaign AS campaign_id, count(*) AS sessions, count(w.converted_order_id) AS conversions,
         sum(o.net_amount) AS attributed_revenue
  FROM {WEB}.web_sessions AS w
  LEFT JOIN {SHOP}.orders AS o ON o.order_id = w.converted_order_id
  GROUP BY w.utm_campaign
)
SELECT c.campaign_id, c.campaign_name, c.channel, c.budget_eur, s.spend_eur, s.clicks, v.sessions, v.conversions,
       v.attributed_revenue, round(v.attributed_revenue / nullif(s.spend_eur, 0), 2) AS roas
FROM {WEB}.campaigns AS c
LEFT JOIN spend AS s ON s.campaign_id = c.campaign_id
LEFT JOIN conv AS v ON v.campaign_id = c.campaign_id
"""
REFUNDS_BY_CAMPAIGN_SQL = f"""
SELECT w.utm_campaign AS campaign_id, count(r.refund_id) AS refunds, sum(r.amount) AS refunded
FROM {WEB}.web_sessions AS w
JOIN {PAY}.refunds AS r ON r.order_id = w.converted_order_id
GROUP BY w.utm_campaign
"""
KPI_REVENUE = """
SELECT r.month, r.region, sum(r.orders) AS orders, sum(r.net_revenue_eur) AS net_revenue_eur
FROM products.regional_revenue.main AS r
GROUP BY ALL
"""
KPI_CUSTOMERS = """
SELECT c.country, c.segment, count(*) AS customers, sum(c.orders) AS orders, round(avg(c.net_revenue), 2) AS avg_revenue,
       round(avg(c.avg_satisfaction), 2) AS avg_satisfaction
FROM products.customer_360.main AS c
GROUP BY ALL
"""
KPI_MARKETING = """
SELECT m.channel, sum(m.spend_eur) AS spend_eur, sum(m.attributed_revenue) AS attributed_revenue,
       round(sum(m.attributed_revenue) / nullif(sum(m.spend_eur), 0), 2) AS roas
FROM products.marketing_attribution.campaign_performance AS m
GROUP BY ALL
"""


def multiport() -> None:
    """Marketing Attribution: three ports from object storage, the shop and payments. Its refund port is optional:
    when it cannot run, the product is degraded, not down."""
    marketing = make(MAJA, "marketing_attribution", "Marketing Attribution", ["Marketing"], "/marketing-analytics",
                     "Web sessions, campaign performance and refunds per campaign: spend from the ad platforms, sessions "
                     "from the web shop, revenue from the shop system. E-mails stay hashed, IP addresses are not shared.",
                     sql_port("sessions", "Web sessions", "One row per web shop visit.", SESSIONS_SQL),
                     audience=("/marketing-analytics", "/bi-analysts", "/executive-office"), tags=("marketing", "roas"),
                     sla={"freshnessTarget": "Daily", "supportChannel": "#marketing-data"})
    marketing = add_port(MAJA, marketing, sql_port("campaign_performance", "Campaign performance",
                                                   "One row per campaign: spend, sessions, conversions, ROAS.", CAMPAIGNS_SQL))
    marketing = add_port(MAJA, marketing, sql_port("refunds_by_campaign", "Refunds by campaign",
                                                   "Refunded orders per campaign.", REFUNDS_BY_CAMPAIGN_SQL, required=False))
    marketing = publish_ports(MAJA, refresh(marketing))
    # Orders: the consent reviewer agent (Karin's) may already have answered; else Karin herself.
    decide(KARIN, marketing, f"{SHOP}.orders", "approve", "Order amounts for attribution, no customer columns.", 365)
    decide(MARKUS, marketing, f"{PAY}.refunds", "approve", "Refund totals per campaign are fine.", 180)
    marketing = publish_ports(MAJA, refresh(marketing))
    print(" ", state(marketing))

    kpis = make(MARKUS, "executive_kpis", "Executive KPI Pack", ["Finance", "Customer", "Marketing"],
                "/finance/group-controlling",
                "Revenue, customers and marketing return for the monthly board meeting, in one product with three "
                "ports. Built on Regional Revenue, Customer 360 and Marketing Attribution, which are built on the "
                "dbt mart and the shop's tables: three products deep.",
                sql_port("revenue", "Revenue", "Net revenue in EUR per month and region.", KPI_REVENUE),
                audience=("/executive-office",), tags=("board", "kpi"),
                sla={"freshnessTarget": "Daily", "supportChannel": "#controlling", "reviewCycleDays": 30},
                audience_text="The executive office and the board.",
                context={"instructions": "All money is EUR at planning rates. Customers are counted, never listed.",
                         "constraints": ["Board use only: do not forward rows outside the executive office."]})
    kpis = add_port(MARKUS, kpis, sql_port("customers", "Customers", "Customers, orders and satisfaction per country and segment.",
                                           KPI_CUSTOMERS))
    kpis = add_port(MARKUS, kpis, sql_port("marketing", "Marketing", "Spend and attributed revenue per channel.",
                                           KPI_MARKETING, required=False))
    kpis = publish_ports(MARKUS, refresh(kpis))
    decide(CLARA, kpis, "products.customer_360.main", "approve", "Aggregates only, fine for the board.", 365)
    decide(MAJA, kpis, "products.marketing_attribution.campaign_performance", "approve", "Yes.", 365)
    kpis = publish_ports(MARKUS, refresh(kpis))
    print(" ", state(certify(kpis)))


# ── level 7 · health, blocks and the end of a product's life ─────────────────
INVENTORY_SQL = f"""
SELECT s.sku, p.product_name, p.category, s.warehouse, s.on_hand, s.reserved, s.on_hand - s.reserved AS available,
       s.reorder_point, (s.on_hand - s.reserved) < s.reorder_point AS needs_reorder, s.snapshot_date
FROM {SUPPLY}.stock_levels AS s
JOIN {SHOP}.products AS p ON p.sku = s.sku
"""
REFUNDS_SQL = f"""
SELECT r.refund_id, r.order_id, o.store_id, o.channel, r.amount, r.reason, r.refunded_at
FROM {PAY}.refunds AS r
JOIN {SHOP}.orders AS o ON o.order_id = r.order_id
"""
WEEKLY_LEGACY_SQL = f"""
SELECT date_trunc('week', o.ordered_at) AS week, o.store_id, count(*) AS orders, sum(o.net_amount) AS net_revenue
FROM {SHOP}.orders AS o
WHERE o.status <> 'cancelled'
GROUP BY ALL
"""
BLACK_FRIDAY_SQL = f"""
SELECT CAST(o.ordered_at AS DATE) AS day, o.channel, count(*) AS orders, sum(o.net_amount) AS net_revenue
FROM {SHOP}.orders AS o
WHERE o.ordered_at BETWEEN TIMESTAMP '2026-11-25' AND TIMESTAMP '2026-12-02'
GROUP BY ALL
"""
LOYALTY_SQL = f"""
SELECT c.country, c.segment, c.loyalty_member, count(*) AS customers
FROM {SHOP}.customers AS c
GROUP BY ALL
"""


def health() -> None:
    """Inventory Health is certified, then the stock check fails: Degraded, certificate suspended.
    Refund Monitor is blocked by the payments owner during an incident."""
    inventory = make(TOBIAS, "inventory_health", "Inventory Health", ["Supply chain"], "/supply-chain",
                     "Stock, reservations and reorder needs per article and warehouse, counted every night.",
                     sql_port("main", "Stock", "One row per article and warehouse.", INVENTORY_SQL),
                     audience=("/supply-chain", "/procurement", "/executive-office", "/commerce-analytics"),
                     tags=("stock",), sla={"freshnessTarget": "Nightly count", "supportChannel": "#supply-chain"})
    inventory = publish_ports(TOBIAS, inventory)
    decide(KARIN, inventory, f"{SHOP}.products", "approve", "Article names, fine.", 730)
    inventory = publish_ports(TOBIAS, refresh(inventory))
    certify(inventory)
    # The nightly count has a booking error in Linz: the check fails and the product follows.
    ws.quality(f"{SUPPLY}.stock_levels", [
        {"name": "No negative stock", "dimension": "accuracy", "type": "sql", "metric": "query",
         "arguments": {"query": f"SELECT count(*) FROM {SUPPLY}.stock_levels WHERE on_hand < 0"}, "operator": "mustBe",
         "threshold": 0, "severity": "HIGH", "businessImpact": "Reorder suggestions are wrong for the articles concerned."}])
    time.sleep(8)
    print(" ", state(inventory))

    refunds = make(DAVID, "refund_monitor", "Refund Monitor", ["Customer"], "/customer-care",
                   "Every refund with its order, shop and reason, so customer care sees returns piling up.",
                   sql_port("main", "Refunds", "One row per refund.", REFUNDS_SQL),
                   audience=("/customer-care",), tags=("returns",))
    refunds = publish_ports(DAVID, refunds)
    decide(MARKUS, refunds, f"{PAY}.refunds", "approve", "For customer care, yes.", 365)
    decide(KARIN, refunds, f"{SHOP}.orders", "approve", "Order and shop only, fine.", 365)
    refunds = publish_ports(DAVID, refresh(refunds))
    refunds = refresh(refunds)
    if not any(i["blocked"] for i in refunds["inputPorts"]):
        ws.as_(MARKUS).post(f"data-products/{refunds['id']}/blocks", {
            "scopeType": "asset", "scopeId": table(f"{PAY}.refunds"),
            "reason": "Incident FIN-2291: refunds of 14-16 December were booked twice. Reads stop until the correction is booked."})
    print(" ", state(refunds))


def lifecycle_() -> None:
    """A product replaced by a better one, a product whose season is over, and one that changed teams."""
    legacy = make(FELIX, "weekly_sales_legacy", "Weekly Sales (legacy)", ["Sales"], "/commerce-analytics",
                  "Orders and revenue per week and shop. Replaced by Daily Store Sales, which has channels and units.",
                  sql_port("main", "Weekly", "One row per week and shop.", WEEKLY_LEGACY_SQL), audience=("/sales",))
    legacy = publish_ports(FELIX, legacy)
    if legacy["lifecycleStatus"] != "deprecated":
        lifecycle(FELIX, legacy, lifecycleStatus="deprecated", sunsetAt=iso(70), replacementProductId=find("daily_store_sales")["id"],
                  deprecationNote="Daily Store Sales has the same numbers per day; sum them per week with date_trunc('week', sales_date).")
    print(" ", state(legacy))

    bf = make(MAJA, "black_friday_2026", "Black Friday 2026", ["Marketing"], "/marketing-analytics",
              "Orders and revenue per day and channel in Black Friday week 2026.",
              sql_port("main", "Days", "One row per day and channel.", BLACK_FRIDAY_SQL))
    bf = publish_ports(MAJA, bf)
    decide(KARIN, bf, f"{SHOP}.orders", "approve", "For the campaign review.", 90)
    bf = publish_ports(MAJA, refresh(bf))
    if bf["lifecycleStatus"] != "retired":
        lifecycle(MAJA, bf, lifecycleStatus="retired")
    print(" ", state(bf))

    loyalty = make(MAJA, "loyalty_segments", "Loyalty Segments", ["Customer"], "/marketing-analytics",
                   "Customers per country, segment and loyalty membership. Moved to Revenue Operations, which now runs "
                   "the loyalty programme.",
                   sql_port("main", "Segments", "One row per country, segment and membership.", LOYALTY_SQL),
                   audience=("/marketing-analytics", "/revenue-operations"))
    loyalty = publish_ports(MAJA, loyalty)
    decide(KARIN, loyalty, f"{SHOP}.customers", "approve", "Counts only.", 365)
    loyalty = publish_ports(MAJA, refresh(loyalty))
    if refresh(loyalty)["owningGroup"]["id"] != groups()["/revenue-operations"]:
        ws.admin.call("PATCH", f"data-products/{loyalty['id']}", {"owningGroupId": groups()["/revenue-operations"]})
    print(" ", state(loyalty))



# ── level 8 · ideas before tables, access, open standards ─────────────────────
def canvas(tables: dict[str, tuple[str, list[str], int, int]], joins: list[tuple[str, str, str]],
           result: list[tuple[str, str, str]]) -> dict[str, Any]:
    """A Data Product canvas: tables, joins, and the result columns someone asked for (name, type, description)."""
    spec = ws.canvas(tables, joins)
    spec.pop("pins", None)
    spec["result"] = {"x": 1300, "y": 60, "columns": [
        {"name": n, "declared": True, "type": kind, "description": text} for n, kind, text in result]}
    return spec


def proposals() -> None:
    """Ana (BI, no table access) proposes Churn Risk Signals by drawing it; nobody owns it yet.
    David proposes Returns by Reason; the commerce team claims it and works on a draft."""
    if not find("churn_risk_signals"):
        ws.as_(ANA).post("data-products", {
            "name": "Churn Risk Signals", "slug": "churn_risk_signals", "domainIds": domains(["Customer"]),
            "description": "Which customers are drifting away: long since the last order, unhappy in support, fewer "
                           "visits. For the retention campaign in spring; the account managers asked for it.",
            "tags": ["retention"],
            "initialPort": {"portName": "main", "displayName": "Customers at risk", "spec": canvas({
                "c": (f"{SHOP}.customers", ["customer_id", "segment", "loyalty_member"], 0, 0),
                "o": (f"{SHOP}.orders", ["ordered_at"], 1, 0),
                "t": (f"{SUPPORT}.tickets", ["satisfaction"], 1, 1),
            }, [("c.customer_id", "o.customer_id", "LEFT"), ("c.customer_id", "t.customer_id", "LEFT")], [
                ("customer_id", "text", "The customer."),
                ("days_since_last_order", "integer", "Days since the last order that was not cancelled."),
                ("support_tickets_90d", "integer", "Tickets in the last 90 days."),
                ("avg_satisfaction", "decimal", "Average support rating, 1 to 5."),
                ("churn_risk", "text", "high, medium or low."),
            ])}})
        print("proposal churn_risk_signals")
    returns = find("returns_by_reason")
    if not returns:
        returns = ws.as_(DAVID).post("data-products", {
            "name": "Returns by Reason", "slug": "returns_by_reason", "domainIds": domains(["Customer", "Merchandising"]),
            "description": "Returned orders per category and reason, so buyers see which articles come back and why.",
            "tags": ["returns"]})
        print("proposal returns_by_reason")
    if returns["lifecycleStatus"] == "proposed":
        returns = ws.as_(FELIX).post(f"data-products/{returns['id']}/claim", {"owningGroupId": groups()["/commerce-analytics"]})
        print("  claimed by /commerce-analytics:", returns["lifecycleStatus"])
    if not refresh(returns)["outputPorts"]:
        ws.as_(FELIX).post(f"data-products/{returns['id']}/output-ports", {
            "portName": "main", "displayName": "Returns", "description": "Returned orders per category and reason.",
            "sqlDefinition": f"SELECT p.category, r.reason, count(*) AS returns, sum(r.amount) AS refunded "
                             f"FROM {PAY}.refunds AS r JOIN {SHOP}.order_lines AS l ON l.order_id = r.order_id "
                             f"JOIN {SHOP}.products AS p ON p.sku = l.sku GROUP BY ALL"})
    print(" ", state(returns))


def access() -> None:
    """Groups ask for access to products; the owning team decides."""
    c360 = find("customer_360")

    def ask(who: str, product: dict[str, Any], group: str, reason: str, days: int) -> str | None:
        product = refresh(product)
        old = next((r for r in product.get("accessRequests", []) if r["group"]["id"] == groups()[group]), None)
        if old:
            return None if old.get("status") != "pending" else str(old["id"])
        made = ws.as_(who).post(f"data-products/{product['id']}/access-requests",
                                {"groupId": groups()[group], "reason": reason, "durationDays": days})
        print(f"  {who} asks access for {group} to {product['slug']}")
        return str(made["id"])

    def answer(who: str, product: dict[str, Any], request: str | None, decision: str, note: str, days: int | None = None) -> None:
        if not request:
            return
        body: dict[str, Any] = {"decision": decision, "note": note}
        if days:
            body["durationDays"] = days
        try:
            ws.as_(who).post(f"data-products/{product['id']}/access-requests/{request}/decide", body)
        except ApiError as error:
            print(f"  {who} may not decide ({error.status}); the workspace admin does")
            ws.admin.post(f"data-products/{product['id']}/access-requests/{request}/decide", body)
        print(f"  {decision}: {product['slug']}")

    answer(CLARA, c360, ask(DAVID, c360, "/customer-care", "Agents need the customer's orders and satisfaction on calls.", 180),
           "approve", "For the service desk, half a year.", 180)
    answer(CLARA, c360, ask(ERIK, c360, "/partner-nordicfreight", "We want to call your customers about late parcels.", 30),
           "deny", "Partners never get customer-level data. Delivery delays are in the partner shipment product.")
    ask(ANA, find("customer_ltv"), "/bi-analysts", "Value bands for the quarterly customer report.", 90)  # left open


def odps() -> None:
    """The supply team imports its product from the ODPS file in Git (a dry run first); Customer 360 is exported
    as product and contracts, and both files are checked against the official Bitol schemas."""
    yaml = (KIT / "setup" / "odps" / "supplier_on_time_delivery.odps.yaml").read_text()
    owner = groups()["/supply-chain"]
    if not find("supplier_on_time_delivery"):
        dry = ws.as_(TOBIAS).post("data-products/import-odps", {"yaml": yaml, "owningGroupId": owner, "dryRun": True})
        print("  dry run:", json.dumps(dry)[:400])
        made = ws.as_(TOBIAS).post("data-products/import-odps", {"yaml": yaml, "owningGroupId": owner, "dryRun": False})
        print("  imported:", json.dumps(made)[:300])
    product = find("supplier_on_time_delivery")
    if product:
        product = publish_ports(TOBIAS, product)
        print(" ", state(product))
    out = KIT / "out"
    out.mkdir(exist_ok=True)
    for slug in ("customer_360", "daily_revenue_mart"):
        found = find(slug)
        raw = ws.admin.raw("GET", f"data-products/{found['id']}/bundle")
        raw.raise_for_status()
        (out / f"{slug}.zip").write_bytes(raw.content)
        print(f"  bundle {slug}.zip: {len(raw.content)} bytes")
    validate_bundles([out / "customer_360.zip", out / "daily_revenue_mart.zip"])


def validate_bundles(bundles: list[Path]) -> None:
    """Each file of the exported bundles against the official Bitol JSON Schemas (the copies the API ships, unchanged),
    with another validator than the API's: Python's jsonschema."""
    schemas = KIT.parent.parent / "apps" / "api" / "src" / "standards"
    script = """
import io, json, sys, zipfile, yaml, jsonschema
odps, odcs = (json.load(open(sys.argv[1] + name)) for name in ("/odps-v1.1.0.schema.json", "/odcs-v3.2.0.schema.json"))
bad = 0
for bundle in sys.argv[2:]:
    with zipfile.ZipFile(bundle) as archive:
        for name in archive.namelist():
            schema = odps if name.endswith(".odps.yaml") else odcs
            errors = list(jsonschema.Draft201909Validator(schema).iter_errors(yaml.safe_load(archive.read(name))))
            bad += len(errors)
            print(f"  {bundle.rsplit('/', 1)[-1]}:{name}: " + ("valid" if not errors else "; ".join(e.message for e in errors[:3])))
sys.exit(1 if bad else 0)
"""
    subprocess.run(["uv", "run", "-q", "--with", "jsonschema", "--with", "pyyaml", "python", "-c", script, str(schemas),
                    *map(str, bundles)], check=True)


def ai_key() -> tuple[str, str, str]:
    """SHOWCASE_AI_KEY / _MODEL / _URL; locally the repository's .env (DEEPINFRA_KEY, MODEL) will do."""
    env = dict(os.environ)
    dotenv = KIT.parent.parent / ".env"
    if not env.get("SHOWCASE_AI_KEY") and dotenv.exists():
        for line in dotenv.read_text().splitlines():
            name, _, value = line.partition("=")
            env.setdefault(name.strip(), value.strip().strip('"'))
        env["SHOWCASE_AI_KEY"] = env.get("DEEPINFRA_KEY", "")
        env.setdefault("SHOWCASE_AI_MODEL", env.get("MODEL", ""))
    return (env.get("SHOWCASE_AI_KEY") or sys.exit("SHOWCASE_AI_KEY is empty"), env.get("SHOWCASE_AI_MODEL", ""),
            env.get("SHOWCASE_AI_URL", "https://api.deepinfra.com/v1/openai"))


def ai() -> None:
    """One model (open weights, on DeepInfra) for the canvas chat and for the agents."""
    key, model, url = ai_key()
    have = ws._items(ws.admin.get("ai-provider-configs"))
    config = next((c for c in have if c["name"] == "DeepInfra"), None)
    if not config:
        config = ws.admin.post("ai-provider-configs", {"name": "DeepInfra", "provider": "OPENAI_COMPATIBLE", "apiKey": key,
                                                         "model": model, "baseUrl": url})
    print("  model test:", json.dumps(ws.admin.post(f"ai-provider-configs/{config['id']}/test"))[:200])
    ws.admin.call("PUT", "instance-settings", {"aiProviderConfigId": config["id"], "agentAiProviderConfigId": config["id"]})


def agents() -> None:
    """Karin's consent reviewer answers routine requests for her tables; Felix's triage agent looks at proposals."""
    ws.grants([("/commercial-data-owners", "agent-author"), ("/commerce-analytics", "agent-author")])
    templates = {t["id"]: t for t in ws.admin.get("agents/templates")["templates"]}
    have = {a["name"] for a in ws._items(ws.admin.get("agents"))}
    for owner, template in ((KARIN, "data-product-consent-reviewer"), (FELIX, "data-product-proposal-triage")):
        t = templates[template]
        if t["name"] in have:
            continue
        ws.as_(owner).post("agents", {
            "name": t["name"], "description": t["description"], "category": t["category"], "templateId": template,
            "instructions": t["instructions"], "eventTypes": t["eventTypes"], "scopeType": t["defaultScopeType"],
            "toolGroups": t["defaultToolGroups"], "maxRunsPerHour": 20})
        print("  agent:", owner, t["name"])


def mcp() -> None:
    """Yusuf's assistant uses the Data Product tools with Yusuf's own rights (the ones his roles allow)."""
    bot = Assistant(YUSUF, "Showcase: data products assistant", ws.slug)
    try:
        tools = [t for t in bot.tools() if "data_product" in t]
        print(f"  {len(tools)} data product tools:", ", ".join(sorted(tools)))
        listed = bot.do("list_data_products")
        print("  list_data_products:", listed["count"], "products:",
              ", ".join(f"{p['slug']} ({p['healthStatus']})" for p in listed["dataProducts"]))
        got = bot.do("get_data_product", id="weekly_sales_legacy")
        print("  get_data_product weekly_sales_legacy: sunset", json.dumps(got.get("sunset"))[:200])
        odps = bot.do("export_data_product_odps", dataProductId=find("daily_store_sales")["id"])
        print("  export_data_product_odps:", str(odps)[:120].replace("\n", " "))
        answer = bot.do("query_data", sql="SELECT channel, sum(orders) AS orders FROM products.daily_store_sales.main GROUP BY 1")
        print("  query_data:", json.dumps(answer)[:300])
        failed, made = bot.try_("create_data_product", name="Basket Affinity",
                                description="Which articles are bought together, for bundles in the web shop. "
                                            "Proposed by the AI assistant after a question from merchandising.",
                                domains=["Merchandising"])
        print("  create_data_product (proposal):", "refused" if failed else "ok", json.dumps(made)[:300])
    finally:
        bot.forget()


def drift() -> None:
    """The next dbt release renames units_sold; after the nightly scan the External product stops serving
    (fail closed) and says why."""
    subprocess.run([str(KIT / "dbt.sh"), "run", "--select", "weekly_category_sales", "--vars", "{drift: true}"], check=True)
    commerce = next(s for s in ws.platform.get("sources") if s["name"] == "Commerce")
    ws.scan("Commerce", commerce["id"])
    time.sleep(10)
    print(" ", state(find("weekly_category_sales")))


def meaning() -> None:
    ws.glossary("Data product terms", {
        "Data Product": "A table people may rely on: an owner, a description, versions and a contract, read at "
                        "products.<slug>.<port>.",
        "Output port": "One table a Data Product serves. A product can have several.",
        "Owner approval": "The owner of a table agrees that a team builds a product on it, for a time.",
        "Strict floor": "A product never shows a column more openly than the tables it reads.",
        "Built elsewhere": "A Data Product whose table is built by a pipeline outside Classifyre, such as dbt.",
        "Breaking version": "A version that removes or retypes a column. It is published beside the old one.",
        "Net revenue": "Order value after discounts, before returns, in the order's currency.",
        "ROAS": "Return on ad spend: attributed revenue divided by spend.",
    })



# ── consumption: SQL connections for BI tools ────────────────────────────────
CONNECTIONS = {
    # who: (connection name, products it may read)
    ANA: ("Metabase (BI team)", ("product_catalog", "daily_store_sales", "customer_360", "marketing_attribution",
                                 "daily_revenue_mart", "regional_revenue")),
    VERA: ("Excel (board pack)", ("executive_kpis",)),
}


def connections() -> None:
    """Personal SQL connections scoped to Data Products: a BI tool reaches products.<slug>.* and nothing else.
    The passwords go to out/ (ignored by git) for the clients in development/showcase/clients."""
    out = KIT / "out"
    out.mkdir(exist_ok=True)
    saved: dict[str, Any] = {}
    # A product is read over SQL only when its tables' owners opened them to SQL connections too: a
    # product does not take a table out by a door its owner keeps shut. The owners open their sources.
    sources_ = {s["name"]: s["id"] for s in ws.admin.get("sources")}
    for name, owner in (("Commerce", KARIN), ("Support desk", DAVID), ("Payments", MARKUS), ("Marketing events", MAJA)):
        try:
            ws.as_(owner).call("PUT", f"sources/{sources_[name]}/data-connections/exposure", {"open": True})
        except ApiError as error:
            print(f"  {owner} may not open {name} ({error.status}): the admin does")
            ws.admin.call("PUT", f"sources/{sources_[name]}/data-connections/exposure", {"open": True})
    # Products are closed to SQL connections until someone who manages them opens them.
    for slug in sorted({s for _, slugs in CONNECTIONS.values() for s in slugs}):
        product = find(slug)
        if not product["sqlGatewayOpen"]:
            ws.admin.call("PATCH", f"data-products/{product['id']}", {"sqlGatewayOpen": True})
    for who, (name, slugs) in CONNECTIONS.items():
        api = ws.as_(who)
        for old in api.get("data-connections")["items"]:
            if old["name"] == name and old.get("status", "active") == "active":
                api.post(f"data-connections/{old['id']}/revoke")
        made = api.post("data-connections", {"name": name, "expiresInDays": 90,
                                             "scope": [f"data_product:{find(s)['id']}" for s in slugs]})
        saved[who] = {"name": name, "username": made["connection"]["username"], "password": made["password"],
                      "products": list(slugs)}
        print(f"  {who}: {name} → {', '.join(slugs)}")
    endpoint = ws.as_(ANA).get("data-connections/endpoint")
    saved["_endpoint"] = {k: endpoint[k] for k in ("host", "port", "database", "sslMode")}
    (out / "dataproducts-connections.json").write_text(json.dumps(saved, indent=1))
    (out / "classifyre-sql-ca.crt").write_text(endpoint["caCertificate"])


# ── the battle test: every scenario, as the people it is about ────────────────
def reads(who: str, sql: str) -> tuple[bool, Any]:
    """(read, rows or why not)"""
    try:
        return True, ws.as_(who).query(sql)
    except ApiError as error:
        return False, error.text[:300]


def check() -> None:
    results: list[tuple[bool, str, str]] = []

    def expect(ok: bool, what: str, detail: Any = "") -> None:
        results.append((bool(ok), what, str(detail)[:220]))
        print(("  ok    " if ok else "  FAIL  ") + what + ("" if ok else f" — {str(detail)[:220]}"))

    products = {p["slug"]: p for p in ws.admin.get("data-products?lifecycle=")} if False else {}
    for lifecycle_ in ("proposed", "draft", "active", "deprecated", "retired"):
        for p in ws.admin.get(f"data-products?lifecycle={lifecycle_}"):
            products[p["slug"]] = p
    get = lambda slug: products[slug]  # noqa: E731

    # level 1 · basics
    expect(get("product_catalog")["certification"]["state"] == "active", "Product Catalog is certified")
    ok, rows = reads(ANA, "SELECT * FROM products.product_catalog.main")
    expect(ok and len(rows) == 28 and "cost_price" not in rows[0], "BI reads the catalog, without cost prices", rows)
    ok, rows = reads(ANA, "SELECT manager_email FROM products.store_directory.main LIMIT 3")
    expect(ok and all("@" not in str(r["manager_email"]) for r in rows), "manager e-mail is hashed (strict floor)", rows)
    ok, rows = reads(OLIVER, "SELECT DISTINCT country FROM products.daily_store_sales.main")
    expect(ok and {r["country"] for r in rows} == {"UK"}, "Sales UK sees only UK rows of Daily Store Sales", rows)
    ok, rows = reads(VERA, "SELECT DISTINCT country FROM products.daily_store_sales.main")
    expect(ok and len(rows) == 4, "the executive office sees every country", rows)
    ok, why = reads(VERA, f"SELECT count(*) AS n FROM {SHOP}.orders")
    expect(not ok, "a data consumer cannot read the raw orders table", why)

    # level 2 · consent
    c360 = ws.admin.get("data-products/customer_360")
    consents = {i["sqlName"]: i["consent"] for port in c360["outputPorts"] for i in port["inputs"]}
    expect(all(c["status"] == "approved" for c in consents.values()), "Customer 360: every owner approved", consents.keys())
    expect(all(c.get("expiresAt") for c in consents.values()), "every approval has an end date")
    ok, rows = reads(ANA, "SELECT full_name, email, phone FROM products.customer_360.main LIMIT 5")
    expect(ok and all("@" not in str(r["email"]) and r["full_name"] != "" for r in rows), "names redacted, e-mails hashed", rows)
    ok, why = reads(ERIK, "SELECT count(*) FROM products.customer_360.main")
    expect(not ok, "the partner's access request was denied: no read", why)
    ok, why = reads(MAJA, "SELECT count(*) FROM products.customer_contact_list.main")
    expect(not ok, "rejected Contact List is not readable", why)
    contact = ws.admin.get("data-products/customer_contact_list")
    rejected = [i for port in contact["outputPorts"] for i in [*port["inputs"], *((port.get("draft") or {}).get("inputs") or [])]
                if i["consent"]["status"] == "rejected"]
    expect(rejected and "newsletter" in (rejected[0]["consent"].get("note") or ""), "the rejection carries its reason")

    # restricted columns never enter a product
    try:
        ws.as_(CLARA).post("data-products/preview-port", {"sqlDefinition": f"SELECT customer_id, birth_date FROM {SHOP}.customers"})
        expect(False, "a port selecting a restricted column is refused")
    except ApiError as error:
        expect(error.status in (400, 403, 422), "a port selecting a restricted column is refused", error.text)
    try:
        ws.as_(CLARA).post("data-products/preview-port", {"sqlDefinition": f"SELECT customer_id FROM {SHOP}.customers WHERE birth_date > DATE '1990-01-01'"})
        expect(False, "filtering on a restricted column is refused too")
    except ApiError as error:
        expect(error.status in (400, 403, 422), "filtering on a restricted column is refused too", error.text)
    target = ws.as_(MIRIAM).get(f"data-products/external-target/{table(f'{SHOP}.customers')}")
    blocked = {c["column"]["name"] for c in target["columns"] if c["restricted"]}
    expect(blocked == {"birth_date"}, "the steward sees the restricted column struck through", blocked)
    target = ws.as_(JAKOB).get(f"data-products/external-target/{table(f'{SHOP}.customers')}")
    names = {c["column"]["name"] for c in target["columns"]}
    expect("birth_date" not in names, "anyone else is not even offered it", names)

    # level 3 · dbt
    def coverage(slug: str) -> str:
        port = ws.admin.get(f"data-products/{slug}")["outputPorts"][0]
        return str((port.get("external") or {}).get("lineageCoverage"))
    expect(coverage("daily_revenue_mart") in ("column", "table"), "dbt materialized view: lineage known", coverage("daily_revenue_mart"))
    expect(coverage("store_scorecard") == "none", "dbt table: lineage unknown")
    expect(get("store_scorecard")["badge"] == "promoted", "unknown lineage: promoted, never certified")
    ok, rows = reads(CLARA, "SELECT email FROM products.customer_ltv.main LIMIT 3")
    expect(ok and all("@" not in str(r["email"]) for r in rows), "dbt mart e-mail hashed through two models of lineage", rows)
    ok, rows = reads(RUTH, "SELECT sum(net_revenue) AS revenue FROM products.daily_revenue_mart.main")
    expect(ok, "the external auditor reads Daily Revenue until the grant ends", rows)
    ok, why = reads(RUTH, "SELECT count(*) FROM products.regional_revenue.main")
    expect(not ok, "the auditor cannot read what is not granted", why)
    expect(get("weekly_category_sales")["healthStatus"] == "unavailable", "dbt rename: weekly product unavailable")
    ok, why = reads(ANA, "SELECT count(*) FROM products.weekly_category_sales.main")
    expect(not ok, "an unavailable port fails closed", why)

    # level 4/5 · chains and versions
    ok, rows = reads(VERA, "SELECT * FROM products.regional_revenue.main LIMIT 3")
    expect(ok and rows and "net_revenue_eur" in rows[0], "Regional Revenue main is v2 (EUR)", rows)
    ok, rows = reads(VERA, "SELECT * FROM products.regional_revenue.main_v1_0_0 LIMIT 3")
    expect(ok and rows and "currency" in rows[0], "v1.0.0 stays readable at its pinned address", rows if ok else rows)
    expect(get("regional_revenue")["certification"]["state"] == "recertify", "breaking main version: certificate needs review")
    ok, rows = reads(ANA, "SELECT * FROM products.customer_360.main LIMIT 1")
    expect(ok and "segment" in rows[0] and "support_tickets" in rows[0], "Customer 360 main is v1.1.0", rows)
    ok, rows = reads(ANA, "SELECT * FROM products.customer_360.main_v2_0_0 LIMIT 1")
    expect(ok and "customer_segment" in rows[0] and "phone" not in rows[0], "v2.0.0 is available beside main", rows)
    ok, why = reads(ANA, "SELECT * FROM products.customer_360.main_v1_0_0 LIMIT 1")
    expect(not ok, "retired v1.0.0 is closed", why)
    ok, rows = reads(VERA, "SELECT * FROM products.executive_kpis.revenue")
    expect(ok and rows, "the board reads the KPI pack, three products deep", len(rows) if ok else rows)
    ok, rows = reads(VERA, "SELECT * FROM products.executive_kpis.customers")
    expect(ok and rows and "customer_id" not in rows[0], "customers are counted, never listed", rows[:1] if ok else rows)
    usage = ws.admin.get(f"data-products/{c360['id']}/consumers")
    expect("executive_kpis" in json.dumps(usage), "Who uses this: Customer 360 feeds the KPI pack", usage)

    # level 6/7 · health and lifecycle
    inv = get("inventory_health")
    expect(inv["healthStatus"] == "degraded" and inv["certification"]["state"] == "suspended",
           "failing stock check: degraded, certificate suspended", (inv["healthStatus"], inv["certification"]))
    expect(get("refund_monitor")["healthStatus"] == "blocked", "the payments owner blocked Refund Monitor")
    ok, why = reads(DAVID, "SELECT count(*) FROM products.refund_monitor.main")
    expect(not ok, "a blocked product fails closed", why)
    legacy = get("weekly_sales_legacy")
    expect(legacy["lifecycleStatus"] == "deprecated" and legacy["sunset"]["replacement"]["slug"] == "daily_store_sales",
           "Weekly Sales (legacy) is deprecated, pointing to Daily Store Sales")
    ok, _ = reads(OLIVER, "SELECT count(*) FROM products.weekly_sales_legacy.main")
    expect(ok, "a deprecated product stays readable until its end date")
    expect(get("black_friday_2026")["lifecycleStatus"] == "retired", "Black Friday 2026 is retired")
    ok, why = reads(MAJA, "SELECT count(*) FROM products.black_friday_2026.main")
    expect(not ok, "a retired product is closed", why)
    expect(get("loyalty_segments")["owningGroup"]["name"] == "/revenue-operations", "Loyalty Segments moved team")

    # level 8 · proposals, access, standards
    expect(get("churn_risk_signals")["lifecycleStatus"] == "proposed", "Churn Risk Signals waits for a team")
    expect(get("basket_affinity")["lifecycleStatus"] == "proposed", "the AI assistant's proposal waits for a team")
    expect(get("returns_by_reason")["lifecycleStatus"] == "draft", "Returns by Reason was claimed: draft")
    ok, rows = reads(DAVID, "SELECT count(*) AS n FROM products.customer_360.main")
    expect(ok, "customer care reads Customer 360 after its access request", rows)
    expect(get("supplier_on_time_delivery")["lifecycleStatus"] == "active", "the ODPS file from Git became a live product")
    for slug in ("customer_360", "regional_revenue"):
        manifest = ws.admin.get(f"data-products/{find(slug)['id']}/odps")["manifest"]
        version = manifest["outputPorts"][0]["version"]
        expect(version == manifest["version"], f"{slug} ODPS: port version is the release ({version})", manifest["version"])

    failed = [r for r in results if not r[0]]
    print(f"\n{len(results) - len(failed)} of {len(results)} checks passed")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "govern", "ai", "agents", "basics", "consent", "external", "chain", "versions", "multiport", "health", "lifecycle_", "proposals", "access", "odps", "mcp", "drift", "meaning", "connections", "check"])
