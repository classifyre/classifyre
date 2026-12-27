#!/usr/bin/env bash
# Validate critical security and correctness invariants in the rendered Helm chart.
# Run after helm-lint.sh and before deploying.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
CHART_DIR="${CHART_DIR:-${REPO_ROOT}/helm/classifyre}"
HELM_COMMON_ARGS=(
  --set "postgres.external.password=${POSTGRES_EXTERNAL_PASSWORD:-snapshot-password}"
  --set "api.maskedConfigEncryption.value=${CLASSIFYRE_MASKED_CONFIG_KEY:-snapshot-classifyre-masked-key-0001}"
  # Pinned so the rendered output stays deterministic: the chart otherwise
  # generates a random key on every render.
  --set "api.internalApiKey.value=${CLASSIFYRE_INTERNAL_KEY:-snapshot-classifyre-internal-key-0001}"
  --set "ingress.host=validate.example.com"
  # The query worker's NetworkPolicy needs the cluster's networks (k3s's here).
  --set "queryWorker.networkPolicy.clusterCidrs={10.42.0.0/16,10.43.0.0/16}"
)

if ! command -v helm >/dev/null 2>&1; then
  echo "helm is required." >&2
  exit 1
fi

PASS=0
FAIL=0

assert_contains() {
  local description="$1"
  local pattern="$2"
  local rendered="$3"
  if grep -qF -- "${pattern}" <<<"${rendered}"; then
    echo "  ✓ ${description}"
    PASS=$((PASS + 1))
  else
    echo "  ✗ ${description} — expected to find: ${pattern}"
    FAIL=$((FAIL + 1))
  fi
}

assert_not_contains() {
  local description="$1"
  local pattern="$2"
  local rendered="$3"
  if ! grep -qF -- "${pattern}" <<<"${rendered}"; then
    echo "  ✓ ${description}"
    PASS=$((PASS + 1))
  else
    echo "  ✗ ${description} — expected NOT to find: ${pattern}"
    FAIL=$((FAIL + 1))
  fi
}

assert_count_at_least() {
  local description="$1"
  local pattern="$2"
  local minimum="$3"
  local rendered="$4"
  local count
  count="$(grep -cF -- "${pattern}" <<<"${rendered}" || true)"
  if [[ "${count}" -ge "${minimum}" ]]; then
    echo "  ✓ ${description}"
    PASS=$((PASS + 1))
  else
    echo "  ✗ ${description} — expected at least ${minimum}, found ${count}: ${pattern}"
    FAIL=$((FAIL + 1))
  fi
}

