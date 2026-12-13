#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

cd "${APP_DIR}"

# Without a DATABASE_URL the suite gets a PostgreSQL of its own, thrown away
# afterwards. It never picks up the one in .env, which is somebody's dev stack.
if [[ -z "${DATABASE_URL:-}" ]]; then
  exec bash "${APP_DIR}/../../scripts/with-postgres.sh" bash "${SCRIPT_DIR}/run-integration-tests.sh" "$@"
fi

if [[ -z "${INTEGRATION_TEST_SCHEMA_KEY:-}" ]]; then
  if [[ -n "${GITHUB_HEAD_REF:-}" ]]; then
    INTEGRATION_TEST_SCHEMA_KEY="${GITHUB_HEAD_REF}"
  elif [[ -n "${GITHUB_REF_NAME:-}" ]]; then
    INTEGRATION_TEST_SCHEMA_KEY="${GITHUB_REF_NAME}"
  else
    INTEGRATION_TEST_SCHEMA_KEY="$(git branch --show-current 2>/dev/null || true)"
  fi
fi

cleanup_schema() {
  if [[ -z "${INTEGRATION_TEST_SCHEMA:-}" ]]; then
    return
  fi

  echo "Dropping integration schema ${INTEGRATION_TEST_SCHEMA}..."
  DATABASE_URL="${BASE_DATABASE_URL}" \
    INTEGRATION_TEST_SCHEMA="${INTEGRATION_TEST_SCHEMA}" \
    bun run ./scripts/manage-integration-schema.ts cleanup || true
}

BASE_DATABASE_URL="${DATABASE_URL}"
if [[ -n "${INTEGRATION_TEST_SCHEMA_KEY:-}" ]]; then
  echo "Preparing isolated integration schema from key: ${INTEGRATION_TEST_SCHEMA_KEY}"
  # Capture first: a failing command inside eval "$(...)" would not abort the script.
  schema_env="$(
    DATABASE_URL="${BASE_DATABASE_URL}" \
      INTEGRATION_TEST_SCHEMA_KEY="${INTEGRATION_TEST_SCHEMA_KEY}" \
      bun run ./scripts/manage-integration-schema.ts prepare
  )"
  eval "${schema_env}"
  trap cleanup_schema EXIT
  echo "Using integration schema ${INTEGRATION_TEST_SCHEMA}"
fi

if [[ -n "${INTEGRATION_TEST_SCHEMA:-}" ]]; then
  # Schema was freshly created by the prepare step — deploy directly.
  echo "Applying migrations to fresh integration schema..."
  DATABASE_URL="${DATABASE_URL}" bun run prisma:deploy
elif [[ "${INTEGRATION_TEST_RESET_DB:-0}" == "1" ]]; then
  echo "Resetting integration database..."
  bunx prisma migrate reset --force
else
  echo "Applying pending migrations..."
  bun run prisma:deploy
fi

echo "Running API integration tests..."
bun run test:integration
