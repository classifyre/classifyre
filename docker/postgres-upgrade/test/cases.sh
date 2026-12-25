#!/usr/bin/env bash
# What a PostgreSQL major upgrade must survive. Runs inside the
# classifyre/postgres-upgrade image, which holds both majors:
# docker/scripts/pg-upgrade-smoke.sh starts it.
#
#   cases.sh [case...]     all of them without arguments
#
# Every case makes a real PostgreSQL 18 cluster with a role, a second database,
# access rules, ALTER SYSTEM settings and an HNSW index, and ends by asking a
# running server for that data. The kills are SIGKILL: no trap gets to run.
set -uo pipefail

UPGRADE="${UPGRADE_SCRIPT:-/usr/local/bin/pg-major-upgrade.sh}"
GUARD="${GUARD_SCRIPT:-/opt/pg-test/classifyre-postgres-entrypoint.sh}"
OLD="${OLD_MAJOR:-18}"
NEW="${NEW_MAJOR:-19}"
OLD_BIN="/usr/lib/postgresql/${OLD}/bin"
NEW_BIN="/usr/lib/postgresql/${NEW}/bin"
WORK="${WORK:-/work}"
SMALL="${SMALL:-/small}"
ROOT="${WORK}/volume"
SOCK="${WORK}/sock"
LOG="${WORK}/case.log"
USER_NAME=postgres

fail() { printf '    FAIL %s\n' "$*"; sed 's/^/      | /' "${LOG}" | tail -25; exit 1; }

# ── A cluster with data ───────────────────────────────────────────────────────

start() { # start <bin> <datadir>
  chmod 0700 "$2"  # as docker-entrypoint.sh does
  "$1/pg_ctl" -D "$2" -l "${WORK}/server.log" -w -t 60 \
    -o "-c listen_addresses= -c unix_socket_directories=${SOCK}" start >>"${LOG}" 2>&1
}
stop() { "$1/pg_ctl" -D "$2" -m fast -w stop >>"${LOG}" 2>&1; }
sql() { "${NEW_BIN}/psql" -h "${SOCK}" -U "${USER_NAME}" -d "${1}" -v ON_ERROR_STOP=1 -qtAc "$2" 2>>"${LOG}"; }

make_old() { # make_old <datadir> [initdb args]
  local dir="$1"; shift
  mkdir -p "${dir}" && chmod 0700 "${dir}"
  "${OLD_BIN}/initdb" -D "${dir}" --username="${USER_NAME}" --encoding=UTF8 --auth=trust "$@" >>"${LOG}" 2>&1 \
    || fail "initdb of the old cluster"
  start "${OLD_BIN}" "${dir}" || fail "start of the old cluster"
  sql postgres "CREATE ROLE tenant LOGIN PASSWORD 'kept'" || fail "seed role"
  sql postgres "CREATE DATABASE tenant OWNER tenant" || fail "seed database"
  sql tenant "CREATE EXTENSION vector;
    CREATE TABLE docs(id int PRIMARY KEY, vec vector(16));
    INSERT INTO docs SELECT i, (SELECT array_agg(sin(i * j))::vector(16) FROM generate_series(1, 16) j)
      FROM generate_series(1, 600) i;
    CREATE INDEX docs_hnsw ON docs USING hnsw (vec vector_cosine_ops);" || fail "seed vectors"
  sql postgres "ALTER SYSTEM SET work_mem = '7MB'" || fail "seed setting"
  stop "${OLD_BIN}" "${dir}"
  echo "# rule of the customer" >> "${dir}/pg_hba.conf"
}

NEAREST="SET enable_seqscan = off; SELECT string_agg(id::text, ',') FROM (SELECT id FROM docs ORDER BY vec <=> (SELECT vec FROM docs WHERE id = 7) LIMIT 5) n"

check_data() { # check_data <bin> <datadir> <major>: starts it, asks for everything
  [[ "$(cat "$2/PG_VERSION" 2>/dev/null)" == "$3" ]] || fail "$2 is not PostgreSQL $3"
  start "$1" "$2" || { tail -5 "${WORK}/server.log" >> "${LOG}"; fail "PostgreSQL $3 does not start on $2"; }
  [[ "$(sql tenant 'SELECT count(*) FROM docs')" == "${ROWS:-600}" ]] || fail "rows are missing"
  [[ "$(sql tenant "${NEAREST}")" == 7,* ]] || fail "the vector index finds something else"
  [[ "$(sql postgres "SELECT rolcanlogin FROM pg_roles WHERE rolname = 'tenant'")" == t ]] || fail "the role is gone"
  [[ "$(sql postgres 'SHOW work_mem')" == 7MB ]] || fail "ALTER SYSTEM settings are gone"
  grep -q "rule of the customer" "$2/pg_hba.conf" || fail "the access rules are gone"
  sql tenant "INSERT INTO docs SELECT 100000, vec FROM docs WHERE id = 1; DELETE FROM docs WHERE id = 100000" \
    || fail "cannot write"
  stop "$1" "$2"
}

