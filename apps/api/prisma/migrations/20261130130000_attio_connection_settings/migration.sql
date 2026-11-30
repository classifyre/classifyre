-- Attio sources no longer take an API address, TLS or timeout setting: the
-- address is fixed and certificates are always verified.
UPDATE "sources"
SET "config" = "config" #- '{optional,connection,base_url}' #- '{optional,connection,verify_ssl}' #- '{optional,connection,request_timeout_seconds}'
WHERE "type"::text = 'ATTIO'
  AND ("config" -> 'optional' -> 'connection') ?| ARRAY['base_url', 'verify_ssl', 'request_timeout_seconds'];
