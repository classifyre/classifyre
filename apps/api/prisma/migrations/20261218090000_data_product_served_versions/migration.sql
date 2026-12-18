-- A version is what readers get, not a label: it keeps the SQL of every port,
-- can be made the main one again, and can stay readable at its own address
-- (`products.<slug>.<port>_v1_0_0`) next to the main version.

ALTER TABLE "data_product_versions"
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'served',
  ADD COLUMN IF NOT EXISTS "main_since" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "main_until" TIMESTAMP(3);

ALTER TABLE "data_product_output_ports"
  ADD COLUMN IF NOT EXISTS "version_id" TEXT;
CREATE INDEX IF NOT EXISTS "data_product_output_ports_version_id_idx"
  ON "data_product_output_ports" ("version_id");
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'data_product_output_ports_version_id_fkey'
       AND conrelid = '"data_product_output_ports"'::regclass
  ) THEN
    ALTER TABLE "data_product_output_ports"
      ADD CONSTRAINT "data_product_output_ports_version_id_fkey"
      FOREIGN KEY ("version_id") REFERENCES "data_product_versions" ("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Only versions written before this migration have neither date.
DO $$
DECLARE
  v_product RECORD;
  v_live    JSONB;
  v_same    BOOLEAN;
  v_next    TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "data_product_versions")
     OR EXISTS (SELECT 1 FROM "data_product_versions" WHERE "main_since" IS NOT NULL)
  THEN
    RETURN;
  END IF;

  -- A port still at the revision a version lists has the SQL of that version.
  UPDATE "data_product_versions" v
     SET "ports_snapshot" = jsonb_build_object('outputPorts', (
           SELECT jsonb_agg(
                    CASE WHEN o."id" IS NULL THEN e
                         ELSE e || jsonb_build_object(
                           'sql', o."sql_definition", 'displayName', o."display_name",
                           'description', o."description")
                    END ORDER BY ord)
             FROM jsonb_array_elements(v."ports_snapshot" -> 'outputPorts')
                  WITH ORDINALITY AS x (e, ord)
             LEFT JOIN "data_product_output_ports" o
               ON o."id" = e ->> 'id' AND o."backing_asset_id" IS NOT NULL
              AND o."revision"::text = e ->> 'revision'))
   WHERE jsonb_typeof(v."ports_snapshot" -> 'outputPorts') = 'array'
     AND jsonb_array_length(v."ports_snapshot" -> 'outputPorts') > 0;

  FOR v_product IN
    SELECT p."id", p."current_version", v."id" AS version_id, v."ports_snapshot" AS snapshot
      FROM "data_products" p
      JOIN "data_product_versions" v
        ON v."data_product_id" = p."id" AND v."version" = p."current_version"
  LOOP
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'id', o."id", 'portName', o."port_name",
             'displayName', o."display_name", 'description', o."description",
             'portType', o."port_type", 'revision', o."revision",
             'sql', o."sql_definition", 'columns', o."columns",
             'inputs', to_jsonb(o."inputs")) ORDER BY o."port_name"), '[]'::jsonb)
      INTO v_live
      FROM "data_product_output_ports" o
     WHERE o."data_product_id" = v_product."id" AND o."backing_asset_id" IS NOT NULL;

    -- The ports as the version lists them, at the revision it lists.
    SELECT COALESCE(
             (SELECT array_agg((e ->> 'id') || ':' || (e ->> 'revision')
                         ORDER BY (e ->> 'id') || ':' || (e ->> 'revision'))
                FROM jsonb_array_elements(v_live) e), '{}')
         = COALESCE(
             (SELECT array_agg((e ->> 'id') || ':' || (e ->> 'revision')
                         ORDER BY (e ->> 'id') || ':' || (e ->> 'revision'))
                FROM jsonb_array_elements(
                  CASE WHEN jsonb_typeof(v_product.snapshot -> 'outputPorts') = 'array'
                       THEN v_product.snapshot -> 'outputPorts' ELSE '[]'::jsonb END) e), '{}')
      INTO v_same;

    IF v_same THEN
      UPDATE "data_product_versions"
         SET "ports_snapshot" = jsonb_build_object('outputPorts', v_live)
       WHERE "id" = v_product.version_id;
    ELSE
      -- Ports were published after the version was cut: what readers get now
      -- becomes the version it never was.
      v_next := split_part(v_product."current_version", '.', 1) || '.'
             || (split_part(v_product."current_version", '.', 2)::int + 1) || '.0';
      INSERT INTO "data_product_versions"
        ("id", "data_product_id", "version", "change_summary", "ports_snapshot",
         "odps_manifest", "published_at")
      VALUES
        (gen_random_uuid()::text, v_product."id", v_next,
         'Changes that were live before versions kept their SQL.',
         jsonb_build_object('outputPorts', v_live), '{}'::jsonb, CURRENT_TIMESTAMP)
      ON CONFLICT ("data_product_id", "version") DO NOTHING;
      UPDATE "data_products" SET "current_version" = v_next WHERE "id" = v_product."id";
    END IF;
  END LOOP;

  -- Each was the main version until the next one was published.
  UPDATE "data_product_versions" v
     SET "main_since" = s."published_at",
         "main_until" = s."next_at",
         "status" = CASE WHEN v."version" = s."current_version" THEN 'served' ELSE 'retired' END
    FROM (
      SELECT w."id", w."published_at", p."current_version",
             lead(w."published_at") OVER (
               PARTITION BY w."data_product_id" ORDER BY w."published_at", w."version"
             ) AS next_at
        FROM "data_product_versions" w
        JOIN "data_products" p ON p."id" = w."data_product_id"
    ) s
   WHERE s."id" = v."id";
END $$;
