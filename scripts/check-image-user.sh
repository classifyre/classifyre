#!/usr/bin/env bash
# Runs a service image the way OpenShift does: with a user ID nobody chose, in
# group 0. What the app writes to has to belong to that group. Each check does
# the first thing that failed for real before the images allowed it.
#
# Usage: scripts/check-image-user.sh <web|api|cli> <image>
set -euo pipefail

SERVICE="${1:?usage: check-image-user.sh <web|api|cli> <image>}"
IMAGE="${2:?usage: check-image-user.sh <web|api|cli> <image>}"

case "${SERVICE}" in
  web) # Next.js writes its cache there.
    SCRIPT='cd /app/apps/web && touch .next/.write-check && echo "web cache is writable"'
    EXPECTED='web cache is writable' ;;
  api) # No database answers, but Prisma gets as far as asking for one.
    SCRIPT='cd /app/api && DATABASE_URL=postgresql://x:x@127.0.0.1:1/x node_modules/.bin/prisma migrate deploy'
    EXPECTED="Can't reach database server" ;;
  cli) # Detectors take a lock in the Python environment, to add packages to it.
    SCRIPT='cd /app/apps/cli && python -c "from src.detectors.secrets.detector import SecretsDetector; SecretsDetector(); print(\"detector is ready\")"'
    EXPECTED='detector is ready' ;;
  *) echo "Unknown service: ${SERVICE}" >&2; exit 2 ;;
esac

# Whatever the app's own user may write, the group may too.
closed="$(docker run --rm --user 0 --entrypoint sh "${IMAGE}" -c \
  'find /app ! -type l -perm -u=w ! -perm -g=w | head -n 5; find /app ! -group 0 | head -n 5')"
if [[ -n "${closed}" ]]; then
  echo "  ✗ ${SERVICE}: group 0 may not write to:" >&2
  echo "${closed}" >&2
  exit 1
fi

# /cache is a volume in the chart, which the pod may write to.
output="$(docker run --rm --user 1234567890:0 --tmpfs /cache:mode=1777 --entrypoint sh "${IMAGE}" -c "${SCRIPT}" 2>&1)" || true
if grep -qF "${EXPECTED}" <<<"${output}"; then
  echo "  ✓ ${SERVICE} runs as any user ID in group 0"
else
  echo "  ✗ ${SERVICE} does not run as any user ID in group 0:" >&2
  tail -n 20 <<<"${output}" >&2
  exit 1
fi
