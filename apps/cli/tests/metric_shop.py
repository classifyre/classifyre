"""A small Data Product for the metric tests: three ports as Parquet files.

Orders, returns and customers with the traps of the PRD's spike
(docs/prd/semantic_layer/README.md §5): two fact tables, an order without a
customer, a customer without orders, text keys that differ only in case.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import duckdb

PRODUCT = "products"

SETUP = """
CREATE TABLE customers AS SELECT * FROM (VALUES
  (1, 'K-001', 'Berlin', 'ann@example.com'),
  (2, 'K-002', 'Bremen', 'ben@example.com'),
  (3, 'K-003', 'Berlin', 'cem@example.com'),
  (4, 'K-004', 'Graz',   'dan@example.com')
) t(customer_id, customer_no, region, email);
CREATE TABLE order_lines AS SELECT
  i AS order_line_id,
  'L-' || lpad(CAST(i AS VARCHAR), 4, '0') AS line_no,
  1 + (i // 3) AS order_id,
  CASE WHEN i % 10 = 9 THEN NULL ELSE 1 + (i % 3) END AS customer_id,
  CASE WHEN i % 10 = 9 THEN NULL ELSE 'K-00' || (1 + (i % 3)) END AS customer_no,
  DATE '2025-11-01' + CAST(i * 3 AS INTEGER) AS order_date,
  CAST(10 + (i % 7) * 5 AS DECIMAL(12,2)) AS net_amount,
  CASE WHEN i % 4 = 0 THEN 'open' ELSE 'paid' END AS status
FROM range(100) r(i);
CREATE TABLE returns AS SELECT
  i AS return_id, 1 + (i % 4) AS customer_id,
  CAST(3 + i AS DECIMAL(12,2)) AS amount
FROM range(12) r(i);
"""


def build(folder: Path, extra: str = "") -> Path:
    conn = duckdb.connect()
    conn.execute(SETUP + extra)
    for (name,) in conn.execute("SELECT table_name FROM duckdb_tables()").fetchall():
        conn.execute(f"COPY \"{name}\" TO '{folder}/{name}.parquet' (FORMAT parquet)")
    conn.close()
    return folder


def columns_of(folder: Path, name: str) -> list[dict[str, str]]:
    rows = duckdb.connect().execute(f"DESCRIBE SELECT * FROM '{folder}/{name}.parquet'").fetchall()
    return [{"name": str(r[0]), "type": str(r[1])} for r in rows]


def hand(folder: Path, sql: str) -> list[tuple[Any, ...]]:
    """Hand-written SQL over the same files: what a metric is compared with."""
    conn = duckdb.connect()
    for file in folder.glob("*.parquet"):
        conn.execute(f"CREATE VIEW \"{file.stem}\" AS SELECT * FROM '{file}'")
    return conn.execute(sql).fetchall()


def simple(name: str, table: str, aggregation: str, column: str | None = None, **more: Any) -> Any:
    calculation = {"kind": "simple", "aggregation": aggregation, "column": column, **more}
    return {"name": name, "label": name, "table": table, "calculation": calculation}


def formula(name: str, table: str | None, sql: str) -> Any:
    calculation = {"kind": "formula", "sql": sql}
    return {"name": name, "label": name, "table": table, "calculation": calculation}


KEYS = {
    "order_lines": ["order_line_id"],
    "returns": ["return_id"],
    "customers": ["customer_id"],
}

LINKS = [
    {
        "name": "lines_customer",
        "from": "order_lines",
        "to": "customers",
        "fromColumns": ["customer_id"],
        "toColumns": ["customer_id"],
        "cardinality": "many_to_one",
    },
    {
        "name": "returns_customer",
        "from": "returns",
        "to": "customers",
        "fromColumns": ["customer_id"],
        "toColumns": ["customer_id"],
        "cardinality": "many_to_one",
    },
]

METRICS = [
    simple("net_revenue", "order_lines", "sum", "net_amount"),
    simple("lines", "order_lines", "count_rows"),
    simple("orders", "order_lines", "count_distinct", "order_id"),
    simple("returned_amount", "returns", "sum", "amount"),
    simple("customers", "customers", "count_rows"),
    simple(
        "paid_revenue",
        "order_lines",
        "sum",
        "net_amount",
        where=[{"column": "status", "op": "in", "values": ["paid"]}],
    ),
    formula("basket", "order_lines", "SUM(net_amount) / COUNT(DISTINCT order_id)"),
    formula(
        "return_rate",
        None,
        "AGG(returns.returned_amount) / NULLIF(AGG(order_lines.net_revenue), 0)",
    ),
]


def request(folder: Path, question: dict[str, Any], **changes: Any) -> dict[str, Any]:
    """A job request that asks ``question`` of the shop.

    ``masks`` and ``rows`` say, per table, how the person reads it; ``keys``,
    ``links``, ``metrics``, ``hash_safe`` and ``model`` change the model.
    """
    keys = changes.get("keys", KEYS)
    masks = changes.get("masks", {})
    rows = changes.get("rows", {})
    hash_safe = changes.get("hash_safe", ())
    names = list(keys)
    return {
        "runId": "run-1",
        "sql": "",
        "maskSalt": "salt",
        "sources": [
            {
                "alias": PRODUCT,
                "sourceId": "src-1",
                "recipe": {"type": "LOCAL_FOLDER", "required": {"path": str(folder)}},
            }
        ],
        "tables": [
            {
                "source": PRODUCT,
                "schema": "shop",
                "table": name,
                "location": {
                    "kind": "file",
                    "format": "parquet",
                    "objectKey": f"{name}.parquet",
                },
                "knownColumns": [c["name"] for c in columns_of(folder, name)],
                **({"columns": masks[name]} if name in masks else {}),
                **({"rows": rows[name]} if name in rows else {}),
            }
            for name in names
        ],
        "metricQuery": {
            "model": {
                "tables": [
                    {
                        "name": name,
                        "sqlName": [PRODUCT, "shop", name],
                        "key": keys[name],
                        "keyHashSafe": name in hash_safe,
                        "columns": columns_of(folder, name),
                    }
                    for name in names
                ],
                "links": changes.get("links", LINKS),
                "metrics": changes.get("metrics", METRICS),
                **changes.get("model", {}),
            },
            **question,
        },
    }


def mask(column: str, kind: str) -> dict[str, str]:
    return (
        {"column": column, "action": "hide"}
        if kind == "hide"
        else {"column": column, "action": "mask", "mask": kind}
    )
