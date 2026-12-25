/**
 * Sources that run the code of workflows instead of holding data
 * (docs/prd/WF-workflows.md §5b). They keep a connection and its sign-in like
 * any source, but are never scanned, have no tables and no schedule. The API
 * and the web app both go by this list.
 */
export const ENGINE_SOURCE_TYPES = ["SPARK_CONNECT"] as const;

export function isEngineSourceType(
  sourceType: string | null | undefined,
): boolean {
  return ENGINE_SOURCE_TYPES.some((type) => type === sourceType?.toUpperCase());
}
