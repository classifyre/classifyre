#!/usr/bin/env bash
# Upgrades a real Helm install, with data in it, on a k3d cluster of its own:
#
#   1. the released chart, a workspace with a scan, findings and embeddings;
#   2. `helm upgrade` to the chart of this checkout: everything is still there,
#      and pgvector has its new version in every database;
#   3. the next PostgreSQL major version (unless ONLY_CHART=1): refused until it
#      is asked for, upgraded, taken back to the old version, upgraded with link.
#
#   IMAGE_TAG=develop scripts/chart-upgrade-smoke.sh
#
# Needs docker, k3d, kubectl, helm, jq, bun with the smoke test installed
# (.github/actions/e2e-smoke) and about 8 GB of memory. It has a kubeconfig of
# its own and cannot reach any other cluster.
#
# Environment:
#   IMAGE_TAG      images to upgrade to (default develop)
#   FROM_VERSION   released chart to start from (default: the latest)
#   ONLY_CHART     1 to leave out step 3
#   KEEP           1 to leave the cluster running; its kubeconfig is printed
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE_TAG="${IMAGE_TAG:-develop}"
CLUSTER=classifyre-upgrade
NS=classifyre
RELEASE=classifyre
BASE_URL=http://localhost:3100
CHART="${ROOT}/helm/classifyre"
VALUES="${ROOT}/helm/develop/values-upgrade-smoke.yaml"
NEXT_IMAGE=classifyre/postgres:upgrade-smoke-next
DEPLOYMENTS=(postgres iam api worker query-worker sql-gateway web)

step() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
ok()   { printf '    \033[32mok\033[0m  %s\n' "$*"; }
fail() { printf '    \033[31mFAIL\033[0m %s\n' "$*" >&2; exit 1; }

TMP_DIR="$(mktemp -d)"
export KUBECONFIG="${TMP_DIR}/kubeconfig" NS RELEASE BASE_URL
FORWARD=""

diagnose() {
  echo "--- kube-system"
  kubectl -n kube-system get pods -o wide || true
  kubectl -n "${NS}" get pods,jobs -o wide || true
  echo "--- warning events"
  kubectl -n kube-system get events --field-selector type=Warning --sort-by=.lastTimestamp | tail -n 15 || true
  kubectl -n "${NS}" get events --field-selector type=Warning --sort-by=.lastTimestamp | tail -n 30 || true
  local name
  echo "--- pg-major-upgrade"
  kubectl -n "${NS}" logs "deploy/${RELEASE}-postgres" -c pg-major-upgrade --tail=60 2>/dev/null || true
  for name in postgres api worker web iam; do
    echo "--- ${name}"
    kubectl -n "${NS}" logs "deploy/${RELEASE}-${name}" --all-containers --tail=80 || true
  done
}

cleanup() {
  local code=$?
  trap - EXIT
  [[ "${code}" == 0 ]] || diagnose >&2
  [[ -z "${FORWARD}" ]] || kill "${FORWARD}" 2>/dev/null || true
  pkill -f "port-forward svc/${RELEASE}-web 3100:3100" 2>/dev/null || true
  if [[ "${KEEP:-0}" == 1 ]]; then
    echo "Still running: export KUBECONFIG=${KUBECONFIG}; remove it with: k3d cluster delete ${CLUSTER}"
  else
    k3d cluster delete "${CLUSTER}" >/dev/null 2>&1 || true
    docker rmi "${NEXT_IMAGE}" >/dev/null 2>&1 || true
    rm -rf "${TMP_DIR}"
  fi
  rm -f "${ROOT}/apps/e2e/.env"
  exit "${code}"
}
trap cleanup EXIT

