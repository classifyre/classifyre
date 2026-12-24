#!/usr/bin/env bash
# The database image (Helm) and the all-in-one image must ship the same pgvector
# version: Dependabot bumps both Dockerfiles together, and this fails CI if they
# ever drift apart.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
postgres_tag=$(sed -n 's|^FROM pgvector/pgvector:\([^ ]*\) AS .*|\1|p' "$ROOT/docker/postgres/Dockerfile")
allinone_tag=$(sed -n 's|^FROM pgvector/pgvector:\([^ ]*\) AS .*|\1|p' "$ROOT/docker/Dockerfile")

if [ -z "$postgres_tag" ] || [ -z "$allinone_tag" ]; then
  echo "could not read the pgvector version (docker/postgres/Dockerfile: '${postgres_tag}', docker/Dockerfile: '${allinone_tag}')" >&2
  exit 1
fi
if [ "$postgres_tag" != "$allinone_tag" ]; then
  echo "pgvector differs: docker/postgres/Dockerfile has ${postgres_tag}, docker/Dockerfile has ${allinone_tag}." >&2
  echo "Keep both pinned to the same version." >&2
  exit 1
fi
echo "pgvector ${postgres_tag} in both classifyre/postgres and the all-in-one image."
