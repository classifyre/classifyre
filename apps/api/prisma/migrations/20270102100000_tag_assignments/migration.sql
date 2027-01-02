-- Values of tags get a store of their own (docs/prd/tags/01-model-and-guard.md,
-- ADR 0020). One row per tag, place and author: a person, a source's notebook,
-- or a rule. Findings stay what scans report; a tag may still create one.
--
-- Written only by TagAssignmentsService (apps/api/src/tags).
CREATE TABLE IF NOT EXISTS "tag_assignments" (
  "id"                    TEXT         NOT NULL DEFAULT gen_random_uuid()::text,
  "tag_id"                TEXT         NOT NULL,
  "target_type"           TEXT         NOT NULL,
  "asset_id"              TEXT,
  "column_name"           TEXT,
  "data_product_id"       TEXT,
  -- A link is known by its ends and its relation: edges are deleted and drawn
  -- again, so the id of an edge does not last.
  "link_from_id"          TEXT,
  "link_to_id"            TEXT,
  "link_relation"         TEXT,
  -- One text for the place, made by PostgreSQL. Never written.
  "target_key"            TEXT GENERATED ALWAYS AS (
    CASE "target_type"
      WHEN 'ASSET'        THEN 'asset:' || "asset_id"
      WHEN 'COLUMN'       THEN 'column:' || "asset_id" || ':' || "column_name"
      WHEN 'DATA_PRODUCT' THEN 'data_product:' || "data_product_id"
      WHEN 'LINK'         THEN 'link:' || "link_from_id" || ':' || "link_to_id" || ':' || "link_relation"
    END
  ) STORED NOT NULL,
  "origin"                TEXT         NOT NULL,
  -- Whose notebook said it, and in which scan.
  "asserted_by_source_id" TEXT,
  "asserted_by_runner_id" TEXT,
  -- REJECTED: a person removed it. That is a decision too, and the one that counts.
  "state"                 TEXT         NOT NULL DEFAULT 'SET',
  "value"                 JSONB,
  -- What a filter looks for. Empty for JSON and long text.
  "value_keys"            TEXT[]       NOT NULL DEFAULT ARRAY[]::TEXT[],
  -- False: the tag was changed and no longer allows this value or place.
  "valid"                 BOOLEAN      NOT NULL DEFAULT true,
  -- The one row of a tag and place that counts. Kept by the trigger below.
  "effective"             BOOLEAN      NOT NULL DEFAULT false,
  "set_by"                TEXT,
  "created_at"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tag_assignments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tag_assignments_target_check" CHECK (
    CASE "target_type"
      WHEN 'ASSET' THEN
        "asset_id" IS NOT NULL AND num_nonnulls("column_name", "data_product_id", "link_from_id", "link_to_id", "link_relation") = 0
      WHEN 'COLUMN' THEN
        num_nulls("asset_id", "column_name") = 0 AND num_nonnulls("data_product_id", "link_from_id", "link_to_id", "link_relation") = 0
      WHEN 'DATA_PRODUCT' THEN
        "data_product_id" IS NOT NULL AND num_nonnulls("asset_id", "column_name", "link_from_id", "link_to_id", "link_relation") = 0
      WHEN 'LINK' THEN
        num_nulls("link_from_id", "link_to_id", "link_relation") = 0 AND num_nonnulls("asset_id", "column_name", "data_product_id") = 0
      ELSE false
    END
  ),
  CONSTRAINT "tag_assignments_origin_check" CHECK (
    CASE "origin"
      WHEN 'PERSON' THEN "asserted_by_source_id" IS NULL
      WHEN 'SCAN'   THEN "asserted_by_source_id" IS NOT NULL
      WHEN 'RULE'   THEN "asserted_by_source_id" IS NULL
      ELSE false
    END
  ),
  CONSTRAINT "tag_assignments_state_check" CHECK (
    ("state" = 'SET' AND "value" IS NOT NULL)
    OR ("state" = 'REJECTED' AND "value" IS NULL AND "origin" = 'PERSON')
  ),
  CONSTRAINT "tag_assignments_tag_id_fkey" FOREIGN KEY ("tag_id")
    REFERENCES "custom_detectors"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "tag_assignments_asset_id_fkey" FOREIGN KEY ("asset_id")
    REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "tag_assignments_data_product_id_fkey" FOREIGN KEY ("data_product_id")
    REFERENCES "data_products"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "tag_assignments_link_from_id_fkey" FOREIGN KEY ("link_from_id")
    REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "tag_assignments_link_to_id_fkey" FOREIGN KEY ("link_to_id")
    REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "tag_assignments_asserted_by_source_id_fkey" FOREIGN KEY ("asserted_by_source_id")
    REFERENCES "sources"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One row per author. Prisma cannot model NULLS NOT DISTINCT or a partial