# ── Running the upgrade ───────────────────────────────────────────────────────

# What the kubelet does to a volume with `fsGroup` before every start of a pod.
as_kubelet_mounts() {
  chmod -R ug+rwX "${ROOT}"
  find "${ROOT}" -type d -exec chmod g+s {} +
}

helm_upgrade() { # helm_upgrade <mode> [VAR=value...]
  local mode="$1"; shift
  as_kubelet_mounts
  env PG_TARGET_MAJOR="${NEW}" PG_UPGRADE_MODE="${mode}" PG_PARENT_DIR="${ROOT}" "$@" bash "${UPGRADE}" >>"${LOG}" 2>&1
}
inplace_upgrade() { # inplace_upgrade <mode> [VAR=value...]
  local mode="$1"; shift
  env PG_TARGET_MAJOR="${NEW}" PG_UPGRADE_MODE="${mode}" PG_INPLACE_DATA="${ROOT}" "$@" bash "${UPGRADE}" >>"${LOG}" 2>&1
}

# Binaries where pg_upgrade kills the script that called it: before it starts,
# or once it has converted everything.
killing_pg_upgrade() { # killing_pg_upgrade <before|after>
  local root="${WORK}/bin-$1" real="${NEW_BIN}/pg_upgrade" major
  for major in "${OLD}" "${NEW}"; do
    mkdir -p "${root}/${major}/bin"
    ln -sf "/usr/lib/postgresql/${major}/bin/"* "${root}/${major}/bin/"
  done
  rm "${root}/${NEW}/bin/pg_upgrade"
  {
    echo '#!/usr/bin/env bash'
    echo "for arg in \"\$@\"; do [[ \"\${arg}\" == --check ]] && exec '${real}' \"\$@\"; done"
    [[ "$1" == before ]] || echo "'${real}' \"\$@\""
    # What pg_upgrade --link does to the old cluster before it links files.
    [[ "$1" != before ]] || echo "for arg in \"\$@\"; do [[ \"\${arg}\" == --link ]] && mv '${LINKED_OLD:-/nonexistent}/global/pg_control' '${LINKED_OLD:-/nonexistent}/global/pg_control.old'; done"
    echo 'kill -9 "${PPID}"'
  } > "${root}/${NEW}/bin/pg_upgrade"
  chmod +x "${root}/${NEW}/bin/pg_upgrade"
  echo "${root}"
}

# An `mv` that kills the script on its n-th call.
killing_mv() { # killing_mv <n>
  local dir="${WORK}/mv-$1"
  mkdir -p "${dir}"
  rm -f "${dir}/count"
  cat > "${dir}/mv" <<EOF
#!/usr/bin/env bash
n=\$(( \$(cat '${dir}/count' 2>/dev/null || echo 0) + 1 )); echo "\${n}" > '${dir}/count'
if (( n == $1 )); then kill -9 "\${PPID}"; exit 1; fi
exec /usr/bin/mv "\$@"
EOF
  chmod +x "${dir}/mv"
  echo "${dir}"
}

# ── Cases ─────────────────────────────────────────────────────────────────────

case_helm_copy() {
  make_old "${ROOT}/${OLD}/docker"
  helm_upgrade copy || fail "the upgrade failed"
  check_data "${NEW_BIN}" "${ROOT}/${NEW}/docker" "${NEW}"
  check_data "${OLD_BIN}" "${ROOT}/${OLD}/docker" "${OLD}"
}

case_helm_link() {
  make_old "${ROOT}/${OLD}/docker"
  helm_upgrade link || fail "the upgrade failed"
  check_data "${NEW_BIN}" "${ROOT}/${NEW}/docker" "${NEW}"
  helm_upgrade link || fail "a second start with the setting still on failed"
  check_data "${NEW_BIN}" "${ROOT}/${NEW}/docker" "${NEW}"
}

case_inplace_copy() {
  make_old "${ROOT}"
  inplace_upgrade copy || fail "the upgrade failed"
  check_data "${NEW_BIN}" "${ROOT}" "${NEW}"
  check_data "${OLD_BIN}" "${ROOT}/pgdata-pg${OLD}.bak" "${OLD}"
}

