"""13 · Data Product Examples: one way of building a Data Product at a time.

Five numbered tracks, simple to hard, over the same retailer's data:

    SQL             a live query, from one SELECT to eight systems in one join
    Built outside   a view, dbt models, Iceberg, Delta, Parquet, DuckLake, Azure
    Workflow        Python in Classifyre, from copying a table to machine learning
    Spark           the same, computed on a Spark server
    Metrics         numbers defined once, from a count to a star of six tables

Every product says in its name how it is built and in its description why. The
products are in examples_products.py, the notebooks in workflows/, the data in
../seed/examples.py; ../EXAMPLES.md is the guide.

    development/showcase/run.sh examples.py [step…]

Steps can be repeated: what is there and unchanged is left alone.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path
from secrets import token_urlsafe

import dataproducts as dp
import examples_products as x
from sc import (ADMIN, EUROPE, HASH, INTERNAL, LAST_FOUR, PERSONAL, PUBLIC, REDACT, RESTRICT, SCRUB, SIDE, Workspace, connector, files,
                groups, iceberg, keep_files, pii, postgres, s3, secrets, source, steps, user_ref)

HERE = Path(__file__).resolve().parent

LIST = os.environ.get("WEB_URL", "http://localhost:3000") + "/data-product-examples/data-products"
ws = dp.ws = Workspace(  # the helpers of dataproducts.py now work on this workspace
    "data-product-examples", "Data Product Examples",
    "Data products from a simple SQL SELECT to joins, dbt, Iceberg, Python, machine learning and Spark, each one explained.",
    ["Data Products"],
    [("Start here: SQL, from a simple SELECT up", f"{LIST}?built=live_sql&sort=name"),
     ("Built outside: views, dbt, Iceberg, Delta, files", f"{LIST}?built=external&sort=name"),
     ("Workflows: Python, statistics, Spark", f"{LIST}?built=workflow&sort=name"),
     ("How Data Products work", "https://docs.classifyre.com/data-products/")])

SAMPLE = {"sampling": {"strategy": "RANDOM", "rows_per_page": 100}}
WEATHER = [
    ("intro", "# Weather in the shops' cities\n\nA JSON API without a connector of its own. These few lines of Python make "
              "it a source like any other, with a table for SQL."),
    ("imports", "import requests\n\nfrom classifyre import Asset, Table, ctx\n\n\ndef days(timeout=20):\n"
                "    answer = requests.get(ctx.var(\"api_url\"), timeout=timeout)\n    answer.raise_for_status()\n"
                "    return answer.json()"),
    ("test-connection", "def test_connection() -> dict:\n    return {\"status\": \"SUCCESS\", \"message\": f\"{len(days())} days.\"}"),
    ("extract", "def extract():\n    rows = days()\n    yield Asset(id=\"weather\", name=\"Weather\", kind=\"document\",\n"
                "                content=\"\\n\".join(f\"{r['city']} {r['day']}: {r['celsius']} °C, {r['rain_mm']} mm\" for r in rows[:200]))"),
    ("sql-tables", "def tables():\n    return [Table(\"daily\", {\"city\": \"VARCHAR\", \"day\": \"DATE\", \"celsius\": \"DOUBLE\", \"rain_mm\": \"DOUBLE\"},\n"
                   "                  description=\"Temperature and rain per city and day.\")]\n\n\n"
                   "def scan(table, request):\n    request.count_request()\n    yield from days(request.seconds_left())"),
]


def create() -> None:
    ws.create()


def publish() -> None:
    ws.publish()


def _bodies() -> list[dict]:
    key = secrets()
    return [
        postgres("Shop", "dp_commerce", scope={"include_schemas": ["shop"]}, **SAMPLE),
        postgres("Finance", "dp_finance", **SAMPLE),
        postgres("Support", "dp_support", **SAMPLE),
        iceberg("Payments", "dp_payments", **SAMPLE),
        iceberg("Supply", "dp_supply", **SAMPLE),
        iceberg("Planning", "dp_planning", **SAMPLE),
        s3("Lake", "dp-lake", **SAMPLE),
        s3("Marketing", "dp-marketing", **SAMPLE),
        source("Loyalty", "DUCKLAKE",
               {"catalog": f"postgres:dbname=dp_loyalty host=postgres.{SIDE}.svc user=classifyre_reader"},
               {"catalog_password": key["postgresReader"], "s3_access_key_id": key["b2ReadKeyId"],
                "s3_secret_access_key": key["b2ReadKey"]},
               {"connection": {"data_path": f"s3://{key['b2Bucket']}/{key.get('b2CatalogPrefix', '')}dp-loyalty-files/",
                               "s3_endpoint_url": key["b2Endpoint"], "s3_region": key["b2Region"]}}, **SAMPLE),
        source("Facilities", "AZURE_BLOB_STORAGE",
               {"account_url": f"http://azure.{SIDE}.svc:10000/showcase", "container": "dp-facilities"},
               {"azure_account_key": key["azureAccountKey"]}, {"scope": {"include_content_preview": True}}, **SAMPLE),
        connector("Weather", WEATHER, {"api_url": f"http://api.{SIDE}.svc:8080/weather.json"}, detectors=pii(), **SAMPLE),
    ]


def sources() -> None:
    ws.sources(_bodies(), only=os.environ.get("ONLY"))


def _analytics() -> dict:
    """A PostgreSQL database that holds nothing but results of workflows, with a login that may write there and nowhere
    else. Each time it gets a new password, which only the server and the source know."""
    password = token_urlsafe(24)
    sql = f"""
