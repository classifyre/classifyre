-- Agents that answered data requests have no event and no tools left: they
-- stop, and say why, until someone points them at proposals.
UPDATE "agents"
   SET "status" = 'PAUSED',
       "last_error" = 'Data requests are now Data Product proposals. Create the agent again from the "Data Product Proposal Triage" template, or pick another event.',
       "updated_at" = CURRENT_TIMESTAMP
 WHERE "deleted_at" IS NULL
   AND (EXISTS (SELECT 1 FROM unnest("event_types") e WHERE e LIKE 'data\_request.%')
        OR 'data_requests:write' = ANY("tool_groups")
        OR 'data_requests:read' = ANY("tool_groups"));

UPDATE "agents"
   SET "event_types" = ARRAY(SELECT e FROM unnest("event_types") e WHERE e NOT LIKE 'data\_request.%'),
       "tool_groups" = ARRAY(SELECT g FROM unnest("tool_groups") g WHERE g NOT LIKE 'data\_requests:%'),
       "extra_tool_names" = ARRAY(SELECT t FROM unnest("extra_tool_names") t WHERE t NOT LIKE '%data\_request%'),
       "template_id" = NULLIF("template_id", 'data-request-triage')
 WHERE EXISTS (SELECT 1 FROM unnest("event_types") e WHERE e LIKE 'data\_request.%')
    OR EXISTS (SELECT 1 FROM unnest("tool_groups") g WHERE g LIKE 'data\_requests:%')
    OR EXISTS (SELECT 1 FROM unnest("extra_tool_names") t WHERE t LIKE '%data\_request%');
