#!/usr/bin/env bash
# The SQL Server smoke test on the dev stack (see README.md):
#   development/warehouse-smoke/skaffold.sh          # set up and check
#   development/warehouse-smoke/skaffold.sh --check  # check only
#   development/warehouse-smoke/skaffold.sh --kit    # run smoke.py on the lab
set -euo pipefail
cd "$(dirname "$0")"
if [ "${1:-}" != "--check" ] && [ "${1:-}" != "--kit" ]; then
  docker compose -f ../lakehouse-lab/compose.warehouses.yaml up -d mssql
  kubectl --context k3d-classifyre apply -f ../lakehouse-lab/k8s-services.warehouses.yaml
  uv run -q --no-project --with pymssql python seed_mssql.py
  uv run -q --no-project --with 'psycopg[binary]' python seed_postgres.py
  ./iam.sh
fi
export WORKSPACE=qc5-lab ORG=qc5-lab KF_PASSWORD=${SMOKE_PASSWORD:-Qc5-Lab-Local-2026}
if [ "${1:-}" = "--kit" ]; then
  # The cloud kit on the lab's SQL Server, as the two people skaffold.py made.
  exec uv run -q --no-project --with httpx --with pyarrow python - <<'PY'
import os, subprocess, sys
sys.path.insert(0, "../kestrel-finch/setup")
from kf import token
env = {**os.environ, "ADMIN_TOKEN": token("qc5.admin"), "READER_TOKEN": token("qc5.reader")}
sys.exit(subprocess.call([sys.executable, "smoke.py", "--source", "mssql", "--yes",
                          "--join", "lab_tiers.public.tiers.customer_id"], env=env))
PY
fi
exec uv run -q --no-project --with httpx --with pyarrow --with 'psycopg[binary]' --with pymssql \
  python skaffold.py "$@"