SELECT 'CREATE ROLE classifyre_results LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'classifyre_results') \\gexec
ALTER ROLE classifyre_results PASSWORD '{password}';
SELECT 'CREATE DATABASE dp_analytics OWNER classifyre_results' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'dp_analytics') \\gexec
"""
    subprocess.run(["kubectl", "-n", SIDE, "exec", "-i", "deploy/postgres", "--", "psql", "-q", "-U", "postgres", "-v", "ON_ERROR_STOP=1"],
                   input=sql, text=True, check=True, stdout=subprocess.DEVNULL)
    body = postgres("Analytics", "dp_analytics")
    body["config"]["masked"] = {"username": "classifyre_results", "password": password}
    return body


def places() -> None:
    """Where workflows keep their results, and the Spark they may run on. Neither is scanned."""
    ws.sources([files("Results"), _analytics()], scan=False)
    have = {s["name"]: s["id"] for s in ws.platform.get("sources")}
    print("results are kept in", keep_files(ws.platform, have["Results"]), "and", keep_files(ws.platform, have["Analytics"], "dp_analytics"))
    spark = spark_source()
    if spark:
        ws.sources([spark], scan=False)
        have = {s["name"]: s["id"] for s in ws.platform.get("sources")}
        test = ws.platform.post(f"sources/{have['Spark']}/test")
        print("Spark:", test.get("status"), test.get("message", ""))
    else:
        print("no Spark here: the Spark track is left out", file=sys.stderr)


def spark_source() -> dict | None:
    """The small Spark Connect server of development/spark-connect. SPARK_NAMESPACE says where it runs."""
    import base64
    import json
    import re
    import subprocess
    space = os.environ.get("SPARK_NAMESPACE", "classifyre-dev")
    def ask(what: str) -> dict | None:
        out = subprocess.run(["kubectl", "-n", space, "get", what, "spark-connect", "-o", "json"], capture_output=True, text=True)
        return json.loads(out.stdout) if out.returncode == 0 else None
    secret, deployment = ask("secret"), ask("deploy")
    if not secret or not deployment:
        return None
    image = next(c["image"] for c in deployment["spec"]["template"]["spec"]["containers"] if c["name"] == "spark")
    read = {k: base64.b64decode(v).decode() for k, v in secret["data"].items()}
    body = source("Spark", "SPARK_CONNECT",
                  {"address": f"spark-connect.{space}.svc:443", "spark_version": re.search(r":(\d+\.\d+\.\d+)", image)[1]},
                  {"token": read["token"]}, {"connection": {"ca_certificate": read["ca.crt"]}})
    for unused in ("detectors", "sampling"):
        body["config"].pop(unused)
    return body


# ── who may do what ─────────────────────────────────────────────────────────
KARIN, DAVID, SOFIA = "karin.schubert", "david.okafor", "sofia.marino"
BUILDERS = ("/it-operations", "/commerce-analytics", "/marketing-analytics", "/supply-chain", "/revenue-operations", "/finance/group-controlling")
CONSUMERS = ("/bi-analysts", "/executive-office", "/ai-enablement", "/finance", "/external-audit", "/sales", "/store-managers",
             "/external-consulting")
#: source → (owner, the team that runs it, how it is described)
OWNERS = {"shop": (KARIN, "/commerce-analytics"), "finance": (x.MARKUS, "/finance/group-controlling"), "support": (DAVID, None),
          "payments": (x.MARKUS, "/finance/group-controlling"), "supply": (SOFIA, "/supply-chain"), "planning": (SOFIA, "/supply-chain"),
          "lake": (x.MAJA, "/marketing-analytics"), "marketing": (x.MAJA, "/marketing-analytics"),
          "loyalty": (x.CLARA, "/revenue-operations"), "facilities": (x.PETR, None), "weather": (x.PETR, None)}


def govern() -> None:
    """Teams that build see the catalog and publish; consumers only see products. The data platform team runs every
    source, so its products need nobody's yes; the others ask the owner of a table that is not theirs."""
    ws.grants([(g, role) for g in BUILDERS for role in ("viewer", "data-product-publisher")] + [(g, "data-consumer") for g in CONSUMERS]
              # Running a workflow takes data out of the workspace, which only its admins may.
              + [("/data-science", "workspace-admin"), ("/data-science", "code-author"), ("/data-platform", "code-author"),
                 ("/commercial-data-owners", "viewer"), ("/procurement", "viewer"), ("/customer-care", "viewer")])
    roles = []
    for name, (owner, team) in OWNERS.items():
        roles += [(name, "OWNER", owner), (name, "STEWARD", "/privacy-office"), (name, "CUSTODIAN", "/data-platform")]
        roles += [(name, "CUSTODIAN", team)] if team else []
    ws.roles(roles)
    ws.grants([("/commerce-analytics", "data-reader", "source", "shop"), ("/finance/group-controlling", "data-reader", "source", "finance"),
               ("/marketing-analytics", "data-reader", "source", "marketing"), ("/marketing-analytics", "data-reader", "source", "lake"),
               ("/supply-chain", "data-reader", "source", "supply"), ("/supply-chain", "data-reader", "source", "planning")])
    ws.describe({name: {"description": text, **more} for name, (text, more) in TABLES.items()})
    # Names of articles, shops and companies look like names of people to a detector. A steward says they are not.
    ws.columns({table: dict.fromkeys(names, PUBLIC) for table, names in NOT_PEOPLE.items()})
    ws.columns({
        f"{x.SHOP}.customers": {"full_name": REDACT, "email": HASH, "phone": LAST_FOUR, "birth_date": RESTRICT, "postcode": INTERNAL,
                                "country": PUBLIC, "segment": PUBLIC},
        f"{x.SHOP}.stores": {"manager_name": PERSONAL, "manager_email": HASH, "manager_phone": LAST_FOUR},
        f"{x.LEDGER}.suppliers": {"iban": LAST_FOUR, "contact_email": HASH},
        f"{x.LEDGER}.journal_entries": {"posted_by": HASH},
        f"{x.CSV}.supplier_register": {"iban": LAST_FOUR},
        f"{x.SUPPORT}.tickets": {"message": SCRUB},
        f"{x.PAY}.payments": {"card_number": RESTRICT, "iban": LAST_FOUR},
        f"{x.WEB}.web_sessions": {"email": HASH, "ip_address": {"classification": "personal", "access": "hide"}},
    })
    ws.certify(f"{x.SHOP}.orders", f"{x.SHOP}.products", f"{x.SHOP}.stores", f"{x.LEDGER}.invoices", f"{x.LEDGER}.accounts",
               f"{x.LEDGER}.cost_centers", f"{x.PAY}.payments")