# The all-in-one image has no locale but C.UTF-8 and would not start with the one
# of this image.
case_inplace_keeps_what_initdb_chose() {
  local name value
  local -A chosen=([lc_messages]=C.UTF-8 [lc_monetary]=C.UTF-8 [lc_numeric]=C.UTF-8 [lc_time]=C.UTF-8
    [default_text_search_config]=pg_catalog.german [TimeZone]=Europe/Vienna [log_timezone]=Europe/Vienna)
  TZ=Europe/Vienna make_old "${ROOT}" --locale=C.UTF-8 --text-search-config=german
  inplace_upgrade copy || fail "the upgrade failed"
  for name in "${!chosen[@]}"; do
    value="$("${NEW_BIN}/postgres" -D "${ROOT}" -C "${name}" 2>>"${LOG}")"
    [[ "${value}" == "${chosen[${name}]}" ]] || fail "${name} is ${value}, not ${chosen[${name}]}"
  done
  ! grep -E "^[^#]*en_US" "${ROOT}/postgresql.conf" >>"${LOG}" || fail "postgresql.conf still names en_US"
  check_data "${NEW_BIN}" "${ROOT}" "${NEW}"
}

case_inplace_link() {
  make_old "${ROOT}"
  inplace_upgrade link || fail "the upgrade failed"
  check_data "${NEW_BIN}" "${ROOT}" "${NEW}"
}

case_without_checksums() {
  make_old "${ROOT}/${OLD}/docker" --no-data-checksums --locale=C.UTF-8
  helm_upgrade copy || fail "the upgrade failed"
  check_data "${NEW_BIN}" "${ROOT}/${NEW}/docker" "${NEW}"
}

case_fresh_volume() {
  mkdir -p "${ROOT}"
  helm_upgrade copy || fail "a new install must not fail"
  [[ -z "$(ls -A "${ROOT}")" ]] || fail "it left something on a new volume"
}

# The upgrade keeps old folders. The next one must not start from the oldest.
case_newest_of_several_old_majors() {
  make_old "${ROOT}/${OLD}/docker"
  mkdir -p "${ROOT}/$((OLD - 1))/docker"
  echo "$((OLD - 1))" > "${ROOT}/$((OLD - 1))/docker/PG_VERSION"
  helm_upgrade copy || fail "it did not take the newest old cluster"
  check_data "${NEW_BIN}" "${ROOT}/${NEW}/docker" "${NEW}"
}

# Upgraded, gone back to the old version, worked there, upgraded again.
case_old_version_used_after_the_upgrade() {
  make_old "${ROOT}/${OLD}/docker"
  helm_upgrade copy || fail "the upgrade failed"
  sleep 1.1
  start "${OLD_BIN}" "${ROOT}/${OLD}/docker" || fail "the old version does not start"
  sql tenant "DELETE FROM docs WHERE id > 400" || fail "work on the old version"
  stop "${OLD_BIN}" "${ROOT}/${OLD}/docker"
  if helm_upgrade copy; then fail "it silently kept the outdated ${NEW} database"; fi
  ROWS=400 check_data "${OLD_BIN}" "${ROOT}/${OLD}/docker" "${OLD}"
}

# A pod that was killed, not stopped: the write-ahead log still has to be applied.
case_after_a_crash() {
  make_old "${ROOT}/${OLD}/docker"
  start "${OLD_BIN}" "${ROOT}/${OLD}/docker" || fail "start"
  sql tenant "INSERT INTO docs SELECT i, (SELECT vec FROM docs WHERE id = 1) FROM generate_series(601, 700) i" || fail "write"
  kill -9 "$(head -n1 "${ROOT}/${OLD}/docker/postmaster.pid")"; sleep 1
  helm_upgrade copy || fail "the upgrade of a crashed database failed"
  ROWS=700 check_data "${NEW_BIN}" "${ROOT}/${NEW}/docker" "${NEW}"
}

case_too_little_space() {
  ROOT="${SMALL}/volume"
  make_old "${ROOT}/${OLD}/docker"
  if helm_upgrade copy; then fail "it did not notice"; fi
  grep -qi "not enough free disk space" "${LOG}" || fail "it did not say why"
  check_data "${OLD_BIN}" "${ROOT}/${OLD}/docker" "${OLD}"
}

