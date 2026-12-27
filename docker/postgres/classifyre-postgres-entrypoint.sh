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

# The C libraries (glibc) that sort text alike, so indexes made on one are right on
# the others: 2.36 is Debian 12, 2.41 Debian 13, 2.43 Ubuntu 26.04. Add a version
# only after comparing: /usr/share/i18n/locales/iso14651_t1_common has to be the
# same, and strings of every script have to sort alike. Otherwise customers have to
# REINDEX.
SAME_SORTING="2.36 2.41 2.43"

# PostgreSQL notes the C library each database was made with. With another one it
# warns on every connection and refuses CREATE DATABASE, which every new tenant
# needs. Where the sorting is the same, note the new one. template1, which new
# databases are copied from, gets none, as template0 has none from initdb: so they
# can also be made after going back to an image with the older library. A failure
# keeps nothing from starting: PostgreSQL then warns, as it would have.
accept_same_sorting() {
  local glibc list sql
  glibc="$(getconf GNU_LIBC_VERSION 2>/dev/null | cut -d' ' -f2)"
  [[ " ${SAME_SORTING} " == *" ${glibc} "* ]] || return 0
  list="${SAME_SORTING// /,}"
  sql="DO \$\$ DECLARE d record; BEGIN FOR d IN SELECT datname FROM pg_database WHERE datlocprovider = 'c' AND datcollversion = ANY ('{${list}}') AND pg_database_collation_actual_version(oid) = '${glibc}' AND datcollversion <> '${glibc}' LOOP EXECUTE format('ALTER DATABASE %I REFRESH COLLATION VERSION', d.datname); END LOOP; UPDATE pg_database SET datcollversion = NULL WHERE datname = 'template1' AND datlocprovider = 'c' AND datcollversion = '${glibc}'; END \$\$;"
  # Kubernetes (fsGroup) opens the folder to the group before every start, and
  # PostgreSQL refuses that; docker-entrypoint.sh does the same after this.
  chmod 00700 "${pgdata}" 2>/dev/null || true
  (
    # A single-user server asks for the name of its user, which an arbitrary user
    # ID (OpenShift) does not have: as in docker-entrypoint.sh.
    if ! getent passwd "$(id -u)" >/dev/null; then
      for wrapper in /usr/lib/*/libnss_wrapper.so; do
        [[ -s "${wrapper}" ]] || continue
        NSS_WRAPPER_PASSWD="$(mktemp)"; NSS_WRAPPER_GROUP="$(mktemp)"
        export LD_PRELOAD="${wrapper}" NSS_WRAPPER_PASSWD NSS_WRAPPER_GROUP
        printf 'postgres:x:%s:%s:PostgreSQL:%s:/bin/false\n' "$(id -u)" "$(id -g)" "${pgdata}" > "${NSS_WRAPPER_PASSWD}"
        printf 'postgres:x:%s:\n' "$(id -g)" > "${NSS_WRAPPER_GROUP}"
        trap 'rm -f "${NSS_WRAPPER_PASSWD}" "${NSS_WRAPPER_GROUP}"' EXIT
        break
      done
    fi
    printf '%s\n' "${sql}" | postgres --single -D "${pgdata}" template1 >/dev/null
  ) || echo "The versions of the sorting rules were not checked (above); PostgreSQL starts all the same." >&2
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

  [[ ! -f "${pgdata}/PG_VERSION" || "$(id -u)" == 0 ]] || accept_same_sorting
fi

exec docker-entrypoint.sh "$@"
