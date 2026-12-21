-- A Data Product's domains are glossary terms of the "Domains" scheme, so a
-- domain has a definition, a steward and a place in the taxonomy, and a
-- product can belong to several. Before, a domain was a word on the product.

-- 1. The scheme every domain lives in.
INSERT INTO "glossary_schemes" ("id", "key", "name", "description", "updated_at")
VALUES (gen_random_uuid()::text, 'domains', 'Domains',
        'Business domains Data Products belong to.', CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;

-- 2. A product's link to a term says what it is: its domain, or a term it is about.
ALTER TABLE "data_product_glossary_terms"
  ADD COLUMN IF NOT EXISTS "role" TEXT NOT NULL DEFAULT 'term',
  ADD COLUMN IF NOT EXISTS "position" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "data_product_glossary_terms_term_role_idx"
  ON "data_product_glossary_terms" ("glossary_term_id", "role");

-- 3. Every domain in use becomes a term, and every product is linked to its own.
DO $$
DECLARE
  v_scheme TEXT;
  v_word   TEXT;
  v_label  TEXT;
  v_slug   TEXT;
  v_term   TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'data_products' AND column_name = 'domain'
  ) THEN
    RETURN;
  END IF;

  SELECT "id" INTO v_scheme FROM "glossary_schemes" WHERE "key" = 'domains';

  FOR v_word IN EXECUTE
    'SELECT DISTINCT "domain" FROM "data_products" WHERE btrim("domain") <> '''''
  LOOP
    v_label := btrim(replace(v_word, '_', ' '));
    v_label := CASE WHEN length(v_label) <= 2 THEN upper(v_label) ELSE initcap(v_label) END;

    SELECT t."id" INTO v_term FROM "glossary_terms" t
     WHERE t."scheme_id" = v_scheme AND t."kind" = 'CONCEPT'
       AND lower(t."term") = lower(v_label);

    IF v_term IS NULL THEN
      v_term := gen_random_uuid()::text;
      v_slug := btrim(left(regexp_replace(lower(v_word), '[^a-z0-9]+', '-', 'g'), 80), '-');
      IF v_slug = '' THEN v_slug := 'domain'; END IF;
      IF EXISTS (SELECT 1 FROM "glossary_terms" g
                  WHERE g."key" = v_slug OR v_slug = ANY (g."previous_keys")) THEN
        v_slug := v_slug || '-domain';
      END IF;
      IF EXISTS (SELECT 1 FROM "glossary_terms" g
                  WHERE g."key" = v_slug OR v_slug = ANY (g."previous_keys")) THEN
        v_slug := v_slug || '-' || left(v_term, 8);
      END IF;
      INSERT INTO "glossary_terms"
        ("id", "term", "kind", "key", "match_keys", "scheme_id", "status",
         "entity_type", "origin", "approved_at", "approved_by", "updated_at")
      VALUES
        (v_term, v_label, 'CONCEPT', v_slug, ARRAY[glossary_norm(v_label)], v_scheme,
         'APPROVED', 'TERM', 'OPERATOR', CURRENT_TIMESTAMP, 'system',
         CURRENT_TIMESTAMP);
    END IF;

    EXECUTE
      'INSERT INTO "data_product_glossary_terms"
         ("data_product_id", "glossary_term_id", "role", "position")
       SELECT "id", $1, ''domain'', 0 FROM "data_products" WHERE "domain" = $2
       ON CONFLICT ("data_product_id", "glossary_term_id")
         DO UPDATE SET "role" = ''domain'''
      USING v_term, v_word;
  END LOOP;

  ALTER TABLE "data_products" DROP COLUMN "domain";
END $$;
