#!/usr/bin/env bash
# PostgreSQL and pgvector are named in four places that have to agree: the
# database image, the image that upgrades between majors, the all-in-one image
# and the chart. Dependabot changes them; this fails CI when it did not reach
# all of them.
#
#   scripts/check-postgres-versions.sh              check
#   scripts/check-postgres-versions.sh pgvector     print the pgvector version
#                                                   (what the upgrade tests expect)
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
DATABASE="$ROOT/docker/postgres/Dockerfile"
UPGRADE="$ROOT/docker/postgres-upgrade/Dockerfile"
ALLINONE="$ROOT/docker/Dockerfile"

tags() { sed -nE "s|^FROM $1:([^ ]+).*|\\1|p" "$2"; }

pgvector=$(tags pgvector/pgvector "$DATABASE")
if [ "${1:-}" = pgvector ]; then
  echo "${pgvector%%-*}"
  exit 0
fi

failed=0
expect() { # expect <what> <found> <wanted>
  [ "$2" = "$3" ] && return 0
  echo "$1 is '${2}', but docker/postgres/Dockerfile says '${3}'." >&2
  failed=1
}

postgres=$(tags postgres "$DATABASE")
major=${postgres%%.*}
[ -n "$postgres" ] && [ -n "$pgvector" ] || { echo "Cannot read the versions in docker/postgres/Dockerfile" >&2; exit 1; }

expect "pgvector in docker/Dockerfile" "$(tags pgvector/pgvector "$ALLINONE")" "$pgvector"
expect "PG_MAJOR in docker/Dockerfile" "$(sed -n 's/^ARG PG_MAJOR=//p' "$ALLINONE")" "$major"
expect "The pgvector of docker/postgres/Dockerfile" "${pgvector#*-}" "pg${major}-${postgres#*-}"
expect "PostgreSQL ${major} in docker/postgres-upgrade/Dockerfile" "$(tags postgres "$UPGRADE" | grep "^${major}\\." || true)" "$postgres"
for tag in $(tags pgvector/pgvector "$UPGRADE"); do
  expect "pgvector ${tag} in docker/postgres-upgrade/Dockerfile" "${tag%%-*}" "${pgvector%%-*}"
done
# Both sort text by their operating system's rules, which indexes depend on.
expect "Ubuntu in docker/postgres-upgrade/Dockerfile" "$(tags ubuntu "$UPGRADE")" "$(tags ubuntu "$DATABASE")"
# The major the chart upgrades to is the one its database image runs.
expect "postgres.embedded.majorUpgrade.targetMajor in helm/classifyre/values.yaml" \
  "$(sed -nE 's/^      targetMajor: "([0-9]+)"$/\1/p' "$ROOT/helm/classifyre/values.yaml")" "$major"

[ "$failed" = 0 ] || exit 1
echo "PostgreSQL ${postgres} and pgvector ${pgvector%%-*} in every image and the chart."