NOT_PEOPLE = {
    f"{x.SHOP}.products": ["product_name"], f"{x.SHOP}.stores": ["store_name"], f"{x.LEDGER}.cost_centers": ["cost_center_name"],
    f"{x.LEDGER}.suppliers": ["supplier_name"], f"{x.CSV}.supplier_register": ["supplier_name"],
    "finance.reporting.open_payables": ["supplier_name"], f"{x.MARTS}.supplier_spend": ["supplier_name"],
    f"{x.MARTS}.cost_center_actuals": ["cost_center_name"],
}
# The same names in the results of workflows, where the detectors look again; average_order is an amount.
HARMLESS = {"product_name", "store_name", "cost_center_name", "supplier_name", "supplier_name_as_typed", "country", "average_order"}
CONTRACT, DUTY = {"legalBasis": "CONTRACT"}, {"legalBasis": "LEGAL_OBLIGATION"}
TABLES: dict[str, tuple[str, dict[str, str]]] = {
    f"{x.SHOP}.customers": ("One row per customer of the shops and the web shop.", {**CONTRACT, "retention": "Three years after the last order"}),
    f"{x.SHOP}.orders": ("Orders from shops, web and app. net_amount is after discounts, in the order's currency.", CONTRACT),
    f"{x.SHOP}.order_lines": ("What each order contained: one row per article.", {}),
    f"{x.SHOP}.products": ("The assortment: list and cost price per article.", {}),
    f"{x.SHOP}.stores": ("The nine shops and the web shop (WEB).", {}),
    f"{x.LEDGER}.accounts": ("The chart of accounts as a tree: parent_id points to the heading above.", {}),
    f"{x.LEDGER}.cost_centers": ("Nine shops, the web shop and four departments of the head office.", {}),
    f"{x.LEDGER}.suppliers": ("Companies that send us invoices, with bank account and payment terms.", CONTRACT),
    f"{x.LEDGER}.invoices": ("Supplier invoices in the currency they were billed in.", {**DUTY, "retention": "Seven years"}),
    f"{x.LEDGER}.budgets": ("The approved budget for 2026 per month, cost center and account, in euros.", {}),
    f"{x.LEDGER}.journal_entries": ("What was booked, when and by which user account.", {**DUTY, "retention": "Seven years"}),
    f"{x.LEDGER}.exchange_rates": ("Rates noted once a week: what one unit of the currency is worth in euros.", {}),
    "finance.reporting.open_payables": ("A view of the accounting system: invoices nobody has paid yet.", {}),
    f"{x.STAGING}.stg_invoices": ("dbt model (view): invoices converted to euros.", {}),
    f"{x.MARTS}.monthly_close": ("dbt model (table): spend against budget per month and cost center.", {}),
    f"{x.MARTS}.supplier_spend": ("dbt model (incremental table): spend per supplier and month.", {}),
    f"{x.MARTS}.cost_center_actuals": ("dbt model (materialized view): spend per cost center, account and month.", {}),
    f"{x.SUPPORT}.tickets": ("Support tickets. The message is what the customer wrote.", CONTRACT),
    f"{x.PAY}.payments": ("Payments per order, with card number or IBAN.", DUTY),
    f"{x.PAY}.refunds": ("Money given back for returned orders.", {}),
    f"{x.STOCK}.stock_levels": ("Stock per article and warehouse, counted every night.", {}),
    f"{x.STOCK}.purchase_orders": ("What was ordered from suppliers and when it arrived.", {}),
    f"{x.PLAN}.demand_plan": ("Units each warehouse needs per article and month next quarter.", {}),
    f"{x.PLAN}.transport_lanes": ("What it costs and takes to move goods between warehouses.", {}),
    f"{x.DELTA}.clickstream": ("Every click in the web shop. customer_id is only known after signing in.", {"legalBasis": "CONSENT"}),
    f"{x.DELTA}.sessions_hourly": ("Visits, carts and purchases per hour and device.", {}),
    f"{x.AVRO}.courier_scans": ("Each time a courier scans a parcel.", {}),
    f"{x.JSON}.product_reviews": ("Reviews as the shop system writes them: tags are a list, the reviewer is an object.", {}),
    f"{x.CSV}.supplier_register": ("A supplier list kept by hand in three teams: the same company in many spellings.", {}),
    f"{x.PARQUET}.partner_settlements": ("Orders and commission per partner and month.", {}),
    f"{x.WEB}.web_sessions": ("Web shop visits with their campaign.", {"legalBasis": "CONSENT"}),
    f"{x.LOYALTY}.points_ledger": ("Points earned and spent, one row per booking.", CONTRACT),
    f"{x.LOYALTY}.member_tiers": ("The loyalty tier of each member.", CONTRACT),
    f"{x.LOYALTY}.tier_movements": ("How many members changed tier per month.", {}),
    f"{x.AZURE}.energy_meters": ("Electricity per shop and day, from the meters.", {}),
    f"{x.AZURE}.store_rents": ("Rent and end of lease per shop.", {}),
    x.WEATHER: ("Temperature and rain per city and day, from a web service.", {}),
}