sql() { # sql <database> <query>
  kubectl -n "${NS}" exec "deploy/${RELEASE}-postgres" -c postgres -- \
    sh -c 'psql -U "$POSTGRES_USER" -d "$1" -tAc "$2"' _ "$1" "$2"
}
pgvector_versions() { # "<database> <version>" of each database that has it
  local database version
  for database in $(sql postgres "SELECT datname FROM pg_database WHERE datallowconn AND NOT datistemplate ORDER BY 1"); do
    version="$(sql "${database}" "SELECT extversion FROM pg_extension WHERE extname = 'vector'")"
    [[ -z "${version}" ]] || echo "${database} ${version}"
  done
}
postgres_major() { echo $(( $(sql postgres 'SHOW server_version_num') / 10000 )); }

wait_cluster_ready() {
  # `k3d cluster create --wait` returns as soon as the API server answers, before
  # Flannel writes /run/flannel/subnet.env and before k3s's built-in system pods
  # (coredns, local-path-provisioner) are running. Installing the chart into that
  # window triggers a burst of FailedCreatePodSandBox errors that can wedge
  # containerd sandbox reservation and time out local-path PVC provisioning.
  kubectl wait --for=condition=Ready node --all --timeout=5m >/dev/null
  local ready=""
  for _ in $(seq 1 90); do
    if docker exec "k3d-${CLUSTER}-server-0" sh -c 'test -s /run/flannel/subnet.env' 2>/dev/null &&
      kubectl -n kube-system get deploy coredns local-path-provisioner >/dev/null 2>&1 &&
      kubectl get storageclass local-path >/dev/null 2>&1; then
      ready=1
      break
    fi
    sleep 2
  done
  [[ -n "${ready}" ]] || fail "k3s system components did not appear in time"
  kubectl -n kube-system rollout status deploy/coredns --timeout=5m >/dev/null
  kubectl -n kube-system rollout status deploy/local-path-provisioner --timeout=5m >/dev/null
}

wait_ready() {
  local deployment
  for deployment in "${DEPLOYMENTS[@]}"; do
    kubectl -n "${NS}" rollout status "deployment/${RELEASE}-${deployment}" --timeout=15m
  done
  # A rollout is over while the pod it replaces still answers, and the forward
  # stays connected to it.
  local pod
  for pod in $(kubectl -n "${NS}" get pods -o json |
    jq -r '.items[] | select(.metadata.deletionTimestamp) | .metadata.name'); do
    kubectl -n "${NS}" wait --for=delete "pod/${pod}" --timeout=3m || true
  done
  pkill -f "port-forward svc/${RELEASE}-web 3100:3100" || true
  local answers=0
  for _ in $(seq 1 180); do
    # Three times in a row: a restarted database takes the first ones down.
    if curl -fsS -o /dev/null -m 10 "${BASE_URL}/auth/ready/" 2>/dev/null &&
      curl -fsS -o /dev/null -m 10 "${BASE_URL}/api/ping" 2>/dev/null &&
      curl -fsS -o /dev/null -m 10 "${BASE_URL}/iam/realms/classifyre/.well-known/openid-configuration" 2>/dev/null; then
      answers=$((answers + 1))
      [[ "${answers}" -lt 3 ]] || return 0
    else
      answers=0
    fi
    sleep 5
  done
  fail "the release does not answer at ${BASE_URL}"
}

RUN="up$(date +%s)"
smoke() { # smoke <test> [env...]
  local test=$1; shift
  (cd "${ROOT}/apps/e2e" && env SMOKE_RUN="${RUN}" SMOKE_KEEP_WORKSPACE=1 "$@" bunx playwright test --grep "${test}")
}

check_data() { # after every change: workspace, findings, semantic search, pgvector
  local pgvector versions
  pgvector="$(bash "${ROOT}/scripts/check-postgres-versions.sh" pgvector)"
  smoke @after-restart SMOKE_AFTER_RESTART=1 SMOKE_EXPECT_PGVECTOR="${pgvector}"
  versions="$(pgvector_versions)"
  [[ -n "${versions}" ]] || fail "no database has pgvector"
  if grep -vE " ${pgvector//./\\.}\$" <<< "${versions}"; then fail "these databases do not have pgvector ${pgvector}"; fi
  ok "workspace, findings and semantic search are there; pgvector ${pgvector} in every database"
}

