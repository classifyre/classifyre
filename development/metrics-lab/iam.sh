#!/usr/bin/env bash
# The Fennmark Supply organization (a Classifyre tenant) with its groups and
# people, in the dev identity server. Safe to rerun; it never touches a person
# of another organization (usernames are shared by the whole realm).
set -euo pipefail
NS=${NS:-classifyre-dev}
RELEASE=${RELEASE:-classifyre}
PW=${LAB_PASSWORD:-Metrics-Lab-2026}
ADMIN_PW=$(kubectl -n "$NS" get secret "$RELEASE-iam" -o jsonpath='{.data.admin-password}' | base64 -d)

kubectl -n "$NS" exec -i "deploy/$RELEASE-iam" -c iam -- env HOME=/tmp ADMIN_PW="$ADMIN_PW" PW="$PW" bash -s <<'EOF'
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

ORG=$(fid organizations alias fennmark)
if [ -z "$ORG" ]; then
  $K create organizations -r $R -s "name=Fennmark Supply" -s alias=fennmark -s enabled=true \
    -s 'domains=[{"name":"fennmark.example","verified":false}]' >/dev/null
  ORG=$(fid organizations alias fennmark)
fi

group() {
  local path="organizations/$ORG/groups" id
  id=$(fid "$path" name "$1")
  if [ -z "$id" ]; then
    $K create "$path" -r $R -s "name=$1" >/dev/null
    id=$(fid "$path" name "$1")
  fi
  echo "$id"
}

user() {  # user <username> <first> <last> <group>
  local row id mail
  row=$($K get users -r $R -q "username=$1" -q exact=true --fields id,email --format csv --noquotes | head -1)
  id=${row%%,*} mail=${row#*,}
  if [ -z "$id" ]; then
    id=$($K create users -r $R -s "username=$1" -s enabled=true -s "firstName=$2" -s "lastName=$3" \
      -s "email=$1@fennmark.example" -s emailVerified=true -i)
  elif [ "$mail" != "$1@fennmark.example" ]; then
    echo "  $1 belongs to another setup: not touched" >&2; exit 1
  fi
  $K set-password -r $R --userid "$id" --new-password "$PW" >/dev/null
  $K create "organizations/$ORG/members" -r $R -b "\"$id\"" >/dev/null 2>&1 || true
  $K update "organizations/$ORG/groups/$(group "$4")/members/$id" -r $R -b '{}' >/dev/null 2>&1
  echo "  $1 ($4)"
}

echo "organization fennmark: $ORG"
user signe.aldous Signe Aldous admins
user tilo.brackmann Tilo Brackmann data-platform
user petra.iversen Petra Iversen analysts
user colm.hadley Colm Hadley controlling
user noor.beekman Noor Beekman sales-north
user edda.ruiter Edda Ruiter partners
EOF
