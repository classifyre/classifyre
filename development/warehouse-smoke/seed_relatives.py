"""Seeds the lab's PostgreSQL relatives for the QC6 checks.

* TimescaleDB, database ``metrics``: hypertable ``readings`` (5,000 rows, so
  many chunks) and a continuous aggregate over it;
* CockroachDB, database ``shop``: ``orders`` (20,000 rows) and ``nokey``.

    uv run --no-project --with 'psycopg[binary]' python seed_relatives.py
"""

from __future__ import annotations

import psycopg

TIMESCALE = "host=localhost port=15434 user=lab password=Lab-timescale-1 dbname=metrics"
COCKROACH = "host=localhost port=26257 user=root sslmode=disable dbname="


def run(dsn: str, *statements: str) -> None:
    with psycopg.connect(dsn, autocommit=True) as conn:
        for statement in statements:
            conn.execute(statement)


def main() -> None:
    run(
        TIMESCALE,
        "CREATE EXTENSION IF NOT EXISTS timescaledb",
        "DROP MATERIALIZED VIEW IF EXISTS readings_daily",
        "DROP TABLE IF EXISTS readings",
        "CREATE TABLE readings (at timestamptz NOT NULL, email text, value double precision)",
        "SELECT create_hypertable('readings', 'at')",
        "INSERT INTO readings SELECT '2026-01-01'::timestamptz + i * interval '1 hour', "
        "'person' || i % 50 || '@example.com', i FROM generate_series(1, 5000) i",
        "CREATE MATERIALIZED VIEW readings_daily WITH (timescaledb.continuous) AS "
        "SELECT time_bucket('1 day', at) AS day, avg(value) AS value FROM readings GROUP BY 1",
    )
    run(COCKROACH + "defaultdb", "CREATE DATABASE IF NOT EXISTS shop")
    run(
        COCKROACH + "shop",
        "DROP TABLE IF EXISTS orders",
        "CREATE TABLE orders (id INT PRIMARY KEY, email STRING, amount DECIMAL(12,2), "
        "at TIMESTAMPTZ, tags STRING[], doc JSONB)",
        "INSERT INTO orders SELECT i, 'c' || i::STRING || '@example.com', i * 1.25, "
        "'2026-01-01'::TIMESTAMPTZ + i * '1 minute'::INTERVAL, ARRAY['a', 'b'], '{\"a\": 1}' "
        "FROM generate_series(1, 20000) g(i)",
        "DROP TABLE IF EXISTS nokey",
        "CREATE TABLE nokey (a INT)",
        "INSERT INTO nokey VALUES (1)",
    )
    print("seeded TimescaleDB and CockroachDB")


if __name__ == "__main__":
    main()
