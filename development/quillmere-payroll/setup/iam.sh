#!/usr/bin/env bash
# Creates the Quillmere Payroll organization (a Classifyre tenant), its
# groups and its people in the dev identity server. Safe to rerun.
#
#   development/quillmere-payroll/setup/iam.sh
#
# Every person signs in with KF_PASSWORD (default below): a local demo value.
set -euo pipefail
NS=${NS:-classifyre-dev}
RELEASE=${RELEASE:-classifyre}
KF_PASSWORD=${KF_PASSWORD:-Quillmere-Demo-2026}
ADMIN_PW=$(kubectl -n "$NS" get secret "$RELEASE-iam" -o jsonpath='{.data.admin-password}' | base64 -d)

kubectl -n "$NS" exec -i "deploy/$RELEASE-iam" -c iam -- env HOME=/tmp ADMIN_PW="$ADMIN_PW" PW="$KF_PASSWORD" bash -s <<'EOF'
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

ORG=$(fid organizations alias quillmere-payroll)
if [ -z "$ORG" ]; then
  $K create organizations -r $R -s "name=Quillmere Payroll" -s alias=quillmere-payroll -s enabled=true \
    -s 'domains=[{"name":"quillmere.example","verified":false}]' >/dev/null
  ORG=$(fid organizations alias quillmere-payroll)
fi

group() {  # group <parent id or ""> <name>
  local path="organizations/$ORG/groups" id
  [ -n "$1" ] && path="organizations/$ORG/groups/$1/children"
  id=$(fid "$path" name "$2")
  if [ -z "$id" ]; then
    $K create "$path" -r $R -s "name=$2" >/dev/null
    id=$(fid "$path" name "$2")
  fi
  echo "$id"
}

user() {  # user <username> <first> <last> <group id>
  local id
  id=$($K get users -r $R -q "username=$1" -q exact=true --fields id --format csv --noquotes | head -1)
  if [ -z "$id" ]; then
    id=$($K create users -r $R -s "username=$1" -s enabled=true -s "firstName=$2" -s "lastName=$3" \
      -s "email=$1@quillmere.example" -s emailVerified=true -i)
  fi
  $K set-password -r $R --userid "$id" --new-password "$PW" >/dev/null
  $K create "organizations/$ORG/members" -r $R -b "\"$id\"" >/dev/null 2>&1 || true
  $K update "organizations/$ORG/groups/$4/members/$id" -r $R -b '{}' >/dev/null 2>&1
  echo "  $1 -> $id"
}

ADMINS=$(group "" admins)
PLATFORM=$(group "" data-platform)
PRIVACY=$(group "" privacy-office)
REVOPS=$(group "" revops)
SALES=$(group "" sales)
WEST=$(group "$SALES" sales-west)
FINANCE=$(group "" finance)

echo "org quillmere-payroll: $ORG"
user mara.voss Mara Voss "$ADMINS"
user idris.bello Idris Bello "$PLATFORM"
user lena.hartog Lena Hartog "$PRIVACY"
user nora.castell Nora Castell "$REVOPS"
user caleb.ruiz Caleb Ruiz "$WEST"
user yuki.tanabe Yuki Tanabe "$FINANCE"
EOF
