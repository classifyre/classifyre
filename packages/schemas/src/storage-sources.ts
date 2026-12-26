/**
 * Sources Classifyre can write to: workflows keep the tables they build in
 * them, and S3 takes uploaded files as well (docs/prd/WF-workflows.md §5a).
 * The API and the web app both go by this list.
 */
export const STORAGE_SOURCE_TYPES = [
  "S3_COMPATIBLE_STORAGE",
  "POSTGRESQL",
  "DATABRICKS",
] as const;

export type StorageSourceType = (typeof STORAGE_SOURCE_TYPES)[number];

export function isStorageSourceType(
  sourceType: string | null | undefined,
): sourceType is StorageSourceType {
  return STORAGE_SOURCE_TYPES.some((type) => type === sourceType);
}

/** The schema of a database or catalog that tables of workflows are kept in. */
export const RESULT_SCHEMA = "classifyre_results";