def quality() -> None:
    """A few rules that people here really care about. They run once now and then every week."""
    def rule(name: str, column: str | None, metric: str, operator: str, threshold: float, impact: str, dimension: str = "completeness") -> dict:
        return {"name": name, "dimension": dimension, "type": "library", "metric": metric, "operator": operator, "threshold": threshold,
                "severity": "HIGH", "businessImpact": impact, **({"columnName": column} if column else {})}
    ws.quality(f"{x.SHOP}.orders", [
        rule("Every order has a customer", "customer_id", "nullValues", "mustBe", 0, "Retention and segments would miss people."),
        rule("Orders arrived", None, "rowCount", "mustBeGreaterOrEqualTo", 7000, "Every sales number is too low.")])
    ws.quality(f"{x.LEDGER}.invoices", [
        rule("Every invoice has a due date", "due_date", "nullValues", "mustBe", 0, "Overdue invoices would be missed."),
        rule("Invoice numbers are unique", "invoice_id", "duplicateValues", "mustBe", 0, "Costs would be counted twice.", "uniqueness")])
    ws.quality(f"{x.PAY}.payments", [
        rule("Every payment belongs to an order", "order_id", "nullValues", "mustBe", 0, "Money we cannot explain.")])
    # This one fails, on purpose: the hand-kept list has gaps, and workflow 03 is the answer to it.
    ws.quality(f"{x.CSV}.supplier_register", [
        rule("Every supplier has a rating", "rating", "nullValues", "mustBe", 0, "Purchasing cannot compare suppliers.")])


# ── words ───────────────────────────────────────────────────────────────────
def words() -> None:
    """Techniques link the products that show them; objects say what a row is, for the metrics."""
    schemes = {s["name"]: s["id"] for s in ws._items(ws.admin.get("glossary/schemes"))}
    for name, key in (("Ways to build a Data Product", "ways-to-build"), ("Business objects", "business-objects")):
        if name not in schemes:
            ws.admin.post("glossary/schemes", {"name": name, "key": key})
    schemes = {s["name"]: s["id"] for s in ws._items(ws.admin.get("glossary/schemes"))}

    def write(term: str, key: str, text: str, scheme: str, **more: object) -> None:
        found = ws.admin.raw("GET", f"glossary/terms/{key}")
        old = {"id": found.json()["id"]} if found.status_code == 200 else {}
        if old:
            more.pop("properties", None)
        ws.admin.post("glossary", {"term": term, "key": key, "definition": text, "kind": "CONCEPT", "entityType": "TERM", "status": "APPROVED",
                                   "schemeId": schemes[scheme], "steward": user_ref(ADMIN), **more, **old})

    for key, (term, text) in x.TERMS.items():
        write(term, key, text, "Ways to build a Data Product")
    for term, key, text, base in x.VALUES:
        write(term, key, text, "Business objects", modelKind="VALUE", valueBase=base)
    for term, key, text, properties in x.OBJECT_TERMS:
        write(term, key, text, "Business objects", modelKind="OBJECT", properties=properties)
    print(f"glossary: {len(x.TERMS)} techniques, {len(x.OBJECT_TERMS)} business objects")


# ── the products ────────────────────────────────────────────────────────────
def _terms(keys: list[str]) -> list[str]:
    return [str(ws.admin.get(f"glossary/terms/{key}")["id"]) for key in keys]


def _port(p: x.Product, port: x.Port, workflow: str | None) -> dict:
    body: dict = {"portName": port.name, "displayName": port.label, "description": port.row, "isRequiredForHealth": port.required}
    if workflow:
        return body | {"workflow": {"workflowId": workflow, "output": port.name, "publishOnFirstRun": True}}
    if port.target:
        return body | {"portType": "external_table", "external": {"targetAssetId": ws.asset(port.target), "columns": port.columns,
                                                                  "transformationUrl": port.code}}
    return body | {"sqlDefinition": port.sql.strip()}


def _make(p: x.Product, workflow: str | None = None) -> dict:
    """The product with all its ports, as its owner would make it. Later runs bring its texts up to date."""
    api, team = ws.as_(p.owner), groups()[x.TEAM[p.owner]] if p.owner in x.TEAM else None
    texts: dict = {"name": p.name, "description": p.text, "tags": list(p.tags), "glossaryTermIds": _terms(p.terms), "domainIds": dp.domains(p.domains),
                   "slaMetadata": {"freshnessTarget": p.fresh, "supportChannel": "#ask-data", "reviewCycleDays": 180},
                   "context": {"instructions": p.hint, "constraints": list(p.limits)}}
    found = dp.find(p.slug)
    if found:
        return dict(api.call("PATCH", f"data-products/{found['id']}", texts))
    kind = "workflow" if workflow else "external" if p.ports[0].target else "live_sql"
    made = api.post("data-products", {**texts, "slug": p.slug, "buildKind": kind, "owningGroupId": team,
                                      "audience": [{"groupId": groups()[g], "role": "data-reader"} for g in p.readers],
                                      "initialPort": _port(p, p.ports[0], workflow)})
    print(f"product {p.slug}")
    return dict(made)


def _agree(p: x.Product, product: dict) -> dict:
    """The owners of the tables it reads say yes, each for their own."""
    product = dp.refresh(product)
    waiting = {i["sqlName"] for i in [*product["inputPorts"], *(i for port in product["outputPorts"] for i in
               [*port["inputs"], *((port.get("draft") or {}).get("inputs") or [])])] if i["consent"]["status"] == "pending"}
    for table in sorted(waiting):
        source = table.split(".")
        owner = next(q.owner for q in x.EVERY if q.slug == source[1]) if source[0] == "products" else OWNERS.get(source[0], (p.owner,))[0]
        dp.decide(owner, product, table, "approve", "Fine for this purpose. We look at it again in a year.")
    return dp.refresh(product)


