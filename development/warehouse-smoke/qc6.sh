#!/usr/bin/env bash
# Oracle, MongoDB, Excel, TimescaleDB, CockroachDB, Meilisearch and Neo4j on the
# dev stack (see README.md):
#   development/warehouse-smoke/qc6.sh          # start, seed, scan and check
#   development/warehouse-smoke/qc6.sh --check  # check only
set -euo pipefail
cd "$(dirname "$0")"
run() { uv run -q --no-project --with httpx --with pyarrow --with 'psycopg[binary]' --with pymongo \
  --with oracledb --with openpyxl --with boto3 --with neo4j python -u "$@"; }
if [ "${1:-}" != "--check" ]; then
  docker compose -f ../lakehouse-lab/compose.warehouses.yaml up -d --wait oracle mongo timescale cockroach
  kubectl --context k3d-classifyre apply -f ../lakehouse-lab/k8s-services.warehouses.yaml
  run seed_oracle.py & run seed_mongodb.py & run seed_relatives.py & wait
  ./iam.sh
fi
run qc6_sources.py "$@"
run qc6_documents.py "$@"
