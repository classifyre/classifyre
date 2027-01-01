#!/usr/bin/env bash
# Sets up the identity server's `classifyre` realm (docs/prd/IAM-access-management.md §9.2).
#
# Runs on every install and upgrade, with kcadm.sh from the same image as the
# server, so the setup always matches the server version. Every step is
# "ensure": it creates what is missing and updates what it owns. It never
# deletes anything, and it never touches group membership or users other than
# the first tenant admin: people are managed by tenant admins and identity
# providers, not by the chart.
set -euo pipefail

KC=/opt/keycloak/bin/kcadm.sh
R="$IAM_REALM"

# kcadm.sh is a short-lived CLI process: disable C2 JIT and cap heap/GC so
# each invocation starts faster and uses minimal RAM on constrained hosts.
export KC_OPTS="${KC_OPTS:-} -XX:+TieredCompilation -XX:TieredStopAtLevel=1 -XX:+UseSerialGC -Xms16m -Xmx96m"

# Wait for the identity server's TCP socket to open before spawning any JVM
# (kcadm.sh), so realm setup does not steal CPU/RAM from Keycloak's own boot.
kc_host_port="${IAM_INTERNAL_URL#*://}"
kc_host_port="${kc_host_port%%/*}"
kc_host="${kc_host_port%%:*}"
if [ "$kc_host_port" != "$kc_host" ]; then
  kc_port="${kc_host_port##*:}"
else
  case "$IAM_INTERNAL_URL" in
    https://*) kc_port=443 ;;
    *)         kc_port=80 ;;
  esac
fi

tcp_tries=0
while ! (exec 3<>"/dev/tcp/${kc_host}/${kc_port}") 2>/dev/null; do
  tcp_tries=$((tcp_tries + 1))
  if [ "$tcp_tries" -ge 300 ]; then
    echo "identity server TCP port ${kc_host}:${kc_port} did not open after 10 minutes." >&2
    exit 1
  fi
  if [ $((tcp_tries % 5)) -eq 1 ]; then
    echo "waiting for the identity server at $IAM_INTERNAL_URL"
  fi
  sleep 2
done

tries=0
until "$KC" config credentials --server "$IAM_INTERNAL_URL" --realm master \
  --user "${IAM_ADMIN_USER:-admin}" --password "$IAM_ADMIN_PASSWORD" >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 120 ]; then
    # Ten minutes. A server that is up but refuses the password was first
    # started with another one (its database outlived the Secret).
    echo "cannot sign in to the identity server as ${IAM_ADMIN_USER:-admin} after 10 minutes." >&2
    echo "If its pod is ready, the admin password in the Secret (key admin-password) is not" >&2
    echo "the one its database was created with: put the original back, or reset it there." >&2
    exit 1
  fi
  echo "waiting for the identity server at $IAM_INTERNAL_URL"
  sleep 5
done