def _finish(p: x.Product, product: dict) -> None:
    have = {port["portName"]: port for port in product["outputPorts"]}
    for port in p.ports:
        if port.samples:
            ws.as_(p.owner).call("PATCH", f"data-products/{product['id']}/output-ports/{have[port.name]['id']}", {
                "sampleQueries": [{"title": title, "sql": sql.replace("{p}", f"products.{p.slug}")} for title, sql in port.samples],
                "context": {"instructions": p.hint, "constraints": list(p.limits)}})


def _build(p: x.Product) -> None:
    product = _make(p)
    for port in p.ports[1:]:
        product = dp.add_port(p.owner, product, _port(p, port, None))
    if p.slug.startswith("sql_16"):
        _row_rules(p, product)
    # The first version goes out as 1.0.0, then each change as its owner would publish it.
    for _ in range(3):
        product = _agree(p, product)
        if all(port["isPublished"] for port in product["outputPorts"]):
            break
        product = dp.publish_ports(p.owner, product)
    _finish(p, dp.refresh(product))
    for number, version in enumerate(p.versions, start=1):
        product = dp.refresh(product)
        if len(product["versions"]) > number:
            continue
        for name, made in version.ports.items():
            if isinstance(made, str):
                dp.save_draft(p.owner, product, name, made)
            else:  # built outside: a version is another choice of columns
                port, of = dp.port_of(product, name), next(q for q in p.ports if q.name == name)
                ws.as_(p.owner).call("PUT", f"data-products/{product['id']}/output-ports/{port['id']}/draft", {
                    "baseVersion": (port.get("draft") or {}).get("version", 0), "spec": {}, "sql": "", "sqlEdited": False,
                    "external": {"targetAssetId": ws.asset(of.target), "columns": made, "transformationUrl": of.code}})
        body = {"bump": version.bump, "makeMain": version.main, "changeSummary": version.why}
        if version.main:
            body["previous"] = version.previous
        product = dp.publish_version(p.owner, _agree(p, product), **body)
        if len(dp.refresh(product)["versions"]) <= number:  # publishing asked an owner first
            product = _agree(p, product)
            if len(product["versions"]) <= number:
                product = dp.publish_version(p.owner, product, **body)


def _row_rules(p: x.Product, product: dict) -> None:
    """Everybody named here sees rows; everybody else none."""
    port = dp.port_of(dp.refresh(product))
    if not port["backingAssetId"]:
        return
    everything = [g for g in p.readers if g not in ("/store-managers", "/sales", "/sales/sales-uk")] + ["/commerce-analytics"]
    ws.as_(p.owner).call("PUT", f"assets/{port['backingAssetId']}/rows", {"enabled": True, "rules": [
        {"principalRef": f"group:{groups()['/store-managers']}", "conditions": [{"column": "country", "op": "in", "values": ["AT"]}]},
        {"principalRef": f"group:{groups()['/sales/sales-uk']}", "conditions": [{"column": "country", "op": "in", "values": ["UK"]}]},
        *({"principalRef": f"group:{groups()[g]}", "conditions": []} for g in everything)]})


def _each(products: list[x.Product], build: Callable[[x.Product], None]) -> None:
    """Those named in ONLY=, or all; one that fails does not stop the rest."""
    wanted = [o for o in os.environ.get("ONLY", "").split(",") if o]
    broken = []
    for p in products:
        if wanted and not any(o in p.slug for o in wanted):
            continue
        try:
            build(p)
            print(" ", dp.state(dp.find(p.slug)))
        except (dp.ApiError, StopIteration, KeyError) as error:
            broken.append(p.slug)
            print(f"  FAILED {p.slug}: {str(error)[:700]}")
    if broken:
        sys.exit("not built: " + ", ".join(broken))


def sql() -> None:
    _each(x.SQL, _build)


def outside() -> None:
    _each(x.OUTSIDE, _build)


def metrics() -> None:
    _each(x.METRICS, _build_metrics)


def workflows() -> None:
    _each(x.WORKFLOWS, _build_workflow)


def spark() -> None:
    _each(x.SPARK, _build_workflow)


# ── workflows ───────────────────────────────────────────────────────────────
def cells_of(notebook: str) -> list[dict]:
    """A notebook file, cell by cell: `# %% [code] name` starts one, and prose is commented out."""
    cells = []
    for part in re.split(r"^# %% ", (HERE / f"workflows/{notebook}.py").read_text(), flags=re.M)[1:]:
        head, text = part.split("\n", 1)
        kind, _, name = head.removeprefix("[").partition("] ")
        kind = kind.rstrip("]")
        if kind == "markdown":
            text = "\n".join(line.removeprefix("#").removeprefix(" ") for line in text.strip().splitlines())
        cells.append({"id": name or f"text-{len(cells) + 1}", "type": kind, "source": text.strip() + "\n"})
    return cells


def _workflow(p: x.Product) -> tuple[dict, bool]:
    """Saved in two steps, as it was written: first look at the data, then the calculation. (workflow, changed)"""
    api = ws.as_(p.owner)
    found = next((w for w in api.get("workflows") if w["name"] == p.name), None)
    flow = api.get(f"workflows/{found['id']}") if found else api.post("workflows", {"name": p.name, "description": p.text[:500]})
    cells = cells_of(p.notebook)
    place = keep_files(ws.platform, _source(p.results), "dp_analytics" if p.results == "Analytics" else None)
    whole = {"cells": cells, "inputs": [{"name": n, "assetId": ws.asset(t)} for n, t in p.inputs.items()], "packages": list(p.packages),
             "outputs": [{"name": port.name, "description": port.row} for port in p.ports], "variables": p.variables,
             "storagePlaceId": place, "engineSourceId": _source("Spark") if p.notebook.startswith("s") else None}
    same = [(c["id"], c["source"]) for c in flow.get("cells", [])] == [(c["id"], c["source"]) for c in cells]
    if same and flow["variables"] == p.variables and flow["packages"] == whole["packages"]:
        return flow, False
    if not found and sum(c["type"] == "code" for c in cells) > 2:
        reading = next(n for n, c in enumerate(cells) if c["type"] == "code") + 1
        flow = api.call("PATCH", f"workflows/{flow['id']}", {**whole, "cells": cells[:reading], "outputs": [], "revision": flow["revision"],
                                                             "note": "Read the tables and look at them"})
    api.call("PUT", f"workflows/{flow['id']}/scan", {"detectors": EUROPE, "customDetectors": [_detectors()[key] for key in p.detectors],
                                                       "rows": None if p.detectors else 1000})
    note = "Write the results" if not found else "Bring the notebook up to date"
    flow = api.call("PATCH", f"workflows/{flow['id']}", {**whole, "revision": flow["revision"], "note": note})
    return flow, True


