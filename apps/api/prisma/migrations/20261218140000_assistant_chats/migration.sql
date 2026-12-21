-- A person's conversations with the AI assistant, kept per user by actor
-- reference so they survive a reload and follow the person to another device:
-- nobody ever sees another's. `scope` is the kind of page a conversation was
-- held on. Search_path puts every workspace's copy in its own schema.
CREATE TABLE IF NOT EXISTS "assistant_chats" (
  "id" TEXT NOT NULL,
  "actor_ref" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "messages" JSONB NOT NULL,
  "pending_confirmation" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "assistant_chats_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "assistant_chats_actor_ref_scope_updated_at_idx"
  ON "assistant_chats" ("actor_ref", "scope", "updated_at" DESC);
