"""Metrics on real sources, asked of the query code itself: what the API would send.

    kubectl -n classifyre-dev exec -i deploy/classifyre-query-worker -- \
      sh -c 'cd /app/apps/cli && .venv/bin/python -' < worker_check.py

Every number is compared with hand-written SQL sent straight to PostgreSQL.
"""

import sys
import time

sys.path.insert(0, "/app/apps/cli")
import duckdb  # noqa: E402
import pyarrow as pa  # noqa: E402
import pyarrow.ipc  # noqa: E402

from src.query.semantic.model import MetricError  # noqa: E402
from src.query.session import QueryRequest, QuerySession  # noqa: E402

PG = {"type": "POSTGRESQL", "required": {"host": "odbc-smoke-postgres.classifyre-dev.svc", "port": 5432},
      "masked": {"username": "admin", "password": "admin"}, "optional": {"scope": {"database": "metrics_lab"}}}
S3 = {"type": "S3_COMPATIBLE_STORAGE", "required": {"bucket": "classifyre"},
      "masked": {"aws_access_key_id": "dev-access-key", "aws_secret_access_key": "dev-secret-key-0123456789"},
      "optional": {"connection": {"endpoint_url": "http://dev-s3.classifyre-dev.svc:9000", "region_name": "us-east-1"},
                   "scope": {"prefix": "metrics-lab/"}}}
KEYS = {"customers": "customer_id", "order_lines": "order_line_id", "returns": "return_id", "visits": "visit_id",
        "wide_daily": "row_id"}
truth = duckdb.connect(config={"extension_directory": "/opt/duckdb-extensions"})
truth.execute("LOAD postgres")
truth.execute("ATTACH 'host=odbc-smoke-postgres.classifyre-dev.svc dbname=metrics_lab user=admin password=admin' AS pg (TYPE postgres, READ_ONLY)")
COLUMNS = {t: [{"name": n, "type": k} for n, k, *_ in truth.execute(f"DESCRIBE pg.shop.{t}").fetchall()] for t in KEYS}


def by_hand(sql):
    return truth.execute("SELECT * FROM postgres_query('pg', ?)", [sql]).fetchall()


def simple(name, table, aggregation, column=None, **more):
    return {"name": name, "label": name, "table": table,
            "calculation": {"kind": "simple", "aggregation": aggregation, "column": column, **more}}


def formula(name, table, sql):
    return {"name": name, "label": name, "table": table, "calculation": {"kind": "formula", "sql": sql}}


METRICS = [
    simple("net_revenue", "order_lines", "sum", "net_amount"),
    simple("paid_revenue", "order_lines", "sum", "net_amount",
           where=[{"column": "status", "op": "in", "values": ["paid"]}]),
    simple("orders", "order_lines", "count_distinct", "order_id"),
    formula("basket", "order_lines", "SUM(net_amount) / COUNT(DISTINCT order_id)"),
    simple("returned", "returns", "sum", "amount"),
    simple("visits", "visits", "count_rows"),
    simple("customers", "customers", "count_rows"),
    formula("return_rate", None, "AGG(returns.returned) / NULLIF(AGG(order_lines.net_revenue), 0)"),
    *(simple(f"m{n:02}", "wide_daily", "sum", f"measure_{n:02}") for n in range(1, 91)),
]


def location(kind, table):
    if kind == "pg":
        return {"kind": "catalog", "database": "metrics_lab", "schema": "shop", "table": table}
    return {"kind": "file", "format": "parquet", "objectKey": f"metrics-lab/{table}.parquet"}


def ask(kind, metrics, group=(), filters=(), masks=None, rows=None):
    """The question over output ports, each a SELECT over one source table."""
    entries = []
    for table in KEYS:
        inner = {"source": "origin", "schema": "shop", "table": table, "location": location(kind, table)}
        entries.append({
            "source": "products", "schema": "sales", "table": table, "location": {"kind": "dataset"},
            "knownColumns": [c["name"] for c in COLUMNS[table]],
            "dataset": {"sql": f"SELECT * FROM origin.shop.{table}", "inputs": [inner]},
            **({"columns": masks[table]} if masks and table in masks else {}),
            **({"rows": rows[table]} if rows and table in rows else {}),
        })
    request = QueryRequest.from_dict({
        "runId": "check", "sql": "", "maskSalt": "lab",
        "sources": [{"alias": "origin", "sourceId": "s", "recipe": PG if kind == "pg" else S3}],
        "tables": entries,
        "metricQuery": {
            "model": {
                "tables": [{"name": t, "sqlName": ["products", "sales", t], "key": [k], "keyHashSafe": True,
                            "columns": COLUMNS[t]} for t, k in KEYS.items()],
                "links": [{"name": f"{t}_customer", "from": t, "to": "customers", "fromColumns": ["customer_id"],
                           "toColumns": ["customer_id"], "cardinality": "many_to_one", "hashSafe": True}
                          for t in KEYS if t != "customers"],
                "metrics": METRICS},
            "metrics": metrics, "groupBy": list(group), "filters": list(filters)},
    })
    started = time.monotonic()
    with QuerySession(request) as session:
        result = session.run()
    return result, time.monotonic() - started


