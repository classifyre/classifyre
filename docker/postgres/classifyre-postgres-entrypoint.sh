#!/usr/bin/env bash
# Wraps the official PostgreSQL docker-entrypoint.sh with a safe major-version
# guard: refuses to start against a data directory created by another major
# version, and refuses to initialise an empty PGDATA when an older major's
# cluster already exists on the same /var/lib/postgresql volume.
set -euo pipefail

pg_major="${PG_MAJOR:-}"
pgdata="${PGDATA:-}"

refuse_major_mismatch() {
  local found_major="$1"
  local found_dir="$2"
  cat >&2 <<EOF
ERROR: Refusing to start PostgreSQL ${pg_major}: found an existing PostgreSQL ${found_major} database in ${found_dir}.
Your data has NOT been modified or deleted.

To upgrade the embedded PostgreSQL major version safely:
  1. Take a backup first:
     kubectl exec -n <namespace> deploy/<release>-postgres -- pg_dumpall -U postgres > backup-pg${found_major}.sql
  2. Re-run Helm upgrade with major upgrade enabled:
     helm upgrade <release> ... --set postgres.embedded.majorUpgrade.enabled=true
     (Optional: --set postgres.embedded.majorUpgrade.mode=link for fast in-place hard-linked upgrade)
EOF
  exit 1
}

if [[ "${1:-}" == "postgres" || "${1:-}" == -* ]] && [[ -n "${pg_major}" && -n "${pgdata}" ]]; then
  if [[ -f "${pgdata}/PG_VERSION" ]]; then
    existing_major="$(tr -d '[:space:]' < "${pgdata}/PG_VERSION")"
    if [[ -n "${existing_major}" && "${existing_major}" != "${pg_major}" ]]; then
      refuse_major_mismatch "${existing_major}" "${pgdata}"
    fi
  else
    # PGDATA has not been initialised for this major yet. Check whether another
    # major's cluster already exists on the parent volume (/var/lib/postgresql),
    # so we never silently initialise an empty database next to existing data.
    parent_dir="/var/lib/postgresql"
    for candidate in "${parent_dir}"/*/docker/PG_VERSION "${parent_dir}/data/PG_VERSION"; do
      if [[ -f "${candidate}" ]]; then
        candidate_dir="$(dirname "${candidate}")"
        if [[ "${candidate_dir}" == "${pgdata}" ]]; then
          continue
        fi
        existing_major="$(tr -d '[:space:]' < "${candidate}")"
        if [[ -n "${existing_major}" && "${existing_major}" != "${pg_major}" ]]; then
          refuse_major_mismatch "${existing_major}" "${candidate_dir}"
        fi
      fi
    done
  fi
fi

exec docker-entrypoint.sh "$@"