# Thousands of tables in one database, as several workspaces have.
case_many_tables() {
  make_old "${ROOT}/${OLD}/docker"
  start "${OLD_BIN}" "${ROOT}/${OLD}/docker" || fail "start"
  for batch in $(seq 0 23); do
    sql tenant "DO \$\$ BEGIN FOR i IN 1..500 LOOP EXECUTE format('CREATE TABLE t_%s_%s(a int)', ${batch}, i); END LOOP; END \$\$" \
      || fail "tables"
  done
  stop "${OLD_BIN}" "${ROOT}/${OLD}/docker"
  helm_upgrade copy || fail "12,000 tables are too many for it"
  check_data "${NEW_BIN}" "${ROOT}/${NEW}/docker" "${NEW}"
}

killed_then_again() { # killed_then_again <helm|inplace> <mode> <VAR=value>
  local layout="$1" mode="$2" how="$3" data
  if [[ "${layout}" == helm ]]; then data="${ROOT}/${NEW}/docker"; else data="${ROOT}"; fi
  if "${layout}_upgrade" "${mode}" "${how}"; then fail "it was not killed"; fi
  "${layout}_upgrade" "${mode}" || fail "it does not go on after a kill"
  check_data "${NEW_BIN}" "${data}" "${NEW}"
}

case_helm_copy_killed_before_converting() {
  make_old "${ROOT}/${OLD}/docker"
  killed_then_again helm copy "PG_BIN_ROOT=$(killing_pg_upgrade before)"
}
case_helm_link_killed_while_linking() {
  make_old "${ROOT}/${OLD}/docker"
  LINKED_OLD="${ROOT}/${OLD}/docker"
  killed_then_again helm link "PG_BIN_ROOT=$(killing_pg_upgrade before)"
}
case_helm_link_killed_after_converting() {
  make_old "${ROOT}/${OLD}/docker"
  killed_then_again helm link "PG_BIN_ROOT=$(killing_pg_upgrade after)"
}
case_inplace_link_killed_after_converting() {
  make_old "${ROOT}"
  killed_then_again inplace link "PG_BIN_ROOT=$(killing_pg_upgrade after)"
}

# While the files change places, at the start, in the middle and near the end.
swap_killed() { # swap_killed <mode> <n>
  make_old "${ROOT}"
  killed_then_again inplace "$1" "PATH=$(killing_mv "$2"):${PATH}"
}
case_inplace_copy_killed_early_in_the_swap() { swap_killed copy 8; }
case_inplace_copy_killed_late_in_the_swap() { swap_killed copy 38; }
case_inplace_link_killed_early_in_the_swap() { swap_killed link 8; }
case_inplace_link_killed_late_in_the_swap() { swap_killed link 38; }

# The updater of the all-in-one image goes back with it.
undo() { env PG_UPGRADE_ACTION=undo PG_TARGET_MAJOR="${NEW}" PG_INPLACE_DATA="${ROOT}" bash "${UPGRADE}" >>"${LOG}" 2>&1; }

case_undo_after_a_copy() {
  make_old "${ROOT}"
  inplace_upgrade copy || fail "the upgrade failed"
  undo || fail "undo failed"
  check_data "${OLD_BIN}" "${ROOT}" "${OLD}"
  inplace_upgrade copy || fail "a second try failed"
  check_data "${NEW_BIN}" "${ROOT}" "${NEW}"
}
case_undo_after_a_link_never_started() {
  make_old "${ROOT}"
  inplace_upgrade link || fail "the upgrade failed"
  undo || fail "undo failed"
  check_data "${OLD_BIN}" "${ROOT}" "${OLD}"
}
case_undo_after_a_link_that_was_started() {
  make_old "${ROOT}"
  inplace_upgrade link || fail "the upgrade failed"
  check_data "${NEW_BIN}" "${ROOT}" "${NEW}"
  if undo; then fail "it went back to files the new version has written to"; fi
  check_data "${NEW_BIN}" "${ROOT}" "${NEW}"
}
case_undo_of_a_killed_link() {
  make_old "${ROOT}"
  LINKED_OLD="${ROOT}"
  inplace_upgrade link "PG_BIN_ROOT=$(killing_pg_upgrade before)" && fail "it was not killed"
  undo || fail "undo failed"
  check_data "${OLD_BIN}" "${ROOT}" "${OLD}"
}
case_undo_of_a_killed_swap() {
  local n
  for n in 8 38; do
    rm -rf "${ROOT}"
    make_old "${ROOT}"
    inplace_upgrade copy "PATH=$(killing_mv "${n}"):${PATH}" && fail "it was not killed at ${n}"
    undo || fail "undo failed at ${n}"
    check_data "${OLD_BIN}" "${ROOT}" "${OLD}"
  done
}
case_undo_with_nothing_to_undo() {
  make_old "${ROOT}"
  undo || fail "undo failed"
  check_data "${OLD_BIN}" "${ROOT}" "${OLD}"
}

