#!/usr/bin/env bash
# PostgreSQL major-version upgrade with `pg_upgrade`, made so that a kill at any
# moment loses nothing: run it again and it goes on, or undo it.
#
# Two volume layouts:
#   Helm (default)    clusters at PG_PARENT_DIR/<major>/docker, or PG_PARENT_DIR/data.
#                     The new one is made beside the old one, which stays.
#   In place          PG_INPLACE_DATA is the volume itself (all-in-one image). The
#                     new cluster is made in a folder inside, then the files change
#                     places; the old ones stay in pgdata-pg<old>.bak.
#
# Environment:
#   PG_TARGET_MAJOR   the major to upgrade to (default 18)
#   PG_UPGRADE_MODE   copy  the old cluster stays complete, to go back to (default)
#                     link  both share their data files: seconds and almost no
#                           space, but no way back once the new version started
#   PG_UPGRADE_ACTION upgrade (default), or undo: put the old cluster back
#                     (in place only)
#   PG_PARENT_DIR     volume mount in the Helm layout (default /var/lib/postgresql)
#   PG_TARGET_DATA    new PGDATA in the Helm layout (default <parent>/<major>/docker)
#   PG_INPLACE_DATA   the volume, for the in-place layout
#   POSTGRES_USER     the cluster's superuser (default postgres)
#   PG_BIN_ROOT       where <major>/bin is (default /usr/lib/postgresql; for tests)
#
# How it survives a kill: a state file beside the data says which step was
# reached, written before the step starts.
#   transfer          pg_upgrade is running. The new cluster is worthless; the old
#                     one is complete (link: once pg_control has its name back).
#   converted         the new cluster is complete and must never be deleted: after a
#                     link, it is the only one that can still be started.
#   retire, install   in place: the files of the current cluster move to RETIRE, then
#                     those of SRC take their place.
set -euo pipefail

TARGET_MAJOR="${PG_TARGET_MAJOR:-18}"
MODE="${PG_UPGRADE_MODE:-copy}"
ACTION="${PG_UPGRADE_ACTION:-upgrade}"
PARENT_DIR="${PG_PARENT_DIR:-/var/lib/postgresql}"
INPLACE_DATA="${PG_INPLACE_DATA:-}"
SUPERUSER="${POSTGRES_USER:-postgres}"
BIN_ROOT="${PG_BIN_ROOT:-/usr/lib/postgresql}"

log()  { printf '==> [pg-major-upgrade] %s\n' "$*"; }
die()  { printf 'ERROR [pg-major-upgrade]: %s\n' "$*" >&2; exit 1; }

case "${MODE}" in
  copy|link) ;;
  *) die "Unsupported PG_UPGRADE_MODE='${MODE}' (must be 'copy' or 'link')" ;;
esac
case "${ACTION}" in
  upgrade) ;;
  undo) [[ -n "${INPLACE_DATA}" ]] || die "PG_UPGRADE_ACTION=undo needs PG_INPLACE_DATA" ;;
  *) die "Unsupported PG_UPGRADE_ACTION='${ACTION}' (must be 'upgrade' or 'undo')" ;;
esac
[[ "${TARGET_MAJOR}" =~ ^[0-9]+$ ]] || die "PG_TARGET_MAJOR='${TARGET_MAJOR}' is not a PostgreSQL major version."

if [[ -n "${INPLACE_DATA}" ]]; then
  TARGET_DATA="${INPLACE_DATA}"
  STAGING_DIR="${INPLACE_DATA}/.pg-upgrade-new-${TARGET_MAJOR}"
  STATE_FILE="${INPLACE_DATA}/.pg-upgrade-state"
else
  TARGET_DATA="${PG_TARGET_DATA:-${PARENT_DIR}/${TARGET_MAJOR}/docker}"
  STAGING_DIR="${TARGET_DATA}.staging"
  STATE_FILE="${TARGET_DATA}.upgrade-state"
fi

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

# ── State ─────────────────────────────────────────────────────────────────────

state() { # state <key>: empty when there is none
  [[ -f "${STATE_FILE}" ]] || return 0
  sed -n "s/^$1=//p" "${STATE_FILE}" | head -n 1
}

write_state() { # write_state KEY=value...
  printf '%s\n' "$@" > "${STATE_FILE}.new"
  sync "${STATE_FILE}.new"
  mv -f "${STATE_FILE}.new" "${STATE_FILE}"
  sync "$(dirname "${STATE_FILE}")"
}

