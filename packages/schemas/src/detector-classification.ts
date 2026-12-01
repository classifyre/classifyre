// ─────────────────────────────────────────────────────────────────────────────
// Detector column-classification predicates shared between API and web.
//
// Self-contained single file with no extension-less relative imports: the API
// loads this file directly under Node type-stripping at runtime.
// ─────────────────────────────────────────────────────────────────────────────

export type PipelineSchemaLike =
  | { type?: unknown; entities?: unknown }
  | null
  | undefined;

/** Detectors that only look at pictures, which have no columns. */
export const IMAGE_DETECTOR_TYPES = [
  "IMAGE_CLASSIFICATION",
  "OBJECT_DETECTION",
] as const;

const IMAGE_DETECTOR_TYPE_SET: ReadonlySet<string> = new Set(
  IMAGE_DETECTOR_TYPES,
);

/** Normalized uppercase discriminator from a pipeline schema, if present. */
export function normalizedPipelineType(
  pipelineSchema?: Record<string, unknown> | PipelineSchemaLike,
): string | undefined {
  const raw = (pipelineSchema as PipelineSchemaLike)?.type;
  return typeof raw === "string" ? raw.toUpperCase() : undefined;
}

/**
 * Detectors that can say what a column holds: all except those that only look
 * at pictures (`IMAGE_DETECTOR_TYPES`).
 */
export function canClassifyColumns(
  pipelineSchema?: Record<string, unknown> | PipelineSchemaLike,
): boolean {
  const type = normalizedPipelineType(pipelineSchema);
  return !type || !IMAGE_DETECTOR_TYPE_SET.has(type);
}

/**
 * Whether a custom detector's findings that name no column are about the
 * whole table: an AI, decision or text classifier's answer, a tag, or what a
 * code detector says without naming a column. A regex or a GLiNER entity is
 * a place in the text, so one outside every cell (a column's own name) is
 * about no column. GLiNER with categories only is a classifier.
 */
export function judgesWholeTable(
  pipelineSchema?: Record<string, unknown> | PipelineSchemaLike,
): boolean {
  const type = normalizedPipelineType(pipelineSchema) ?? "GLINER2";
  if (type === "REGEX") return false;
  if (type !== "GLINER2") return true;
  return Object.keys(pipelineSchema?.entities ?? {}).length === 0;
}
