#!/usr/bin/env bash
# Runs a command with a PostgreSQL of its own, gone when the command ends:
#
#   scripts/with-postgres.sh <command> [args...]
#
# The same image the Helm chart installs, its data in memory and with no
# durability, so it starts in seconds and leaves nothing behind. The command
# gets DATABASE_URL and SQL_GATEWAY_CATALOG_PG_* (the SQL gateway's specs), and
# a superuser: the API makes a database and a role per tenant.
# Needs Docker and nothing else. PGIMAGE picks another image.
set -euo pipefail

[[ $# -gt 0 ]] || { sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

chart_image() {
  local root repo tag
  root="$(dirname "${BASH_SOURCE[0]}")/.."
  repo="$(awk '/^  embedded:/ {on=1} on && $1 == "repository:" {gsub(/"/, "", $2); print $2; exit}' "${root}/helm/classifyre/values.yaml")"
  tag="$(awk '/^  embedded:/ {on=1} on && $1 == "tag:" {gsub(/"/, "", $2); print $2; exit}' "${root}/helm/classifyre/values.yaml")"
  if [[ -n "${tag}" ]]; then
    printf '%s:%s\n' "${repo}" "${tag}"
    return 0
  fi
  sed -n 's|^FROM \(pgvector/pgvector:[^ ]*\) AS .*|\1|p' "${root}/docker/postgres/Dockerfile"
}
IMAGE="${PGIMAGE:-$(chart_image)}"
[[ "${IMAGE}" == */*:* ]] || { echo "No PostgreSQL image in helm/classifyre/values.yaml" >&2; exit 1; }

container="$(docker run --detach --rm --tmpfs /var/lib/postgresql \
  --env POSTGRES_USER=postgres --env POSTGRES_PASSWORD=postgres --env POSTGRES_DB=classifyre \
  --publish 127.0.0.1::5432 --shm-size 256m "${IMAGE}" \
  -c fsync=off -c synchronous_commit=off -c full_page_writes=off)"
trap 'docker rm --force --volumes "${container}" >/dev/null 2>&1 || true' EXIT

# Over TCP: while it sets itself up, the server listens on its socket only.
ready=false
for _ in $(seq 1 60); do
  if docker exec "${container}" pg_isready --quiet --host 127.0.0.1 --username postgres; then ready=true; break; fi
  sleep 1
done
${ready} || { docker logs "${container}" >&2; echo "PostgreSQL did not start" >&2; exit 1; }

port="$(docker port "${container}" 5432/tcp | head -n 1 | sed 's/.*://')"
echo "PostgreSQL (${IMAGE}) on 127.0.0.1:${port}"
export DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:${port}/classifyre"
export SQL_GATEWAY_CATALOG_PG_HOST=127.0.0.1 SQL_GATEWAY_CATALOG_PG_PORT="${port}" \
  SQL_GATEWAY_CATALOG_PG_USER=postgres SQL_GATEWAY_CATALOG_PG_PASSWORD=postgres
"$@"
