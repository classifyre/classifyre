-- Delivery of personal notifications (docs/prd/NT-notifications.md).

-- What the last thing people heard about a workflow was, asked at every
-- scheduled run.
CREATE INDEX IF NOT EXISTS "notifications_subject_type_subject_id_created_at_idx"
  ON "notifications"("subject_type", "subject_id", "created_at");

-- "Needs you", counted each time somebody looks at the bell.
CREATE INDEX IF NOT EXISTS "notifications_unresolved_kind_idx"
  ON "notifications"("kind") WHERE "resolved_at" IS NULL;

-- A worker claims an email as `sending` before it sends it; the sweep looks
-- for those left behind as well as for waiting ones.
DROP INDEX IF EXISTS "notification_states_email_waiting_idx";
CREATE INDEX IF NOT EXISTS "notification_states_email_open_idx"
  ON "notification_states"("created_at") WHERE "email_status" IN ('pending', 'sending');
