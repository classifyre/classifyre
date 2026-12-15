#!/usr/bin/env bash
# Run web (3000), docs (3002), blog (3003), documentation (3004) and marketing (3005)
# reachable over the LAN.
#
# Defaults Docusaurus apps to `serve` (auto-building if `build/` is missing) so both
# EN & DE locales, offline Cmd+K search, and llms.txt work over LAN.
# Set DOCUSAURUS_MODE=dev for single-locale HMR dev servers instead.
set -euo pipefail
cd "$(dirname "$0")/../.."

trap 'kill 0' EXIT INT TERM

# Always start from a clean Next.js cache.
rm -rf apps/web/.next apps/docs/.next apps/blog/.next

DOCUSAURUS_CMD="${DOCUSAURUS_MODE:-serve}"
if [ "${DOCUSAURUS_CMD}" = "serve" ]; then
  if [ ! -d apps/documentation/build ]; then
    echo "Building apps/documentation first..."
    DOCS_BASE_PATH=/ bun run --cwd apps/documentation build
  fi
  if [ ! -d apps/marketing/build ]; then
    echo "Building apps/marketing first..."
    bun run --cwd apps/marketing build
  fi
fi

IP="$(ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}' || true)"
echo "web           (with sign-in) see address printed below, port 3000"
echo "docs          http://${IP:-localhost}:3002"
echo "blog          http://${IP:-localhost}:3003"
echo "documentation http://${IP:-localhost}:3004  (mode: ${DOCUSAURUS_CMD})"
echo "marketing     http://${IP:-localhost}:3005  (mode: ${DOCUSAURUS_CMD}, EN + /de/)"

LAN=1 ./scripts/dev/web-iam.sh &
bun run --cwd apps/docs dev --hostname 0.0.0.0 &
bun run --cwd apps/blog dev --hostname 0.0.0.0 &
bun run --cwd apps/documentation "${DOCUSAURUS_CMD}" --host 0.0.0.0 --no-open &
bun run --cwd apps/marketing "${DOCUSAURUS_CMD}" --host 0.0.0.0 --no-open &
wait
