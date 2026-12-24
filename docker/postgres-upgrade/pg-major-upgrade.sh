#!/usr/bin/env bash
# Safe, resumable PostgreSQL major-version upgrade using `pg_upgrade`.
#
# Supports two volume layouts:
#   1. Helm layout (default): PG_PARENT_DIR=/var/lib/postgresql, clusters at
#      /var/lib/postgresql/<major>/docker (or legacy /var/lib/postgresql/data).
#      Writes into <target>.staging and atomically renames into <target>,
#      leaving the old directory untouched.
#   2. All-in-one in-place layout (PG_INPLACE_DATA=/var/lib/postgresql/data):
#      Volume is mounted directly on PGDATA. Stages into .pg-upgrade-new-<major>
#      inside the volume, runs pg_upgrade --check and pg_upgrade, then moves
#      old files to pgdata-pg<old>.bak and promotes the new cluster into place.
#
# Environment:
#   PG_TARGET_MAJOR   target PostgreSQL major version (default: 18)
#   PG_UPGRADE_MODE   "copy" (default, keeps full rollback copy) or "link" (--link)
#   PG_PARENT_DIR     parent volume mount in Helm layout (default: /var/lib/postgresql)
#   PG_TARGET_DATA    target PGDATA in Helm layout (default: ${PG_PARENT_DIR}/${PG_TARGET_MAJOR}/docker)
#   PG_INPLACE_DATA   when set, upgrade this mount point in place (all-in-one)
#   POSTGRES_USER     cluster superuser name (default: postgres)
set -euo pipefail

TARGET_MAJOR="${PG_TARGET_MAJOR:-18}"
MODE="${PG_UPGRADE_MODE:-copy}"
PARENT_DIR="${PG_PARENT_DIR:-/var/lib/postgresql}"
INPLACE_DATA="${PG_INPLACE_DATA:-}"
SUPERUSER="${POSTGRES_USER:-postgres}"

log()  { printf '==> [pg-major-upgrade] %s\n' "$*"; }
die()  { printf 'ERROR [pg-major-upgrade]: %s\n' "$*" >&2; exit 1; }

case "${MODE}" in
  copy|link) ;;
  *) die "Unsupported PG_UPGRADE_MODE='${MODE}' (must be 'copy' or 'link')" ;;
esac

