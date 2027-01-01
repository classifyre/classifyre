#!/usr/bin/env bash
#
# Sizes the container to the machine it landed on, then hands off to s6.
#
# The all-in-one runs five memory-hungry things side by side — Postgres, the
# Node API (which also forks an ONNX embedding child), the Next.js server, the
# identity server (Java), and a Python scan process — inside one memory limit. The Kubernetes defaults assume
# each of those has a pod to itself, so running them unchanged on a laptop is
# how you get an OOM kill or a stall. Everything below derives a budget from the
# container's real limits and splits it.
#
# Every value is a default: if the operator already set the variable, it is left
# alone. That is what makes the README's "override anything with -e" true.

set -euo pipefail

# `docker run … classifyre/all-in-one:<version> upgrade` starts no server: it
# updates the container already on this machine to this image (upgrade.py).
if [ "${1:-}" = "upgrade" ]; then
  shift
  exec python3 -I /opt/classifyre/upgrade.py "$@"
fi

log() { printf '[classifyre] %s\n' "$*" >&2; }
die() { printf '[classifyre] FATAL: %s\n' "$*" >&2; exit 1; }

# Only set a variable when the operator has not.
default() {
  local name="$1" value="$2"
  if [ -z "${!name:-}" ]; then
    export "${name}=${value}"
  fi
}

# The image sets all of these, but `set -u` turns a missing one into a fatal
# error halfway through rather than a sensible fallback — and this script has to
# survive being run with a trimmed environment (a bare `docker run -e ...`, or
# the test harness). Establish the baseline before anything reads it.
: "${PG_MAJOR:=18}"
: "${PGDATA:=/var/lib/postgresql/data}"
: "${PGPORT:=5432}"
: "${POSTGRES_USER:=postgres}"
: "${POSTGRES_DB:=classifyre}"
: "${PORT_HTTP:=3000}"
: "${API_PORT:=8000}"
: "${WEB_PORT:=3100}"
: "${TEMP_DIR:=/var/lib/classifyre/tmp}"
: "${RUNNER_LOG_DIR:=/var/lib/classifyre/runner-logs}"
: "${UPLOADED_FILES_DIR:=/var/lib/classifyre/uploads}"
: "${WORKFLOW_RESULTS_DIR:=/var/lib/classifyre/workflows}"
: "${UV_CACHE_DIR:=/cache/uv}"
: "${CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR:=/opt/duckdb-extensions}"
: "${EMBEDDING_CACHE_DIR:=/opt/classifyre/models}"
: "${PLAYWRIGHT_BROWSERS_PATH:=/var/lib/classifyre/playwright}"
export PG_MAJOR PGDATA PGPORT POSTGRES_USER POSTGRES_DB PORT_HTTP API_PORT WEB_PORT
export TEMP_DIR RUNNER_LOG_DIR UPLOADED_FILES_DIR WORKFLOW_RESULTS_DIR UV_CACHE_DIR CLASSIFYRE_DUCKDB_BAKED_EXTENSION_DIR EMBEDDING_CACHE_DIR PLAYWRIGHT_BROWSERS_PATH
# The folders a local-folder source may point at, for scans and queries
# (apps/cli/src/utils/local_roots.py): the data mounted under /data, never
# /var/lib/classifyre, whose masked-config.key decrypts every workspace's
# source credentials. Separate several with commas.
: "${CLASSIFYRE_QUERY_LOCAL_ROOTS:=/data}"
export CLASSIFYRE_QUERY_LOCAL_ROOTS

# ── Detect the memory limit ───────────────────────────────────────────────────
# cgroup v2 first, then v1, then the host. A cgroup file can hold "max", and an
# unlimited v1 cgroup reports a number near 2^63, so anything above the host's
# own RAM is treated as "no limit" and we fall back to physical memory.
detect_memory_mb() {
  local host_mb bytes
  host_mb=$(awk '/^MemTotal:/ {print int($2/1024)}' /proc/meminfo)

  for f in /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory/memory.limit_in_bytes; do
    [ -r "$f" ] || continue
    bytes=$(cat "$f" 2>/dev/null || echo max)
    [ "$bytes" = "max" ] && continue
    case "$bytes" in (*[!0-9]*) continue ;; esac
    local mb=$(( bytes / 1024 / 1024 ))
    if [ "$mb" -gt 0 ] && [ "$mb" -le "$host_mb" ]; then
      echo "$mb"
      return
    fi
  done

  echo "$host_mb"
}

