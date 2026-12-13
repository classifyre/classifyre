#!/usr/bin/env bash
# Branch previews on the shared VPS: each branch gets a namespace of its own,
# and removing one leaves nothing behind (release, database, volumes, images).
#
#   scripts/preview.sh name <branch>       the namespace of a branch
#   scripts/preview.sh tag <branch>        the image tag CI gives a branch
#   scripts/preview.sh claim <namespace>   make it, once the node has room
#   scripts/preview.sh install <namespace> install the chart there (does not wait)
#   scripts/preview.sh keep <namespace>    leave it up for KEEP_HOURS
#   scripts/preview.sh destroy <namespace> remove it and all it left on the node
#   scripts/preview.sh sweep [--all]       remove the expired ones (or every one)
#   scripts/preview.sh list
#
# The showcase (namespace `classifyre`) runs on the same node. Nothing here can
# reach it: every command that changes something refuses a namespace that is not
# called preview-… and does not carry the label `claim` gives it.
#
# Environment:
#   OWNER       who claims or destroys (CI: the run's ID). `destroy` with an
#               OWNER leaves a namespace alone that another owner has claimed
#               since: a cancelled run must not remove its successor's release.
#   IMAGE_TAG   claim: the image tag that will run there
#   KEEP_HOURS  keep: how long (default 24)
#   WAIT_MINUTES, NEED_MEMORY_MI, NEED_DISK_GI   claim: see there
set -euo pipefail

if [[ -z "${KUBECONFIG:-}" && -f "${HOME}/.kube/config-classifyre-vps" ]]; then
  export KUBECONFIG="${HOME}/.kube/config-classifyre-vps"
fi

PREFIX=preview-
LABEL=classifyre.com/preview
OWNER_KEY=classifyre.com/owner
EXPIRES_KEY=classifyre.com/expires-at
TAG_KEY=classifyre.com/image-tag
# A run that dies without cleaning up is swept after this long.
RUN_HOURS=3

# shellcheck source=scripts/lib/node-shell.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/node-shell.sh"

log() { printf '==> %s\n' "$*"; }
die() { printf '%s%s\n' "${GITHUB_ACTIONS:+::error::}" "$*" >&2; exit 1; }

# preview-<branch>, at most 30 characters: it is also the Helm release, and the
# chart appends to it in names Kubernetes limits to 63. A branch that does not
# fit is cut and gets a piece of its hash, so two long ones stay apart.
preview_name() {
  local branch="$1" slug
  slug="$(printf '%s' "${branch}" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//')"
  [[ -n "${slug}" ]] || die "No namespace can be made from the branch '${branch}'"
  if (( ${#slug} > 22 )); then
    slug="$(printf '%s' "${slug:0:16}" | sed -E 's/-+$//')-$(printf '%s' "${branch}" | git hash-object --stdin | cut -c1-5)"
  fi
  printf '%s%s\n' "${PREFIX}" "${slug}"
}

image_tag() {
  printf '%s' "$1" | sed -E 's/[^A-Za-z0-9_.-]+/-/g; s/^[.-]+//' | cut -c1-100
}

require_name() {
  [[ "$1" =~ ^preview-[a-z0-9]([a-z0-9-]{0,20}[a-z0-9])?$ ]] || die "Refusing '$1': not a preview namespace"
}

exists() { kubectl get namespace "$1" >/dev/null 2>&1; }

annotation() { kubectl get namespace "$1" -o json | jq -r --arg key "$2" '.metadata.annotations[$key] // ""'; }

require_preview() {
  require_name "$1"
  [[ "$(kubectl get namespace "$1" -o json | jq -r --arg key "${LABEL}" '.metadata.labels[$key] // ""')" == "true" ]] \
    || die "Refusing '$1': it has no ${LABEL} label"
}

previews() { kubectl get namespaces -l "${LABEL}=true" -o json; }

to_mi() { # a Kubernetes memory quantity in Mi
  case "$1" in
    *Gi) echo $(( ${1%Gi} * 1024 )) ;;
    *Mi) echo "${1%Mi}" ;;
    *Ki) echo $(( ${1%Ki} / 1024 )) ;;
    *[0-9]) echo $(( $1 / 1048576 )) ;;
    *) die "Cannot read the memory quantity '$1'" ;;
  esac
}