def _detectors() -> dict[str, str]:
    """Our own detectors by key. Made or brought up to date when a workflow uses them."""
    have = {d["key"]: d["id"] for d in ws.platform.get("custom-detectors?includeInactive=true")}
    for body in x.DETECTORS:
        have[body["key"]] = (ws.platform.call("PATCH", f"custom-detectors/{have[body['key']]}", body) if body["key"] in have
                             else ws.platform.post("custom-detectors", body))["id"]
    return have


def _source(name: str) -> str:
    return next(str(s["id"]) for s in ws.platform.get("sources") if s["name"] == name)


def _run(p: x.Product, flow: dict, kind: str = "RUN", limit: float = 900) -> dict:
    api = ws.as_(p.owner)
    run, started = api.post(f"workflows/{flow['id']}/runs", {"kind": kind}), time.monotonic()
    while (state := api.get(f"workflow-runs/{run['id']}"))["status"] in ("PENDING", "RUNNING", "CHECKING"):
        if time.monotonic() - started > limit:
            raise dp.ApiError(0, f"still {state['status']} after {limit:.0f} s", p.slug)
        time.sleep(3)
    print(f"  run {p.slug}: {state['status']} in {time.monotonic() - started:.0f} s, "
          + ", ".join(f"{o['name']} {o['rowCount']}" for o in state["outputs"]))
    if state["status"] != "SUCCESS":
        raise dp.ApiError(0, str(state.get("error")), p.slug)
    return dict(state)


def _build_workflow(p: x.Product) -> None:
    flow, changed = _workflow(p)
    product = _make(p, flow["id"])
    for port in p.ports[1:]:
        product = dp.add_port(p.owner, product, _port(p, port, flow["id"]))
    product = _agree(p, product)
    if changed or os.environ.get("RERUN") or not all(port["isPublished"] for port in product["outputPorts"]):
        _run(p, flow)
        for _ in range(10):  # it publishes its ports itself, a moment after the run
            product = dp.refresh(product)
            if all(port["isPublished"] for port in product["outputPorts"]):
                break
            time.sleep(2)
    for _ in range(3):
        product = _agree(p, product)
        if all(port["isPublished"] for port in product["outputPorts"]):
            break
        product = dp.publish_ports(p.owner, product)
    _finish(p, dp.refresh(product))


# ── metrics ─────────────────────────────────────────────────────────────────
def _holds(ports: dict[str, str], model: dict) -> dict:
    """Which business object a table's rows are, for the star model."""
    for name, (term, columns) in x.OBJECTS.items():
        if name in ports:
            ids = {p["name"]: p["id"] for p in ws.admin.get(f"glossary/terms/{term}/properties")["properties"]}
            model["tables"][ports[name]]["holds"] = {"termKey": term, "properties": {ids[n]: c for n, c in columns.items()}}
    return model


def _build_metrics(p: x.Product) -> None:
    _build(p)
    api, product = ws.as_(p.owner), dp.find(p.slug)
    path = f"data-products/{product['id']}/semantics"
    for why, make in p.semantics:
        if any(v.get("changeSummary") == why for v in dp.refresh(product)["versions"]):
            continue
        draft = api.get(f"{path}/draft")
        model = make({t["name"]: t["id"] for t in draft["tables"]})
        if p.slug.startswith("metrics_03"):
            model = _holds({t["name"]: t["id"] for t in draft["tables"]}, model)
        _publish_metrics(p, path, draft, model, why)


def _publish_metrics(p: x.Product, path: str, draft: dict, model: dict, why: str) -> None:
    """Saves the metrics as a draft, checks every number, and publishes them as a version."""
    api = ws.as_(p.owner)
    draft = api.call("PUT", f"{path}/draft", {"draftVersion": draft["draftVersion"], "semantics": model})
    draft = api.post(f"{path}/check", {"draftVersion": draft["draftVersion"]})
    while draft["check"]["status"] == "running":
        time.sleep(1)
        draft = api.get(f"{path}/draft")
    if draft["check"]["status"] != "passed":
        raise dp.ApiError(0, str(draft["check"]["problems"]), p.slug)
    print("  " + ", ".join(f"{m['id']}={m['value']}" for m in draft["check"]["metrics"]))
    api.post(f"{path}/publish", {"draftVersion": draft["draftVersion"], "changeSummary": why, "makeMain": True})