run_checks() {
  local label="$1"
  local values_file="$2"
  local rendered
  # Always render with embedded postgres so the Deployment is present to validate.
  rendered="$(helm template classifyre "${CHART_DIR}" -f "${values_file}" "${HELM_COMMON_ARGS[@]}" \
    --set postgres.mode=embedded --set postgres.embedded.password=validate-password)"

  echo ""
  echo "── ${label} ──"

  # ── CLI job: non-root writable PVC mounts ─────────────────────────────────
  # fsGroup:10001 ensures Kubernetes pre-chowns PVCs (uv-cache, runner-logs)
  # so uid 10001 can write on fresh installs.
  assert_contains \
    "CLI job podSecurityContext sets fsGroup: 10001" \
    "fsGroup: 10001" \
    "${rendered}"

  assert_contains \
    "CLI job podSecurityContext sets runAsUser: 10001" \
    "runAsUser: 10001" \
    "${rendered}"

  assert_contains \
    "CLI job env includes HOME=/tmp" \
    '"HOME"' \
    "${rendered}"

  assert_contains \
    "API receives its internal callback base URL" \
    "CLASSIFYRE_INTERNAL_API_URL" \
    "${rendered}"

  # Without this the API cannot distinguish CLI write-backs from public
  # traffic, leaving the ingest endpoints open on an unauthenticated instance.
  assert_contains \
    "API and worker receive the internal API key" \
    "CLASSIFYRE_INTERNAL_KEY" \
    "${rendered}"

  # The key must never be baked into the job template on disk; the API injects
  # it per job so local and non-Helm launches carry the same value.
  assert_not_contains \
    "CLI Job template does not hardcode the internal API key" \
    '"name": "CLASSIFYRE_INTERNAL_KEY"' \
    "${rendered}"

  assert_not_contains \
    "CLI Job template does not hardcode an unscoped API URL" \
    '"name": "CLASSIFYRE_OUTPUT_REST_URL"' \
    "${rendered}"

  assert_count_at_least \
    "API and worker pods both wait for the migration lock" \
    "- name: prisma-migrate" \
    2 \
    "${rendered}"

  assert_contains \
    "Namespace background execution has a global concurrency limit" \
    "MAX_CONCURRENT_NAMESPACE_JOBS" \
    "${rendered}"

  assert_contains \
    "API reserves database connections for interactive requests" \
    "PRISMA_INTERACTIVE_POOL_MAX" \
    "${rendered}"

  assert_contains \
    "Deleted workspaces have a bounded retention window" \
    "NAMESPACE_RETENTION_DAYS" \
    "${rendered}"

  # ── Postgres embedded: non-root startup ───────────────────────────────────
  # postgres:18 entrypoint skips chmod when already running as uid 999.
  # Without runAsUser:999 it tries to chmod the data dir and fails with
  # allowPrivilegeEscalation:false + drop ALL caps.
  assert_contains \
    "Postgres podSecurityContext sets runAsUser: 999" \
    "runAsUser: 999" \
    "${rendered}"

  assert_contains \
    "Postgres podSecurityContext sets fsGroup: 999" \
    "fsGroup: 999" \
    "${rendered}"

  # ── Postgres: no privilege escalation ─────────────────────────────────────
  assert_contains \
    "Postgres containerSecurityContext disallows privilege escalation" \
    "allowPrivilegeEscalation: false" \
    "${rendered}"
}

assert_count_exact() {
  local description="$1"
  local pattern="$2"
  local expected="$3"
  local rendered="$4"
  local count
  count="$(grep -cF -- "${pattern}" <<<"${rendered}" || true)"
  if [[ "${count}" -eq "${expected}" ]]; then
    echo "  ✓ ${description}"
    PASS=$((PASS + 1))
  else
    echo "  ✗ ${description} — expected exactly ${expected}, found ${count}: ${pattern}"
    FAIL=$((FAIL + 1))
  fi
}

run_env_uniqueness_checks() {
  local label="$1"
  local values_file="$2"
  local rendered
  rendered="$(helm template classifyre "${CHART_DIR}" -f "${values_file}" "${HELM_COMMON_ARGS[@]}" \
    --set postgres.mode=embedded --set postgres.embedded.password=validate-password)"

  echo ""
  echo "── ${label} ──"

  # api.env is spread after the chart-computed env block. A computed entry
  # that is ALSO set via api.env used to render twice (UNDER_PRESSURE_MAX_RSS_BYTES
  # as both the derived guard and the VPS "0" override), and the API server
  # rejects that strategic-merge patch ("doesn't match $setElementOrder"),
  # failing the whole release upgrade. Each name must appear exactly once per
  # workload container: api + worker + sql-gateway = 3 per render.
  assert_count_exact \
    "UNDER_PRESSURE_MAX_RSS_BYTES appears once per workload" \
    "- name: UNDER_PRESSURE_MAX_RSS_BYTES" \
    3 \
    "${rendered}"

  assert_count_exact \
    "UNDER_PRESSURE_MAX_HEAP_USED_BYTES appears once per workload" \
    "- name: UNDER_PRESSURE_MAX_HEAP_USED_BYTES" \
    3 \
    "${rendered}"

  assert_count_exact \
    "NODE_OPTIONS appears once per workload" \
    "- name: NODE_OPTIONS" \
    3 \
    "${rendered}"
}