clear_state() { rm -f "${STATE_FILE}" "${STATE_FILE}.new"; }

major_of() { tr -d '[:space:]' < "$1/PG_VERSION" 2>/dev/null || true; }

# `pg_upgrade --link` renames the old cluster's pg_control so nobody starts it by
# accident. Until the new cluster was started, giving it its name back is the
# documented way to use the old one again.
enable_old_cluster() { # enable_old_cluster <datadir>
  if [[ ! -e "$1/global/pg_control" && -e "$1/global/pg_control.old" ]]; then
    mv "$1/global/pg_control.old" "$1/global/pg_control"
  fi
}

control_value() { # control_value <bindir> <datadir> <label>
  LC_ALL=C "$1/pg_controldata" "$2" 2>/dev/null | sed -n "s/^$3:[[:space:]]*//p"
}

# Drops a new cluster that pg_upgrade did not finish.
discard_transfer() {
  log "An earlier upgrade stopped before it was finished; the old database is complete. Clearing the unfinished one."
  rm -rf "${STAGING_DIR}"
  enable_old_cluster "$(state OLD_DATA)"
  clear_state
}

# In place: the current files go to RETIRE, those in SRC take their place. Both
# loops go on where they were stopped.
swap_files() {
  local src retire entry base
  src="$(state SRC)"
  retire="$(state RETIRE)"
  [[ -n "${src}" && -n "${retire}" ]] || die "${STATE_FILE} is damaged; nothing was changed. Please report this."
  shopt -s dotglob nullglob
  if [[ "$(state PHASE)" == retire ]]; then
    mkdir -p "${retire}"
    chmod 0700 "${retire}"
    for entry in "${INPLACE_DATA}"/*; do
      base="${entry##*/}"
      case "${base}" in
        .pg-upgrade-*|pgdata-pg*|lost+found) continue ;;
      esac
      mv "${entry}" "${retire}/"
    done
    sync "${retire}" "${INPLACE_DATA}"
    write_state PHASE=install "OLD_MAJOR=$(state OLD_MAJOR)" "SRC=${src}" "RETIRE=${retire}"
  fi
  if [[ -d "${src}" ]]; then
    for entry in "${src}"/*; do
      mv "${entry}" "${INPLACE_DATA}/"
    done
    rmdir "${src}"
  fi
  shopt -u dotglob nullglob
  sync "${INPLACE_DATA}"
  clear_state
}

unused_name() { # unused_name <path> <suffix>
  local path="$1$2"
  [[ ! -e "${path}" ]] || path="$1-$(date -u +%Y%m%d%H%M%S)$2"
  printf '%s\n' "${path}"
}

# Puts a finished new cluster where the server looks for it.
promote() {
  local old_data old_major mode kept
  old_data="$(state OLD_DATA)"
  old_major="$(state OLD_MAJOR)"
  mode="$(state MODE)"
  if [[ -n "${INPLACE_DATA}" ]]; then
    kept="$(unused_name "${INPLACE_DATA}/pgdata-pg${old_major}" .bak)"
    write_state PHASE=retire "OLD_MAJOR=${old_major}" "SRC=${STAGING_DIR}" "RETIRE=${kept}"
    swap_files
  else
    kept="${old_data}"
    # Killed between the move and clearing the state, there is nothing to move.
    [[ ! -d "${STAGING_DIR}" ]] || mv "${STAGING_DIR}" "${TARGET_DATA}"
    sync "$(dirname "${TARGET_DATA}")"
    clear_state
  fi
  log "PostgreSQL upgraded from ${old_major} to ${TARGET_MAJOR} in ${TARGET_DATA}."
  if [[ "${mode}" == link ]]; then
    log "The old folder ${kept} shares its files with the new database and cannot be started any more. Going back needs your backup."
  else
    log "The PostgreSQL ${old_major} database is still complete in ${kept}."
  fi
  log "Once you have verified the upgrade, free its space with: rm -rf '${kept}'"
}

# ── Undo (in place) ───────────────────────────────────────────────────────────

undo() {
  local kept current
  case "$(state PHASE)" in
    transfer) discard_transfer; return 0 ;;
    converted)
      rm -rf "${STAGING_DIR}"
      enable_old_cluster "$(state OLD_DATA)"
      clear_state
      log "Nothing had changed places yet; the old database is as it was."
      return 0 ;;
    # Forward first: half of two clusters in one folder cannot be told apart.
    retire|install) swap_files ;;
  esac
  current="$(major_of "${INPLACE_DATA}")"
  if [[ "${current}" != "${TARGET_MAJOR}" ]]; then
    log "The database is PostgreSQL ${current:-(none)}; there is nothing to undo."
    return 0
  fi
  kept="$(find "${INPLACE_DATA}" -mindepth 1 -maxdepth 1 -type d -name 'pgdata-pg*.bak' -printf '%T@ %p\n' | sort -rn | head -n 1 | cut -d' ' -f2-)"
  [[ -n "${kept}" ]] || die "There is no older database in ${INPLACE_DATA} to go back to."
  if [[ ! -e "${kept}/global/pg_control" ]]; then
    # A link. Its files are shared: fine as long as only pg_upgrade had them.
    [[ -e "${INPLACE_DATA}/.pg-upgrade-linked" ]] \
      && [[ "$(control_checkpoint "${INPLACE_DATA}")" == "$(cat "${INPLACE_DATA}/.pg-upgrade-linked")" ]] \
      || die "PostgreSQL ${TARGET_MAJOR} has already used the files it shares with ${kept}. Going back needs your backup."
    enable_old_cluster "${kept}"
    rm -f "${INPLACE_DATA}/.pg-upgrade-linked"
  fi
  write_state PHASE=retire "OLD_MAJOR=$(major_of "${kept}")" "SRC=${kept}" "RETIRE=$(unused_name "${INPLACE_DATA}/pgdata-pg${TARGET_MAJOR}" .undone)"
  swap_files
  log "PostgreSQL $(major_of "${INPLACE_DATA}") is back in ${INPLACE_DATA}. The newer database was kept beside it as pgdata-pg${TARGET_MAJOR}*.undone."
}

# Changes with every start and stop of a server on that cluster.
control_checkpoint() {
  control_value "${BIN_ROOT}/${TARGET_MAJOR}/bin" "$1" "Latest checkpoint location"
}

# ── Finding the old cluster ───────────────────────────────────────────────────

# The newest one below the target. Older ones stay behind on purpose after an
# upgrade; starting from one of them would bring back old data.
find_old_cluster() { # sets OLD_DATA and OLD_MAJOR
  local marker dir major
  OLD_DATA="" OLD_MAJOR=0
  for marker in "${PARENT_DIR}"/*/docker/PG_VERSION "${PARENT_DIR}/data/PG_VERSION"; do
    [[ -f "${marker}" ]] || continue
    dir="$(dirname "${marker}")"
    [[ "${dir}" != "${TARGET_DATA}" ]] || continue
    major="$(major_of "${dir}")"
    [[ "${major}" =~ ^[0-9]+$ ]] || die "${marker} does not hold a PostgreSQL major version."
    (( major <= TARGET_MAJOR )) || die "Refusing to downgrade: ${dir} holds a PostgreSQL ${major} database, newer than ${TARGET_MAJOR}."
    if (( major > OLD_MAJOR )); then
      OLD_DATA="${dir}"
      OLD_MAJOR="${major}"
    fi
  done
}