def imports() -> None:
    """Two Apache Ossie files of others: business partners as SAP names them, and three metrics of a dbt project."""
    text = (HERE / "ossie/sap_business_partner.ontology.yaml").read_text()
    done = ws.admin.post("glossary/import", {"format": "ossie", "content": text, "dryRun": False})
    print(f"  SAP business partner: {done['counts']['create']} terms are new")
    for scheme in ws.admin.get("glossary/schemes"):
        if scheme["name"] == "Sap business partner":
            ws.admin.call("PATCH", f"glossary/schemes/{scheme['id']}", {"name": "SAP business partner"})
    model = ws.admin.get("glossary/model")
    for one in model["valueTypes"] + model["objects"]:
        if one["status"] == "DRAFT":
            ws.admin.post(f"glossary/{one['id']}/approve", {})
    for one in ws.admin.get("glossary/model")["objects"]:
        for own in one["properties"]:
            if own["status"] == "DRAFT":
                ws.admin.post("glossary/proposals/decide", {"kind": "PROPERTY", "id": f"draft:{own['id']}", "decision": "accept"})

    star = next(p for p in x.METRICS if p.slug.startswith("metrics_03"))
    api, path = ws.as_(star.owner), f"data-products/{dp.find(star.slug)['id']}/semantics"
    draft = api.get(f"{path}/draft")
    if any(m["name"] == "units_sold" for m in draft["semantics"]["metrics"]):
        print("  the metrics from dbt are there")
        return
    file = {"name": "shop.semantic_model.yaml", "content": (HERE / "ossie/shop.semantic_model.yaml").read_text()}
    api.post(f"{path}/import", {"draftVersion": draft["draftVersion"], "files": [file], "apply": True})
    draft = api.get(f"{path}/draft")
    model = draft["semantics"]
    next(m for m in model["metrics"] if m["name"] == "pieces_per_order")["decimals"] = 2
    _publish_metrics(star, path, draft, model,
                     "Adds units sold, orders and pieces per order, imported from a dbt project as an Apache Ossie file.")


def badges() -> None:
    """The steward's word: certified, promoted, and quality rules that say why."""
    for p in x.EVERY:
        if p.badge and (product := dp.find(p.slug)):
            print(" ", dp.state(dp.certify(product, p.badge)))


def access() -> None:
    """Three people ask for access: one gets it, one does not, one still waits. Each decision has its reason."""
    asks = [
        ("lea.winkler", "/store-managers", "outside_10_azure_csv_energy_meters", 180, "I want to compare my shop's electricity with the others.",
         ("approve", "No names or prices of suppliers in it. Half a year, then we talk again.")),
        ("pavel.dvorak", "/external-consulting", "workflow_08_kmeans_customer_segments", 30, "We would like to mail the good customers for you.",
         ("deny", "This is one row per customer, and it does not leave the company. The table with the totals per segment is enough for advice.")),
        ("ruth.keller", "/external-audit", "outside_03_dbt_table_monthly_close", 60, "For the audit of the 2026 accounts.", None)]
    for who, group, slug, days, reason, answer in asks:
        product = dp.refresh(dp.find(slug))
        request = next((r for r in product["accessRequests"] if r["group"]["id"] == groups()[group]), None)
        if not request:
            request = ws.as_(who).post(f"data-products/{product['id']}/access-requests",
                                       {"groupId": groups()[group], "reason": reason, "durationDays": days})
        if answer and request.get("status", "PENDING") == "PENDING":
            owner = next(p.owner for p in x.EVERY if p.slug == slug)
            ws.as_(owner).post(f"data-products/{product['id']}/access-requests/{request['id']}/decide",
                               {"decision": answer[0], "note": answer[1], **({"durationDays": days} if answer[0] == "approve" else {})})
        print(f"  {who} asked for {slug}: {answer[0] if answer else 'waiting'}")


# ── outside programs ────────────────────────────────────────────────────────
ANA, VERA = "ana.petrovic", "vera.holzer"
CONNECTIONS = {
    ANA: ("Metabase and SQL workbench", ["sql_05_group_by_orders_per_month", "sql_08_window_best_sellers", "sql_12_asof_join_orders_in_euros",
                                         "sql_16_row_rules_store_dashboard", "outside_07_delta_shop_visits_per_hour",
                                         "workflow_07_revenue_forecast", "metrics_03_star_model_retail"]),
    VERA: ("Board pack", ["sql_18_product_on_products_cockpit", "workflow_12_monte_carlo_cash_flow"]),
}


def _hidden_harmless() -> dict[str, list[str]]:
    """Results of workflows that still hide the name of a shop, an article or a supplier."""
    return {name: hidden for name, table in ws.platform.tables().items() if name.startswith(("workflow_", "spark_", "products."))
            if (hidden := [c["name"] for c in table["columns"] if c.get("mask") and c["name"] in HARMLESS])}


def results() -> None:
    """A workflow's owner owns its results, and clears in them the names that are no people. The products follow:
    a product can only be stricter than its source, never looser."""
    hidden, tables = _hidden_harmless(), ws.platform.tables()
    for product in (p for p in x.EVERY if p.notebook):
        api = ws.as_(product.owner)
        flow = next((w for w in api.get("workflows") if w["name"] == product.name), None)
        for name, columns in hidden.items():
            if not flow or name.startswith("products.") or tables[name]["sourceId"] != flow["sourceId"]:
                continue
            for column in columns:
                api.call("PUT", f"assets/{tables[name]['assetId']}/columns/{column}", {**PUBLIC, "reviewClassification": True})
                print(f"  {product.owner} clears {name}.{column}")


