-- Business objects with properties (docs/prd/semantic_layer/03 §3).
-- A concept can be a business object (a kind of thing with properties) or a
-- value type (what a property holds). Most stay plain words: null.
DO $$ BEGIN
  CREATE TYPE "GlossaryModelKind" AS ENUM ('OBJECT', 'VALUE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "GlossaryBaseType" AS ENUM
    ('TEXT', 'INTEGER', 'NUMBER', 'DECIMAL', 'BOOLEAN', 'DATE', 'DATETIME');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "GlossaryMultiplicity" AS ENUM ('ONE', 'ONE_UNIQUE', 'MANY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "glossary_terms"
  ADD COLUMN IF NOT EXISTS "model_kind" "GlossaryModelKind",
  ADD COLUMN IF NOT EXISTS "value_base" "GlossaryBaseType",
  -- Parts of an imported file that are kept and exported again, never used.
  ADD COLUMN IF NOT EXISTS "model_extras" JSONB;

CREATE INDEX IF NOT EXISTS "glossary_terms_model_kind_idx"
  ON "glossary_terms" ("model_kind") WHERE "model_kind" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "glossary_properties" (
  "id"             TEXT                   NOT NULL,
  "object_term_id" TEXT                   NOT NULL,
  "name"           TEXT                   NOT NULL,
  "label"          TEXT                   NOT NULL,
  "description"    TEXT,
  "value_term_id"  TEXT,
  "base_type"      "GlossaryBaseType",
  "reading"        TEXT,
  "multiplicity"   "GlossaryMultiplicity" NOT NULL DEFAULT 'ONE',
  "identifies"     BOOLEAN                NOT NULL DEFAULT false,
  "required"       BOOLEAN                NOT NULL DEFAULT false,
  "status"         "GlossaryStatus"       NOT NULL DEFAULT 'DRAFT',
  "origin"         "GlossaryOrigin"       NOT NULL DEFAULT 'OPERATOR',
  "approved_by"    TEXT,
  "approved_at"    TIMESTAMP(3),
  "created_by"     TEXT,
  "source_iri"     TEXT,
  "extras"         JSONB,
  "created_at"     TIMESTAMP(3)           NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"     TIMESTAMP(3)           NOT NULL,
  CONSTRAINT "glossary_properties_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "glossary_properties_holds_one_check"
    CHECK (num_nonnulls("value_term_id", "base_type") = 1),
  CONSTRAINT "glossary_properties_identifies_one_check"
    CHECK (NOT ("identifies" AND "multiplicity" = 'MANY')),
  CONSTRAINT "glossary_properties_object_term_id_fkey"
    FOREIGN KEY ("object_term_id") REFERENCES "glossary_terms"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  -- Checked at the end of a statement, so an object and what it holds can go
  -- together; the service says which objects are in the way.
  CONSTRAINT "glossary_properties_value_term_id_fkey"
    FOREIGN KEY ("value_term_id") REFERENCES "glossary_terms"("id")
    ON DELETE NO ACTION ON UPDATE CASCADE
);

-- A name is used once per object, whatever its case. Prisma cannot express it.
CREATE UNIQUE INDEX IF NOT EXISTS "glossary_properties_object_name_key"
  ON "glossary_properties" ("object_term_id", lower("name"));
CREATE INDEX IF NOT EXISTS "glossary_properties_value_term_id_idx"
  ON "glossary_properties" ("value_term_id");
CREATE INDEX IF NOT EXISTS "glossary_properties_status_idx"
  ON "glossary_properties" ("status");
