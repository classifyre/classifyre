#!/usr/bin/env bash
# The SQL Server smoke test on the dev stack (see README.md):
#   development/warehouse-smoke/skaffold.sh          # set up and check
#   development/warehouse-smoke/skaffold.sh --check  # check only
set -euo pipefail
cd "$(dirname "$0")"
if [ "${1:-}" != "--check" ]; then
  docker compose -f ../lakehouse-lab/compose.warehouses.yaml up -d mssql
  kubectl --context k3d-classifyre apply -f ../lakehouse-lab/k8s-services.warehouses.yaml
  uv run -q --no-project --with pymssql python seed_mssql.py
  uv run -q --no-project --with 'psycopg[binary]' python seed_postgres.py
  ./iam.sh
fi
export WORKSPACE=qc5-lab ORG=qc5-lab KF_PASSWORD=${SMOKE_PASSWORD:-Qc5-Lab-Local-2026}
exec uv run -q --no-project --with httpx --with pyarrow --with 'psycopg[binary]' --with pymssql \
  python skaffold.py "$@"