# ── The guard of classifyre/postgres ──────────────────────────────────────────

guard() { # guard <major> [VAR=value...]: 0 when it would start the server
  local major="$1"; shift
  mkdir -p "${WORK}/fake"
  printf '#!/bin/sh\necho started\n' > "${WORK}/fake/docker-entrypoint.sh"
  chmod +x "${WORK}/fake/docker-entrypoint.sh"
  env PATH="${WORK}/fake:${PATH}" PG_MAJOR="${major}" PG_PARENT_DIR="${ROOT}" PGDATA="${ROOT}/${major}/docker" "$@" \
    bash "${GUARD}" postgres >>"${LOG}" 2>&1
}

case_guard_new_and_normal_starts() {
  mkdir -p "${ROOT}"
  guard "${OLD}" || fail "a new volume must start"
  make_old "${ROOT}/${OLD}/docker"
  guard "${OLD}" || fail "the normal start must work"
}
case_guard_refuses_an_older_database() {
  make_old "${ROOT}/${OLD}/docker"
  if guard "${NEW}"; then fail "it would have made an empty database beside the old one"; fi
}
case_guard_refuses_a_database_in_another_folder() {
  make_old "${ROOT}/data"
  if guard "${OLD}"; then fail "it would have made an empty database beside the old one"; fi
}
# The setting names 19, the image is still 18: work would go to a database the
# real upgrade later ignores.
case_guard_refuses_when_a_newer_database_exists() {
  make_old "${ROOT}/${OLD}/docker"
  helm_upgrade copy || fail "the upgrade failed"
  if guard "${OLD}"; then fail "it started the outdated database"; fi
}
case_guard_rollback_then_upgrade_again() {
  make_old "${ROOT}/${OLD}/docker"
  helm_upgrade copy || fail "the upgrade failed"
  guard "${OLD}" CLASSIFYRE_PG_ROLLBACK=true || fail "it did not go back"
  ls -d "${ROOT}/${NEW}/docker.rolled-back-"* >/dev/null 2>&1 || fail "the newer database was not kept"
  check_data "${OLD_BIN}" "${ROOT}/${OLD}/docker" "${OLD}"
  helm_upgrade copy || fail "a second upgrade failed"
  check_data "${NEW_BIN}" "${ROOT}/${NEW}/docker" "${NEW}"
}
case_guard_no_rollback_after_a_link() {
  make_old "${ROOT}/${OLD}/docker"
  helm_upgrade link || fail "the upgrade failed"
  if guard "${OLD}" CLASSIFYRE_PG_ROLLBACK=true; then fail "it went back to shared files"; fi
  check_data "${NEW_BIN}" "${ROOT}/${NEW}/docker" "${NEW}"
}

# ── Run them ──────────────────────────────────────────────────────────────────

# A setting the new version no longer has must stop the upgrade, not the database.
case_setting_the_new_version_does_not_know() {
  make_old "${ROOT}/${OLD}/docker"
  local gone
  gone="$(comm -23 <("${OLD_BIN}/postgres" --describe-config | cut -f1 | sort) <("${NEW_BIN}/postgres" --describe-config | cut -f1 | sort) | head -n 1)"
  [[ -n "${gone}" ]] || { echo "     (PostgreSQL ${NEW} still knows every setting of ${OLD})"; return 0; }
  local value
  start "${OLD_BIN}" "${ROOT}/${OLD}/docker" || fail "start"
  value="$(sql postgres "SHOW ${gone}")"
  sql postgres "ALTER SYSTEM SET ${gone} = '${value}'" || fail "ALTER SYSTEM SET ${gone}"
  stop "${OLD_BIN}" "${ROOT}/${OLD}/docker"
  if helm_upgrade link; then fail "it converted a database that will not start (${gone})"; fi
  check_data "${OLD_BIN}" "${ROOT}/${OLD}/docker" "${OLD}"
}

mapfile -t all < <(declare -F | awk '$3 ~ /^case_/ {print substr($3, 6)}')
cases=("$@"); (( $# )) || cases=("${all[@]}")
failed=()
for name in "${cases[@]}"; do
  pkill -9 -x postgres 2>/dev/null; sleep 0.1
  rm -rf "${WORK:?}"/* "${SMALL:?}"/*
  mkdir -p "${SOCK}"; : > "${LOG}"
  if ( "case_${name}" ); then printf 'ok   %s\n' "${name}"; else printf 'FAIL %s\n' "${name}"; failed+=("${name}"); fi
done
printf '\n%s cases, %s failed\n' "${#cases[@]}" "${#failed[@]}"
(( ${#failed[@]} == 0 ))
