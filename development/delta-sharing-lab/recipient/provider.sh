#!/bin/sh
# Provider side: create a share with two Delta tables, a recipient, grant it,
# and fetch the recipient's profile file through the activation link.
set -eu
P=http://lab-opensharing.classifyre-dev.svc:8080/api/1.0/opensharing/provider
H="Authorization: Bearer tarnwick-provider-local-token"
J="Content-Type: application/json"
curl -sf -X DELETE "$P/shares/partner_share" -H "$H" >/dev/null 2>&1 || true
curl -sf -X DELETE "$P/recipients/pellbrook" -H "$H" >/dev/null 2>&1 || true
curl -sf -X POST "$P/shares" -H "$H" -H "$J" \
  -d '{"name":"partner_share","comment":"Orders and customers for Pellbrook Logistics"}' | jq -c .
curl -sf -X PATCH "$P/shares/partner_share" -H "$H" -H "$J" -d '{"updates":[
  {"action":"ADD","dataObject":{"name":"tarnwick.sales.customers","type":"TABLE","sharedAs":"sales.customers"}},
  {"action":"ADD","dataObject":{"name":"tarnwick.sales.orders","type":"TABLE","sharedAs":"sales.orders"}}]}' | jq -c .
curl -sf -X POST "$P/recipients" -H "$H" -H "$J" \
  -d '{"name":"pellbrook","comment":"Pellbrook Logistics","authenticationType":"TOKEN","tokenExpirationDays":30}' | tee /work/recipient.json | jq -c .
curl -sf -X PATCH "$P/shares/partner_share/permissions" -H "$H" -H "$J" \
  -d '{"changes":[{"recipientName":"pellbrook","add":["SELECT"]}]}' | jq -c .
