#!/usr/bin/env bash
#
# Updates a real install from the published release to the image under test
# with `upgrade` (docker/rootfs/opt/classifyre/upgrade.py), then breaks an
# update on purpose and checks it is undone, then does the same with a version
# that brings the next PostgreSQL major.
#
#   IMAGE=classifyre/all-in-one:local bash docker/scripts/upgrade-smoke.sh
#
# The old install is started the awkward way: the database on a volume Docker
# names itself, extra -e settings, other ports, a restart policy.
#
# Environment:
#   IMAGE      image to update to    (default classifyre/all-in-one:local)
#   FROM       release to start from (default classifyre/all-in-one:latest)
#   PORT       host port             (default 3400)
#   ONLY_UPDATE       1 to stop after the update from the release
#   PG_UPGRADE_IMAGE  image that converts the database
#                     (default classifyre/postgres-upgrade:develop)
#   BOOT_WAIT  seconds to wait for a boot (default 900)

set -euo pipefail

IMAGE="${IMAGE:-classifyre/all-in-one:local}"
FROM="${FROM:-classifyre/all-in-one:latest}"
PORT="${PORT:-3400}"
BOOT_WAIT="${BOOT_WAIT:-900}"
NAME=classifyre-upgrade-smoke
VOLUME=classifyre-upgrade-smoke-data
BROKEN=classifyre-upgrade-smoke-broken
NEXT=classifyre-upgrade-smoke-next
PG_UPGRADE_IMAGE="${PG_UPGRADE_IMAGE:-classifyre/postgres-upgrade:develop}"

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
ok()   { printf '    \033[32mok\033[0m  %s\n' "$*"; }
fail() { printf '    \033[31mFAIL\033[0m %s\n' "$*" >&2; exit 1; }

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOCKER_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ROOT="$(cd "${DOCKER_DIR}/.." && pwd)"
BASE="http://localhost:${PORT}"

TMP_DIR="$(mktemp -d)"
cleanup() {
  local code=$?
  [ "$code" -eq 0 ] || docker logs --tail 60 "${NAME}" >&2 2>&1 || true
  # The unnamed volumes go with the container (-v), the named one after it.
  docker rm -f -v "${NAME}" "${NAME}-previous" >/dev/null 2>&1 || true
  docker volume rm "${VOLUME}" >/dev/null 2>&1 || true
  docker rmi "${BROKEN}" "${NEXT}-broken" "${NEXT}" >/dev/null 2>&1 || true
  rm -f "${ROOT}/apps/e2e/.env"
  rm -rf "${TMP_DIR}"
  exit "$code"
}
trap cleanup EXIT

upgrade() { # upgrade <image> [args...]
  local image=$1; shift
  docker run --rm -v /var/run/docker.sock:/var/run/docker.sock "${image}" upgrade "${NAME}" "$@"
}

wait_ready() {
  for _ in $(seq 1 "$((BOOT_WAIT / 3))"); do
    docker exec "${NAME}" test -f /run/classifyre/bootstrap.ready 2>/dev/null \
      && curl -fsS -o /dev/null "${BASE}/api/ping" 2>/dev/null \
      && curl -fsS -o /dev/null "${BASE}/auth/ready/" 2>/dev/null && return 0
    sleep 3
  done
  fail "Classifyre was not ready in ${BOOT_WAIT}s"
}

PGVECTOR="$(bash "${ROOT}/scripts/check-postgres-versions.sh" pgvector)"
RUN="updocker$(date +%s)"
check_data() { # workspace, findings, semantic search, pgvector, as before
  [ "$(query 'SELECT v FROM upgrade_smoke')" = "before the update" ] || fail "data was lost"
  [ "$(settings)" = "${before}" ] || { diff <(echo "${before}") <(settings) || true; fail "settings changed"; }
  (cd "${ROOT}/apps/e2e" && SMOKE_RUN="${RUN}" SMOKE_AFTER_RESTART=1 SMOKE_KEEP_WORKSPACE=1 \
    SMOKE_EXPECT_PGVECTOR="${PGVECTOR}" bunx playwright test --grep @after-restart)
  local database version
  for database in $(query "SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate"); do
    version="$(docker exec "${NAME}" psql -U postgres -d "${database}" -tAc \
      "SELECT extversion FROM pg_extension WHERE extname = 'vector'")"
    [ -z "${version}" ] || [ "${version}" = "${PGVECTOR}" ] || fail "database ${database} still has pgvector ${version}"
  done
}
postgres_major() { echo $(( $(query 'SHOW server_version_num') / 10000 )); }
query() { docker exec "${NAME}" psql -U postgres -d classifyre_control -tAc "$1"; }

