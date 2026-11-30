-- HubSpot sources sign in with a service key or a personal access key, and
-- Salesforce sources with a client ID and secret only. Bring stored configs to
-- that shape; keys that no longer sign anything in are removed.

-- The token of a HubSpot private app is used exactly like a service key.
UPDATE "sources"
SET "config" = jsonb_set(
  "config" #- '{masked,access_token}',
  '{masked,service_key}',
  "config" -> 'masked' -> 'access_token'
)
WHERE "type"::text = 'HUBSPOT' AND ("config" -> 'masked') ? 'access_token';

UPDATE "sources"
SET "config" = "config" #- '{masked,client_id}' #- '{masked,client_secret}' #- '{masked,refresh_token}'
WHERE "type"::text = 'HUBSPOT'
  AND ("config" -> 'masked') ?| ARRAY['client_id', 'client_secret', 'refresh_token'];

-- The API address and portal ID are detected from the key.
UPDATE "sources"
SET "config" = "config" #- '{optional,connection,base_url}' #- '{optional,connection,portal_id}'
WHERE "type"::text = 'HUBSPOT'
  AND ("config" -> 'optional' -> 'connection') ?| ARRAY['base_url', 'portal_id'];

UPDATE "sources"
SET "config" = "config" #- '{masked,access_token}' #- '{masked,refresh_token}'
WHERE "type"::text = 'SALESFORCE'
  AND ("config" -> 'masked') ?| ARRAY['access_token', 'refresh_token'];