# ── Go ────────────────────────────────────────────────────────────────────────

WORK_DIR=""
cleanup() {
  local code=$?
  # Only an unfinished new cluster may go. `converted` and later never.
  if (( code != 0 )); then
    case "$(state PHASE)" in
      transfer) discard_transfer || true ;;
      "") [[ ! -d "${STAGING_DIR}" ]] || rm -rf "${STAGING_DIR}" || true ;;
    esac
  fi
  [[ -z "${WORK_DIR}" ]] || rm -rf "${WORK_DIR}" || true
  [[ -z "${NSS_WRAPPER_PASSWD:-}" ]] || rm -f "${NSS_WRAPPER_PASSWD}" "${NSS_WRAPPER_GROUP}"
  exit "${code}"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

setup_nss_wrapper

if [[ "${ACTION}" == undo ]]; then
  undo
  exit 0
fi

case "$(state PHASE)" in
  "") ;;
  transfer) discard_transfer ;;
  converted) log "Finishing an upgrade that was interrupted."; promote; exit 0 ;;
  retire|install) log "Finishing an upgrade that was interrupted."; swap_files ;;
  *) die "${STATE_FILE} is damaged; nothing was changed. Please report this." ;;
esac

if [[ -n "${INPLACE_DATA}" ]]; then
  OLD_DATA="${INPLACE_DATA}"
  OLD_MAJOR="$(major_of "${OLD_DATA}")"
  if [[ -z "${OLD_MAJOR}" ]]; then
    log "New volume (no ${INPLACE_DATA}/PG_VERSION); nothing to upgrade."
    exit 0
  fi
  [[ "${OLD_MAJOR}" =~ ^[0-9]+$ ]] || die "${OLD_DATA}/PG_VERSION does not hold a PostgreSQL major version."