settings() { # everything an update has to carry over
  # Docker lists mounts in no fixed order.
  docker inspect "${NAME}" --format '{{range .Mounts}}{{println .Destination .Name}}{{end}}' | sort
  docker inspect "${NAME}" --format \
    '{{json .HostConfig.PortBindings}} {{.HostConfig.RestartPolicy.Name}} {{.HostConfig.ShmSize}}'
  docker inspect "${NAME}" --format '{{range .Config.Env}}{{println .}}{{end}}' \
    | grep -E '^(CLASSIFYRE_URL|SMOKE_NOTE)=' | sort
}

step "Starting ${FROM}"
docker rm -f -v "${NAME}" >/dev/null 2>&1 || true
docker run -d --name "${NAME}" --restart unless-stopped \
  -p "${PORT}:3000" --shm-size=1g \
  -e CLASSIFYRE_URL="${BASE}" \
  -e SMOKE_NOTE="two words = kept" \
  -v "${VOLUME}:/var/lib/classifyre" \
  -v "${DOCKER_DIR}/fixtures/smoke:/data/smoke:ro" \
  "${FROM}" >/dev/null
wait_ready
query "CREATE TABLE upgrade_smoke(v text); INSERT INTO upgrade_smoke VALUES ('before the update')" >/dev/null
before="$(settings)"
ok "old install is ready, started without -v for its database"

step "Seeding real workspace, scan findings and embeddings on ${FROM}"
SMOKE_TARGET=docker CONTAINER="${NAME}" BASE_URL="${BASE}" \
  bash "${ROOT}/scripts/smoke/seed.sh"
(cd "${ROOT}/apps/e2e" && SMOKE_TARGET=docker SMOKE_RUN="${RUN}" SMOKE_BEFORE_UPGRADE=1 SMOKE_KEEP_WORKSPACE=1 \
  bunx playwright test --grep @before-upgrade)
ok "workspace, findings and vector embeddings verified before upgrade"

step "Updating to ${IMAGE} (in place, no database copy by default)"
upgrade "${IMAGE}"
wait_ready
[ "$(docker inspect "${NAME}" --format '{{.Config.Image}}')" = "${IMAGE}" ] || fail "not running ${IMAGE}"
docker inspect "${NAME}-previous" >/dev/null 2>&1 && fail "the old container was left behind"
if docker exec "${NAME}" sh -c 'ls /var/lib/classifyre/backups/pgdata-*.tar.gz' >/dev/null 2>&1; then
  fail "default upgrade unexpectedly created a database copy"
fi
check_data
ok "new version runs in place with workspace, findings, semantic search and pgvector ${PGVECTOR} intact"
if [ "${ONLY_UPDATE:-0}" = 1 ]; then
  printf '\n\033[32mUpgrade smoke test passed\033[0m: %s -> %s\n' "${FROM}" "${IMAGE}"
  exit 0
fi

step "An update with --backup that wrecks the database is undone"
# A "new version" that damages the database and dies, as a bad migration would.
cat > "${TMP_DIR}/entrypoint.sh" <<'EOF'
#!/bin/sh
[ "$1" = "upgrade" ] && { shift; exec python3 -I /opt/classifyre/upgrade.py "$@"; }
rm -rf /var/lib/postgresql/data/base /var/lib/postgresql/data/global
exit 3
EOF
chmod 755 "${TMP_DIR}/entrypoint.sh"
printf 'FROM %s\nCOPY entrypoint.sh /entrypoint.sh\n' "${IMAGE}" > "${TMP_DIR}/Dockerfile"
docker build -q -t "${BROKEN}" "${TMP_DIR}" >/dev/null
if upgrade "${BROKEN}" --backup; then fail "a broken update reported success"; fi
wait_ready
[ "$(query 'SELECT v FROM upgrade_smoke')" = "before the update" ] || fail "data was not restored"
[ "$(settings)" = "${before}" ] || fail "settings changed on the way back"
[ "$(docker inspect "${NAME}" --format '{{.Config.Image}}')" = "${IMAGE}" ] || fail "not back on ${IMAGE}"
docker exec "${NAME}" sh -c 'ls /var/lib/classifyre/backups/pgdata-*.tar.gz' >/dev/null || fail "no database copy created with --backup"
ok "back on the previous version with the data as it was"