run_checks "default values" "${CHART_DIR}/values.yaml"
run_env_uniqueness_checks "default values" "${CHART_DIR}/values.yaml"
# The VPS profile overrides UNDER_PRESSURE_MAX_RSS_BYTES to "0" via api.env —
# the exact combination that duplicated the entry and broke release upgrades.
run_env_uniqueness_checks "VPS profile (api.env overrides)" "${REPO_ROOT}/helm/develop/values-vps.yaml"

echo ""
echo "── SQL gateway TLS optionality ──"
rendered_tls_on="$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" \
  --set postgres.mode=embedded --set postgres.embedded.password=validate-password)"
assert_contains \
  "Default render enables SQL gateway TLS" \
  'SQL_GATEWAY_TLS_ENABLED' \
  "${rendered_tls_on}"
assert_contains \
  "Default render creates the SQL gateway TLS secret" \
  'name: classifyre-sql-tls' \
  "${rendered_tls_on}"
assert_contains \
  "Default render sets SQL_GATEWAY_TLS_CA_FILE" \
  'SQL_GATEWAY_TLS_CA_FILE' \
  "${rendered_tls_on}"

rendered_tls_off="$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" \
  --set postgres.mode=embedded --set postgres.embedded.password=validate-password \
  --set sqlGateway.tls.enabled=false)"
assert_contains \
  "Opt-out render sets SQL_GATEWAY_TLS_ENABLED to false" \
  'value: "false"' \
  "${rendered_tls_off}"
assert_not_contains \
  "Opt-out render creates no SQL gateway TLS secret" \
  'name: classifyre-sql-tls' \
  "${rendered_tls_off}"
assert_not_contains \
  "Opt-out render omits SQL_GATEWAY_TLS_CA_FILE" \
  'SQL_GATEWAY_TLS_CA_FILE' \
  "${rendered_tls_off}"
assert_not_contains \
  "Opt-out render omits SQL_GATEWAY_TLS_CERT_FILE" \
  'SQL_GATEWAY_TLS_CERT_FILE' \
  "${rendered_tls_off}"
assert_not_contains \
  "Opt-out render omits sql-tls volume" \
  'name: sql-tls' \
  "${rendered_tls_off}"

echo ""
echo "── IAM session settings (Remember Me & refresh token rotation) ──"
assert_env_value() {
  local description="$1"
  local env_name="$2"
  local env_val="$3"
  local rendered="$4"
  if awk -v n="- name: ${env_name}" -v v="value: \"${env_val}\"" '
    index($0, n) { want=1; next }
    want { if (index($0, v)) { found=1; exit } want=0 }
    END { exit !found }
  ' <<<"${rendered}"; then
    echo "  ✓ ${description}"
    PASS=$((PASS + 1))
  else
    echo "  ✗ ${description} — expected ${env_name}=${env_val}"
    FAIL=$((FAIL + 1))
  fi
}

assert_env_value "Default render passes IAM_SESSION_MANAGED=true" IAM_SESSION_MANAGED true "${rendered_tls_on}"
assert_env_value "Default render passes IAM_REMEMBER_ME=true" IAM_REMEMBER_ME true "${rendered_tls_on}"
assert_env_value "Default render passes IAM_SSO_SESSION_IDLE=1800" IAM_SSO_SESSION_IDLE 1800 "${rendered_tls_on}"
assert_env_value "Default render passes IAM_SSO_SESSION_MAX=36000" IAM_SSO_SESSION_MAX 36000 "${rendered_tls_on}"
assert_env_value "Default render passes IAM_SSO_SESSION_IDLE_REMEMBER_ME=1209600" IAM_SSO_SESSION_IDLE_REMEMBER_ME 1209600 "${rendered_tls_on}"
assert_env_value "Default render passes IAM_SSO_SESSION_MAX_REMEMBER_ME=4233600" IAM_SSO_SESSION_MAX_REMEMBER_ME 4233600 "${rendered_tls_on}"
assert_env_value "Default render passes IAM_REVOKE_REFRESH_TOKEN=true" IAM_REVOKE_REFRESH_TOKEN true "${rendered_tls_on}"
assert_env_value "Default render passes IAM_REFRESH_TOKEN_MAX_REUSE=0" IAM_REFRESH_TOKEN_MAX_REUSE 0 "${rendered_tls_on}"

