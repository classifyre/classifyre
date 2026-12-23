-- Duplicates are automatic: remove duplicate review, add the match settings.
--
-- The review queue is gone from the API and the web app, so everything it owned
-- goes with it: the decisions and their undo batches, and the pattern rollups
-- the queue was drawn from. The decisions are not kept anywhere. What the
-- engine found (edges, clusters, the pair index) stays as it is.
--
-- Replayed once per tenant schema by database-migrations.ts, so every statement
-- is idempotent and unqualified (it must land in whichever ns_<hex32> schema the
-- search_path points at).

-- ── The review queue ─────────────────────────────────────────────────────────
DROP TABLE IF EXISTS "correlation_pair_verdicts";
DROP TABLE IF EXISTS "correlation_review_batches";
DROP TABLE IF EXISTS "correlation_cluster_patterns";
DROP TABLE IF EXISTS "correlation_source_pairs";

-- ── The pair index ───────────────────────────────────────────────────────────
-- Dropping the columns drops their indexes with them.
ALTER TABLE "correlation_pair_signatures" DROP COLUMN IF EXISTS "pattern_key";
ALTER TABLE "correlation_pair_signatures" DROP COLUMN IF EXISTS "cluster_id";

CREATE INDEX IF NOT EXISTS "correlation_pair_signatures_weighted_idx"
  ON "correlation_pair_signatures" ("weighted" DESC);

DROP TABLE IF EXISTS "correlation_patterns";
DROP TYPE IF EXISTS "CorrelationVerdict";

-- The kinds of match outlive the patterns they were named after. Looked up in
-- this schema only: another schema on the search path may be a step ahead.
DO $$
BEGIN
  IF EXISTS (
       SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = current_schema() AND t.typname = 'CorrelationPatternFamily'
     )
     AND NOT EXISTS (
       SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = current_schema() AND t.typname = 'CorrelationMatchFamily'
     )
  THEN
    ALTER TYPE "CorrelationPatternFamily" RENAME TO "CorrelationMatchFamily";
  END IF;
END
$$;

-- ── What counts as a match ───────────────────────────────────────────────────
-- Every default is how matching worked before, so nothing changes until someone
-- changes it. 2000 is also the highest value the API accepts.
ALTER TABLE "correlation_config"
  ADD COLUMN IF NOT EXISTS "match_identical" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "match_values" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "match_spelling" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "match_repeated_text" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "common_value_max" INTEGER NOT NULL DEFAULT 2000,
  ADD COLUMN IF NOT EXISTS "last_checked_at" TIMESTAMP(3);