else
  find_old_cluster
  if [[ -f "${TARGET_DATA}/PG_VERSION" ]]; then
    existing="$(major_of "${TARGET_DATA}")"
    [[ "${existing}" == "${TARGET_MAJOR}" ]] || die "Target directory ${TARGET_DATA} contains PostgreSQL ${existing}, expected ${TARGET_MAJOR}."
    # Somebody went back to the old version and worked there.
    if [[ -n "${OLD_DATA}" && "${OLD_DATA}/global/pg_control" -nt "${TARGET_DATA}/global/pg_control" ]]; then
      die "The PostgreSQL ${OLD_MAJOR} database in ${OLD_DATA} was used after the one in ${TARGET_DATA} was made, so ${TARGET_MAJOR} would start with outdated data. Nothing was changed. To upgrade it again, rename ${TARGET_DATA}; to keep the ${TARGET_MAJOR} database, rename ${OLD_DATA}."
    fi
    log "Database in ${TARGET_DATA} is already PostgreSQL ${TARGET_MAJOR}; nothing to do."
    exit 0
  fi
  if [[ -z "${OLD_DATA}" ]]; then
    log "New volume (no database under ${PARENT_DIR}); nothing to upgrade."
    exit 0
  fi
fi

if (( OLD_MAJOR == TARGET_MAJOR )); then
  log "Database in ${OLD_DATA} is already PostgreSQL ${TARGET_MAJOR}; nothing to do."
  exit 0
fi
(( OLD_MAJOR < TARGET_MAJOR )) || die "Refusing to downgrade PostgreSQL from ${OLD_MAJOR} to ${TARGET_MAJOR}."

OLD_BIN="${BIN_ROOT}/${OLD_MAJOR}/bin"
NEW_BIN="${BIN_ROOT}/${TARGET_MAJOR}/bin"
[[ -x "${OLD_BIN}/postgres" ]] || die "This image cannot upgrade from PostgreSQL ${OLD_MAJOR} (no ${OLD_BIN}). Upgrade to a Classifyre version in between first."
[[ -x "${NEW_BIN}/pg_upgrade" ]] || die "This image cannot upgrade to PostgreSQL ${TARGET_MAJOR} (no ${NEW_BIN})."

if [[ ! -e "${OLD_DATA}/global/pg_control" ]]; then
  die "${OLD_DATA} was already upgraded in link mode and cannot be started any more. Restore your backup."
fi

# No state file, so whatever is here was never finished.
rm -rf "${STAGING_DIR}"

# 1. Free space, before anything is written.
used_kb="$(du -sk --exclude='pgdata-pg*' "${OLD_DATA}" | cut -f1)"
free_kb="$(df -Pk "${INPLACE_DATA:-${PARENT_DIR}}" | awk 'NR==2 {print $4}')"
if [[ "${MODE}" == copy ]]; then
  need_kb=$(( used_kb * 115 / 100 + 65536 ))
else
  # Tables are shared, but every database gets a new catalog, and making
  # them writes up to 1 GB of WAL. Files numbered below 16384 are catalog.
  catalog_kb="$(find "${OLD_DATA}/base" "${OLD_DATA}/global" -type f -printf '%f %k\n' \
    | awk '{split($1, n, /[._]/); if (n[1] !~ /^[0-9]+$/ || n[1] + 0 < 16384) kb += $2} END {print kb + 0}')"
  need_kb=$(( catalog_kb * 120 / 100 + (used_kb < 1048576 ? used_kb : 1048576) + 65536 ))