rendered_session_unmanaged="$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" \
  --set postgres.mode=embedded --set postgres.embedded.password=validate-password \
  --set iam.session.managed=false)"
assert_env_value \
  "Unmanaged session render sets IAM_SESSION_MANAGED=false" \
  IAM_SESSION_MANAGED \
  false \
  "${rendered_session_unmanaged}"

assert_template_fails() {
  local description="$1"
  shift
  if helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" \
    --set postgres.mode=embedded --set postgres.embedded.password=validate-password \
    "$@" >/dev/null 2>&1; then
    echo "  ✗ ${description} — expected helm template to fail"
    FAIL=$((FAIL + 1))
  else
    echo "  ✓ ${description}"
    PASS=$((PASS + 1))
  fi
}

assert_template_fails \
  "Rejects ssoSessionIdleSeconds > ssoSessionMaxSeconds" \
  --set iam.session.ssoSessionIdleSeconds=40000
assert_template_fails \
  "Rejects ssoSessionIdleRememberMeSeconds > ssoSessionMaxRememberMeSeconds" \
  --set iam.session.ssoSessionIdleRememberMeSeconds=5000000
assert_template_fails \
  "Rejects negative refreshTokenMaxReuse" \
  --set iam.session.refreshTokenMaxReuse=-1

echo ""
echo "── Embedded Postgres major-upgrade initContainer ──"
assert_not_contains \
  "Default render omits pg-major-upgrade initContainer" \
  "name: pg-major-upgrade" \
  "${rendered_tls_on}"
rendered_pg_upgrade="$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" \
  --set postgres.mode=embedded --set postgres.embedded.password=validate-password \
  --set postgres.embedded.majorUpgrade.enabled=true)"
assert_contains \
  "Enabled majorUpgrade renders pg-major-upgrade initContainer" \
  "name: pg-major-upgrade" \
  "${rendered_pg_upgrade}"
assert_contains \
  "Enabled majorUpgrade uses classifyre/postgres-upgrade image" \
  "docker.io/classifyre/postgres-upgrade:" \
  "${rendered_pg_upgrade}"
assert_template_fails \
  "Rejects unsupported postgres.embedded.majorUpgrade.mode" \
  --set postgres.embedded.majorUpgrade.enabled=true \
  --set postgres.embedded.majorUpgrade.mode=overwrite
assert_not_contains \
  "Default render does not go back to an older database" \
  "CLASSIFYRE_PG_ROLLBACK" \
  "${rendered_pg_upgrade}"
assert_contains \
  "majorUpgrade.rollback reaches the database image" \
  "name: CLASSIFYRE_PG_ROLLBACK" \
  "$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" \
    --set postgres.mode=embedded --set postgres.embedded.password=validate-password \
    --set postgres.embedded.majorUpgrade.rollback=true)"
assert_template_fails \
  "Rejects an upgrade and a rollback at the same time" \
  --set postgres.embedded.majorUpgrade.enabled=true \
  --set postgres.embedded.majorUpgrade.rollback=true

echo ""
echo "── Storage ──"
rendered_plain="$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" --set networkPolicy.enabled=true)"
assert_not_contains "Installs without a bucket for scan logs" "name: S3_BUCKET" "${rendered_plain}"
assert_not_contains "Opens no extra port for S3 by itself" "port: 9000" "$(sed -n '/component: worker/,/^---/p' <<<"${rendered_plain}")"
rendered_logs="$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" --set networkPolicy.enabled=true \
  --set logStorage.enabled=true --set logStorage.existingSecret=logs --set 'networkPolicy.s3Ports={9100}')"
