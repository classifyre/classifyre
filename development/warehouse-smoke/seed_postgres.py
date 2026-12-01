"""A small database of the smoke test's own in the lab's shop PostgreSQL."""

from __future__ import annotations

import psycopg

DSN = "host=127.0.0.1 port=15433 user=lab password=lab-shop-pass"


def main() -> None:
    with psycopg.connect(f"{DSN} dbname=postgres", autocommit=True) as conn:
        if not conn.execute("SELECT 1 FROM pg_database WHERE datname = 'qc5'").fetchone():
            conn.execute("CREATE DATABASE qc5")
    with psycopg.connect(f"{DSN} dbname=qc5", autocommit=True) as conn:
        conn.execute("DROP TABLE IF EXISTS public.tiers")
        conn.execute("CREATE TABLE public.tiers (customer_id int PRIMARY KEY, tier text NOT NULL)")
        conn.execute(
            "INSERT INTO public.tiers "
            "SELECT i, CASE WHEN i % 10 = 0 THEN 'gold' ELSE 'basic' END FROM generate_series(1, 600) i"
        )
    print("seeded qc5.public.tiers (600)")


if __name__ == "__main__":
    main()