# cgroup CPU quota if one is set (cpu.max is "<quota> <period>", or "max"),
# otherwise the visible processor count.
detect_cpus() {
  local quota period
  if [ -r /sys/fs/cgroup/cpu.max ]; then
    read -r quota period < /sys/fs/cgroup/cpu.max || true
    if [ "${quota:-max}" != "max" ] && [ "${period:-0}" -gt 0 ] 2>/dev/null; then
      local n=$(( (quota + period - 1) / period ))
      [ "$n" -ge 1 ] && { echo "$n"; return; }
    fi
  fi
  nproc 2>/dev/null || echo 2
}

TOTAL_MB=$(detect_memory_mb)
CPUS=$(detect_cpus)

# ── Memory floor ──────────────────────────────────────────────────────────────
# Refuse rather than half-boot. Below 2 GB the stack cannot hold Postgres,
# Keycloak, the API, and a scan at the same time. 2 GB runs the compact tier
# for weaker laptops and small VPSes; 4 GB is comfortable and 8 GB is roomy.
MIN_MB="${CLASSIFYRE_MIN_MEMORY_MB:-2048}"
if [ "$TOTAL_MB" -lt "$MIN_MB" ]; then
  cat >&2 <<EOF
[classifyre] FATAL: only ${TOTAL_MB} MB of memory is available to this container.

Classifyre needs at least ${MIN_MB} MB (2 GB compact mode), 4 GB recommended,
and 8 GB for heavier multi-source workloads.

  Docker Desktop (macOS/Windows): Settings -> Resources -> Memory, then restart
                                  Docker and run the container again.
  docker run:                     raise or remove --memory
  Linux:                          this is the host's free memory

Set CLASSIFYRE_MIN_MEMORY_MB to override this check if you know what you are
doing — expect scans of anything but a handful of small files to fail.
EOF
  exit 1
fi

# ── Split the budget ──────────────────────────────────────────────────────────
# Four bands rather than a formula. A formula reads as precision this problem
# does not have, and the interesting behaviour is at the edges: a 2 GB compact
# host must trim every service tightly (Keycloak heap, Postgres buffers, web
# heap, query worker slots, idle embedding reap), a 4 GB container leaves room
# for a scan subprocess, and a 32 GB one must NOT hand V8 a proportional heap —
# a bigger ceiling means more garbage accrues before a major GC, and the process
# spends its time collecting instead of working (measured in
# docs/development/memory-sizing.md).
if   [ "$TOTAL_MB" -lt 3584 ];  then
  HEAP_MB=768;  PG_SHARED_MB=128; PG_WORK_MB=4;  PG_MAINT_MB=64;  PG_MAX_CONN=60;  RUNNERS=1; NS_JOBS=1
  WEB_HEAP_DEFAULT=256; IAM_HEAP_DEFAULT=256; IAM_METASPACE_MB=160; IAM_CODECACHE_MB=48
  CATALOG_PG_BUFFERS="8MB"; SQL_MAX_SESSIONS_DEFAULT=16; EMBED_BATCH_DEFAULT=4; EMBED_IDLE_DEFAULT=120000
  PRISMA_RES_DEFAULT=2; PRISMA_POOL_DEFAULT=6; PRISMA_INT_DEFAULT=4; JOB_POOL_DEFAULT=4
  MAX_POOL_WORKERS_CAP=1; QW_MAX_QUERY_MB=512; QW_SLOTS_DEFAULT=1; QW_EXTENSIONS_DEFAULT=""
elif [ "$TOTAL_MB" -lt 6144 ];  then
  HEAP_MB=1024; PG_SHARED_MB=256; PG_WORK_MB=8;  PG_MAINT_MB=128; PG_MAX_CONN=80;  RUNNERS=1; NS_JOBS=1
  WEB_HEAP_DEFAULT=320; IAM_HEAP_DEFAULT=384; IAM_METASPACE_MB=192; IAM_CODECACHE_MB=64
  CATALOG_PG_BUFFERS="16MB"; SQL_MAX_SESSIONS_DEFAULT=32; EMBED_BATCH_DEFAULT=8; EMBED_IDLE_DEFAULT=180000
  PRISMA_RES_DEFAULT=4; PRISMA_POOL_DEFAULT=8; PRISMA_INT_DEFAULT=4; JOB_POOL_DEFAULT=5
  MAX_POOL_WORKERS_CAP=4; QW_MAX_QUERY_MB=768; QW_SLOTS_DEFAULT="$(( CPUS > 3 ? 4 : 2 ))"; QW_EXTENSIONS_DEFAULT=""
