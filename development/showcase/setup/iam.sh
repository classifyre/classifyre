#!/usr/bin/env bash
# Creates the showcase's groups and people in the `default` organization of the
# identity server. Safe to rerun.
#
#   development/showcase/setup/iam.sh
#
# Everyone signs in with SHOWCASE_PASSWORD (a local value on the dev stack; on
# the real showcase set your own).
set -euo pipefail
NS=${NS:-classifyre-dev}
RELEASE=${RELEASE:-classifyre}
ORG_ALIAS=${ORG_ALIAS:-default}
SHOWCASE_PASSWORD=${SHOWCASE_PASSWORD:-Showcase-Local-2026}
ADMIN_PW=$(kubectl -n "$NS" get secret "$RELEASE-iam" -o jsonpath='{.data.admin-password}' | base64 -d)

kubectl -n "$NS" exec -i "deploy/$RELEASE-iam" -c iam -- env HOME=/tmp ADMIN_PW="$ADMIN_PW" PW="$SHOWCASE_PASSWORD" ORG_ALIAS="$ORG_ALIAS" bash -s <<'EOF'
set -euo pipefail
K=/opt/keycloak/bin/kcadm.sh
R=classifyre
$K config credentials --server http://localhost:8080/iam --realm master --user admin --password "$ADMIN_PW" >/dev/null

fid() {  # fid <path> <field> <value>
  local id val
  while IFS=, read -r id val; do
    if [ "$val" = "$3" ]; then echo "$id"; return; fi
  done < <($K get "$1" -r "$R" -q max=200 --fields "id,$2" --format csv --noquotes 2>/dev/null)
}
ORG=$(fid organizations alias "$ORG_ALIAS")
[ -n "$ORG" ] || { echo "no organization $ORG_ALIAS" >&2; exit 1; }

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
user() {  # user <username> <first> <last> <group id>…
  local name=$1 first=$2 last=$3 id; shift 3
  id=$($K get users -r $R -q "username=$name" -q exact=true --fields id --format csv --noquotes | head -1)
  if [ -z "$id" ]; then
    id=$($K create users -r $R -s "username=$name" -s enabled=true -s "firstName=$first" -s "lastName=$last" \
      -s "email=$name@example.com" -s emailVerified=true -i)
  # Never touch an account this script did not make: its password belongs to somebody else's setup.
  elif [ -z "$(fid "organizations/$ORG/members" username "$name")" ]; then
    echo "$name already exists outside $ORG_ALIAS: choose another username" >&2; exit 1
  fi
  $K set-password -r $R --userid "$id" --new-password "$PW" >/dev/null
  $K create "organizations/$ORG/members" -r $R -b "\"$id\"" >/dev/null 2>&1 || true
  for g in "$@"; do  # refused when already in the group, which is fine on a rerun
    $K update "organizations/$ORG/groups/$g/members/$id" -r $R -b '{}' >/dev/null 2>&1 ||
      [ -n "$(fid "organizations/$ORG/groups/$g/members" username "$name")" ] ||
      { echo "could not add $name to group $g" >&2; exit 1; }
  done
  echo "  $name"
}

ADMINS=$(group "" admins)
GOVERNANCE=$(group "" data-governance)
PLATFORM=$(group "" data-platform)
PRIVACY=$(group "" privacy-office)
SECURITY=$(group "" security)
REVOPS=$(group "" revenue-operations)
SALES=$(group "" sales)
SALES_WEST=$(group "$SALES" sales-west)
SALES_UK=$(group "$SALES" sales-uk)
SALES_FR=$(group "$SALES" sales-france)
IT=$(group "" it-operations)
OWNERS=$(group "" commercial-data-owners)
FINANCE=$(group "" finance)
CONTROLLING=$(group "$FINANCE" group-controlling)
FIN_AT=$(group "$FINANCE" controlling-austria)
FIN_DE=$(group "$FINANCE" controlling-germany)
FIN_UK=$(group "$FINANCE" controlling-uk)
PROCUREMENT=$(group "" procurement)
CARE=$(group "" customer-care)
PEOPLE=$(group "" people-and-culture)
COUNCIL=$(group "" works-council)
BI=$(group "" bi-analysts)
PARTNEROPS=$(group "" partner-operations)
PARTNER=$(group "" partner-nordicfreight)
AUDIT=$(group "" external-audit)
AI=$(group "" ai-enablement)
COMMERCE=$(group "" commerce-analytics)
MARKETING=$(group "" marketing-analytics)
SUPPLY=$(group "" supply-chain)
EXEC=$(group "" executive-office)
SCIENCE=$(group "" data-science)
STORES=$(group "" store-managers)
CONSULTING=$(group "" external-consulting)

echo "organization $ORG_ALIAS: $ORG"
user helena.brandt Helena Brandt "$ADMINS" "$GOVERNANCE"
user jakob.lindner Jakob Lindner "$PLATFORM"
user miriam.adler Miriam Adler "$PRIVACY"
user stefan.reiter Stefan Reiter "$SECURITY"
user clara.hofer Clara Hofer "$REVOPS"
user nina.vogel Nina Vogel "$SALES_WEST"
user oliver.grant Oliver Grant "$SALES_UK"
user markus.ebner Markus Ebner "$CONTROLLING"
user paul.steiner Paul Steiner "$FIN_AT"
user katharina.lang Katharina Lang "$FIN_DE"
user emily.hart Emily Hart "$FIN_UK"
user sofia.marino Sofia Marino "$PROCUREMENT"
user david.okafor David Okafor "$CARE"
user lena.brunner Lena Brunner "$PEOPLE"
user thomas.gruber Thomas Gruber "$COUNCIL"
user ana.petrovic Ana Petrović "$BI"
user isabel.moreno Isabel Moreno "$PARTNEROPS"
user erik.solberg Erik Solberg "$PARTNER"
user ruth.keller Ruth Keller "$AUDIT"
user yusuf.demir Yusuf Demir "$AI"
user petr.novotny Petr Novotny "$IT"
user manon.girard Manon Girard "$SALES_FR"
user karin.schubert Karin Schubert "$OWNERS"
user felix.auer Felix Auer "$COMMERCE"
user maja.lindqvist Maja Lindqvist "$MARKETING"
user tobias.hagen Tobias Hagen "$SUPPLY"
user vera.holzer Vera Holzer "$EXEC"
user iris.falkner Iris Falkner "$SCIENCE"
user lea.winkler Lea Winkler "$STORES"
user pavel.dvorak Pavel Dvorak "$CONSULTING"
EOF
