#!/usr/bin/env bash
# Signs one published image or chart with Cosign and checks the signature.
#
# Usage: scripts/sign-artifact.sh <registry/repository:tag>
#
# Keyless: in GitHub Actions the workflow's own identity signs, so there is no
# key to keep or leak. The signature goes on the digest, not on the tag, which
# could be moved later. Needs `cosign` and `oras`, logged in to the registry.
# COSIGN_ARGS / COSIGN_VERIFY_ARGS replace the defaults (a local test with a key).
set -euo pipefail

REF="${1:?usage: sign-artifact.sh <registry/repository:tag>}"
REPOSITORY="${REF%:*}"

if [[ -n "${COSIGN_ARGS:-}" ]]; then
  read -ra SIGN_ARGS <<<"${COSIGN_ARGS}"
  read -ra VERIFY_ARGS <<<"${COSIGN_VERIFY_ARGS:?set it together with COSIGN_ARGS}"
else
  SIGN_ARGS=()
  VERIFY_ARGS=(
    --certificate-oidc-issuer https://token.actions.githubusercontent.com
    --certificate-identity-regexp "^https://github.com/${GITHUB_REPOSITORY:?}/\.github/workflows/sign\.yml@"
  )
fi

digest="$(oras resolve ${ORAS_ARGS:-} "${REF}")"
if ! [[ "${digest}" =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo "No digest for ${REF}: '${digest}'" >&2
  exit 1
fi

echo "Signing ${REF} (${digest})"
# --recursive: the image of every platform too, not only the list of them.
cosign sign --yes --recursive ${SIGN_ARGS[@]+"${SIGN_ARGS[@]}"} "${REPOSITORY}@${digest}"
cosign verify "${VERIFY_ARGS[@]}" "${REPOSITORY}@${digest}" >/dev/null
echo "Verified ${REPOSITORY}@${digest}"