REGION = {"column": "customers.region"}
MONTH = {"column": "order_lines.order_date", "grain": "month"}
NORTH = [{"column": "customers.region", "op": "in", "values": ["North"]}]
FACTS = """SELECT c.region, o.v, r.v, v.v FROM (SELECT DISTINCT region FROM shop.customers) c
  LEFT JOIN (SELECT region, sum(net_amount) v FROM shop.order_lines JOIN shop.customers USING (customer_id) GROUP BY 1) o USING (region)
  LEFT JOIN (SELECT region, sum(amount) v FROM shop.returns JOIN shop.customers USING (customer_id) GROUP BY 1) r USING (region)
  LEFT JOIN (SELECT region, count(*) v FROM shop.visits JOIN shop.customers USING (customer_id) GROUP BY 1) v USING (region) ORDER BY 1"""
CASES = [
    ("one sum", ["order_lines.net_revenue"], (), (), "SELECT sum(net_amount) FROM shop.order_lines"),
    ("condition and distinct", ["order_lines.paid_revenue", "order_lines.orders", "order_lines.basket"], (), (),
     "SELECT sum(net_amount) FILTER (WHERE status='paid'), count(DISTINCT order_id), sum(net_amount)/count(DISTINCT order_id) FROM shop.order_lines"),
    ("by month", ["order_lines.net_revenue"], [MONTH], (),
     "SELECT date_trunc('month', order_date)::date, sum(net_amount) FROM shop.order_lines GROUP BY 1 ORDER BY 1"),
    ("three fact tables by region", ["order_lines.net_revenue", "returns.returned", "visits.visits"], [REGION], (), FACTS),
    ("customers in one region", ["customers.customers", "order_lines.net_revenue"], (), NORTH,
     "SELECT (SELECT count(*) FROM shop.customers WHERE region='North'), (SELECT sum(net_amount) FROM shop.order_lines JOIN shop.customers USING (customer_id) WHERE region='North')"),
    ("rate over two tables", ["return_rate"], (), (),
     "SELECT (SELECT sum(amount) FROM shop.returns)::float8 / (SELECT sum(net_amount) FROM shop.order_lines)::float8"),
    # A question takes at most 20 metrics; the table has 93 columns.
    ("20 measures of a wide table", [f"wide_daily.m{n:02}" for n in range(71, 91)], [REGION], (),
     "SELECT region, " + ", ".join(f"sum(measure_{n:02})" for n in range(71, 91))
     + " FROM shop.wide_daily JOIN shop.customers USING (customer_id) GROUP BY 1 ORDER BY 1"),
]


def plain(value):
    if value is None or isinstance(value, (str, bool)):
        return value
    if hasattr(value, "isoformat"):
        return value.isoformat()[:10]
    return round(float(value), 4)


def rows_of(result):
    table = pa.ipc.open_stream(result.arrow).read_all()
    return [tuple(plain(v) for v in row.values()) for row in table.to_pylist()]


failed = 0


def report(ok, text):
    global failed
    failed += not ok
    print(("ok    " if ok else "FAIL  ") + text, flush=True)


for kind in ("pg", "s3"):
    for name, metrics, group, filters, sql in CASES:
        want = [tuple(plain(v) for v in row) for row in by_hand(sql)]
        try:
            result, took = ask(kind, metrics, group, filters)
            got = rows_of(result)
            report(got == want, f"{kind} {name}: {len(got)} rows in {took:.1f}s" + ("" if got == want else f"\n   got {got[:2]}\n  want {want[:2]}"))
        except Exception as error:  # noqa: BLE001
            report(False, f"{kind} {name}: {type(error).__name__} {error}")

    def masked(how):
        return {t: [{"column": "customer_id", "action": "mask", "mask": how}] for t in KEYS}

    clear = rows_of(ask(kind, ["order_lines.net_revenue"], [REGION])[0])
    report(rows_of(ask(kind, ["order_lines.net_revenue"], [REGION], masks=masked("hash"))[0]) == clear,
           f"{kind} hashed keys give the numbers of clear ones")
    for how in ("redact", "partial"):
        try:
            ask(kind, ["order_lines.net_revenue"], [REGION], masks=masked(how))
            report(False, f"{kind} {how} key was not refused")
        except MetricError as error:
            report(True, f"{kind} {how} key refused: {error.code}")
    only = {"customers": {"anyOf": [[{"column": "region", "op": "in", "values": ["North"]}]]}}
    try:
        got = ask(kind, ["customers.customers"], rows=only)[0]
        report(rows_of(got) == [(500.0,)], f"{kind} row filter counts only its rows: {rows_of(got)} notes={got.metric['notes']}")
    except Exception as error:  # noqa: BLE001
        report(False, f"{kind} row filter: {type(error).__name__} {error}")
sys.exit(1 if failed else 0)