# What is free on the node: "<schedulable Mi> <really free Mi> <disk Gi>".
room() {
  local node stats allocatable requested
  node="$(kubectl get nodes -o jsonpath='{.items[0].metadata.name}')"
  stats="$(kubectl get --raw "/api/v1/nodes/${node}/proxy/stats/summary")"
  allocatable="$(kubectl get node "${node}" -o jsonpath='{.status.allocatable.memory}')"
  requested="$(kubectl describe node "${node}" | awk '/^Allocated resources:/ {on=1} on && $1 == "memory" {print $2; exit}')"
  printf '%s %s %s\n' \
    "$(( $(to_mi "${allocatable}") - $(to_mi "${requested}") ))" \
    "$(jq '.node.memory.availableBytes / 1048576 | floor' <<< "${stats}")" \
    "$(jq '[.node.fs.availableBytes, (.node.runtime.imageFs.availableBytes // .node.fs.availableBytes)] | min / 1073741824 | floor' <<< "${stats}")"
}

claim() {
  local ns="$1" deadline schedulable free disk
  # The release asks the scheduler for about 1.6 GiB and its scan for 512 MiB.
  # Together they really use 2.5 GiB at most (measured on 2026-12-13).
  local need_memory="${NEED_MEMORY_MI:-3072}" need_disk="${NEED_DISK_GI:-12}"
  require_name "${ns}"
  # The one before it on this branch, also when its run never got to clean up.
  if exists "${ns}"; then OWNER='' destroy "${ns}"; fi
  sweep

  deadline=$(( $(date +%s) + ${WAIT_MINUTES:-30} * 60 ))
  while :; do
    read -r schedulable free disk <<< "$(room)"
    log "Node: ${schedulable} Mi schedulable, ${free} Mi free, ${disk} GiB disk (need 2200, ${need_memory}, ${need_disk})"
    if (( schedulable >= 2200 && free >= need_memory && disk >= need_disk )); then break; fi
    if (( $(date +%s) >= deadline )); then
      list
      die "No room on the node next to the showcase. Remove a kept preview (Actions → Preview Cleanup) or wait for its scan to end."
    fi
    sleep 30
  done

  kubectl create -f - >/dev/null <<EOF
apiVersion: v1
kind: Namespace
metadata:
  name: ${ns}
  labels:
    ${LABEL}: "true"
  annotations:
    ${OWNER_KEY}: "${OWNER:-$(id -un)}"
    ${TAG_KEY}: "${IMAGE_TAG:-}"
    ${EXPIRES_KEY}: "$(( $(date +%s) + RUN_HOURS * 3600 ))"
EOF
  log "Claimed ${ns}"
}

install() {
  local ns="$1" tag
  require_preview "${ns}"
  tag="$(annotation "${ns}" "${TAG_KEY}")"
  [[ -n "${tag}" ]] || die "${ns} was claimed without an IMAGE_TAG"
  cd "$(dirname "${BASH_SOURCE[0]}")/.."
  helm upgrade --install "${ns}" ./helm/classifyre --namespace "${ns}" \
    -f ./helm/develop/values-vps-preview.yaml \
    --set fullnameOverride="${ns}" \
    --set-string api.image.tag="${tag}" \
    --set-string api.cliJobs.image.tag="${tag}" \
    --set-string frontend.image.tag="${tag}"
}

keep() {
  require_preview "$1"
  kubectl annotate namespace "$1" --overwrite \
    "${EXPIRES_KEY}=$(( $(date +%s) + ${KEEP_HOURS:-24} * 3600 ))" >/dev/null
  log "$1 stays up for ${KEEP_HOURS:-24} hours"
}

# IDs of the images only this preview used: our own repositories, its tag (or
# no tag any more, after a newer push took it), and nothing that still runs.
# A version, `main` and `latest` are what the showcase runs: never those.
preview_images() { # preview_images <tag> <images json> <containers json>
  jq -r --arg tag "$1" --argjson containers "$3" '
    ([$containers.containers[] | select(.state == "CONTAINER_RUNNING") | .imageRef, .image.image]) as $running
    | .images[]
    | select(.id as $id | $running | index($id) | not)
    | select((.repoDigests | length > 0) and all(.repoDigests[]; test("^docker\\.io/classifyre/(api|web|cli)@")))
    | select(
        if (.repoTags | length) == 0 then true
        else ($tag | test("^([0-9]+\\.[0-9]+\\.[0-9]+|main|latest|)$") | not)
          and all(.repoTags[]; test("^docker\\.io/classifyre/(api|web|cli):") and endswith(":" + $tag))
        end)
    | .id' <<< "$2"
}

