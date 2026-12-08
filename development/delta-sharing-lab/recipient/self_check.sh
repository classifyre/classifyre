#!/bin/sh
# Provider side, again: a second recipient for Tarnwick itself, so it can scan
# its own share the way a partner reads it. Writes /work/self-check-profile.json.
set -eu
P=http://lab-opensharing.classifyre-dev.svc:8080/api/1.0/opensharing/provider
H="Authorization: Bearer tarnwick-provider-local-token"
J="Content-Type: application/json"
curl -sf -X DELETE "$P/recipients/tarnwick-self-check" -H "$H" >/dev/null 2>&1 || true
URL=$(curl -sf -X POST "$P/recipients" -H "$H" -H "$J" \
  -d '{"name":"tarnwick-self-check","comment":"Tarnwick, checking its own share","authenticationType":"TOKEN","tokenExpirationDays":30}' | jq -r .activationUrl)
curl -sf -X PATCH "$P/shares/partner_share/permissions" -H "$H" -H "$J" \
  -d '{"changes":[{"recipientName":"tarnwick-self-check","add":["SELECT"]}]}' >/dev/null
curl -sf "$URL" > /work/self-check-profile.json
jq '{endpoint, expirationTime}' /work/self-check-profile.json
