#!/usr/bin/env bash
# Tests PostgreSQL major upgrades on real clusters: copy and link, both volume
# layouts, kills at the worst moments, too little space, and the way back.
# The cases are in docker/postgres-upgrade/test/cases.sh.
#
#   IMAGE=classifyre/postgres-upgrade:develop bash docker/scripts/pg-upgrade-smoke.sh [case...]
#
# The two scripts under test come from this checkout, so they can be changed
# without building an image. LIVE_SCRIPTS=0 takes the upgrade script in the image.
set -euo pipefail

IMAGE="${IMAGE:-classifyre/postgres-upgrade:local}"
DOCKER_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

mounts=(
  -v "${DOCKER_DIR}/postgres-upgrade/test/cases.sh:/opt/pg-test/cases.sh:ro"
  -v "${DOCKER_DIR}/postgres/classifyre-postgres-entrypoint.sh:/opt/pg-test/classifyre-postgres-entrypoint.sh:ro"
)
if [[ "${LIVE_SCRIPTS:-1}" == 1 ]]; then
  mounts+=(-v "${DOCKER_DIR}/postgres-upgrade/pg-major-upgrade.sh:/usr/local/bin/pg-major-upgrade.sh:ro")
fi

# In memory: nothing stays behind, and /small is a disk that runs full.
exec docker run --rm --init --network none \
  --tmpfs /work:exec,uid=999,gid=999,mode=0700,size=3g \
  --tmpfs /small:uid=999,gid=999,mode=0700,size=100m \
  "${mounts[@]}" --entrypoint bash "${IMAGE}" /opt/pg-test/cases.sh "$@"
