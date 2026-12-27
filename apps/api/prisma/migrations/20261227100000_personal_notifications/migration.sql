-- Personal notifications and email (docs/prd/NT-notifications.md): a
-- notification is handed out to people one by one, each with their own row,
-- instead of being addressed to groups and filtered on every read.

-- 1. What it is about, who should hear, and whether it was handed out.
--    Notifications made before this were addressed to groups; they count as
--    handed out, so nobody is told about old news.
ALTER TABLE "notifications"
  ADD COLUMN IF NOT EXISTS "kind" TEXT,
  ADD COLUMN IF NOT EXISTS "subject_type" TEXT,
  ADD COLUMN IF NOT EXISTS "subject_id" TEXT,
  ADD COLUMN IF NOT EXISTS "subject_name" TEXT,
  ADD COLUMN IF NOT EXISTS "email_message" TEXT,
  ADD COLUMN IF NOT EXISTS "audience" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "coalesce_key" TEXT,
  ADD COLUMN IF NOT EXISTS "action_key" TEXT,
  ADD COLUMN IF NOT EXISTS "resolved_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "fanned_out_at" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "notifications" ALTER COLUMN "fanned_out_at" DROP DEFAULT;
ALTER TABLE "notifications"
  DROP COLUMN IF EXISTS "audience_group_ids",
  DROP COLUMN IF EXISTS "audience_person_refs";

CREATE INDEX IF NOT EXISTS "notifications_coalesce_key_created_at_idx"
  ON "notifications"("coalesce_key", "created_at");
CREATE INDEX IF NOT EXISTS "notifications_action_key_idx"
  ON "notifications"("action_key");
-- The sweep that picks up what was never handed out.
CREATE INDEX IF NOT EXISTS "notifications_waiting_idx"
  ON "notifications"("created_at") WHERE "fanned_out_at" IS NULL;

-- 2. One row per person told. Rows from before only remember that somebody
--    read or dismissed a group's notification, so they stay out of the inbox.
ALTER TABLE "notification_states"
  ADD COLUMN IF NOT EXISTS "in_app" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "reason" TEXT,
  ADD COLUMN IF NOT EXISTS "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "email_status" TEXT,
  ADD COLUMN IF NOT EXISTS "emailed_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "email_error" TEXT;
ALTER TABLE "notification_states" ALTER COLUMN "in_app" SET DEFAULT TRUE;
CREATE INDEX IF NOT EXISTS "notification_states_actor_ref_created_at_idx"
  ON "notification_states"("actor_ref", "created_at");
CREATE INDEX IF NOT EXISTS "notification_states_email_waiting_idx"
  ON "notification_states"("created_at") WHERE "email_status" = 'pending';

-- 3. What someone switched off. No row: on, also for kinds added later.
CREATE TABLE IF NOT EXISTS "notification_opt_outs" (
  "actor_ref"  TEXT NOT NULL,
  "kind"       TEXT NOT NULL,
  "channel"    TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_opt_outs_pkey" PRIMARY KEY ("actor_ref", "kind", "channel")
);

-- 4. Data Products, assets, sources and workflows someone follows or muted.
CREATE TABLE IF NOT EXISTS "notification_follows" (
  "actor_ref"    TEXT NOT NULL,
  "subject_type" TEXT NOT NULL,
  "subject_id"   TEXT NOT NULL,
  "level"        TEXT NOT NULL,
  "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notification_follows_pkey" PRIMARY KEY ("actor_ref", "subject_type", "subject_id")
);
CREATE INDEX IF NOT EXISTS "notification_follows_subject_idx"
  ON "notification_follows"("subject_type", "subject_id");

-- 5. Groups per kind of notification: replaced by people's own settings.
DROP TABLE IF EXISTS "notification_audiences";