fi
log "Disk check (${MODE} mode): database is $((used_kb / 1024)) MB, free is $((free_kb / 1024)) MB, need at least $((need_kb / 1024)) MB."
if (( free_kb < need_kb )); then
  hint="Make the volume larger"
  [[ "${MODE}" == link ]] || hint+=", or take a backup and use link mode"
  die "Not enough free disk space for PostgreSQL ${OLD_MAJOR} -> ${TARGET_MAJOR} (${MODE} mode): need $((need_kb / 1024)) MB, only $((free_kb / 1024)) MB free. ${hint}. Nothing was changed."
fi

WORK_DIR="$(mktemp -d /tmp/pg-upgrade-work.XXXXXX)"
SOCKET_DIR="${WORK_DIR}/sock"
mkdir -m 0700 "${SOCKET_DIR}"
cd "${WORK_DIR}"

server() { # server <bindir> <datadir> start|stop
  if [[ "$3" == start ]]; then
    "$1/pg_ctl" -D "$2" -l "${WORK_DIR}/server.log" -w -t 3600 \
      -o "-c listen_addresses= -c unix_socket_directories=${SOCKET_DIR}" start >/dev/null
  else
    "$1/pg_ctl" -D "$2" -m fast -w -t 3600 stop >/dev/null
  fi
}

# PostgreSQL does not start on a data folder its group can write to, and a volume
# with `fsGroup` gets that right from Kubernetes at every mount.
# docker-entrypoint.sh takes it away again before each start; here nobody has.
chmod 0700 "${OLD_DATA}" || log "Cannot take the group's rights from ${OLD_DATA}."

# The reason pg_upgrade gives is in files that go with the unfinished cluster.
show_upgrade_logs() {
  local file
  while IFS= read -r file; do
    printf -- '--- %s\n' "${file##*/}" >&2
    tail -n 20 "${file}" >&2 || true
  done < <(find "${STAGING_DIR}/pg_upgrade_output.d" -type f \( -name '*.log' -o -name '*.txt' \) -size +0 2>/dev/null)
}

# 2. pg_upgrade takes only a cluster that was shut down cleanly. After a kill,
#    let its own version replay the log first, as a normal start would.
cluster_state="$(control_value "${OLD_BIN}" "${OLD_DATA}" "Database cluster state")"
if [[ "${cluster_state}" != "shut down" ]]; then
  log "PostgreSQL ${OLD_MAJOR} was not shut down cleanly (${cluster_state:-unknown}); recovering it first…"
  if ! server "${OLD_BIN}" "${OLD_DATA}" start; then
    tail -n 20 "${WORK_DIR}/server.log" >&2 || true
    die "PostgreSQL ${OLD_MAJOR} cannot recover its database. Start Classifyre with the previous version and look at the database's log."
  fi
  server "${OLD_BIN}" "${OLD_DATA}" stop
fi

# 3. The new, empty cluster, with the settings pg_upgrade needs to be equal.
checksums="$(control_value "${OLD_BIN}" "${OLD_DATA}" "Data page checksum version")"
segment="$(control_value "${OLD_BIN}" "${OLD_DATA}" "Bytes per WAL segment")"
initdb_args=(--username="${SUPERUSER}" --encoding=UTF8 --auth-local=trust --auth-host=scram-sha-256
  --wal-segsize="$(( segment / 1048576 ))")
if [[ "${checksums}" == 0 ]]; then
  initdb_args+=(--no-data-checksums)
else
  initdb_args+=(--data-checksums)
fi
log "Creating the PostgreSQL ${TARGET_MAJOR} cluster in ${STAGING_DIR}…"
mkdir -p "${STAGING_DIR}"
chmod 0700 "${STAGING_DIR}"
"${NEW_BIN}/initdb" -D "${STAGING_DIR}" "${initdb_args[@]}" >/dev/null

# initdb writes what it finds in this image into postgresql.conf. The server runs
# in another one, which may not have these locales: keep what the database had.
{
  echo
  echo "# As in the PostgreSQL ${OLD_MAJOR} database this one was made from"
  for name in lc_messages lc_monetary lc_numeric lc_time default_text_search_config datestyle timezone log_timezone; do
    value="$("${OLD_BIN}/postgres" -D "${OLD_DATA}" -C "${name}")" \
      || die "PostgreSQL ${OLD_MAJOR} does not accept its settings here (above). Nothing was changed."
    printf "%s = '%s'\n" "${name}" "${value//\'/\'\'}"
  done
} >> "${STAGING_DIR}/postgresql.conf"
for name in lc_messages lc_monetary lc_numeric lc_time; do
  # The last line counts, but every line is checked.
  sed -i "0,/^${name} = /{/^${name} = /d}" "${STAGING_DIR}/postgresql.conf"
