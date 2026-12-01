/**
 * What a query may cost in a cloud warehouse. The CLI reads these, and one
 * name is used everywhere: the chart sets it on the API and the query worker,
 * the API hands it to query Jobs, and a query the API runs itself inherits it
 * (`CLASSIFYRE_QUERY_` is allowed in `notebook-env.ts`). With another name on
 * the API, a local run lost the limit.
 */
export const QUERY_COST_LIMITS = [
  'CLASSIFYRE_QUERY_SNOWFLAKE_MAX_ESTIMATED_BYTES',
  'CLASSIFYRE_QUERY_BIGQUERY_MAX_BYTES_BILLED',
] as const;
