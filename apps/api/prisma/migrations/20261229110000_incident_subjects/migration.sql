-- Incidents know what they affect (sources, workflows, Data Products), open by
-- themselves and follow how those things are doing. "case" stays the name in the
-- code and in the database.
ALTER TABLE "cases"
  ADD COLUMN IF NOT EXISTS "closed_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closed_by" TEXT;

-- Cases closed before this: when they last changed is the best there is.
UPDATE "cases" SET "closed_at" = "updated_at"
 WHERE "closed_at" IS NULL AND "status" IN ('CLOSED', 'ARCHIVED');

ALTER TABLE "instance_settings"
  ADD COLUMN IF NOT EXISTS "incident_rules" JSONB;

CREATE TABLE IF NOT EXISTS "case_subjects" (
  "id"           TEXT         NOT NULL,
  "case_id"      TEXT         NOT NULL,
  "subject_type" TEXT         NOT NULL,
  "subject_id"   TEXT         NOT NULL,
  "name"         TEXT         NOT NULL,
  "added_by"     TEXT,
  "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "case_subjects_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "case_subjects_type_check"
    CHECK ("subject_type" IN ('source', 'workflow', 'data_product')),
  CONSTRAINT "case_subjects_case_id_fkey"
    FOREIGN KEY ("case_id") REFERENCES "cases"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "case_subjects_case_id_subject_type_subject_id_key"
  ON "case_subjects" ("case_id", "subject_type", "subject_id");
CREATE INDEX IF NOT EXISTS "case_subjects_subject_type_subject_id_idx"
  ON "case_subjects" ("subject_type", "subject_id");

CREATE TABLE IF NOT EXISTS "case_signals" (
  "id"              TEXT         NOT NULL,
  "case_subject_id" TEXT         NOT NULL,
  "kind"            TEXT         NOT NULL,
  "severity"        "Severity"   NOT NULL DEFAULT 'MEDIUM',
  "details"         JSONB        NOT NULL DEFAULT '{}',
  "path"            TEXT,
  "occurrences"     INTEGER      NOT NULL DEFAULT 1,
  "first_seen_at"   TIMESTAMP(3) NOT NULL,
  "last_seen_at"    TIMESTAMP(3) NOT NULL,
  "recovered_at"    TIMESTAMP(3),
  CONSTRAINT "case_signals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "case_signals_kind_check"
    CHECK ("kind" IN ('scan_failed', 'findings_spike', 'workflow_failed', 'data_product_health')),
  CONSTRAINT "case_signals_case_subject_id_fkey"
    FOREIGN KEY ("case_subject_id") REFERENCES "case_subjects"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "case_signals_case_subject_id_kind_idx"
  ON "case_signals" ("case_subject_id", "kind");
