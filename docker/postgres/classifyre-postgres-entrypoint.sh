#!/usr/bin/env bash
# Runs before the official PostgreSQL docker-entrypoint.sh and refuses to start
# whenever a start would hide a database that is on the volume: made by another
# major version, in another folder, or newer than this one. PostgreSQL itself
# only notices the first; for the others it would make an empty database, or
# quietly go on with an outdated one.
#
# CLASSIFYRE_PG_ROLLBACK=true (postgres.embedded.majorUpgrade.rollback in the
# chart) goes back to this image's version after an upgrade in copy mode: the
# newer database is renamed, never deleted.
set -euo pipefail

pg_major="${PG_MAJOR:-}"
pgdata="${PGDATA:-}"
parent_dir="${PG_PARENT_DIR:-/var/lib/postgresql}"

refuse() { # refuse <what is wrong> <what to do, on stdin>
  {
    printf 'ERROR: PostgreSQL %s was not started: %s\n' "${pg_major}" "$1"
    printf 'Your data has NOT been changed or deleted.\n\n'
    cat
  } >&2
  exit 1
}

refuse_older() { # refuse_older <major> <dir>
  refuse "$2 holds a PostgreSQL $1 database, which has to be upgraded first." <<TEXT
Upgrade it with the chart's own job:
  1. Go back with 'helm rollback', and take a backup:
     kubectl exec deploy/<release>-postgres -- sh -c 'pg_dumpall -U "\$POSTGRES_USER"' > backup-pg$1.sql
  2. Upgrade again, adding:
     --set postgres.embedded.majorUpgrade.enabled=true
Guide: https://docs.classifyre.com/deployment/kubernetes/#postgresql-major-upgrades
TEXT
}

if [[ "${1:-}" == "postgres" || "${1:-}" == -* ]] && [[ -n "${pg_major}" && -n "${pgdata}" ]]; then
  if [[ -f "${pgdata}/PG_VERSION" ]]; then
    existing_major="$(tr -d '[:space:]' < "${pgdata}/PG_VERSION")"
    [[ "${existing_major}" == "${pg_major}" ]] || refuse_older "${existing_major}" "${pgdata}"
  fi

  case "${CLASSIFYRE_PG_ROLLBACK:-}" in 1|true|yes|on) rollback=1 ;; *) rollback=0 ;; esac

  for marker in "${parent_dir}"/*/docker/PG_VERSION "${parent_dir}/data/PG_VERSION" "${parent_dir}/PG_VERSION"; do
    [[ -f "${marker}" ]] || continue
    dir="$(dirname "${marker}")"
    [[ "${dir}" != "${pgdata}" ]] || continue
    major="$(tr -d '[:space:]' < "${marker}")"
    [[ "${major}" =~ ^[0-9]+$ ]] || continue

    if (( major > pg_major )); then
      if (( rollback )) && [[ -f "${pgdata}/PG_VERSION" ]]; then
        [[ -e "${pgdata}/global/pg_control" ]] || refuse \
          "${pgdata} was upgraded in link mode and shares its files with ${dir}." <<TEXT
Going back needs the backup you took before the upgrade. To use the newer
database, install the Classifyre version with PostgreSQL ${major} again.
TEXT
        aside="${dir}.rolled-back-$(date -u +%Y%m%d%H%M%S)"
        mv "${dir}" "${aside}"
        echo "Going back to PostgreSQL ${pg_major}: the PostgreSQL ${major} database was kept as ${aside}." >&2
        continue
      fi
      refuse "${dir} holds a newer database (PostgreSQL ${major})." <<TEXT
Starting here would continue with the data from before that upgrade.
  - To keep the newer database, use a Classifyre version with PostgreSQL ${major}.
    If you set postgres.embedded.majorUpgrade.targetMajor yourself, it must be the
    major version of postgres.embedded.image.
  - To go back and lose what was written since the upgrade, add
    --set postgres.embedded.majorUpgrade.rollback=true (the newer database is
    renamed, not deleted).
Guide: https://docs.classifyre.com/deployment/kubernetes/#postgresql-major-upgrades
TEXT
    fi

    # Older ones beside a database in use are what upgrades leave behind.
    [[ ! -f "${pgdata}/PG_VERSION" ]] || continue
    (( major == pg_major )) || refuse_older "${major}" "${dir}"
    refuse "${dir} already holds a PostgreSQL ${major} database, but this image keeps its own in ${pgdata}." <<TEXT
Move it there, with the database stopped:
  mkdir -p '$(dirname "${pgdata}")' && mv '${dir}' '${pgdata}'
TEXT
  done
fi

exec docker-entrypoint.sh "$@"