done

# ALTER SYSTEM settings, tried on the new version while nothing depends on it: one
# it no longer knows would keep it from starting.
if [[ -f "${OLD_DATA}/postgresql.auto.conf" ]]; then
  cp "${STAGING_DIR}/postgresql.auto.conf" "${WORK_DIR}/auto.conf"
  cp "${OLD_DATA}/postgresql.auto.conf" "${STAGING_DIR}/postgresql.auto.conf"
  if ! "${NEW_BIN}/postgres" -D "${STAGING_DIR}" -C server_version >/dev/null 2>"${WORK_DIR}/settings.log"; then
    cat "${WORK_DIR}/settings.log" >&2
    die "PostgreSQL ${TARGET_MAJOR} does not accept a setting made with ALTER SYSTEM (above). Remove it on the old version with ALTER SYSTEM RESET, then upgrade again. Nothing was changed."
  fi
  cp "${WORK_DIR}/auto.conf" "${STAGING_DIR}/postgresql.auto.conf"
fi

upgrade_flags=(
  --old-bindir="${OLD_BIN}"
  --new-bindir="${NEW_BIN}"
  --old-datadir="${OLD_DATA}"
  --new-datadir="${STAGING_DIR}"
  --username="${SUPERUSER}"
  --socketdir="${SOCKET_DIR}"
)
[[ "${MODE}" == copy ]] || upgrade_flags+=(--link)

# 4. A check that changes nothing, then the conversion.
log "Checking the database (pg_upgrade --check)…"
"${NEW_BIN}/pg_upgrade" "${upgrade_flags[@]}" --check \
  || { show_upgrade_logs; die "The check failed (above). Your PostgreSQL ${OLD_MAJOR} database was not changed."; }

details=("MODE=${MODE}" "OLD_DATA=${OLD_DATA}" "OLD_MAJOR=${OLD_MAJOR}")
log "Converting PostgreSQL ${OLD_MAJOR} to ${TARGET_MAJOR} (${MODE} mode)…"
write_state PHASE=transfer "${details[@]}"
"${NEW_BIN}/pg_upgrade" "${upgrade_flags[@]}" \
  || { show_upgrade_logs; die "The conversion failed (above). Your PostgreSQL ${OLD_MAJOR} database is still there."; }

# 5. Access rules and ALTER SYSTEM settings go along. A changed postgresql.conf
#    is only kept for reading: its lines belong to the old version.
for cfg in pg_hba.conf pg_ident.conf postgresql.auto.conf; do
  [[ ! -f "${OLD_DATA}/${cfg}" ]] || cp -p "${OLD_DATA}/${cfg}" "${STAGING_DIR}/${cfg}"
done
[[ ! -f "${OLD_DATA}/postgresql.conf" ]] || cp -p "${OLD_DATA}/postgresql.conf" "${STAGING_DIR}/postgresql.conf.pg${OLD_MAJOR}"

if [[ "${MODE}" == copy ]]; then
  # The new cluster shares nothing with the old one: prove that it starts while
  # going back costs nothing. pg_upgrade brings the statistics along; this
  # fills in what it could not.
  log "Starting PostgreSQL ${TARGET_MAJOR} once and completing its statistics…"
  if ! server "${NEW_BIN}" "${STAGING_DIR}" start; then
    tail -n 20 "${WORK_DIR}/server.log" >&2 || true
    die "The new cluster does not start. Your PostgreSQL ${OLD_MAJOR} database was not changed."
  fi
  "${NEW_BIN}/vacuumdb" --host="${SOCKET_DIR}" --username="${SUPERUSER}" --all --analyze-in-stages --missing-stats-only >/dev/null \
    || log "Some statistics are missing; autovacuum will collect them."
  server "${NEW_BIN}" "${STAGING_DIR}" stop
elif [[ -n "${INPLACE_DATA}" ]]; then
  # Not started: from the first start on, the old cluster's files are changed.
  # This is how `undo` knows whether that happened.
  control_checkpoint "${STAGING_DIR}" > "${STAGING_DIR}/.pg-upgrade-linked"
fi

# 6. From here on the new cluster is the database.
sync
write_state PHASE=converted "${details[@]}"
promote
