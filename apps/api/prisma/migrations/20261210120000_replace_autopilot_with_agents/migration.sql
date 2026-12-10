-- Replace legacy Harness AI / Autopilot subsystem with simplified event-driven Automated Agents.
-- No data migration from legacy autopilot tables is required.
-- Idempotent: safe to re-run against an already-migrated schema.

-- 1. Drop legacy Autopilot / Harness / Supervisor / External MCP tables
DROP TABLE IF EXISTS "agent_undo_entries" CASCADE;
DROP TABLE IF EXISTS "supervisor_inbox_events" CASCADE;
DROP TABLE IF EXISTS "supervisor_journal_entries" CASCADE;
DROP TABLE IF EXISTS "supervisor_goals" CASCADE;
DROP TABLE IF EXISTS "supervisor_state" CASCADE;
DROP TABLE IF EXISTS "agent_memories" CASCADE;
DROP TABLE IF EXISTS "agent_decisions" CASCADE;
DROP TABLE IF EXISTS "agent_logs" CASCADE;
DROP TABLE IF EXISTS "agent_runs" CASCADE;
DROP TABLE IF EXISTS "agent_system_brief" CASCADE;
DROP TABLE IF EXISTS "agent_configs" CASCADE;
DROP TABLE IF EXISTS "mcp_server_configs" CASCADE;

-- 2. Drop legacy per-entity autopilot columns
DROP INDEX IF EXISTS "sources_autopilot_dirty_at_idx";
ALTER TABLE "sources"
    DROP COLUMN IF EXISTS "ai_mode",
    DROP COLUMN IF EXISTS "autopilot_dirty_at";

ALTER TABLE "custom_detectors"
    DROP COLUMN IF EXISTS "ai_mode";

ALTER TABLE "cases"
    DROP COLUMN IF EXISTS "ai_mode";

ALTER TABLE "inquiries"
    DROP COLUMN IF EXISTS "ai_mode";

-- 3. Simplify instance_settings (rename harness_ai_provider_config_id -> agent_ai_provider_config_id and drop autopilot/supervisor/harness columns)
ALTER TABLE "instance_settings"
    DROP CONSTRAINT IF EXISTS "instance_settings_harness_ai_provider_config_id_fkey";

ALTER TABLE "instance_settings"
    ADD COLUMN IF NOT EXISTS "agent_ai_provider_config_id" TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema()
      AND table_name = 'instance_settings'
      AND column_name = 'harness_ai_provider_config_id'
  ) THEN
    EXECUTE 'UPDATE "instance_settings" SET "agent_ai_provider_config_id" = "harness_ai_provider_config_id" WHERE "agent_ai_provider_config_id" IS NULL';
  END IF;
END $$;

ALTER TABLE "instance_settings"
    DROP COLUMN IF EXISTS "harness_ai_provider_config_id",
    DROP COLUMN IF EXISTS "autopilot_inquiry_enabled",
    DROP COLUMN IF EXISTS "autopilot_case_enabled",
    DROP COLUMN IF EXISTS "autopilot_config_enabled",
    DROP COLUMN IF EXISTS "autopilot_detector_enabled",
    DROP COLUMN IF EXISTS "autopilot_escalation_enabled",
    DROP COLUMN IF EXISTS "autopilot_mcp_enabled",
    DROP COLUMN IF EXISTS "supervisor_enabled",
    DROP COLUMN IF EXISTS "supervisor_daily_cost_limit_usd",
    DROP COLUMN IF EXISTS "supervisor_max_sleep_hours",
    DROP COLUMN IF EXISTS "supervisor_purge_budget_per_day",
    DROP COLUMN IF EXISTS "supervisor_undo_retention_days",
    DROP COLUMN IF EXISTS "harness_run_budget_minutes",
    DROP COLUMN IF EXISTS "harness_run_stale_after_minutes",
    DROP COLUMN IF EXISTS "harness_cycle_budget_minutes",
    DROP COLUMN IF EXISTS "harness_evidence_usable_findings",
    DROP COLUMN IF EXISTS "harness_evidence_usable_coverage",
    DROP COLUMN IF EXISTS "harness_evidence_warn_coverage",
    DROP COLUMN IF EXISTS "harness_express_importance",
    DROP COLUMN IF EXISTS "harness_observation_chars",
    DROP COLUMN IF EXISTS "harness_turn_observation_chars",
    DROP COLUMN IF EXISTS "harness_max_ranked_findings",
    DROP COLUMN IF EXISTS "harness_max_glossary_entries",
    DROP COLUMN IF EXISTS "harness_max_recalled_memories",
    DROP COLUMN IF EXISTS "harness_dream_interval_days",
    DROP COLUMN IF EXISTS "autopilot_glossary_approve_enabled",
    DROP COLUMN IF EXISTS "autopilot_glossary_approvals_per_day",
    DROP COLUMN IF EXISTS "autopilot_binding_impact_limit";

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema()
      AND c.conname = 'instance_settings_agent_ai_provider_config_id_fkey'
  ) THEN
    ALTER TABLE "instance_settings"
      ADD CONSTRAINT "instance_settings_agent_ai_provider_config_id_fkey"
      FOREIGN KEY ("agent_ai_provider_config_id")
      REFERENCES "ai_provider_config"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 4. Rename AUTOPILOT enum labels to AGENT on shared enums
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    JOIN pg_namespace n ON t.typnamespace = n.oid
    WHERE n.nspname = current_schema()
      AND t.typname = 'TriggerType'
      AND e.enumlabel = 'AUTOPILOT'
  ) THEN
    ALTER TYPE "TriggerType" RENAME VALUE 'AUTOPILOT' TO 'AGENT';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    JOIN pg_namespace n ON t.typnamespace = n.oid
    WHERE n.nspname = current_schema()
      AND t.typname = 'CaseLeadOrigin'
      AND e.enumlabel = 'AUTOPILOT'
  ) THEN
    ALTER TYPE "CaseLeadOrigin" RENAME VALUE 'AUTOPILOT' TO 'AGENT';
  END IF;
