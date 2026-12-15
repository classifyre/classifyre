#!/usr/bin/env bash
# Installs or upgrades the sources chart. The Backblaze B2 keys come from .env
# (not in git) through stdin, so they are in no file of the chart and in no
# command line:
#
#   development/showcase/install.sh -f chart/values-dev.yaml     # local
#   development/showcase/install.sh -f my-vps-values.yaml        # the showcase
#
#   NS  the namespace (showcase-sources)
set -euo pipefail
cd "$(dirname "$0")"
NS=${NS:-showcase-sources}
[ -f .env ] || { echo "no .env: it needs B2_READ_KEY_ID, B2_READ_KEY, B2_MAINTAIN_KEY_ID and B2_MAINTAIN_KEY" >&2; exit 1; }
set -a; . ./.env; set +a
helm upgrade --install showcase-sources chart -n "$NS" --create-namespace "$@" -f - <<YAML
credentials:
  b2ReadKeyId: "${B2_READ_KEY_ID:?}"
  b2ReadKey: "${B2_READ_KEY:?}"
  b2MaintainKeyId: "${B2_MAINTAIN_KEY_ID:?}"
  b2MaintainKey: "${B2_MAINTAIN_KEY:?}"
YAML
