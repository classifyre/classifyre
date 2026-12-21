#!/usr/bin/env bash
# Reads the Data Products workspace over the SQL gateway with psql, as Ana's
# BI connection (scoped to six products) and Vera's board-pack connection would.
# Needs: ./run.sh dataproducts.py connections (writes out/dataproducts-connections.json)
#        the gateway port-forward on localhost:25432, the image classifyre/bi-smoke-drivers:dev
set -euo pipefail
cd "$(dirname "$0")/.."
CONN=out/dataproducts-connections.json
field() { python3 -c "import json,sys; print(json.load(open('$CONN'))[sys.argv[1]][sys.argv[2]])" "$1" "$2"; }
DB=$(field _endpoint database)
psql_as() {  # psql_as <person> <sql>
  docker run --rm -i -v "$PWD/out/classifyre-sql-ca.crt:/ca.crt:ro" --entrypoint psql classifyre/bi-smoke-drivers:dev \
    "host=host.docker.internal port=25432 dbname=$DB user=$(field "$1" username) password=$(field "$1" password) sslmode=verify-ca sslrootcert=/ca.crt" \
    -v ON_ERROR_STOP=0 -P pager=off -c "$2" 2>&1 || true
}
echo "── Ana (Metabase connection): what the connection can see"
psql_as ana.petrovic "SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema LIKE 'products%' ORDER BY 1, 2"
echo "── Ana: revenue per country from the live product"
psql_as ana.petrovic "SELECT country, currency, sum(net_revenue) AS net_revenue FROM products.daily_store_sales.main GROUP BY 1, 2 ORDER BY 3 DESC"
echo "── Ana: Customer 360 rows, masked"
psql_as ana.petrovic "SELECT customer_id, full_name, email, phone, segment, net_revenue FROM products.customer_360.main LIMIT 3"
echo "── Ana: the pinned version beside main"
psql_as ana.petrovic "SELECT customer_id, customer_segment, support_tickets FROM products.customer_360.main_v2_0_0 LIMIT 2"
echo "── Ana: a raw table outside the connection (refused)"
psql_as ana.petrovic 'SELECT count(*) FROM "commerce.shop".orders'
echo "── Ana: a product not in the connection (refused)"
psql_as ana.petrovic "SELECT count(*) FROM products.executive_kpis.revenue"
echo "── Vera (board pack): the KPI pack"
psql_as vera.holzer "SELECT region, round(sum(net_revenue_eur)) AS net_revenue_eur FROM products.executive_kpis.revenue GROUP BY 1 ORDER BY 2 DESC"
