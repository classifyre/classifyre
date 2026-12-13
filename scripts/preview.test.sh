#!/usr/bin/env bash
# What scripts/preview.sh must never get wrong: which namespace it may touch
# and which images it may remove. No cluster needed.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=scripts/preview.sh
source scripts/preview.sh

failed=0
check() { # check <what> <expected> <actual>
  if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; else echo "  ✗ $1: expected '$2', got '$3'" >&2; failed=1; fi
}

check "a short branch keeps its name" preview-develop "$(preview_name develop)"
check "slashes and case" preview-feature-abc-123 "$(preview_name Feature/ABC_123)"
long_a="$(preview_name feat/column-lineage-canvas)"
long_b="$(preview_name feat/column-lineage-table)"
check "a long branch is cut to 30 characters" yes "$( ((${#long_a} <= 30)) && echo yes)"
check "two long branches stay apart" yes "$([[ "${long_a}" != "${long_b}" ]] && echo yes)"
for branch in develop feat/column-lineage-canvas dependabot/bun/develop/nestjs/cli-12.0.15 classifyre a; do
  check "the name of ${branch} is accepted" ok "$( (require_name "$(preview_name "${branch}")" && echo ok) 2>/dev/null || echo refused)"
done
for namespace in classifyre classifyre-develop kube-system default preview- preview-A "preview-a b" ""; do
  check "refuses the namespace '${namespace}'" refused "$( (require_name "${namespace}" && echo ok) 2>/dev/null || echo refused)"
done

image() { # image <id> <repository> [tag...]
  local id="$1" repository="$2"; shift 2
  jq -nc --arg id "${id}" --arg repository "${repository}" \
    '{id: $id, repoTags: ($ARGS.positional | map($repository + ":" + .)), repoDigests: [$repository + "@sha256:" + $id]}' --args "$@"
}
images="$({
  image showcase-api docker.io/classifyre/api 0.10.6
  image showcase-cli docker.io/classifyre/cli 0.10.6
  image both docker.io/classifyre/web 0.10.6 feat-x
  image ours docker.io/classifyre/api feat-x
  image ours-running docker.io/classifyre/web feat-x
  image other docker.io/classifyre/cli feat-x-2
  image replaced docker.io/classifyre/cli
  image postgres docker.io/pgvector/pgvector 0.8.7-pg18-bookworm
  image untagged docker.io/library/busybox
} | jq -sc '{images: .}')"
containers='{"containers":[
  {"state":"CONTAINER_RUNNING","imageRef":"ours-running","image":{"image":"ours-running"}},
  {"state":"CONTAINER_EXITED","imageRef":"ours","image":{"image":"ours"}}]}'
remove() { preview_images "$1" "${images}" "${containers}" | paste -sd, -; }
check "removes this preview's images only" "ours,replaced" "$(remove feat-x)"
check "never removes a released version" "replaced" "$(remove 0.10.6)"
check "without a tag, only untagged ones" "replaced" "$(remove "")"

exit "${failed}"