this_chart() { # this_chart [helm arguments...]
  helm upgrade "${RELEASE}" "${CHART}" --namespace "${NS}" -f "${VALUES}" \
    --set-string api.image.tag="${IMAGE_TAG}" \
    --set-string api.cliJobs.image.tag="${IMAGE_TAG}" \
    --set-string frontend.image.tag="${IMAGE_TAG}" \
    --set-string postgres.embedded.image.tag="${IMAGE_TAG}" \
    --set-string postgres.embedded.majorUpgrade.image.tag="${IMAGE_TAG}" \
    --set-string sqlGateway.catalog.image.tag="${IMAGE_TAG}" \
    "$@" >/dev/null
}

major_of() { sed -nE 's/^FROM postgres:([0-9]+)\..*/\1/p' "$1" | sort -n | tail -1; }
current="$(major_of "${ROOT}/docker/postgres/Dockerfile")"
# The newest PostgreSQL the upgrade image has.
next="$(major_of "${ROOT}/docker/postgres-upgrade/Dockerfile")"

step "A cluster of its own"
k3d cluster delete "${CLUSTER}" >/dev/null 2>&1 || true
# With the Docker Hub login of this machine, if its config file holds one (as in
# CI): without, a shared address soon meets the limit for anonymous pulls.
login="$(jq -r '.auths["https://index.docker.io/v1/"].auth // empty' "${DOCKER_CONFIG:-${HOME}/.docker}/config.json" 2>/dev/null || true)"
(umask 077; if [[ -n "${login}" ]]; then
  printf 'configs:\n  registry-1.docker.io:\n    auth:\n      auth: %s\n' "${login}"
else
  echo '{}'
fi > "${TMP_DIR}/registries.yaml")
k3d cluster create "${CLUSTER}" --no-lb --wait --timeout 5m \
  --registry-config "${TMP_DIR}/registries.yaml" \
  --kubeconfig-update-default=false --k3s-arg '--disable=traefik@server:0' >/dev/null
k3d kubeconfig get "${CLUSTER}" > "${KUBECONFIG}"
chmod 600 "${KUBECONFIG}"
wait_cluster_ready
kubectl create namespace "${NS}" >/dev/null

step "Installing the released chart ${FROM_VERSION:-(latest)}"
helm install "${RELEASE}" oci://registry-1.docker.io/classifyre/classifyre-core \
  ${FROM_VERSION:+--version "${FROM_VERSION}"} --namespace "${NS}" -f "${VALUES}" >/dev/null
helm -n "${NS}" list
(while :; do kubectl -n "${NS}" port-forward "svc/${RELEASE}-web" 3100:3100 >/dev/null 2>&1 || true; sleep 1; done) &
FORWARD=$!
wait_ready
# The seed needs the tenant's `admins` group to have its rights.
for _ in $(seq 1 60); do
  # Not `grep -q`: it would end the pipe early and fail `kubectl logs`.
  if kubectl -n "${NS}" logs "deploy/${RELEASE}-api" --tail=-1 | grep "Sign-in tenants are set up" >/dev/null; then break; fi
  sleep 10
done
SMOKE_TARGET=k8s bash "${ROOT}/scripts/smoke/seed.sh"
smoke @before-upgrade SMOKE_BEFORE_UPGRADE=1
installed="$(postgres_major)"
pgvector_versions
ok "PostgreSQL ${installed}, a workspace with findings and embeddings"

step "helm upgrade to this checkout's chart, images ${IMAGE_TAG}"
if [[ "${installed}" == "${current}" ]]; then
  this_chart
else
  this_chart --set postgres.embedded.majorUpgrade.enabled=true
fi
wait_ready
[[ "$(postgres_major)" == "${current}" ]] || fail "PostgreSQL is $(postgres_major), not ${current}"
check_data