elif [ "$TOTAL_MB" -lt 10240 ]; then
  HEAP_MB=2048; PG_SHARED_MB=512; PG_WORK_MB=16; PG_MAINT_MB=128; PG_MAX_CONN=100; RUNNERS=1; NS_JOBS=2
  WEB_HEAP_DEFAULT=384; IAM_HEAP_DEFAULT=512; IAM_METASPACE_MB=224; IAM_CODECACHE_MB=64
  CATALOG_PG_BUFFERS="16MB"; SQL_MAX_SESSIONS_DEFAULT=64; EMBED_BATCH_DEFAULT=8; EMBED_IDLE_DEFAULT=300000
  PRISMA_RES_DEFAULT=4; PRISMA_POOL_DEFAULT=8; PRISMA_INT_DEFAULT=4; JOB_POOL_DEFAULT=5
  MAX_POOL_WORKERS_CAP=4; QW_MAX_QUERY_MB=1536; QW_SLOTS_DEFAULT="$(( CPUS > 3 ? 4 : 2 ))"
  QW_EXTENSIONS_DEFAULT="$( [ "$CPUS" -gt 2 ] && printf 'httpfs,postgres' || true )"
else
  HEAP_MB=2560; PG_SHARED_MB=768; PG_WORK_MB=16; PG_MAINT_MB=128; PG_MAX_CONN=100; RUNNERS=2; NS_JOBS=2
  WEB_HEAP_DEFAULT=384; IAM_HEAP_DEFAULT=512; IAM_METASPACE_MB=256; IAM_CODECACHE_MB=96
  CATALOG_PG_BUFFERS="32MB"; SQL_MAX_SESSIONS_DEFAULT=64; EMBED_BATCH_DEFAULT=8; EMBED_IDLE_DEFAULT=300000
  PRISMA_RES_DEFAULT=4; PRISMA_POOL_DEFAULT=8; PRISMA_INT_DEFAULT=4; JOB_POOL_DEFAULT=5
  MAX_POOL_WORKERS_CAP=4; QW_MAX_QUERY_MB=1536; QW_SLOTS_DEFAULT="$(( CPUS > 3 ? 4 : 2 ))"
  QW_EXTENSIONS_DEFAULT="$( [ "$CPUS" -gt 2 ] && printf 'httpfs,postgres' || true )"
fi

# One core cannot usefully run two scans plus the embedding worker.
[ "$CPUS" -lt 2 ] && { RUNNERS=1; NS_JOBS=1; }
POOL_WORKERS=$(( CPUS > MAX_POOL_WORKERS_CAP ? MAX_POOL_WORKERS_CAP : (CPUS < 1 ? 1 : CPUS) ))

# ── Node heap and backpressure ────────────────────────────────────────────────
# An unset NODE_OPTIONS leaves V8 near a 512 MB default, and the API then dies
# with SIGSEGV 139 partway through an ingest — a JS heap OOM, which looks
# nothing like a container OOM kill in the logs. Set it explicitly.
if [ -z "${NODE_OPTIONS:-}" ]; then
  export NODE_OPTIONS="--max-old-space-size=${CLASSIFYRE_NODE_HEAP_MB:-${HEAP_MB}}"
fi

# Read the ceiling back out of NODE_OPTIONS rather than assuming what we would
# have chosen. An operator who sets NODE_OPTIONS directly — the documented way
# to pass any V8 flag — otherwise gets a backpressure guard sized for a heap
# that is not the one V8 will enforce, which is precisely the mismatch the
# check below exists to catch.
EFFECTIVE_HEAP_MB="$(printf '%s' "${NODE_OPTIONS}" \
  | sed -n 's/.*--max-old-space-size[= ]\([0-9][0-9]*\).*/\1/p')"
: "${EFFECTIVE_HEAP_MB:=${CLASSIFYRE_NODE_HEAP_MB:-${HEAP_MB}}}"

# @fastify/under-pressure sheds ingestion when RSS crosses this. Its own default
# is 1 GB, which is below our heap ceiling and would latch the API into
# permanent 503s. The API's fair share here is what is left once Postgres, the
# web server and one scan subprocess are accounted for.
if [ -z "${UNDER_PRESSURE_MAX_RSS_BYTES:-}" ]; then
  # Postgres, web, one scan subprocess, Caddy/s6, and the identity server.
  api_share_mb=$(( TOTAL_MB - PG_SHARED_MB - 256 - 1536 - 256 - 768 ))
  rss_mb=$(( api_share_mb * 875 / 1000 ))

  # Lift it clear of the heap ceiling, or the JS heap alone would trip the
  # guard and shed every request.
  floor_mb=$(( EFFECTIVE_HEAP_MB * 5 / 4 ))
  [ "$rss_mb" -lt "$floor_mb" ] && rss_mb="$floor_mb"

  # …but never above the container's own limit. A guard the process cannot
  # reach is not a guard: it would be OOM-killed by the cgroup long before
  # under-pressure said anything. Capping here is what lets the invariant
  # below actually fail on a heap too large for the container, instead of the
  # floor quietly raising the bar to meet it.
  ceiling_mb=$(( TOTAL_MB * 9 / 10 ))
  [ "$rss_mb" -gt "$ceiling_mb" ] && rss_mb="$ceiling_mb"

  export UNDER_PRESSURE_MAX_RSS_BYTES=$(( rss_mb * 1024 * 1024 ))