END $$;

-- 5. Drop legacy autopilot enums (keep AgentMemoryOrigin which is used by case_events)
DROP TYPE IF EXISTS "AiManagementMode";
DROP TYPE IF EXISTS "AgentKind";
DROP TYPE IF EXISTS "AgentRunStatus";
DROP TYPE IF EXISTS "AgentDecisionAction";
DROP TYPE IF EXISTS "AgentDecisionOutcome";
DROP TYPE IF EXISTS "AgentMemoryKind";
DROP TYPE IF EXISTS "AgentTriggerMode";
DROP TYPE IF EXISTS "AgentLogChannel";
DROP TYPE IF EXISTS "AgentLogLevel";
DROP TYPE IF EXISTS "SupervisorGoalKind";
DROP TYPE IF EXISTS "SupervisorGoalStatus";

-- 6. Create new Automated Agents enums & tables
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = current_schema() AND t.typname = 'AgentCategory'
  ) THEN
    CREATE TYPE "AgentCategory" AS ENUM ('GOVERNANCE', 'OPERATIONS', 'SECURITY', 'CUSTOM');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = current_schema() AND t.typname = 'AgentStatus'
  ) THEN
    CREATE TYPE "AgentStatus" AS ENUM ('ACTIVE', 'PAUSED');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = current_schema() AND t.typname = 'AgentScopeType'
  ) THEN
    CREATE TYPE "AgentScopeType" AS ENUM ('WORKSPACE', 'GOVERNED', 'SELECTED');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = current_schema() AND t.typname = 'AgentRunOutcome'
  ) THEN
    CREATE TYPE "AgentRunOutcome" AS ENUM ('COMPLETED', 'FAILED', 'BLOCKED', 'RATE_LIMITED');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = current_schema() AND t.typname = 'AgentReviewUrgency'
  ) THEN
    CREATE TYPE "AgentReviewUrgency" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = current_schema() AND t.typname = 'AgentReviewStatus'
  ) THEN
    CREATE TYPE "AgentReviewStatus" AS ENUM ('OPEN', 'HANDLED', 'DISMISSED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "agents" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" "AgentCategory" NOT NULL DEFAULT 'CUSTOM',
    "template_id" TEXT,
    "owner_sub" TEXT NOT NULL,
    "status" "AgentStatus" NOT NULL DEFAULT 'ACTIVE',
    "instructions" TEXT NOT NULL,
    "event_types" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "scope_type" "AgentScopeType" NOT NULL DEFAULT 'WORKSPACE',
    "scope_source_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "scope_asset_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "tool_groups" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "extra_tool_names" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "ai_provider_config_id" TEXT,
    "max_runs_per_hour" INTEGER NOT NULL DEFAULT 20,
    "last_triggered_at" TIMESTAMP(3),
    "last_run_status" "AgentRunOutcome",
    "last_run_summary" TEXT,
    "last_error" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "agent_usage_records" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "event_id" TEXT,
    "event_type" TEXT NOT NULL,
    "status" "AgentRunOutcome" NOT NULL,
    "summary" TEXT,
    "error" TEXT,
    "model" TEXT,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "cached_input_tokens" INTEGER NOT NULL DEFAULT 0,
    "cost_usd" DECIMAL(14,6),
    "tool_calls" INTEGER NOT NULL DEFAULT 0,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "agent_usage_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "agent_review_items" (
    "id" TEXT NOT NULL,
    "agent_id" TEXT NOT NULL,
    "owner_sub" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "recommendation" TEXT,
    "urgency" "AgentReviewUrgency" NOT NULL DEFAULT 'MEDIUM',
    "entity_type" TEXT,
    "entity_id" TEXT,
    "action_url" TEXT,
    "status" "AgentReviewStatus" NOT NULL DEFAULT 'OPEN',
    "handled_by" TEXT,
    "handled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_review_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "agents_status_deleted_at_idx" ON "agents"("status", "deleted_at");
CREATE INDEX IF NOT EXISTS "agents_owner_sub_deleted_at_idx" ON "agents"("owner_sub", "deleted_at");
CREATE INDEX IF NOT EXISTS "agent_usage_records_agent_id_started_at_idx" ON "agent_usage_records"("agent_id", "started_at" DESC);
CREATE INDEX IF NOT EXISTS "agent_usage_records_started_at_idx" ON "agent_usage_records"("started_at" DESC);
CREATE INDEX IF NOT EXISTS "agent_review_items_owner_sub_status_created_at_idx" ON "agent_review_items"("owner_sub", "status", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "agent_review_items_agent_id_created_at_idx" ON "agent_review_items"("agent_id", "created_at" DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'agents_ai_provider_config_id_fkey'
  ) THEN
    ALTER TABLE "agents"
      ADD CONSTRAINT "agents_ai_provider_config_id_fkey"
      FOREIGN KEY ("ai_provider_config_id")
      REFERENCES "ai_provider_config"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'agent_usage_records_agent_id_fkey'
  ) THEN
    ALTER TABLE "agent_usage_records"
      ADD CONSTRAINT "agent_usage_records_agent_id_fkey"
      FOREIGN KEY ("agent_id")
      REFERENCES "agents"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = current_schema() AND c.conname = 'agent_review_items_agent_id_fkey'
  ) THEN
    ALTER TABLE "agent_review_items"
      ADD CONSTRAINT "agent_review_items_agent_id_fkey"
      FOREIGN KEY ("agent_id")
      REFERENCES "agents"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