# ── The next PostgreSQL major version ─────────────────────────────────────────
upgrade_dockerfile="${DOCKER_DIR}/postgres-upgrade/Dockerfile"
current="$(postgres_major)"
next="$(sed -nE 's/^FROM postgres:([0-9]+)\..*/\1/p' "${upgrade_dockerfile}" | sort -n | tail -1)"
[ -n "${next}" ] || fail "cannot read the PostgreSQL versions in ${upgrade_dockerfile}"
if [ "${next}" = "${current}" ]; then
  printf '\n\033[32mUpgrade smoke test passed\033[0m: %s -> %s; %s has nothing newer than PostgreSQL %s\n' \
    "${FROM}" "${IMAGE}" "${upgrade_dockerfile}" "${current}"
  exit 0
fi

step "A version of Classifyre with PostgreSQL ${next}"
pgvector_next="$(sed -nE "s/^FROM (pgvector\/pgvector:[^ ]*-pg${next}-[^ ]*).*/\1/p" "${upgrade_dockerfile}")"
[ -n "${pgvector_next}" ] || fail "cannot read the pgvector of PostgreSQL ${next} in ${upgrade_dockerfile}"
cat > "${TMP_DIR}/Dockerfile" <<EOF
FROM ${pgvector_next} AS pgvector
FROM ${IMAGE}
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-${next} && rm -rf /var/lib/apt/lists/*
COPY --from=pgvector /usr/lib/postgresql/${next}/lib/vector.so /usr/lib/postgresql/${next}/lib/
COPY --from=pgvector /usr/share/postgresql/${next}/extension/vector* /usr/share/postgresql/${next}/extension/
ENV PG_MAJOR=${next}
EOF
docker build -q -t "${NEXT}" "${TMP_DIR}" >/dev/null
printf 'FROM %s\nCOPY entrypoint.sh /entrypoint.sh\n' "${NEXT}" > "${TMP_DIR}/Dockerfile"
docker build -q -t "${NEXT}-broken" "${TMP_DIR}" >/dev/null

step "Started by hand on the older database, it changes nothing and says what to do"
docker stop -t 120 "${NAME}" >/dev/null
if docker run --rm --volumes-from "${NAME}" -e CLASSIFYRE_URL="${BASE}" "${NEXT}" > "${TMP_DIR}/refused.log" 2>&1; then
  fail "it started on the database of PostgreSQL ${current}"
fi
grep "was made by PostgreSQL ${current}" "${TMP_DIR}/refused.log" \
  || { tail -20 "${TMP_DIR}/refused.log" >&2; fail "it did not say why it stopped"; }
docker start "${NAME}" >/dev/null
wait_ready
check_data
ok "the older version still starts, with its data"

step "PostgreSQL ${current} to ${next}, and the new version dies"
if upgrade "${NEXT}-broken" --pg-upgrade-image "${PG_UPGRADE_IMAGE}"; then fail "a broken update reported success"; fi
wait_ready
[ "$(postgres_major)" = "${current}" ] || fail "not back on PostgreSQL ${current}"
[ "$(docker inspect "${NAME}" --format '{{.Config.Image}}')" = "${IMAGE}" ] || fail "not back on ${IMAGE}"
check_data
ok "back on PostgreSQL ${current} by itself, without --backup"

step "PostgreSQL ${current} to ${next}"
upgrade "${NEXT}" --pg-upgrade-image "${PG_UPGRADE_IMAGE}"
wait_ready
[ "$(postgres_major)" = "${next}" ] || fail "PostgreSQL is $(postgres_major), not ${next}"
check_data
docker restart -t 120 "${NAME}" >/dev/null
wait_ready
check_data
ok "PostgreSQL ${next} with workspace, findings and semantic search intact, also after a restart"

printf '\n\033[32mUpgrade smoke test passed\033[0m: %s -> %s\n' "${FROM}" "${IMAGE}"