fi

# The invariant the Helm chart enforces at render time: if the heap ceiling is
# at or above the RSS guard, the JS heap alone trips isUnderPressure() and every
# ingestion endpoint 503s forever. Fail loudly instead of booting into that.
guard_mb=$(( UNDER_PRESSURE_MAX_RSS_BYTES / 1024 / 1024 ))
if [ "$EFFECTIVE_HEAP_MB" -ge "$guard_mb" ]; then
  die "Node heap ceiling (${EFFECTIVE_HEAP_MB} MB) must be below the RSS backpressure guard (${guard_mb} MB), or the API sheds every scan callback the moment the heap fills. This container has ${TOTAL_MB} MB: either lower the heap (CLASSIFYRE_NODE_HEAP_MB, or --max-old-space-size in NODE_OPTIONS) or give the container more memory."
fi

# UNDER_PRESSURE_MAX_HEAP_USED_BYTES is deliberately left unset: heap-guard.ts
# derives 80% of the ceiling V8 *actually* enforces, which is more reliable than
# any number computed out here.

# ── Postgres ──────────────────────────────────────────────────────────────────
default PG_SHARED_BUFFERS       "${PG_SHARED_MB}MB"
default PG_WORK_MEM             "${PG_WORK_MB}MB"
default PG_EFFECTIVE_CACHE_SIZE "$(( TOTAL_MB / 2 ))MB"
default PG_MAINTENANCE_WORK_MEM "${PG_MAINT_MB}MB"
# SSD-shaped default. The Postgres default of 4.0 describes a spinning disk and
# pushes the planner off index scans that are the right choice here.
default PG_RANDOM_PAGE_COST     "1.1"
default PG_TEMP_FILE_LIMIT      "4GB"
default PG_MAX_CONNECTIONS      "${PG_MAX_CONN}"

# ── Concurrency ───────────────────────────────────────────────────────────────
default MAX_CONCURRENT_RUNNERS        "${RUNNERS}"
default MAX_CONCURRENT_WORKFLOWS      "${RUNNERS}"
default MAX_CONCURRENT_NAMESPACE_JOBS "${NS_JOBS}"
default MAX_RUNNERS_PER_SOURCE        "1"
default CLASSIFYRE_MAX_POOL_WORKERS   "${POOL_WORKERS}"
default CLASSIFYRE_WEB_HEAP_MB        "${WEB_HEAP_DEFAULT}"
default QUERY_WORKER_MAX_QUERY_MEMORY_MB "${QW_MAX_QUERY_MB}"
if [ -z "${OTEL_EXPORTER_OTLP_ENDPOINT:-}" ]; then
  default TELEMETRY_DISABLED          "1"
fi
default EMBEDDING_BATCH_SIZE          "${EMBED_BATCH_DEFAULT}"
default EMBEDDING_WORKER_IDLE_MS      "${EMBED_IDLE_DEFAULT}"
default EMBEDDING_INTRA_OP_THREADS    "$(( CPUS > 2 ? 2 : 1 ))"
# One workspace resident is the norm here; the Kubernetes default of 20 would
# hold 20 connection pools open against a Postgres sized for a laptop.
default PRISMA_MAX_RESIDENT           "${PRISMA_RES_DEFAULT}"
default PRISMA_POOL_MAX               "${PRISMA_POOL_DEFAULT}"
default PRISMA_INTERACTIVE_POOL_MAX   "${PRISMA_INT_DEFAULT}"
default JOB_QUEUE_POOL_MAX            "${JOB_POOL_DEFAULT}"
default SQL_GATEWAY_CATALOG_PG_SHARED_BUFFERS "${CATALOG_PG_BUFFERS}"
default SQL_GATEWAY_MAX_SESSIONS      "${SQL_MAX_SESSIONS_DEFAULT}"

