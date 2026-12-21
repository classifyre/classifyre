#!/usr/bin/env bash
# Runs dbt on Bergfeld's models (seed/dbt/bergfeld) in the seed pod, as the data
# team's pipeline would. The pod must be up: KEEP=1 ./seed.sh dataproducts
#
#   development/showcase/dbt.sh build
#   development/showcase/dbt.sh run --select weekly_category_sales --vars '{drift: true}'
set -euo pipefail
cd "$(dirname "$0")"
NS=${NS:-showcase-sources}
k() { kubectl -n "$NS" "$@"; }
k get pod seed >/dev/null 2>&1 || { echo "no seed pod: run KEEP=1 ./seed.sh dataproducts first" >&2; exit 1; }
tar -C seed -cf - --exclude __pycache__ --exclude target --exclude logs . | k exec -i seed -- sh -c 'rm -rf /tmp/seed && mkdir /tmp/seed && tar -C /tmp/seed -xf -'
k exec seed -- sh -c 'cd /tmp/seed && ../v/bin/python dbt_run.py dbt/bergfeld dp_commerce "$@"' -- "$@"
