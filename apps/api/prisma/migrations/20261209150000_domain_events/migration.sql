-- Domain events (docs/prd/G3 F1): what happened in the workspace, for tenant
-- webhooks now and other consumers later. See the DomainEvent model.
CREATE TABLE IF NOT EXISTS "domain_events" (
    "id" TEXT NOT NULL,
    "type" VARCHAR(80) NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_ref" TEXT,
    "actor_kind" TEXT NOT NULL DEFAULT 'system',
    "channel" TEXT NOT NULL DEFAULT 'system',
    "subject_type" TEXT,
    "subject_id" TEXT,
    "subject_name" TEXT,
    "subject_path" TEXT,
    "data" JSONB NOT NULL DEFAULT '{}',
    "dispatched_at" TIMESTAMP(3),

    CONSTRAINT "domain_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "domain_events_dispatched_at_occurred_at_idx"
    ON "domain_events"("dispatched_at", "occurred_at");
CREATE INDEX IF NOT EXISTS "domain_events_type_occurred_at_idx"
    ON "domain_events"("type", "occurred_at" DESC);
CREATE INDEX IF NOT EXISTS "domain_events_occurred_at_idx"
    ON "domain_events"("occurred_at" DESC);
