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
  image postgres-showcase docker.io/classifyre/postgres 1.1.0
  image postgres-branch docker.io/classifyre/postgres feat-x
  image untagged docker.io/library/busybox
} | jq -sc '{images: .}')"
containers='{"containers":[
  {"state":"CONTAINER_RUNNING","imageRef":"ours-running","image":{"image":"ours-running"}},
  {"state":"CONTAINER_EXITED","imageRef":"ours","image":{"image":"ours"}}]}'
remove() { unused_images "$1" "${images}" "${containers}" | paste -sd, -; }
check "removes unused branch images, also another branch's" "ours,other,replaced,postgres-branch" "$(remove '["0.10.6"]')"
check "keeps the tag of a preview that is still there" "ours,replaced,postgres-branch" "$(remove '["0.10.6","feat-x-2"]')"
check "never removes a version, whatever is in use" "ours,other,replaced,postgres-branch" "$(remove '[]')"

for branch in 0.10.6 v0.10.6 latest build-cache-amd64; do
  check "keeps the branch '${branch}' off that tag" "branch-${branch}" "$(image_tag "${branch}")"
done
check "leaves an ordinary branch its tag" "feat-latest" "$(image_tag feat/latest)"
check "leaves a numbered branch its tag" "123-fix" "$(image_tag 123-fix)"

# The folders of volumes, with this machine as the node.
STORAGE="$(mktemp -d)"
trap 'rm -rf "${STORAGE}"' EXIT
on_host() { sh -c "$1"; }
mkdir "${STORAGE}"/pvc-1_{classifyre_classifyre-postgres-data,preview-gone_preview-gone-postgres-data,preview-here_data,default_preview-x}
remove_folders "preview-here preview-other" >/dev/null
check "removes only the folders of previews that are gone" \
  "pvc-1_classifyre_classifyre-postgres-data,pvc-1_default_preview-x,pvc-1_preview-here_data" \
  "$(ls "${STORAGE}" | paste -sd, -)"

exit "${failed}"
