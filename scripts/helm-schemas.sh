#!/usr/bin/env bash
# Checks the rendered chart against the Kubernetes API schemas, the way an API
# server would: rendering alone accepts a misspelled or misplaced field.
# Each profile on the oldest Kubernetes the chart supports and on a recent one.
# Needs helm and Docker.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHART="${REPO_ROOT}/helm/classifyre"
KUBECONFORM="ghcr.io/yannh/kubeconform:v0.8.0@sha256:faffaf43f95aa6425306e1ab8d6fcad72acb9049158f38e574c085ea1ec0f64e"
OLDEST="$(sed -nE 's/^kubeVersion: ">=([0-9.]+)-0"/\1/p' "${CHART}/Chart.yaml")"
VERSIONS=("${OLDEST:?no kubeVersion in Chart.yaml}" 1.34.0)

# Every schema is downloaded once, not once per check.
CACHE="$(mktemp -d)"
chmod 0777 "${CACHE}"
trap 'rm -rf "${CACHE}"' EXIT

# -ignore-missing-schemas: custom resources (CloudNativePG, Traefik).
validate() { # validate <version> <manifests>
  docker run --rm -i --user "$(id -u):$(id -g)" -v "${CACHE}:/cache" "${KUBECONFORM}" -strict -ignore-missing-schemas \
    -cache /cache -kubernetes-version "$1" <<<"$2" 2>&1
}

check() {
  local profile="$1"
  shift
  local rendered version output attempt
  rendered="$(helm template classifyre "${CHART}" "$@")"
  for version in "${VERSIONS[@]}"; do
    for attempt in 1 2 3 4; do
      if output="$(validate "${version}" "${rendered}")"; then
        output=""
        break
      fi
      # Only a failed download is worth another try, not a wrong manifest.
      [[ "${output}" == *"failed downloading schema"* && "${attempt}" -lt 4 ]] || break
      sleep $((attempt * 20))
    done
    if [[ -z "${output}" ]]; then
      echo "  ✓ ${profile}, Kubernetes ${version}"
    else
      printf '%s\n' "${output}"
      echo "  ✗ ${profile}, Kubernetes ${version}"
      FAILED=1
    fi
  done
}

FAILED=0
PRODUCTION="${CHART}/values-production.example.yaml"
OPENSHIFT="${CHART}/values-openshift.example.yaml"
check "trial" --set iam.appUrl=http://localhost:3000 --set networkPolicy.enabled=true
check "production example" -f "${PRODUCTION}"
check "OpenShift" -f "${OPENSHIFT}" --set iam.appUrl=https://classifyre.example.com --set networkPolicy.enabled=true
# As the example's "OpenShift" notes say: no ingress, no selector of your own.
check "production on OpenShift" -f "${OPENSHIFT}" -f "${PRODUCTION}" \
  --set ingress.enabled=false --set iam.appUrl=https://classifyre.example.com \
  --set networkPolicy.ingressNamespaceSelector=null
exit "${FAILED}"