assert_contains "Keeps scan logs in the bucket of logStorage" "name: S3_BUCKET" "${rendered_logs}"
assert_count_at_least "API and worker reach S3 on the named ports" "port: 9100" 2 "${rendered_logs}"
assert_template_fails \
  "Says what replaced objectStorage" \
  --set objectStorage.enabled=true

echo ""
echo "── OpenShift ──"
# OpenShift refuses pods that ask for a user ID outside the namespace's range.
rendered_openshift="$(helm template classifyre "${CHART_DIR}" -f "${CHART_DIR}/values-openshift.example.yaml" \
  --set sqlGateway.enabled=true --set networkPolicy.enabled=true --set iam.appUrl=https://classifyre.example.com)"
for id_field in "runAsUser:" "runAsGroup:" " fsGroup:" '"runAsUser"' '"runAsGroup"' '"fsGroup"'; do
  assert_not_contains "OpenShift render sets no ${id_field# }" "${id_field}" "$(grep -v '#' <<<"${rendered_openshift}")"
done
assert_contains "OpenShift render still requires a non-root user" "runAsNonRoot: true" "${rendered_openshift}"
assert_not_contains "OpenShift render creates no cluster-wide priority class" "kind: PriorityClass" "${rendered_openshift}"
assert_contains "OpenShift render lets the router in" '"network.openshift.io/policy-group":"ingress"' "${rendered_openshift}"
# Its DNS pods listen there, and policies are checked against the pod's port.
assert_count_at_least "OpenShift render lets DNS out on 5353" "port: 5353" 10 "${rendered_openshift}"
assert_contains "OpenShift render creates SQL gateway NetworkPolicy" "name: classifyre-sql-gateway" "${rendered_openshift}"
assert_contains "OpenShift render creates embedded Postgres NetworkPolicy" "name: classifyre-postgres" "${rendered_openshift}"

# Every PodSpec must carry imagePullSecrets when configured (private / air-gapped registries).
rendered_pull_secrets="$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" \
  --set postgres.mode=embedded --set postgres.embedded.password=validate-password \
  --set 'imagePullSecrets[0].name=corp-registry')"
assert_count_at_least "All YAML workloads include imagePullSecrets" "name: corp-registry" 10 "${rendered_pull_secrets}"
assert_contains "CLI job template JSON includes imagePullSecrets" '"name":"corp-registry"' "${rendered_pull_secrets}"

# GitOps: iam.existingSecret suppresses lookup-generated IAM secret.
rendered_iam_existing="$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" \
  --set postgres.mode=embedded --set postgres.embedded.password=validate-password \
  --set iam.existingSecret=my-external-iam)"
assert_contains "iam.existingSecret is wired to pods" "name: my-external-iam" "${rendered_iam_existing}"
assert_not_contains "iam.existingSecret skips generated IAM Secret" "bootstrap-admin-password:" "${rendered_iam_existing}"
# The example only says what OpenShift needs: added to someone's own file, on
# either side of it, it must leave their settings alone.
openshift_example="${CHART_DIR}/values-openshift.example.yaml"
own_values="${CHART_DIR}/values-production.example.yaml"
for layers in "${openshift_example} ${own_values}" "${own_values} ${openshift_example}"; do
  read -r first second <<<"${layers}"
  rendered_layers="$(helm template classifyre "${CHART_DIR}" -f "${first}" -f "${second}")"
  assert_contains "$(basename "${first}"), then $(basename "${second}"): keeps the address" \
    'https://classifyre.example.com' "${rendered_layers}"
  assert_contains "$(basename "${first}"), then $(basename "${second}"): keeps the Ingress" \
    'kind: Ingress' "${rendered_layers}"
  assert_not_contains "$(basename "${first}"), then $(basename "${second}"): sets no user IDs" \
    'runAsUser:' "${rendered_layers}"
done

echo ""
echo "── Pod security (restricted) ──"
for profile in "openshift.enabled=false" "openshift.enabled=true"; do
  if helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" --set "${profile}" \
    | node "${REPO_ROOT}/scripts/check-pod-security.mjs"; then
    PASS=$((PASS + 1))
  else
    FAIL=$((FAIL + 1))
  fi