# ── /dev/shm ──────────────────────────────────────────────────────────────────
# Postgres puts parallel query workers' exchange buffers here. Docker's 64 MB
# default is far too small and surfaces as "could not resize shared memory
# segment" (SQLSTATE 53100) partway through an aggregate — a confusing failure
# with no obvious link to the container's configuration.
SHM_MB=$(df -m /dev/shm 2>/dev/null | awk 'NR==2 {print $2}' || echo 0)
if [ "${SHM_MB:-0}" -lt 256 ]; then
  log "WARNING: /dev/shm is only ${SHM_MB} MB. Large queries may fail with"
  log "         'could not resize shared memory segment' (SQLSTATE 53100)."
  log "         Re-run the container with --shm-size=1g."
  # Parallelism is what needs the segment, so turn it off rather than let a scan
  # die on an aggregate. Raising --shm-size is the real fix.
  default PG_MAX_PARALLEL_WORKERS_PER_GATHER "0"
fi

# ── Database ──────────────────────────────────────────────────────────────────
# No DATABASE_URL means "use the Postgres in this image". Setting one points the
# whole stack at an external server and the bundled one never starts.
if [ -z "${DATABASE_URL:-}" ]; then
  export CLASSIFYRE_BUNDLED_POSTGRES=1
  export DATABASE_URL="postgresql://${POSTGRES_USER}@127.0.0.1:${PGPORT}/${POSTGRES_DB}"
  # Said here, once, rather than by a server that s6 restarts for ever. An
  # interrupted upgrade may have left no PG_VERSION, which would look like a new
  # install.
  found_major="$(tr -d '[:space:]' < "${PGDATA}/PG_VERSION" 2>/dev/null || true)"
  if [ -e "${PGDATA}/.pg-upgrade-state" ]; then
    die "A PostgreSQL major upgrade of ${PGDATA} was interrupted. Your data is there. Run the same \`upgrade\` command again, and it will be finished: https://docs.classifyre.com/deployment/docker/#postgresql-major-upgrades"
  elif [ -n "${found_major}" ] && [ "${found_major}" != "${PG_MAJOR}" ]; then
    die "The database in ${PGDATA} was made by PostgreSQL ${found_major}; this image has PostgreSQL ${PG_MAJOR}. Nothing was changed. Update with the \`upgrade\` command, which converts it: https://docs.classifyre.com/deployment/docker/#postgresql-major-upgrades"
  fi
  log "Using the bundled PostgreSQL ${PG_MAJOR} server (data in ${PGDATA})."
else
  export CLASSIFYRE_BUNDLED_POSTGRES=0
  log "Using the external database from DATABASE_URL; bundled PostgreSQL disabled."
  log "It must have the pgvector extension available and allow CREATE SCHEMA."
fi

# The API tells scan subprocesses where to call back. ENVIRONMENT=docker already
# resolves this to 127.0.0.1:$PORT, but being explicit means a changed API_PORT
# cannot silently break ingestion.
default CLASSIFYRE_INTERNAL_API_URL "http://127.0.0.1:${API_PORT}"
default API_URL                     "http://127.0.0.1:${API_PORT}"

# ── Credential encryption key ─────────────────────────────────────────────────
# Every stored source credential and MCP token is encrypted with this. Generate
# once and keep it beside the data: regenerating it leaves the rows in place but
# permanently undecryptable. It lives under /var/lib/classifyre (a volume)
# rather than PGDATA so that pointing at an external database still persists it.
if [ -z "${CLASSIFYRE_MASKED_CONFIG_KEY:-}" ]; then
  key_file="${CLASSIFYRE_KEY_FILE:-/var/lib/classifyre/masked-config.key}"
  if [ -s "$key_file" ]; then
    CLASSIFYRE_MASKED_CONFIG_KEY="$(cat "$key_file")"
  else
    mkdir -p "$(dirname "$key_file")"
    CLASSIFYRE_MASKED_CONFIG_KEY="$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
    ( umask 077 && printf '%s' "$CLASSIFYRE_MASKED_CONFIG_KEY" > "$key_file" )
    chown 10001:10001 "$key_file"
    log "Generated a credential encryption key at ${key_file}."
    log "Back it up: without it, stored credentials cannot be recovered."
  fi
  export CLASSIFYRE_MASKED_CONFIG_KEY
fi

# Marks the CLI's callbacks as trusted so they bypass demo-mode write blocking.
if [ -z "${CLASSIFYRE_INTERNAL_KEY:-}" ]; then
  export CLASSIFYRE_INTERNAL_KEY="$(head -c 32 /dev/urandom | base64 | tr -d '\n')"
fi