-- index; both are described on the model.
CREATE UNIQUE INDEX IF NOT EXISTS "tag_assignments_author_key"
  ON "tag_assignments" ("tag_id", "target_key", "origin", "asserted_by_source_id") NULLS NOT DISTINCT;
CREATE UNIQUE INDEX IF NOT EXISTS "tag_assignments_effective_key"
  ON "tag_assignments" ("tag_id", "target_key") WHERE "effective";
CREATE INDEX IF NOT EXISTS "tag_assignments_value_keys_idx"
  ON "tag_assignments" USING GIN ("value_keys") WHERE "effective";
CREATE INDEX IF NOT EXISTS "tag_assignments_target_key_idx" ON "tag_assignments" ("target_key");
CREATE INDEX IF NOT EXISTS "tag_assignments_asset_id_idx" ON "tag_assignments" ("asset_id");
CREATE INDEX IF NOT EXISTS "tag_assignments_data_product_id_idx" ON "tag_assignments" ("data_product_id");
CREATE INDEX IF NOT EXISTS "tag_assignments_link_from_id_idx" ON "tag_assignments" ("link_from_id");
CREATE INDEX IF NOT EXISTS "tag_assignments_link_to_id_idx" ON "tag_assignments" ("link_to_id");
CREATE INDEX IF NOT EXISTS "tag_assignments_asserted_by_idx"
  ON "tag_assignments" ("asserted_by_source_id", "asserted_by_runner_id");

-- Who wins (R1): a person, then the asset's own source, then other sources, the
-- first one to say it first, then a rule. A trigger, so that every way a row can
-- change or go (also with its source) leaves exactly one that counts.
--
-- Writers of one tag wait for each other, in the order of the tags' ids: two of
-- them could otherwise each see only their own row. Every statement below takes
-- a new snapshot, so it sees what the one before it wrote.
CREATE OR REPLACE FUNCTION tag_assignments_settle() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM changed) THEN
    RETURN NULL;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(TG_TABLE_SCHEMA || ':tag:' || t."tag_id", 0))
     FROM (SELECT DISTINCT "tag_id" FROM changed ORDER BY "tag_id") t;

  -- First nobody counts who should not, then the winner does: the other way
  -- round there would be two for a moment.
  WITH ranked AS (
    SELECT ta."id", ta."effective",
           row_number() OVER (
             PARTITION BY ta."tag_id", ta."target_key"
             ORDER BY CASE
                        WHEN ta."origin" = 'PERSON' THEN 0
                        WHEN ta."origin" = 'RULE' THEN 3
                        WHEN ta."asserted_by_source_id" = a."source_id" THEN 1
                        ELSE 2
                      END,
                      ta."created_at", ta."id"
           ) = 1 AS wins
      FROM "tag_assignments" ta
      LEFT JOIN "assets" a ON a."id" = ta."asset_id"
     WHERE (ta."tag_id", ta."target_key") IN (SELECT c."tag_id", c."target_key" FROM changed c)
  )
  UPDATE "tag_assignments" ta SET "effective" = false
    FROM ranked r
   WHERE r."id" = ta."id" AND r."effective" AND NOT r.wins;

  WITH ranked AS (
    SELECT ta."id", ta."effective",
           row_number() OVER (
             PARTITION BY ta."tag_id", ta."target_key"
             ORDER BY CASE
                        WHEN ta."origin" = 'PERSON' THEN 0
                        WHEN ta."origin" = 'RULE' THEN 3
                        WHEN ta."asserted_by_source_id" = a."source_id" THEN 1
                        ELSE 2
                      END,
                      ta."created_at", ta."id"
           ) = 1 AS wins
      FROM "tag_assignments" ta
      LEFT JOIN "assets" a ON a."id" = ta."asset_id"
     WHERE (ta."tag_id", ta."target_key") IN (SELECT c."tag_id", c."target_key" FROM changed c)
  )
  UPDATE "tag_assignments" ta SET "effective" = true
    FROM ranked r
   WHERE r."id" = ta."id" AND r.wins AND NOT r."effective";

  RETURN NULL;
