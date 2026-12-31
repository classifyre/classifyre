/**
 * Shared environment configuration for the P0 E2E suite.
 *
 * `scripts/smoke/seed.sh` writes `apps/e2e/.env` and `playwright.config.ts`
 * loads it before any spec runs. Every flow reads configuration from here so
 * environment variable names and defaults live in one place.
 */

export function requireEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`${name} is not set; run scripts/smoke/seed.sh first`);
  }
  return value;
}

export interface Credentials {
  user: string;
  password: string;
}

export const BASE_URL = requireEnv("BASE_URL", "http://localhost:3000").replace(
  /\/$/,
  "",
);

export const ADMIN: Credentials = {
  user: requireEnv("SMOKE_ADMIN_USER"),
  password: requireEnv("SMOKE_ADMIN_PASSWORD"),
};

export const VIEWER: Credentials = {
  user: requireEnv("SMOKE_VIEWER_USER"),
  password: requireEnv("SMOKE_VIEWER_PASSWORD"),
};

export const VIEWERS_GROUP = requireEnv("SMOKE_VIEWERS_GROUP", "/smoke-viewers");
export const FOLDER = requireEnv("SMOKE_FOLDER", "/mnt/corpora/smoke");

/** Unique suffix for the current run (fixed across restart/upgrade passes). */
export const RUN = process.env.SMOKE_RUN || Date.now().toString(36);
export const WORKSPACE_NAME = `Smoke ${RUN}`;
export const SLUG = `smoke-${RUN}`;
export const SOURCE_NAME = `Smoke folder ${RUN}`;
export const SALES_SOURCE_NAME = `Sales ${RUN}`;
export const SEMANTIC_QUERY = "staging bucket static credentials migration";

export const TARGET = process.env.SMOKE_TARGET || "";
export const AFTER_RESTART = process.env.SMOKE_AFTER_RESTART === "1";
export const BEFORE_UPGRADE = process.env.SMOKE_BEFORE_UPGRADE === "1";
export const KEEP_WORKSPACE = process.env.SMOKE_KEEP_WORKSPACE === "1";
export const EXPECT_PGVECTOR = process.env.SMOKE_EXPECT_PGVECTOR?.trim() || "";

/** Optional external fixtures discovered by `scripts/smoke/seed.sh`. */
export const PSQL = process.env.SMOKE_PSQL;
export const LINEAGE_PG_HOST = process.env.SMOKE_LINEAGE_PG_HOST;
export const S3_ENDPOINT = process.env.SMOKE_S3_ENDPOINT;
export const SPARK_ADDRESS = process.env.SMOKE_SPARK_ADDRESS;
export const MAILPIT_URL = process.env.SMOKE_MAILPIT_URL;

/**
 * Tiny, pure-Python, zero-dependency package pinned for the P0 workflow library
 * install test (`uv pip install`). Keep it small and pure-Python so it installs
 * cleanly on both amd64 and arm64 without native compilation.
 */
export const WORKFLOW_TEST_PACKAGE = {
  name: "humanize",
  version: "4.11.0",
} as const;