def connections() -> None:
    """Personal SQL logins that reach a few products and nothing else. The passwords go to out/, which git ignores."""
    (HERE.parent / "out").mkdir(exist_ok=True)
    for source_ in ws.admin.get("sources"):  # an owner opens a source to SQL connections, then a product may use it there
        owner = OWNERS.get(str(source_["name"]).lower())
        if owner:
            ws.as_(owner[0]).call("PUT", f"sources/{source_['id']}/data-connections/exposure", {"open": True})
    for p in x.EVERY:  # the results of a workflow are a source of their own, and its owner opens that one
        if p.notebook and any(p.slug in slugs for _, slugs in CONNECTIONS.values()):
            api = ws.as_(p.owner)
            flow = next(w for w in api.get("workflows") if w["name"] == p.name)
            api.call("PUT", f"sources/{flow['sourceId']}/data-connections/exposure", {"open": True})
    saved: dict = {}
    for who, (name, slugs) in CONNECTIONS.items():
        for slug in slugs:
            product = dp.find(slug)
            if not product["sqlGatewayOpen"]:
                ws.admin.call("PATCH", f"data-products/{product['id']}", {"sqlGatewayOpen": True})
        api = ws.as_(who)
        for old in api.get("data-connections")["items"]:
            if old["name"] == name and old.get("status", "active") == "active":
                api.post(f"data-connections/{old['id']}/revoke")
        made = api.post("data-connections", {"name": name, "expiresInDays": 90, "scope": [f"data_product:{dp.find(s)['id']}" for s in slugs]})
        saved[who] = {"name": name, "username": made["connection"]["username"], "password": made["password"], "products": slugs}
        print(f"  {who}: {name}, {len(slugs)} products")
    endpoint = ws.as_(ANA).get("data-connections/endpoint")
    saved["_endpoint"] = {k: endpoint[k] for k in ("host", "port", "database", "sslMode")}
    (HERE.parent / "out/examples-connections.json").write_text(json.dumps(saved, indent=1))
    (HERE.parent / "out/classifyre-sql-ca.crt").write_text(endpoint["caCertificate"])


# ── everything again, as the people it is about ─────────────────────────────
def check() -> None:
    """Every product is healthy, every table and every example query answers, and nobody sees more than they should."""
    from concurrent.futures import ThreadPoolExecutor
    results: list[tuple[bool, str, object]] = []

    def expect(good: object, what: str, detail: object = "") -> None:
        results.append((bool(good), what, detail))

    def rows(who: str, text: str) -> list | str:
        try:
            return list(ws.as_(who).query(text))
        except dp.ApiError as error:
            return error.text[:300]

    wanted = [o for o in os.environ.get("ONLY", "").split(",") if o]
    chosen = [p for p in x.EVERY if not wanted or any(o in p.slug for o in wanted)]
    products = {p.slug: dp.find(p.slug) for p in chosen}
    expect(all(products.values()), "all products exist", [s for s, found in products.items() if not found])
    expect(not _hidden_harmless(), "no result hides the name of a shop, an article or a supplier", _hidden_harmless())
    # Who may read a product may read every version of it that has an address.
    rights = {(g["subjectId"], str(g["scopeId"]).split("/")[-1]) for g in ws.admin.get("access/grants")
              if g["roleKey"] == "data-reader" and g["scopeType"] == "asset"}
    for slug, product in products.items():
        full = dp.refresh(product)
        tables = {port["assetId"]: port["sqlName"] for v in full["versions"] for port in v["ports"] if port.get("assetId")}
        tables |= {o["backingAssetId"]: o["portName"] for o in full["outputPorts"] if o.get("backingAssetId")}
        gaps = [f"{g['group']['name']} on {name}" for g in full["grants"] for asset, name in tables.items() if (g["group"]["id"], asset) not in rights]
        expect(not gaps, f"every group reads every table of {slug}", gaps)
    jobs = []
    for p in chosen:
        if not (product := products[p.slug]):
            continue
        full = dp.refresh(product)
        # The supplier list fails its quality rule on purpose, and the product that reads it says so.
        health = "degraded" if p.slug.startswith("workflow_03") else "healthy"
        expect(f": active, {health}" in dp.state(full), f"{p.slug} is active and {health}", dp.state(full))
        expect(all(port["isPublished"] for port in full["outputPorts"]) and len(full["outputPorts"]) == len(p.ports), f"{p.slug}: {len(p.ports)} tables published")
        expect(len(full.get("glossaryTerms") or full.get("glossaryTermIds") or []) == len(p.terms), f"{p.slug} is linked to its technique")
        for port in p.ports:
            jobs += [(p.owner, f"SELECT * FROM products.{p.slug}.{port.name} LIMIT 5", f"{p.slug}.{port.name}")]
            jobs += [(p.owner, text.replace("{p}", f"products.{p.slug}"), f"{p.slug}: {title}") for title, text in port.samples]
    with ThreadPoolExecutor(3) as pool:
        for (_, _, what), got in zip(jobs, pool.map(lambda job: rows(job[0], job[1]), jobs), strict=True):
            expect(isinstance(got, list) and got, f"rows for {what}", got if isinstance(got, str) else "")

    board = "SELECT DISTINCT country FROM products.sql_16_row_rules_store_dashboard.main ORDER BY 1"
    for who, wanted in (("lea.winkler", ["AT"]), ("oliver.grant", ["UK"]), (ANA, None)):
        got = rows(who, board)
        seen = [r["country"] for r in got] if isinstance(got, list) else got
        expect(seen == wanted if wanted else len(seen) > 3 and isinstance(got, list), f"row rules: {who} sees {wanted or 'every country'}", seen)
    got = rows("lea.winkler", "SELECT count(*) AS n FROM products.outside_10_azure_csv_energy_meters.main")
    expect(isinstance(got, list), "Lea reads the energy meters after the yes", got)
    for who, table in (("pavel.dvorak", "products.workflow_08_kmeans_customer_segments.customer_segment"),
                       ("ruth.keller", "products.outside_03_dbt_table_monthly_close.main"), (ANA, f"{x.SHOP}.customers"),
                       (ANA, f"{x.LEDGER}.invoices")):
        got = rows(who, f"SELECT * FROM {table} LIMIT 1")
        expect(isinstance(got, str), f"{who} may not read {table}", got)
    bad = [r for r in results if not r[0]]
    for _, what, detail in bad:
        print(f"FAIL {what}: {str(detail)[:400]}")
    print(f"{len(results) - len(bad)} of {len(results)} checks passed")
    if bad:
        sys.exit(1)


if __name__ == "__main__":
    steps(globals(), ["create", "sources", "places", "govern", "quality", "words", "sql", "outside", "workflows", "spark", "results", "metrics", "imports", "badges",
                      "access", "connections", "publish", "check"])