# OpenShift arbitrary UID support (matches official postgres docker-entrypoint.sh)
setup_nss_wrapper() {
  local uid gid wrapper
  uid="$(id -u)"
  if getent passwd "${uid}" >/dev/null 2>&1; then
    return 0
  fi
  for wrapper in /usr/lib/*/libnss_wrapper.so /usr/lib/libnss_wrapper.so; do
    if [[ -s "${wrapper}" ]]; then
      gid="$(id -g)"
      NSS_WRAPPER_PASSWD="$(mktemp)"
      NSS_WRAPPER_GROUP="$(mktemp)"
      { grep -v -E '^postgres:' /etc/passwd || true; echo "postgres:x:${uid}:${gid}:PostgreSQL:${PARENT_DIR}:/bin/sh"; } > "${NSS_WRAPPER_PASSWD}"
      { grep -v -E '^postgres:' /etc/group || true; echo "postgres:x:${gid}:"; } > "${NSS_WRAPPER_GROUP}"
      export LD_PRELOAD="${wrapper}" NSS_WRAPPER_PASSWD NSS_WRAPPER_GROUP
      return 0
    fi
  done
}

cleanup_nss_wrapper() {
  if [[ -n "${NSS_WRAPPER_PASSWD:-}" ]]; then rm -f "${NSS_WRAPPER_PASSWD}"; fi
  if [[ -n "${NSS_WRAPPER_GROUP:-}" ]]; then rm -f "${NSS_WRAPPER_GROUP}"; fi
}

WORK_DIR=""
STAGING_DIR=""
cleanup() {
  local code=$?
  if [[ "${code}" -ne 0 && -n "${STAGING_DIR}" && -d "${STAGING_DIR}" ]]; then
    log "Upgrade did not complete; removing incomplete staging directory ${STAGING_DIR} (old data untouched)."
    rm -rf "${STAGING_DIR}" || true
  fi
  if [[ -n "${WORK_DIR}" && -d "${WORK_DIR}" ]]; then
    rm -rf "${WORK_DIR}" || true
  fi
  cleanup_nss_wrapper
  exit "${code}"
}
trap cleanup EXIT

setup_nss_wrapper

OLD_DATA=""
OLD_MAJOR=""
TARGET_DATA=""

if [[ -n "${INPLACE_DATA}" ]]; then
  if [[ ! -f "${INPLACE_DATA}/PG_VERSION" ]]; then
    log "Fresh volume (${INPLACE_DATA}/PG_VERSION not found); nothing to upgrade."
    exit 0
  fi
  OLD_DATA="${INPLACE_DATA}"
  OLD_MAJOR="$(tr -d '[:space:]' < "${OLD_DATA}/PG_VERSION")"
  if [[ "${OLD_MAJOR}" == "${TARGET_MAJOR}" ]]; then
    log "Database in ${OLD_DATA} is already PostgreSQL ${TARGET_MAJOR}; nothing to do."
    exit 0
  fi
  STAGING_DIR="${INPLACE_DATA}/.pg-upgrade-new-${TARGET_MAJOR}"
  TARGET_DATA="${INPLACE_DATA}"
else
  TARGET_DATA="${PG_TARGET_DATA:-${PARENT_DIR}/${TARGET_MAJOR}/docker}"
  if [[ -f "${TARGET_DATA}/PG_VERSION" ]]; then
    existing="$(tr -d '[:space:]' < "${TARGET_DATA}/PG_VERSION")"
    if [[ "${existing}" == "${TARGET_MAJOR}" ]]; then
      log "Database in ${TARGET_DATA} is already PostgreSQL ${TARGET_MAJOR}; nothing to do."
      exit 0
    fi
    die "Target directory ${TARGET_DATA} contains PostgreSQL ${existing}, expected ${TARGET_MAJOR}."
  fi

  # Find the existing cluster on the volume.
  for candidate in "${PARENT_DIR}"/*/docker/PG_VERSION "${PARENT_DIR}/data/PG_VERSION"; do
    if [[ -f "${candidate}" ]]; then
      OLD_DATA="$(dirname "${candidate}")"
      OLD_MAJOR="$(tr -d '[:space:]' < "${candidate}")"
      break
    fi
  done

  if [[ -z "${OLD_DATA}" ]]; then
    log "Fresh volume (no existing PG_VERSION under ${PARENT_DIR}); nothing to upgrade."
    exit 0
  fi
  if [[ "${OLD_MAJOR}" == "${TARGET_MAJOR}" ]]; then
    log "Database in ${OLD_DATA} is already PostgreSQL ${TARGET_MAJOR}; nothing to do."
    exit 0
  fi
  STAGING_DIR="${TARGET_DATA}.staging"
fi

if ! [[ "${OLD_MAJOR}" =~ ^[0-9]+$ && "${TARGET_MAJOR}" =~ ^[0-9]+$ ]]; then
  die "Invalid PostgreSQL major versions: old='${OLD_MAJOR}', target='${TARGET_MAJOR}'."
fi
if (( OLD_MAJOR > TARGET_MAJOR )); then
  die "Refusing to downgrade PostgreSQL from ${OLD_MAJOR} to ${TARGET_MAJOR}."
fi

OLD_BIN="/usr/lib/postgresql/${OLD_MAJOR}/bin"
NEW_BIN="/usr/lib/postgresql/${TARGET_MAJOR}/bin"
[[ -x "${OLD_BIN}/postgres" ]] || die "PostgreSQL ${OLD_MAJOR} binaries not present in ${OLD_BIN}."
[[ -x "${NEW_BIN}/pg_upgrade" ]] || die "PostgreSQL ${TARGET_MAJOR} binaries not present in ${NEW_BIN}."

# Clean any leftover incomplete staging directory from a previously killed run.
if [[ -e "${STAGING_DIR}" ]]; then
  log "Removing leftover incomplete staging directory ${STAGING_DIR}"
  rm -rf "${STAGING_DIR}"
fi

# 1. Check free disk space BEFORE modifying anything.
FS_CHECK_PATH="${INPLACE_DATA:-${PARENT_DIR}}"
used_kb="$(du -sk "${OLD_DATA}" | cut -f1)"
free_kb="$(df -Pk "${FS_CHECK_PATH}" | awk 'NR==2 {print $4}')"
if [[ "${MODE}" == "copy" ]]; then
  need_kb=$(( used_kb * 115 / 100 + 65536 ))
else
  need_kb=65536
fi
log "Disk check (${MODE} mode): database is $((used_kb / 1024)) MB, free is $((free_kb / 1024)) MB, need at least $((need_kb / 1024)) MB."
if (( free_kb < need_kb )); then
  die "Not enough free disk space on ${FS_CHECK_PATH} for PostgreSQL ${OLD_MAJOR} -> ${TARGET_MAJOR} (${MODE} mode): need $((need_kb / 1024)) MB, only $((free_kb / 1024)) MB free. Expand the volume or use link mode after taking a backup."
fi

# 2. Match data-page checksums setting of the existing cluster (pg_upgrade requires agreement).
checksum_version="$("${OLD_BIN}/pg_controldata" "${OLD_DATA}" | awk -F: '/Data page checksum version:/ {gsub(/[[:space:]]/, "", $2); print $2}')"
initdb_args=(--username="${SUPERUSER}" --encoding=UTF8 --auth-local=trust --auth-host=scram-sha-256)
if [[ "${checksum_version}" == "0" ]]; then
  initdb_args+=(--no-data-checksums)
else
  initdb_args+=(--data-checksums)
fi

log "Initialising PostgreSQL ${TARGET_MAJOR} staging cluster in ${STAGING_DIR} (checksums=${checksum_version:-default})…"
mkdir -p "${STAGING_DIR}"
chmod 0700 "${STAGING_DIR}"
"${NEW_BIN}/initdb" -D "${STAGING_DIR}" "${initdb_args[@]}" >/dev/null

# 3. Run read-only pg_upgrade --check first.
WORK_DIR="$(mktemp -d /tmp/pg-upgrade-work.XXXXXX)"
SOCKET_DIR="${WORK_DIR}/sock"
mkdir -p "${SOCKET_DIR}"
chmod 0700 "${SOCKET_DIR}"
cd "${WORK_DIR}"

upgrade_flags=(
  --old-bindir="${OLD_BIN}"
  --new-bindir="${NEW_BIN}"
  --old-datadir="${OLD_DATA}"
  --new-datadir="${STAGING_DIR}"
  --username="${SUPERUSER}"
  --socketdir="${SOCKET_DIR}"
)
if [[ "${MODE}" == "link" ]]; then
  upgrade_flags+=(--link)
fi

log "Running pg_upgrade --check (read-only verification)…"
if ! "${NEW_BIN}/pg_upgrade" "${upgrade_flags[@]}" --check; then
  die "pg_upgrade --check failed; your PostgreSQL ${OLD_MAJOR} data in ${OLD_DATA} was NOT modified."
fi

# 4. Run the real pg_upgrade.
log "Running pg_upgrade (${OLD_MAJOR} -> ${TARGET_MAJOR}, mode=${MODE})…"
if ! "${NEW_BIN}/pg_upgrade" "${upgrade_flags[@]}"; then
  die "pg_upgrade failed; your PostgreSQL ${OLD_MAJOR} data in ${OLD_DATA} is preserved."
fi

# 5. Carry over access rules and ALTER SYSTEM settings.
for cfg in pg_hba.conf pg_ident.conf postgresql.auto.conf; do
  if [[ -f "${OLD_DATA}/${cfg}" ]]; then
    cp -p "${OLD_DATA}/${cfg}" "${STAGING_DIR}/${cfg}"
  fi
done

# 6. Refresh optimizer statistics on the upgraded cluster (private Unix socket only).
log "Refreshing optimizer statistics (vacuumdb --all --analyze-in-stages)…"
"${NEW_BIN}/pg_ctl" -D "${STAGING_DIR}" -o "-c listen_addresses= -c unix_socket_directories=${SOCKET_DIR}" -l "${WORK_DIR}/pg-analyze.log" -w start >/dev/null
"${NEW_BIN}/vacuumdb" --host="${SOCKET_DIR}" --username="${SUPERUSER}" --all --analyze-in-stages >/dev/null
"${NEW_BIN}/pg_ctl" -D "${STAGING_DIR}" -m fast -w stop >/dev/null

# 7. Promote staging directory atomically, keeping the old data directory intact.
if [[ -n "${INPLACE_DATA}" ]]; then
  backup_dir="${INPLACE_DATA}/pgdata-pg${OLD_MAJOR}.bak"
  if [[ -e "${backup_dir}" ]]; then
    backup_dir="${INPLACE_DATA}/pgdata-pg${OLD_MAJOR}-$(date -u +%Y%m%d%H%M%S).bak"
  fi
  mkdir -p "${backup_dir}"
  chmod 0700 "${backup_dir}"
  staging_base="$(basename "${STAGING_DIR}")"
  backup_base="$(basename "${backup_dir}")"
  shopt -s dotglob nullglob
  for entry in "${INPLACE_DATA}"/*; do
    base="$(basename "${entry}")"
    case "${base}" in
      "${staging_base}"|"${backup_base}"|lost+found|pgdata-pg*.bak) continue ;;
    esac
    mv "${entry}" "${backup_dir}/"
  done
  for entry in "${STAGING_DIR}"/*; do
    mv "${entry}" "${INPLACE_DATA}/"
  done
  rmdir "${STAGING_DIR}"
  STAGING_DIR=""
  shopt -u dotglob nullglob
  log "PostgreSQL upgraded from ${OLD_MAJOR} to ${TARGET_MAJOR} in ${INPLACE_DATA}."
  log "Old PostgreSQL ${OLD_MAJOR} data was kept at ${backup_dir}."
  log "Once you have verified the upgrade, remove it with: rm -rf '${backup_dir}'"
else
  mkdir -p "$(dirname "${TARGET_DATA}")"
  mv "${STAGING_DIR}" "${TARGET_DATA}"
  STAGING_DIR=""
  log "PostgreSQL upgraded from ${OLD_MAJOR} to ${TARGET_MAJOR} in ${TARGET_DATA}."
  log "Old PostgreSQL ${OLD_MAJOR} data was kept at ${OLD_DATA}."
  log "Once you have verified the upgrade, remove it with:"
  log "  kubectl exec -n <namespace> deploy/<release>-postgres -- rm -rf '${OLD_DATA}'"
fi
