-- Only a concept is a business object or a value type; an entity is one real
-- thing. The service refuses it already, and now the table does as well.
DO $$ BEGIN
  ALTER TABLE "glossary_terms"
    ADD CONSTRAINT "glossary_terms_model_kind_check"
    CHECK ("model_kind" IS NULL OR "kind" = 'CONCEPT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
