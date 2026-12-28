#!/usr/bin/env bash
# Reads the Data Product Examples over the SQL gateway, the way psql and a JDBC
# workbench (SQL Workbench/J, DBeaver, DataGrip) would.
# Needs: ./run.sh examples.py connections (writes out/examples-connections.json),
#        the gateway port-forward on localhost:25432, the image classifyre/bi-smoke-drivers:dev
set -euo pipefail
cd "$(dirname "$0")/.."
field() { python3 -c "import json,sys; print(json.load(open('out/examples-connections.json'))[sys.argv[1]][sys.argv[2]])" "$1" "$2"; }
DB=$(field _endpoint database)
as() {  # as <person> <program…>, the password through the environment so that ps does not show it
  local who=$1; shift
  PGUSER=$(field "$who" username) PGPASSWORD=$(field "$who" password) \
    docker run --rm -i -e PGUSER -e PGPASSWORD -e PGSSLMODE=verify-ca -e PGSSLROOTCERT=/ca.crt \
    -v "$PWD/out/classifyre-sql-ca.crt:/ca.crt:ro" -v "$PWD/clients/Workbench.java:/Workbench.java:ro" --entrypoint "$1" \
    classifyre/bi-smoke-drivers:dev "${@:2}"
}
psql_as() { as "$1" psql "host=host.docker.internal port=25432 dbname=$DB" -P pager=off -c "$2" 2>&1 || true; }

echo "── Ana, psql: what her login reaches"
psql_as ana.petrovic "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema LIKE 'products%' ORDER BY 1, 2"
echo "── Ana, psql: revenue per month"
psql_as ana.petrovic "SELECT * FROM products.sql_05_group_by_orders_per_month.main ORDER BY 1 DESC LIMIT 5"
echo "── Vera, psql: what the board looks at"
psql_as vera.holzer "SELECT * FROM products.workflow_12_monte_carlo_cash_flow.summary"
echo "── Ana, JDBC: what a workbench does"
as ana.petrovic java -cp /opt/bi-smoke/postgresql.jar /Workbench.java "jdbc:postgresql://host.docker.internal:25432/$DB"