END
$$;

CREATE OR REPLACE TRIGGER "tag_assignments_settle_insert"
  AFTER INSERT ON "tag_assignments" REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION tag_assignments_settle();
CREATE OR REPLACE TRIGGER "tag_assignments_settle_update"
  AFTER UPDATE ON "tag_assignments" REFERENCING NEW TABLE AS changed
  -- Not for the updates of the function itself.
  FOR EACH STATEMENT WHEN (pg_trigger_depth() = 0) EXECUTE FUNCTION tag_assignments_settle();
CREATE OR REPLACE TRIGGER "tag_assignments_settle_delete"
  AFTER DELETE ON "tag_assignments" REFERENCING OLD TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION tag_assignments_settle();

-- ── Tags from before this table ─────────────────────────────────────────────
-- What the findings of tag detectors say, one row per tag, asset and author: the
-- newest finding that still holds, or the newest one a person ruled out. Resolved
-- ones are left behind: their source had stopped saying it.
INSERT INTO "tag_assignments"
  ("tag_id", "target_type", "asset_id", "origin", "asserted_by_source_id",
   "asserted_by_runner_id", "value", "value_keys", "created_at", "updated_at")
SELECT DISTINCT ON (f."custom_detector_id", f."asset_id", s."id")
       f."custom_detector_id", 'ASSET', f."asset_id", 'SCAN', s."id",
       COALESCE(f."asserted_by_runner_id", f."runner_id"),
       to_jsonb(v.value),
       CASE WHEN length(v.value) <= 200 THEN ARRAY[lower(v.value)] ELSE ARRAY[]::TEXT[] END,
       COALESCE(f."first_detected_at", f."detected_at"),
       COALESCE(f."last_detected_at", f."detected_at")
  FROM "custom_detectors" d
  JOIN "findings" f ON f."custom_detector_id" = d."id"
  JOIN "sources" s ON s."id" = COALESCE(f."asserted_by_source_id", f."source_id")
 CROSS JOIN LATERAL (
       SELECT btrim(COALESCE(f."metadata" ->> 'tag_value', f."matched_content"), E' \t\n\r') AS value
       ) v
 WHERE d."pipeline_schema" ->> 'type' = 'TAG'
   AND f."finding_type" LIKE 'tag:%'
   AND f."status" IN ('OPEN', 'FALSE_POSITIVE', 'IGNORED')
   AND v.value <> ''
 ORDER BY f."custom_detector_id", f."asset_id", s."id",
          (f."status" = 'OPEN') DESC,
          COALESCE(f."last_detected_at", f."detected_at") DESC, f."id"
ON CONFLICT DO NOTHING;

-- Marked as false positive or ignored by a person, with nothing open beside it:
-- removed by a person, so the next scan does not bring it back.
INSERT INTO "tag_assignments"
  ("tag_id", "target_type", "asset_id", "origin", "state", "created_at", "updated_at")
SELECT f."custom_detector_id", 'ASSET', f."asset_id", 'PERSON', 'REJECTED',
       max(f."updated_at"), max(f."updated_at")
  FROM "custom_detectors" d
  JOIN "findings" f ON f."custom_detector_id" = d."id"
 WHERE d."pipeline_schema" ->> 'type' = 'TAG'
   AND f."finding_type" LIKE 'tag:%'
   AND f."status" IN ('OPEN', 'FALSE_POSITIVE', 'IGNORED')
 GROUP BY f."custom_detector_id", f."asset_id"
HAVING NOT bool_or(f."status" = 'OPEN')
ON CONFLICT DO NOTHING;
