-- Data requests are gone: work starts as a proposed Data Product. Open
-- requests become proposals with one draft port that carries their canvas and
-- SQL; closed ones, their deliveries and their comments are deleted.

DO $$
DECLARE
  r RECORD;
  base TEXT;
  candidate TEXT;
  n INTEGER;
  product_id TEXT;
  canvas JSONB;
BEGIN
  IF to_regclass('data_requests') IS NULL THEN
    RETURN;
  END IF;

  FOR r IN
    SELECT d.*, c."title", c."description"
      FROM "data_requests" d
      JOIN "cases" c ON c."id" = d."case_id"
     WHERE d."state"::text IN ('DRAFT', 'SUBMITTED', 'IN_PROGRESS', 'CHANGES_REQUESTED')
     ORDER BY d."created_at", d."case_id"
  LOOP
    base := trim(BOTH '_' FROM regexp_replace(lower(r."title"), '[^a-z0-9]+', '_', 'g'));
    IF base = '' THEN base := 'request'; END IF;
    IF base ~ '^[0-9]' THEN base := 'dp_' || base; END IF;
    base := rtrim(left(base, 50), '_');
    candidate := base;
    n := 2;
    WHILE EXISTS (SELECT 1 FROM "data_products" WHERE "slug" = candidate) LOOP
      candidate := base || '_' || n;
      n := n + 1;
    END LOOP;

    product_id := md5('data-request:' || r."case_id")::uuid::text;
    canvas := jsonb_build_object(
      'tables', COALESCE(r."spec"->'tables', '[]'::jsonb),
      'joins',  COALESCE(r."spec"->'joins',  '[]'::jsonb),
      'groups', COALESCE(r."spec"->'groups', '[]'::jsonb));

    INSERT INTO "data_products"
      ("id", "slug", "name", "domain", "description", "owner_user_ref", "owning_group_id",
       "lifecycle_status", "current_version", "created_by", "created_at", "updated_at")
    VALUES
      (product_id, candidate, left(r."title", 120), 'general', left(COALESCE(r."description", ''), 4000),
       r."requester_ref", NULL, 'proposed', '0.0.0', r."requester_ref", r."created_at", CURRENT_TIMESTAMP);

    INSERT INTO "data_product_output_ports"
      ("id", "data_product_id", "port_name", "display_name", "port_type", "backing_asset_id",
       "owning_group_id", "draft", "draft_version", "runtime_status", "created_by", "created_at", "updated_at")
    VALUES
      (md5('data-request-port:' || r."case_id")::uuid::text, product_id, 'main', 'main', 'live_sql', NULL,
       NULL,
       jsonb_build_object(
         'spec', canvas,
         'sql', r."draft_sql",
         'sqlEdited', r."sql_edited",
         'inputs', COALESCE((SELECT jsonb_agg(DISTINCT t->>'assetId')
                               FROM jsonb_array_elements(canvas->'tables') t
                              WHERE t->>'assetId' IS NOT NULL), '[]'::jsonb)),
       1, 'draft', r."requester_ref", r."created_at", CURRENT_TIMESTAMP);
  END LOOP;

  DELETE FROM "notifications"
   WHERE "action_url" IN (SELECT '/cases/' || "case_id" FROM "data_requests");
END $$;

DROP TABLE IF EXISTS "data_request_deliveries" CASCADE;
DROP TABLE IF EXISTS "data_requests" CASCADE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema()
                AND table_name = 'cases' AND column_name = 'kind') THEN
    DELETE FROM "cases" WHERE "kind"::text = 'DATA_REQUEST';
    ALTER TABLE "cases" DROP COLUMN "kind";
  END IF;
END $$;

DROP TYPE IF EXISTS "CaseKind";
DROP TYPE IF EXISTS "DataRequestState";
DROP TYPE IF EXISTS "DataRequestDeliveryMode";

-- PostgreSQL cannot drop enum values: rebuild the type without them.
DO $$
DECLARE
  labels TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_enum
              WHERE enumtypid = '"CaseActivityType"'::regtype AND enumlabel LIKE 'REQUEST\_%') THEN
    DELETE FROM "case_activities" WHERE "activity_type"::text LIKE 'REQUEST\_%';
    SELECT string_agg(quote_literal(enumlabel), ', ' ORDER BY enumsortorder) INTO labels
      FROM pg_enum
     WHERE enumtypid = '"CaseActivityType"'::regtype AND enumlabel NOT LIKE 'REQUEST\_%';
    ALTER TYPE "CaseActivityType" RENAME TO "CaseActivityType_old";
    EXECUTE 'CREATE TYPE "CaseActivityType" AS ENUM (' || labels || ')';
    ALTER TABLE "case_activities"
      ALTER COLUMN "activity_type" TYPE "CaseActivityType" USING ("activity_type"::text::"CaseActivityType");
    DROP TYPE "CaseActivityType_old";
  END IF;
END $$;