# ── SQL query worker ──────────────────────────────────────────────────────────
# SQL queries (the SQL page, exports, MCP, SQL connections) run in a warm worker
# process (apps/cli/src/query/worker.py, s6 service `query-worker`) that forks
# one process per query, instead of starting Python for every query. The API
# finds it at QUERY_WORKER_URL and runs a query itself only when the worker has
# no free slot. QUERY_WORKER_ENABLED=false goes back to a process per query.
# The worker gets a quarter of the container to plan with (it shares it with
# Postgres, the API and the identity server) and sizes DuckDB per query from
# that itself (worker.py, engine_budget); its memory guard watches the whole
# container.
default QUERY_WORKER_ENABLED "true"
if [ "${QUERY_WORKER_ENABLED}" = "true" ]; then
  default QUERY_WORKER_PORT  "8090"
  default QUERY_WORKER_URL   "http://127.0.0.1:${QUERY_WORKER_PORT}"
  default QUERY_WORKER_SLOTS "${QW_SLOTS_DEFAULT}"
  default QUERY_WORKER_MEMORY_MB "$(( TOTAL_MB / 4 ))"
  # Preloading 7 DuckDB extensions (~350 MB of shared libraries) at container
  # boot starves Keycloak and the API on small hosts. Load them on demand from
  # /opt/duckdb-extensions on constrained containers; preload only core
  # extensions on larger multi-core hosts.
  if [ "${CLASSIFYRE_QUERY_WORKER_EXTENSIONS+x}" != "x" ]; then
    export CLASSIFYRE_QUERY_WORKER_EXTENSIONS="${QW_EXTENSIONS_DEFAULT}"
  fi
  # The API and the worker share it as a file, not in their environments; a
  # new one at every start is fine. One given as QUERY_WORKER_TOKEN goes there.
  QUERY_WORKER_TOKEN_FILE="/run/classifyre/query-worker-token"
  mkdir -p "$(dirname "$QUERY_WORKER_TOKEN_FILE")"
  ( umask 077 && printf '%s' "${QUERY_WORKER_TOKEN:-$(head -c 32 /dev/urandom | base64 | tr -d '\n')}" > "$QUERY_WORKER_TOKEN_FILE" )
  chown 10001:10001 "$QUERY_WORKER_TOKEN_FILE"
  unset QUERY_WORKER_TOKEN
  export QUERY_WORKER_TOKEN_FILE
else
  unset QUERY_WORKER_URL QUERY_WORKER_TOKEN QUERY_WORKER_TOKEN_FILE
fi

# ── Sign-in ───────────────────────────────────────────────────────────────────
# Sign-in is always on, here too: the identity server runs beside the API, and
# its realm is set up on every start (s6 service iam-setup). The address
# people open matters: the identity server signs its tokens for it and only
# sends people back to it, so a different host or port needs CLASSIFYRE_URL.
default CLASSIFYRE_URL "http://localhost:${PORT_HTTP}"
CLASSIFYRE_URL="${CLASSIFYRE_URL%/}"
# One login for trying it out: the first tenant admin of Classifyre (with a
# temporary password, prompted to change on first sign-in) and the identity
# server's own administrator.
default CLASSIFYRE_ADMIN_USER     "classifyre"
default CLASSIFYRE_ADMIN_PASSWORD "classifyre"

# Machine secrets nobody types: generated once and kept beside the data, like
# the credential key. The tenant database key derives every tenant database's
# password, so it must survive restarts.
iam_secrets="${CLASSIFYRE_IAM_SECRETS_FILE:-/var/lib/classifyre/iam.secrets}"
if [ ! -s "$iam_secrets" ]; then
  mkdir -p "$(dirname "$iam_secrets")"
  rand() { head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40; }
  ( umask 077 && {
      printf 'IAM_API_CLIENT_SECRET=%s\n' "$(rand)"
      printf 'IAM_WEB_CLIENT_SECRET=%s\n' "$(rand)"
      printf 'CLASSIFYRE_TENANT_DATABASE_KEY=%s\n' "$(rand)"
    } > "$iam_secrets" )
  log "Generated the identity server's client secrets and the tenant database key in ${iam_secrets}."
fi
while IFS='=' read -r name value; do
  [ -n "$name" ] && default "$name" "$value"
done < "$iam_secrets"

default IAM_REALM                "classifyre"
default IAM_APP_URL              "${CLASSIFYRE_URL}"
default IAM_ISSUER_URL           "${CLASSIFYRE_URL}/iam/realms/${IAM_REALM}"
default IAM_INTERNAL_URL         "http://127.0.0.1:${IAM_PORT:-8180}/iam"
default IAM_SERVICE_URL          "${IAM_INTERNAL_URL}"
default IAM_API_CLIENT_ID        "classifyre-api"
default IAM_WEB_CLIENT_ID        "classifyre-web"
default IAM_BOOTSTRAP_TENANT     "default"
default IAM_REALM_CONSOLE        "true"
default IAM_EXPOSE_ADMIN_CONSOLE "false"
# Plain http (a laptop, http://localhost:3000) cannot ask the identity server
# for HTTPS: it would refuse every sign-in from outside the container.
case "${CLASSIFYRE_URL}" in
  https://*) default IAM_SSL_REQUIRED "external" ;;
  *)         default IAM_SSL_REQUIRED "none" ;;
