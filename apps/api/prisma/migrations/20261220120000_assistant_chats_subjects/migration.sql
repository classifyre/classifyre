-- The chat is embedded in pages now, and each conversation is about one thing
-- on that page: `subject` is "<surface>:<id>" (e.g. "data-product:<uuid>").
-- Conversations kept per kind of page (the app-wide assistant, sources,
-- detectors, cases, and the one list shared by every Data Product) belong to
-- no single thing and are removed. A proposal waiting for an answer is kept on
-- its message, so the separate column goes.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'assistant_chats'
      AND column_name = 'scope'
  ) THEN
    ALTER TABLE "assistant_chats" RENAME COLUMN "scope" TO "subject";
  END IF;
END $$;

DELETE FROM "assistant_chats"
WHERE "subject" !~ '^data-product:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

ALTER TABLE "assistant_chats" DROP COLUMN IF EXISTS "pending_confirmation";

DROP INDEX IF EXISTS "assistant_chats_actor_ref_scope_updated_at_idx";
CREATE INDEX IF NOT EXISTS "assistant_chats_actor_ref_subject_updated_at_idx"
  ON "assistant_chats" ("actor_ref", "subject", "updated_at" DESC);
