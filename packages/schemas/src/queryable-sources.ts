import allInputSources from "./schemas/all_input_sources.json";

/**
 * Which source types answer SQL: `x-query.sources` in all_input_sources.json,
 * the one declaration the CLI, the API, the web app and both sites read.
 */
const declared = (
  allInputSources as unknown as {
    "x-query"?: { sources?: Record<string, unknown> };
  }
)["x-query"]?.sources;

const QUERYABLE_SOURCE_TYPES: ReadonlySet<string> = new Set([
  // Data Products (RFC-DP-001): views over other sources' tables.
  "DATA_PRODUCT",
  // The results of workflows (docs/prd/WF-workflows.md).
  "WORKFLOW",
  ...Object.keys(declared ?? {}).map((type) => type.toUpperCase()),
]);

/** Whether tables of a source type can be queried with SQL. */
export function isQueryableSourceType(
  sourceType: string | null | undefined,
): boolean {
  return Boolean(
    sourceType && QUERYABLE_SOURCE_TYPES.has(sourceType.toUpperCase()),
  );
}