# id of the first object at `path` whose `field` equals `value`, or empty.
# Extra arguments narrow the listing (`-q username=x`); without them it asks
# for one large page, since some listings default to 10 or 100 entries.
# Plain bash: the server image is minimal and has no awk.
find_id() {
  local path=$1 field=$2 value=$3 id val
  shift 3
  [ $# -eq 0 ] && set -- -q first=0 -q max=10000
  while IFS=, read -r id val; do
    if [ "$val" = "$value" ]; then
      echo "$id"
      return
    fi
  done < <("$KC" get "$path" -r "$R" "$@" --fields "id,$field" --format csv --noquotes 2>/dev/null)
}

echo "realm $R"
if ! "$KC" get "realms/$R" >/dev/null 2>&1; then
  "$KC" create realms -s "realm=$R" -s enabled=true
fi
# Combine all realm settings (core, session timeouts, themes) into a single
# update call instead of three separate JVM startups.
REALM_UPDATE_ARGS=(
  -s displayName=Classifyre
  -s organizationsEnabled=true
  -s registrationAllowed=false
  -s loginWithEmailAllowed=true
  -s duplicateEmailsAllowed=false
  -s "accessTokenLifespan=$IAM_ACCESS_TOKEN_LIFESPAN"
  -s bruteForceProtected=true
  -s "sslRequired=${IAM_SSL_REQUIRED:-external}"
  -s eventsEnabled=true
  -s adminEventsEnabled=true
  -s adminEventsDetailsEnabled=true
  -s internationalizationEnabled=true
  -s 'supportedLocales=["en","de","es","it","fr","sv","pl"]'
  -s defaultLocale=en
  -s "loginTheme=${IAM_THEME:-keycloak.v2}"
  -s "adminTheme=${IAM_THEME:-keycloak.v2}"
  -s "accountTheme=${IAM_THEME:-keycloak.v3}"
)
# The languages are the web app's (apps/web/lib/locale-detection.ts LOCALES):
# the sign-in pages follow the browser, or the app's language the web passes
# (ui_locales), and offer a switch. The person's choice stays on their account.
#
# Standard Keycloak session timeouts, Remember Me, and refresh token rotation.
# Operators who manage these in the Keycloak Admin UI set IAM_SESSION_MANAGED=false
# so upgrades leave their UI settings untouched.
if [ "${IAM_SESSION_MANAGED:-true}" = "true" ]; then
  REALM_UPDATE_ARGS+=(
    -s "rememberMe=${IAM_REMEMBER_ME:-true}"
    -s "ssoSessionIdleTimeout=${IAM_SSO_SESSION_IDLE:-1800}"
    -s "ssoSessionMaxLifespan=${IAM_SSO_SESSION_MAX:-36000}"
    -s "ssoSessionIdleTimeoutRememberMe=${IAM_SSO_SESSION_IDLE_REMEMBER_ME:-1209600}"
    -s "ssoSessionMaxLifespanRememberMe=${IAM_SSO_SESSION_MAX_REMEMBER_ME:-4233600}"
    -s "revokeRefreshToken=${IAM_REVOKE_REFRESH_TOKEN:-true}"
    -s "refreshTokenMaxReuse=${IAM_REFRESH_TOKEN_MAX_REUSE:-0}"
  )
fi
"$KC" update "realms/$R" "${REALM_UPDATE_ARGS[@]}"

echo "role classifyre-operator"
if ! "$KC" get roles/classifyre-operator -r "$R" >/dev/null 2>&1; then
  "$KC" create roles -r "$R" -s name=classifyre-operator \
    -s 'description=Creates and changes tenants. Sees no workspace content unless also granted.'
fi

# Operators manage people, groups, tenants and sign-in providers in the
# realm's identity console (iam.realmConsole). The role carries only those
# rights, in this realm: not the clients (their secrets), not the realm's own
# settings, authentication flows or user federation, and not impersonation.
# Those stay with the identity server's own admin (master realm). Rights an
# earlier release gave beyond these are taken away again, and all of them
# when the console is off.
RM_ID=$(find_id clients clientId realm-management)
OPERATOR_RIGHTS="view-realm view-users manage-users query-users query-groups
  view-organizations manage-organizations view-identity-providers manage-identity-providers
  view-events"
NOT_OPERATOR_RIGHTS="manage-realm view-clients manage-clients query-clients create-client
  manage-events view-authorization manage-authorization query-realms impersonation realm-admin"
# Read currently held composite roles once (fail closed if the read errors so
# excess rights are never silently left in place), then batch missing additions
# and excess removals into at most two kcadm calls instead of 22 sequential JVMs.
HELD_OPERATOR_ROLES=$("$KC" get "roles/classifyre-operator/composites/clients/$RM_ID" \
  -r "$R" --fields name --format csv --noquotes)
list_contains() {
  local haystack=$1 needle=$2 line
  while IFS= read -r line; do
    [ "$line" = "$needle" ] && return 0
  done <<< "$haystack"
  return 1
}
role_held() {
  list_contains "$HELD_OPERATOR_ROLES" "$1"
}
operator_role() { # add-roles|remove-roles <rights...>
  local action=$1 role
  shift
  local args=()
  for role in "$@"; do
    if [ "$action" = add-roles ]; then
      role_held "$role" || args+=(--rolename "$role")
    else
      role_held "$role" && args+=(--rolename "$role")
    fi
  done
  [ "${#args[@]}" -eq 0 ] && return 0
  if [ "$action" = add-roles ]; then
    "$KC" add-roles -r "$R" --rname classifyre-operator \
      --cclientid realm-management "${args[@]}"
  else
    "$KC" remove-roles -r "$R" --rname classifyre-operator \
      --cclientid realm-management "${args[@]}" >/dev/null
  fi
}
# shellcheck disable=SC2086 # word lists on purpose
if [ "${IAM_REALM_CONSOLE:-false}" = "true" ]; then
  echo "operators manage people, organizations and providers in the identity console"
  operator_role add-roles $OPERATOR_RIGHTS
  operator_role remove-roles $NOT_OPERATOR_RIGHTS
else
  operator_role remove-roles $OPERATOR_RIGHTS $NOT_OPERATOR_RIGHTS
fi

echo "client scope classifyre"
SCOPE_ID=$(find_id client-scopes name classifyre)
if [ -z "$SCOPE_ID" ]; then
  "$KC" create client-scopes -r "$R" -s name=classifyre -s protocol=openid-connect \
    -s 'attributes."include.in.token.scope"=true'
  SCOPE_ID=$(find_id client-scopes name classifyre)
fi
# Tokens for the web are meant for the API: the API refuses any other audience.
if [ -z "$(find_id "client-scopes/$SCOPE_ID/protocol-mappers/models" name classifyre-api-audience)" ]; then
  "$KC" create "client-scopes/$SCOPE_ID/protocol-mappers/models" -r "$R" \
    -s name=classifyre-api-audience -s protocol=openid-connect \
    -s protocolMapper=oidc-audience-mapper \
    -s 'config."included.client.audience"=classifyre-api' \
    -s 'config."access.token.claim"=true' \
    -s 'config."id.token.claim"=false'
fi
# Which company directory a session was signed in through. The API counts
# from that sign-in how long the person keeps access
# (iam.directorySignInMaxAgeHours); without this claim, people from a
# directory would be refused once that time is over.
if [ -z "$(find_id "client-scopes/$SCOPE_ID/protocol-mappers/models" name classifyre-identity-provider)" ]; then
  "$KC" create "client-scopes/$SCOPE_ID/protocol-mappers/models" -r "$R" \
    -s name=classifyre-identity-provider -s protocol=openid-connect \
    -s protocolMapper=oidc-usersessionmodel-note-mapper \
    -s 'config."user.session.note"=identity_provider' \
    -s 'config."claim.name"=identity_provider' \
    -s 'config."jsonType.label"=String' \
    -s 'config."access.token.claim"=true' \
    -s 'config."id.token.claim"=false'
fi
ORG_SCOPE_ID=$(find_id client-scopes name organization)

echo "client classifyre-api"
API_ID=$(find_id clients clientId classifyre-api)
if [ -z "$API_ID" ]; then
  "$KC" create clients -r "$R" -s clientId=classifyre-api
  API_ID=$(find_id clients clientId classifyre-api)
fi
"$KC" update "clients/$API_ID" -r "$R" \
  -s publicClient=false \
  -s "secret=$IAM_API_CLIENT_SECRET" \
  -s serviceAccountsEnabled=true \
  -s standardFlowEnabled=false \
  -s implicitFlowEnabled=false \
  -s directAccessGrantsEnabled=false \
  -s fullScopeAllowed=false
# Read only: users, organizations and their groups, people's realm roles
# (operators), and which identity provider belongs to which organization
# (their secrets are never shown). Tenants, people and groups are managed in
# the identity server itself; the API never changes them. Write rights an
# older release gave are taken away again.
GIVE="view-users view-organizations view-identity-providers"
TAKE="manage-users manage-organizations"
# role_list <names...>: the roles as the JSON array the API takes.
role_list() {
  local first=1 role
  echo "["
  for role in "$@"; do
    [ "$first" = 1 ] || echo ","
    first=0
    "$KC" get "clients/$RM_ID/roles/$role" -r "$R"
  done
  echo "]"
}
# shellcheck disable=SC2086 # word lists on purpose
GIVE_ARGS=()
for role in $GIVE; do
  GIVE_ARGS+=(--rolename "$role")
done
"$KC" add-roles -r "$R" --uusername service-account-classifyre-api \
  --cclientid realm-management "${GIVE_ARGS[@]}"
# With full scope off, a role the account holds only reaches its token when
# the client's scope maps it too.
# shellcheck disable=SC2086
role_list $GIVE | "$KC" create "clients/$API_ID/scope-mappings/clients/$RM_ID" -r "$R" -f - >/dev/null
# Since Keycloak 26.8.2 the Admin REST API admits a token only when it carries
# the kc-admin-api client scope (and with it the admin API audience). The
# upgrade gives that scope to admin-cli and the admin console, not to clients
# of ours, so without this every lookup the API makes answers 401 and sign-in
# reports the identity server unavailable.
ADMIN_API_SCOPE_ID=$(find_id client-scopes name kc-admin-api)
if [ -n "$ADMIN_API_SCOPE_ID" ]; then
  "$KC" update "clients/$API_ID/default-client-scopes/$ADMIN_API_SCOPE_ID" -r "$R" >/dev/null
else
  echo "identity server has no kc-admin-api scope (before 26.8.2): nothing to attach"
fi
if [ -n "$TAKE" ]; then
  echo "people management off: the API's service account only reads"
  # Read both service-account role mappings and client scope mappings (fail
  # closed on read error so revoked roles are never silently retained).
  API_SA_ID=$("$KC" get "clients/$API_ID/service-account-user" \
    -r "$R" --fields id --format csv --noquotes)
  if [ -z "$API_SA_ID" ]; then
    echo "cannot resolve service account user for client classifyre-api" >&2
    exit 1
  fi
  HELD_API_ROLES=$("$KC" get "users/$API_SA_ID/role-mappings/clients/$RM_ID" \
    -r "$R" --fields name --format csv --noquotes)
  HELD_API_SCOPE=$("$KC" get "clients/$API_ID/scope-mappings/clients/$RM_ID" \
    -r "$R" --fields name --format csv --noquotes)
  TAKE_ROLE_ARGS=()
  TAKE_SCOPE_PRESENT=()
  # shellcheck disable=SC2086
  for role in $TAKE; do
    if list_contains "$HELD_API_ROLES" "$role"; then
      TAKE_ROLE_ARGS+=(--rolename "$role")
    fi
    if list_contains "$HELD_API_SCOPE" "$role"; then
      TAKE_SCOPE_PRESENT+=("$role")
    fi
  done
  if [ "${#TAKE_ROLE_ARGS[@]}" -gt 0 ]; then
    "$KC" remove-roles -r "$R" --uusername service-account-classifyre-api \
      --cclientid realm-management "${TAKE_ROLE_ARGS[@]}" >/dev/null
  fi
  if [ "${#TAKE_SCOPE_PRESENT[@]}" -gt 0 ]; then
    role_list "${TAKE_SCOPE_PRESENT[@]}" | "$KC" delete "clients/$API_ID/scope-mappings/clients/$RM_ID" -r "$R" -f - >/dev/null
  fi
fi

echo "client classifyre-web"
WEB_ID=$(find_id clients clientId classifyre-web)
WEB_EXISTED=true
if [ -z "$WEB_ID" ]; then
  WEB_EXISTED=false
  "$KC" create clients -r "$R" -s clientId=classifyre-web
  WEB_ID=$(find_id clients clientId classifyre-web)
fi
# Development (iam.dynamicHostname): the app is opened by addresses that change
# (LAN IPs), which `scripts/dev/web-iam.sh` registers on the client. Leave
# them alone on an existing client instead of resetting them to the app URL.
WEB_URLS=(
  -s "redirectUris=[\"$IAM_APP_URL/auth/callback\"]"
  -s "webOrigins=[\"$IAM_APP_URL\"]"
  -s "attributes.\"post.logout.redirect.uris\"=$IAM_APP_URL/*"
)
if [ "${IAM_KEEP_CLIENT_URLS:-}" = "true" ] && [ "$WEB_EXISTED" = "true" ]; then
  WEB_URLS=()
fi
"$KC" update "clients/$WEB_ID" -r "$R" \
  -s name=Classifyre \
  -s publicClient=false \
  -s "secret=$IAM_WEB_CLIENT_SECRET" \
  -s standardFlowEnabled=true \
  -s implicitFlowEnabled=false \
  -s directAccessGrantsEnabled=false \
  -s serviceAccountsEnabled=false \
  -s fullScopeAllowed=false \
  -s "rootUrl=$IAM_APP_URL" \
  ${WEB_URLS[@]+"${WEB_URLS[@]}"} \
  -s 'attributes."pkce.code.challenge.method"=S256'
"$KC" update "clients/$WEB_ID/default-client-scopes/$SCOPE_ID" -r "$R" >/dev/null
if [ -n "$ORG_SCOPE_ID" ]; then
  "$KC" update "clients/$WEB_ID/optional-client-scopes/$ORG_SCOPE_ID" -r "$R" >/dev/null 2>&1 || true
fi

# create_organization <name> <alias> <value naming it>: organization names are
# unique too, so another organization already called <name> is reported
# plainly instead of as a bare conflict.
create_organization() {
  if [ -n "$(find_id organizations name "$1")" ]; then
    echo "an organization named '$1' already exists with another alias; set $3 to another name" >&2
    exit 1
  fi
  "$KC" create organizations -r "$R" -s "name=$1" -s "alias=$2" -s enabled=true
}

echo "tenant $IAM_TENANT_ALIAS"
ORG_ID=$(find_id organizations alias "$IAM_TENANT_ALIAS")
if [ -z "$ORG_ID" ]; then
  create_organization "$IAM_TENANT_NAME" "$IAM_TENANT_ALIAS" iam.bootstrap.tenant.name
  ORG_ID=$(find_id organizations alias "$IAM_TENANT_ALIAS")
fi
ADMINS_ID=$(find_id "organizations/$ORG_ID/groups" name admins)
if [ -z "$ADMINS_ID" ]; then
  "$KC" create "organizations/$ORG_ID/groups" -r "$R" -s name=admins
  ADMINS_ID=$(find_id "organizations/$ORG_ID/groups" name admins)
fi

echo "first tenant admin $IAM_BOOTSTRAP_ADMIN"
# Created once. Afterwards the person owns their account: the job never
# resets the password or re-adds them to a group they were taken out of.
# The password is temporary (changed at first sign-in) unless
# IAM_BOOTSTRAP_ADMIN_TEMPORARY=false.
if [ "${IAM_BOOTSTRAP_ADMIN_TEMPORARY:-true}" = "true" ]; then
  REQUIRED='["UPDATE_PASSWORD"]'
  TEMPORARY=--temporary
else
  REQUIRED='[]'
  TEMPORARY=
fi
if [ -z "$(find_id users username "$IAM_BOOTSTRAP_ADMIN" -q "username=$IAM_BOOTSTRAP_ADMIN" -q exact=true)" ]; then
  "$KC" create users -r "$R" -s "username=$IAM_BOOTSTRAP_ADMIN" -s enabled=true \
    ${IAM_BOOTSTRAP_ADMIN_EMAIL:+-s "email=$IAM_BOOTSTRAP_ADMIN_EMAIL"} \
    ${IAM_BOOTSTRAP_ADMIN_EMAIL:+-s emailVerified=true} \
    ${IAM_BOOTSTRAP_ADMIN_FIRST_NAME:+-s "firstName=$IAM_BOOTSTRAP_ADMIN_FIRST_NAME"} \
    ${IAM_BOOTSTRAP_ADMIN_LAST_NAME:+-s "lastName=$IAM_BOOTSTRAP_ADMIN_LAST_NAME"} \
    -s "requiredActions=$REQUIRED"
  USER_ID=$(find_id users username "$IAM_BOOTSTRAP_ADMIN" -q "username=$IAM_BOOTSTRAP_ADMIN" -q exact=true)
  "$KC" set-password -r "$R" --userid "$USER_ID" \
    --new-password "$IAM_BOOTSTRAP_ADMIN_PASSWORD" $TEMPORARY
  "$KC" create "organizations/$ORG_ID/members" -r "$R" -b "\"$USER_ID\""
  "$KC" update "organizations/$ORG_ID/groups/$ADMINS_ID/members/$USER_ID" -r "$R" -b '{}'
  # Someone has to open the Platform page on a fresh install (iam.bootstrap.admin.operator).
  if [ "${IAM_BOOTSTRAP_ADMIN_OPERATOR:-false}" = "true" ]; then
    "$KC" add-roles -r "$R" --uusername "$IAM_BOOTSTRAP_ADMIN" --rolename classifyre-operator
  fi
fi

echo "done"