done
for extra in \
  "-f ${CHART_DIR}/values-production.example.yaml" \
  "-f ${CHART_DIR}/values-openshift.example.yaml --set iam.appUrl=https://classifyre.example.com --set networkPolicy.enabled=true"; do
  # shellcheck disable=SC2086
  if helm template classifyre "${CHART_DIR}" ${extra} \
    | node "${REPO_ROOT}/scripts/check-pod-security.mjs"; then
    PASS=$((PASS + 1))
  else
    FAIL=$((FAIL + 1))
  fi
done

echo ""
echo "── Email ──"
email_args=(--set email.enabled=true --set email.host=smtp.example.com
  --set email.from=classifyre@example.com --set networkPolicy.enabled=true)
rendered="$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" "${email_args[@]}" \
  --set email.auth.username=mailer --set email.auth.password=validate-mail-password)"
# Of two pods that could send, only the worker holds the password and gets out.
assert_count_exact "API and worker know there is email" "name: EMAIL_ENABLED" 2 "${rendered}"
assert_count_exact "Only the worker gets the mail server" "name: EMAIL_HOST" 1 "${rendered}"
assert_count_exact "Only the worker gets its password" "name: EMAIL_PASSWORD" 1 "${rendered}"
assert_count_exact "The network policy opens its port for one" "port: 587" 1 "${rendered}"
assert_not_contains "The password is only in the Secret" \
  'value: "validate-mail-password"' "${rendered}"
assert_not_contains "Without a mail server nothing is set" "EMAIL_" \
  "$(helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}")"
for refused in "--set email.enabled=true" \
  "${email_args[*]} --set email.security=none --set email.auth.existingSecret=mail"; do
  # shellcheck disable=SC2086
  if helm template classifyre "${CHART_DIR}" "${HELM_COMMON_ARGS[@]}" ${refused} >/dev/null 2>&1; then
    echo "  ✗ accepted: ${refused}"
    FAIL=$((FAIL + 1))
  else
    echo "  ✓ refused: ${refused}"
    PASS=$((PASS + 1))
  fi
done

echo ""
echo "── Images listed for Artifact Hub ──"
# Names only: scripts/set-release-version.mjs sets the tags at release time.
listed_images="$(sed -nE 's/^ +image: ([^ ]+):[^:]+$/\1/p' "${CHART_DIR}/Chart.yaml" | sort -u)"
used_images="$(helm template classifyre "${CHART_DIR}" --set iam.appUrl=http://localhost:3000 \
  | sed -nE 's/^ +(- )?image: "?([^" ]+):[^:"]+"?$/\2/p' | sort -u)"
if [[ "${listed_images}" == "${used_images}" ]]; then
  echo "  ✓ Chart.yaml artifacthub.io/images lists what a default install runs"
  PASS=$((PASS + 1))
else
  echo "  ✗ Chart.yaml artifacthub.io/images differs from what a default install runs:"
  diff <(echo "${listed_images}") <(echo "${used_images}") || true
  FAIL=$((FAIL + 1))
fi
# Not every cluster takes a name without a registry for one on Docker Hub:
# MicroShift and other CRI-O setups refuse it.
if grep -vE '^[a-z0-9-]+(\.[a-z0-9-]+)+/' <<<"${used_images}"; then
  echo "  ✗ The images above do not name their registry"
  FAIL=$((FAIL + 1))
else
  echo "  ✓ Every image names its registry"
  PASS=$((PASS + 1))
fi

echo ""
echo "── Documented install commands ──"
if node "${REPO_ROOT}/scripts/check-helm-commands.mjs"; then
  PASS=$((PASS + 1))
else
  FAIL=$((FAIL + 1))
fi

echo ""
echo "Results: ${PASS} passed, ${FAIL} failed"
if [[ "${FAIL}" -gt 0 ]]; then
  exit 1
fi
echo "Helm validation passed."