remove_images() { # remove_images <tag>
  local images containers ids id
  containers="$(on_host "k3s crictl ps -a -o json")"
  images="$(on_host "k3s crictl images -o json")"
  ids="$(preview_images "$1" "${images}" "${containers}")"
  for id in ${ids}; do
    log "Removing image $(jq -r --arg id "${id}" '.images[] | select(.id == $id) | (.repoTags + .repoDigests)[0]' <<< "${images}")"
    # It gives up after two seconds by default; these take longer.
    on_host "k3s crictl --timeout 3m rmi ${id}" >/dev/null || true
  done
  images="$(on_host "k3s crictl images -o json")"
  ids="$(preview_images "$1" "${images}" "${containers}")"
  [[ -z "${ids}" ]] || die "Images are still on the node: ${ids//$'\n'/ }"
}

destroy() {
  local ns="$1" tag volumes left
  require_name "${ns}"
  if ! exists "${ns}"; then log "${ns} is not there"; return 0; fi
  require_preview "${ns}"
  if [[ -n "${OWNER:-}" && "$(annotation "${ns}" "${OWNER_KEY}")" != "${OWNER}" ]]; then
    log "${ns} belongs to another run by now; leaving it alone"
    return 0
  fi
  tag="$(annotation "${ns}" "${TAG_KEY}")"
  volumes="$(kubectl get pv -o json | jq -r --arg ns "${ns}" '.items[] | select(.spec.claimRef.namespace == $ns) | .metadata.name')"

  log "Removing ${ns}"
  helm uninstall "${ns}" -n "${ns}" --no-hooks --timeout 2m 2>/dev/null || true
  # Cluster-wide, so they do not go with the namespace.
  kubectl delete priorityclass -l "app.kubernetes.io/instance=${ns}" --ignore-not-found >/dev/null
  kubectl delete namespace "${ns}" --wait=true --timeout=5m >/dev/null

  for _ in $(seq 1 30); do
    left=""
    for volume in ${volumes}; do
      if kubectl get pv "${volume}" >/dev/null 2>&1; then left+=" ${volume}"; fi
    done
    [[ -n "${left}" ]] || break
    sleep 4
  done
  [[ -z "${left}" ]] || die "Volumes of ${ns} are still there:${left}"

  trap node_shell_down EXIT
  node_shell_up
  remove_images "${tag}"
  # local-path names a volume's folder pvc-<id>_<namespace>_<claim>.
  on_host "rm -rf /var/lib/rancher/k3s/storage/pvc-*_${ns}_*; df -h / | tail -1"
  node_shell_down
  trap - EXIT
  log "Removed ${ns} with its database, volumes and images"
}

sweep() {
  local all="${1:-}" ns names
  names="$(previews | jq -r --arg key "${EXPIRES_KEY}" --arg all "${all}" '
    .items[]
    | select($all == "--all" or ((.metadata.annotations[$key] // "0" | tonumber) < now))
    | .metadata.name')"
  for ns in ${names}; do OWNER='' destroy "${ns}"; done
}

list() {
  previews | jq -r --arg owner "${OWNER_KEY}" --arg tag "${TAG_KEY}" --arg expires "${EXPIRES_KEY}" '
    if (.items | length) == 0 then "No previews" else
      .items[] | .metadata | "\(.name)  image tag \(.annotations[$tag])  run \(.annotations[$owner])  until \(.annotations[$expires] | tonumber | todate)"
    end'
}

# Sourced by its test: define the functions, do nothing.
[[ "${BASH_SOURCE[0]}" == "$0" ]] || return 0

command="${1:-}"
case "${command}" in
  name) preview_name "${2:?usage: preview.sh name <branch>}" ;;
  tag) image_tag "${2:?usage: preview.sh tag <branch>}" ;;
  claim | install | keep | destroy) "${command}" "${2:?usage: preview.sh ${command} <namespace>}" ;;
  sweep) sweep "${2:-}" ;;
  list) list ;;
  *) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