esac
# The identity server's Java heap and periodic G1GC heap reclamation: return
# Liquibase/startup heap pages back to the OS once idle, and bound metaspace
# and code cache for constrained containers.
default JAVA_OPTS_KC_HEAP        "-Xms64m -Xmx${CLASSIFYRE_IAM_HEAP_MB:-${IAM_HEAP_DEFAULT}}m"
default JAVA_OPTS_APPEND         "-XX:G1PeriodicGCInterval=60000 -XX:MinHeapFreeRatio=5 -XX:MaxHeapFreeRatio=15 -XX:MaxMetaspaceSize=${IAM_METASPACE_MB}m -XX:ReservedCodeCacheSize=${IAM_CODECACHE_MB}m"

# ── SQL connections ───────────────────────────────────────────────────────────
# The API (SERVICE_ROLE=all) also runs the SQL gateway: PostgreSQL clients —
# BI tools, psql, JDBC, ODBC — connect with a SQL connection made in the app
# (docs: SQL Connections). The bundled PostgreSQL holds 5432 inside the
# container, so the gateway listens on 5433 (PORT_SQL) and every `docker run`
# publishes it: `-p 5433:5433`. Published under another port
# (`-p 15433:5433`), say so with SQL_GATEWAY_PUBLIC_PORT=15433 — the app shows
# that port to tools. The host they connect to is the one in CLASSIFYRE_URL
# (localhost by default); SQL_GATEWAY_PUBLIC_HOST overrides it.
#
# TLS is disabled by default in the all-in-one image (no certificate is
# generated or required by BI tools/ODBC). Set SQL_GATEWAY_TLS_ENABLED=true to
# turn TLS 1.3 on: without a mounted certificate a CA and a certificate for the
# public host are made once and kept beside the data, and the app offers the CA
# for download.
default SQL_GATEWAY_ENABLED "true"
default SQL_GATEWAY_TLS_ENABLED "false"
default SQL_GATEWAY_PORT "${PORT_SQL:-5433}"
if [ "${SQL_GATEWAY_ENABLED}" = "true" ]; then
  default SQL_GATEWAY_CATALOG_PG_SOCKET "/var/run/sql-catalog-pg"
  default SQL_GATEWAY_CATALOG_PG_USER   "postgres"
fi
sql_url_host="${CLASSIFYRE_URL#*://}"; sql_url_host="${sql_url_host%%[:/]*}"
default SQL_GATEWAY_PUBLIC_HOST "${sql_url_host:-localhost}"
default SQL_GATEWAY_PUBLIC_PORT "${SQL_GATEWAY_PORT}"
sql_tls_on=false
case "${SQL_GATEWAY_TLS_ENABLED}" in
  1|true|TRUE|yes|YES|on|ON) sql_tls_on=true ;;
esac
if [ "${SQL_GATEWAY_ENABLED}" = "true" ] && [ "${sql_tls_on}" = "true" ]; then
  sql_tls="${CLASSIFYRE_SQL_TLS_DIR:-/var/lib/classifyre/sql-tls}"
  if [ ! -s "${sql_tls}/tls.crt" ]; then
    mkdir -p "${sql_tls}"
    ( umask 077
      openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
        -subj "/CN=Classifyre SQL gateway CA" \
        -keyout "${sql_tls}/ca.key" -out "${sql_tls}/ca.crt" >/dev/null 2>&1
      openssl req -newkey rsa:2048 -nodes -subj "/CN=${SQL_GATEWAY_PUBLIC_HOST}" \
        -keyout "${sql_tls}/tls.key" -out "${sql_tls}/tls.csr" >/dev/null 2>&1
      printf 'subjectAltName=DNS:%s,DNS:localhost,IP:127.0.0.1\n' "${SQL_GATEWAY_PUBLIC_HOST}" > "${sql_tls}/san.ext"
      openssl x509 -req -in "${sql_tls}/tls.csr" -CA "${sql_tls}/ca.crt" -CAkey "${sql_tls}/ca.key" \
        -CAcreateserial -days 825 -extfile "${sql_tls}/san.ext" -out "${sql_tls}/tls.crt" >/dev/null 2>&1
      rm -f "${sql_tls}/tls.csr" "${sql_tls}/san.ext" "${sql_tls}/ca.srl" )
    chmod 644 "${sql_tls}/ca.crt" "${sql_tls}/tls.crt"
    chown -R 10001:10001 "${sql_tls}"
    log "Made a certificate authority and a certificate for ${SQL_GATEWAY_PUBLIC_HOST} in ${sql_tls} (SQL connections)."
  fi
  # The CA only ever signs the one certificate above. Its key is not kept: a
  # copy left on the volume could sign a certificate clients would trust
  # (they pin this CA). Without tls.crt both are made again, a new CA included.
  rm -f "${sql_tls}/ca.key"
  default SQL_GATEWAY_TLS_CERT_FILE "${sql_tls}/tls.crt"
  default SQL_GATEWAY_TLS_KEY_FILE "${sql_tls}/tls.key"
  [ -s "${sql_tls}/ca.crt" ] && default SQL_GATEWAY_TLS_CA_FILE "${sql_tls}/ca.crt"