if [[ "${ONLY_CHART:-0}" == 1 ]]; then
  printf '\n\033[32mChart upgrade test passed\033[0m\n'
  exit 0
fi
if [[ "${next}" == "${current}" ]]; then
  printf '\n\033[32mChart upgrade test passed\033[0m, without a major upgrade: %s\n' \
    "docker/postgres-upgrade/Dockerfile has nothing newer than PostgreSQL ${current}"
  exit 0
fi

step "The database image with PostgreSQL ${next}"
# What the release with the next major version will ship: the same Dockerfile
# with the versions the upgrade image already has.
next_tag="$(sed -nE "s/^FROM postgres:(${next}\.[^ ]+).*/\1/p" "${ROOT}/docker/postgres-upgrade/Dockerfile")"
[[ -n "${next_tag}" ]] || fail "cannot read the tag of PostgreSQL ${next} in docker/postgres-upgrade/Dockerfile"
cp -R "${ROOT}/docker/postgres" "${TMP_DIR}/postgres"
sed -E "s|^FROM postgres:[^ ]+|FROM postgres:${next_tag}|; s|PG_MAJOR=${current}|PG_MAJOR=${next}|; s|(^FROM pgvector/pgvector:.*-pg)${current}|\\1${next}|; s|/postgresql/${current}/|/postgresql/${next}/|g" \
  "${ROOT}/docker/postgres/Dockerfile" > "${TMP_DIR}/postgres/Dockerfile"
docker build -q -t "${NEXT_IMAGE}" "${TMP_DIR}/postgres" >/dev/null
# `k3d image import` reports success also when it imported nothing.
imported=""
for _ in 1 2 3; do
  k3d image import -c "${CLUSTER}" "${NEXT_IMAGE}"
  if docker exec "k3d-${CLUSTER}-server-0" crictl inspecti -q "docker.io/${NEXT_IMAGE}" >/dev/null; then
    imported=1
    break
  fi
done
[[ -n "${imported}" ]] || fail "the cluster did not take ${NEXT_IMAGE}"
NEXT=(--set-string "postgres.embedded.image.tag=${NEXT_IMAGE#*:}" --set postgres.embedded.image.pullPolicy=Never
  --set-string "postgres.embedded.majorUpgrade.targetMajor=${next}")

step "Without majorUpgrade.enabled the new version leaves the database alone"
this_chart "${NEXT[@]}"
refused=""
for _ in $(seq 1 60); do
  refused="$(kubectl -n "${NS}" logs -l app.kubernetes.io/component=postgres -c postgres --tail=-1 2>/dev/null |
    grep "majorUpgrade.enabled" || true)"
  [[ -z "${refused}" ]] || break
  sleep 5
done
[[ -n "${refused}" ]] || fail "PostgreSQL ${next} did not refuse the database of PostgreSQL ${current}"
ok "${refused}"

step "PostgreSQL ${current} to ${next}, copy"
this_chart "${NEXT[@]}" --set postgres.embedded.majorUpgrade.enabled=true
wait_ready
kubectl -n "${NS}" logs "deploy/${RELEASE}-postgres" -c pg-major-upgrade --tail=15
[[ "$(postgres_major)" == "${next}" ]] || fail "PostgreSQL is $(postgres_major), not ${next}"
check_data

step "Back to PostgreSQL ${current}"
this_chart --set postgres.embedded.majorUpgrade.rollback=true
wait_ready
[[ "$(postgres_major)" == "${current}" ]] || fail "PostgreSQL is $(postgres_major), not ${current}"
check_data

step "PostgreSQL ${current} to ${next}, link"
this_chart "${NEXT[@]}" --set postgres.embedded.majorUpgrade.enabled=true --set postgres.embedded.majorUpgrade.mode=link
wait_ready
[[ "$(postgres_major)" == "${next}" ]] || fail "PostgreSQL is $(postgres_major), not ${next}"
check_data

printf '\n\033[32mChart upgrade test passed\033[0m\n'
