#!/usr/bin/env bash
# Seeds the database metrics_lab in the dev stack's odbc-smoke PostgreSQL and
# the same tables as Parquet files in the dev S3 server (start.sh --s3).
# Both only hold what this file writes; a rerun starts them afresh.
set -euo pipefail
cd "$(dirname "$0")"
NS=${NS:-classifyre-dev}
pg() { kubectl -n "$NS" exec -i deploy/odbc-smoke-postgres -- psql -q -v ON_ERROR_STOP=1 -U admin "$@"; }
pg -d warehouse -c 'DROP DATABASE IF EXISTS metrics_lab WITH (FORCE)' -c 'CREATE DATABASE metrics_lab'
pg -d metrics_lab -f - < seed.sql
kubectl -n "$NS" exec -i deploy/classifyre-query-worker -- sh -c 'cd /app/apps/cli && .venv/bin/python -' <<'PY'
import os
import duckdb

con = duckdb.connect(config={"extension_directory": os.environ.get("CLASSIFYRE_DUCKDB_EXTENSION_DIR", "/opt/duckdb-extensions")})
for name in ("httpfs", "postgres"):
    con.execute(f"LOAD {name}")
con.execute("""CREATE SECRET s3 (TYPE s3, KEY_ID 'dev-access-key', SECRET 'dev-secret-key-0123456789',
               ENDPOINT 'dev-s3.classifyre-dev.svc:9000', URL_STYLE 'path', USE_SSL false)""")
con.execute("ATTACH 'host=odbc-smoke-postgres.classifyre-dev.svc dbname=metrics_lab user=admin password=admin' AS pg (TYPE postgres, READ_ONLY)")
for table in ("customers", "order_lines", "returns", "visits", "wide_daily"):
    con.execute(f"COPY (SELECT * FROM pg.shop.{table} ORDER BY 1) TO 's3://classifyre/metrics-lab/{table}.parquet' (FORMAT parquet)")
    print(table, con.execute(f"SELECT count(*) FROM 's3://classifyre/metrics-lab/{table}.parquet'").fetchone()[0])
PY
