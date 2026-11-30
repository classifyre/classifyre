-- Dynamics 365 sources sign in with an Entra ID app registration only. The token
-- endpoint follows from the environment URL, and there is no API version, TLS or
-- timeout setting any more.
UPDATE "sources"
SET "config" = "config" #- '{masked,access_token}'
WHERE "type"::text = 'DYNAMICS_365' AND ("config" -> 'masked') ? 'access_token';

UPDATE "sources"
SET "config" = "config" #- '{optional,connection}'
WHERE "type"::text = 'DYNAMICS_365' AND ("config" -> 'optional') ? 'connection';
