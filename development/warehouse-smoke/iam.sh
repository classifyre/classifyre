#!/usr/bin/env bash
# Creates the smoke test's own tenant (organization qc5-lab) with an admin and
# a reader, in the dev identity server. Safe to rerun; touches nothing else.
set -euo pipefail
NS=${NS:-classifyre-dev}
RELEASE=${RELEASE:-classifyre}
CONTEXT=${CONTEXT:-k3d-classifyre}
SMOKE_PASSWORD=${SMOKE_PASSWORD:-Qc5-Lab-Local-2026}
k() { kubectl --context "$CONTEXT" -n "$NS" "$@"; }
ADMIN_PW=$(k get secret "$RELEASE-iam" -o jsonpath='{.data.admin-password}' | base64 -d)

k exec -i "deploy/$RELEASE-iam" -c iam -- env HOME=/tmp ADMIN_PW="$ADMIN_PW" PW="$SMOKE_PASSWORD" bash -s <<'EOF'
set -euo pipefail
K=/opt/keycloak/bin/kcadm.sh
R=classifyre
$K config credentials --server http://localhost:8080/iam --realm master --user admin --password "$ADMIN_PW" >/dev/null

fid() {  # fid <path> <field> <value>
  local id val
  while IFS=, read -r id val; do
    if [ "$val" = "$3" ]; then echo "$id"; return; fi
  done < <($K get "$1" -r "$R" --fields "id,$2" --format csv --noquotes 2>/dev/null)
}

ORG=$(fid organizations alias qc5-lab)
if [ -z "$ORG" ]; then
  $K create organizations -r $R -s "name=QC5 Lab" -s alias=qc5-lab -s enabled=true \
    -s 'domains=[{"name":"qc5lab.example","verified":false}]' >/dev/null
  ORG=$(fid organizations alias qc5-lab)
fi

group() {  # group <name>
  local id
  id=$(fid "organizations/$ORG/groups" name "$1")
  if [ -z "$id" ]; then
    $K create "organizations/$ORG/groups" -r $R -s "name=$1" >/dev/null
    id=$(fid "organizations/$ORG/groups" name "$1")
  fi
  echo "$id"
}

names() {  # names <members path>
  $K get "$1" -r $R --fields username --format csv --noquotes
}

user() {  # user <username> <first> <last> <group id>
  local id
  id=$($K get users -r $R -q "username=$1" -q exact=true --fields id --format csv --noquotes | head -1)
  if [ -z "$id" ]; then
    id=$($K create users -r $R -s "username=$1" -s enabled=true -s "firstName=$2" -s "lastName=$3" \
      -s "email=$1@qc5lab.example" -s emailVerified=true -i)
  fi
  $K set-password -r $R --userid "$id" --new-password "$PW" >/dev/null
  # Keycloak refuses to add a member twice: ask first, so a real error shows.
  if ! names "organizations/$ORG/members" | grep -qx "$1"; then
    $K create "organizations/$ORG/members" -r $R -b "\"$id\"" >/dev/null
  fi
  if ! names "organizations/$ORG/groups/$4/members" | grep -qx "$1"; then
    $K update "organizations/$ORG/groups/$4/members/$id" -r $R -b '{}' >/dev/null
  fi
  echo "  $1"
}

echo "organization qc5-lab"
user qc5.admin Quinn Admin "$(group admins)"
user qc5.reader Robin Reader "$(group readers)"
EOF
