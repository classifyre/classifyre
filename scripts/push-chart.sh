#!/usr/bin/env bash
# Packages helm/classifyre, pushes it to an OCI registry, and writes its
# sha256 digest to stdout (last line) and optionally to a file.
#
# Usage: scripts/push-chart.sh <version> <docker-namespace> [digest-file]
set -euo pipefail

VERSION="${1:?usage: push-chart.sh <version> <docker-namespace> [digest-file]}"
NAMESPACE="${2:?usage: push-chart.sh <version> <docker-namespace> [digest-file]}"
DIGEST_FILE="${3:-}"

helm package helm/classifyre >&2
output="$(helm push "classifyre-core-${VERSION}.tgz" "oci://registry-1.docker.io/${NAMESPACE}" 2>&1)"
printf '%s\n' "${output}" >&2

digest="$(grep -oE 'sha256:[0-9a-f]{64}' <<< "${output}" | head -n 1)"
[[ "${digest}" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo "Failed to read published chart digest" >&2; exit 1; }
echo "Published oci://registry-1.docker.io/${NAMESPACE}/classifyre-core:${VERSION} (${digest})" >&2

if [[ -n "${DIGEST_FILE}" ]]; then
  printf '%s\n' "${digest}" > "${DIGEST_FILE}"
fi
printf '%s\n' "${digest}"