fi

# ── Runtime directories ───────────────────────────────────────────────────────
# The Dockerfile creates these, but a mount replaces whatever the image had at
# that path: a named volume is seeded from the image, a *bind* mount is not — it
# arrives empty and root-owned. So TEMP_DIR disappears and the API's recipe
# write fails with ENOENT (a 400 on every scan start), and /cache/uv becomes
# unwritable so no optional Python group can install.
#
# Recreate them here instead, after the mounts are in place and while this is
# still root. Cheap, idempotent, and it makes bind mounts behave exactly like
# named volumes.
for dir in "${TEMP_DIR}" "${RUNNER_LOG_DIR}" "${WORKFLOW_RESULTS_DIR}" "${UV_CACHE_DIR}" \
           "${PLAYWRIGHT_BROWSERS_PATH}" "${EMBEDDING_CACHE_DIR}"; do
  [ -n "${dir}" ] || continue
  mkdir -p "${dir}"
  # Only fix ownership when it is wrong: a large warm uv cache is not worth
  # walking on every boot.
  if [ "$(stat -c '%u' "${dir}")" != "10001" ]; then
    chown -R 10001:10001 "${dir}"
  fi
done

# UPLOADED_FILES_DIR may be mounted read-only or non-chownable on purpose;
# do not abort container boot here so the API can run its write+unlink probe
# and cleanly enter local_dir_unwritable degraded mode (or use S3 if set).
if [ -n "${UPLOADED_FILES_DIR:-}" ]; then
  if ! mkdir -p "${UPLOADED_FILES_DIR}" 2>/dev/null; then
    log "warning: could not create UPLOADED_FILES_DIR=${UPLOADED_FILES_DIR}; uploads need an S3 source until it can be written to."
  elif [ "$(stat -c '%u' "${UPLOADED_FILES_DIR}" 2>/dev/null || echo '')" != "10001" ]; then
    if ! chown -R 10001:10001 "${UPLOADED_FILES_DIR}" 2>/dev/null; then
      log "warning: could not chown UPLOADED_FILES_DIR=${UPLOADED_FILES_DIR}; API will probe writability on boot."
    fi
  fi
fi

# ── Report ────────────────────────────────────────────────────────────────────
log "memory=${TOTAL_MB}MB cpus=${CPUS} shm=${SHM_MB}MB"
log "node heap=${EFFECTIVE_HEAP_MB}MB rss guard=${guard_mb}MB"
log "postgres shared_buffers=${PG_SHARED_BUFFERS} work_mem=${PG_WORK_MEM} effective_cache_size=${PG_EFFECTIVE_CACHE_SIZE}"
log "scans: ${MAX_CONCURRENT_RUNNERS} concurrent, ${CLASSIFYRE_MAX_POOL_WORKERS} worker(s) each"
[ "${QUERY_WORKER_ENABLED}" = "true" ] && log "sql queries: ${QUERY_WORKER_SLOTS} at once on the query worker, planned in ${QUERY_WORKER_MEMORY_MB} MB"
log "listening on :${PORT_HTTP}, for ${CLASSIFYRE_URL}"
[ "${SQL_GATEWAY_ENABLED}" = "true" ] && log "SQL connections on :${SQL_GATEWAY_PORT}, advertised as ${SQL_GATEWAY_PUBLIC_HOST}:${SQL_GATEWAY_PUBLIC_PORT} (TLS=${sql_tls_on}; publish it: -p ${SQL_GATEWAY_PUBLIC_PORT}:${SQL_GATEWAY_PORT})"

# Clear any readiness marker left over from a previous run before s6 starts
# Caddy and the web server, so `docker restart` never reports ready before
# iam-setup and bootstrap have finished.
rm -f "${CLASSIFYRE_READY_FILE:-/run/classifyre/bootstrap.ready}"

exec /init "$@"
