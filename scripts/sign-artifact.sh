#!/usr/bin/env bash
# Signs one published image or chart with Cosign and checks the signature.
#
# Usage: scripts/sign-artifact.sh <registry/repository@sha256:…>
#
# Takes a digest only: a tag could have been moved since the build that made it,
# and the signature would then vouch for something we never built.
# Keyless: in GitHub Actions the workflow's own identity signs, so there is no
# key to keep or leak. Needs `cosign`, logged in to the registry.
# COSIGN_ARGS / COSIGN_VERIFY_ARGS replace the defaults (a local test with a key).
set -euo pipefail

REF="${1:?usage: sign-artifact.sh <registry/repository@sha256:…>}"
if ! [[ "${REF}" =~ ^[^@[:space:]]+@sha256:[0-9a-f]{64}$ ]]; then
  echo "Not a digest reference: '${REF}'" >&2
  exit 2
fi

if [[ -n "${COSIGN_ARGS:-}" ]]; then
  read -ra SIGN_ARGS <<<"${COSIGN_ARGS}"
  read -ra VERIFY_ARGS <<<"${COSIGN_VERIFY_ARGS:?set it together with COSIGN_ARGS}"
else
  SIGN_ARGS=()
  # The same check the docs give (Deployment → Verify a release).
  VERIFY_ARGS=(
    --certificate-oidc-issuer https://token.actions.githubusercontent.com
    --certificate-identity "https://github.com/${GITHUB_REPOSITORY:?}/.github/workflows/sign.yml@refs/heads/develop"
  )
fi

echo "Signing ${REF}"
# --recursive: the image of every platform too, not only the list of them.
cosign sign --yes --recursive ${SIGN_ARGS[@]+"${SIGN_ARGS[@]}"} "${REF}"
cosign verify "${VERIFY_ARGS[@]}" "${REF}" >/dev/null
echo "Verified ${REF}"
