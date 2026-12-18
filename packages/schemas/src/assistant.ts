import { z } from "zod";

export const assistantContextKeySchema = z.enum([
  "source.create",
  "source.edit",
  "detector.create",
  "detector.edit",
  "fingerprints.tune",
  "inquiry.create",
  "inquiry.manage",
  "case.create",
  "case.manage",
  "data-product.create",
  "data-product.edit",
  "app.global",
]);

export type AssistantContextKey = z.infer<typeof assistantContextKeySchema>;

export const assistantValidationStateSchema = z.object({
  isValid: z.boolean(),
  missingFields: z.array(z.string()),
  errors: z.array(z.string()),
});

export type AssistantValidationState = z.infer<
  typeof assistantValidationStateSchema
>;

export const assistantFieldPatchSchema = z.object({
  path: z.string().min(1),
  value: z.unknown(),
});

export type AssistantFieldPatch = z.infer<typeof assistantFieldPatchSchema>;

export const assistantChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
});

export type AssistantChatMessage = z.infer<typeof assistantChatMessageSchema>;

export const assistantPageContextSchema = z.object({
  key: assistantContextKeySchema,
  route: z.string().min(1),
  title: z.string().min(1),
  entityId: z.string().nullable().optional(),
  values: z.record(z.string(), z.unknown()),
  schema: z.record(z.string(), z.unknown()).nullable().optional(),
  validation: assistantValidationStateSchema,
  metadata: z.record(z.string(), z.unknown()).default({}),
});

export type AssistantPageContext = z.infer<typeof assistantPageContextSchema>;

/**
 * A tool call the assistant proposed and the user must confirm before it runs.
 * `tool` is the MCP tool name and `input` the exact arguments that will be
 * passed to it on confirmation — the client echoes this object back verbatim.
 */
/**
 * The one client-side operation the assistant may propose.
 *
 * Everything else it proposes is an MCP tool the server executes on confirm.
 * Running a notebook cannot work that way: the notebook being edited lives in
 * the browser, unsaved, and running it means saving the page's form first. So
 * the browser executes this one and feeds the result back as the next message
 * — which is what lets the assistant write code, watch it fail, and fix it.
 */
export const RUN_NOTEBOOK_TOOL = "run_notebook";

/**
 * Saves the Data Product form that is open, as a draft or published.
 *
 * Client-run for the same reason as a notebook: the form and its canvas live
 * in the browser, and what the person sees there is what has to be saved.
 */
export const SAVE_DATA_PRODUCT_TOOL = "save_data_product";

/** Operations the browser runs on confirm; the server never executes them. */
export const CLIENT_RUN_TOOLS: readonly string[] = [
  RUN_NOTEBOOK_TOOL,
  SAVE_DATA_PRODUCT_TOOL,
];

/**
 * Whether a message is nothing but a yes or a no to the pending proposal.
 * "Yes, but call it Revenue" is an instruction, and must not run anything.
 */
export function confirmationIntent(message: string): "confirm" | "cancel" | null {
  const text = message
    .trim()
    .toLowerCase()
    .replace(/[.!\s]+$/, "")
    .replace(/,?\s+(please|bitte)$/, "");
  if (
    /^(confirm(ed)?|yes|y|yep|ok|okay|do it|yes,? do it|go ahead|yes,? go ahead|continue|run it|ship it|ja|ja,? mach das|bestätigen|bestätigt|los)$/.test(
      text,
    )
  ) {
    return "confirm";
  }
  if (
    /^(cancel|stop|never ?mind|no|nope|not now|nein|abbrechen|abbruch|jetzt nicht)$/.test(
      text,
    )
  ) {
    return "cancel";
  }
  return null;
}

export const assistantPendingConfirmationSchema = z.object({
  tool: z.string().min(1),
  input: z.record(z.string(), z.unknown()),
  title: z.string().min(1),
  detail: z.string().min(1),
  /**
   * Who runs it on confirm. "client" is only ever one of CLIENT_RUN_TOOLS;
   * the browser intercepts Confirm, executes it, and replies with the outcome.
   */
  runtime: z.enum(["mcp", "client"]).default("mcp"),
});

export type AssistantPendingConfirmation = z.infer<
  typeof assistantPendingConfirmationSchema
>;

const assistantToastActionSchema = z.object({
  type: z.literal("show_toast"),
  tone: z.enum(["info", "success", "error"]).default("info"),
  title: z.string().min(1),
  description: z.string().optional(),
});

const assistantPatchFieldsActionSchema = z.object({
  type: z.literal("patch_fields"),
  patches: z.array(assistantFieldPatchSchema).min(1),
});

const assistantNavigateActionSchema = z.object({
  type: z.literal("navigate"),
  /** App-internal route, e.g. "/detectors/new". Absolute URLs are rejected. */
  route: z
    .string()
    .min(1)
    .regex(/^\/(?!\/)/, "route must be an app-internal path"),
});

const assistantSyncSourceActionSchema = z.object({
  type: z.literal("sync_source"),
  sourceId: z.string().uuid(),
  values: z.record(z.string(), z.unknown()),
  schedule: z
    .object({
      enabled: z.boolean(),
      cron: z.string().optional(),
      timezone: z.string().optional(),
    })
    .optional(),
});

const assistantSyncDetectorActionSchema = z.object({
  type: z.literal("sync_detector"),
  detectorId: z.string().uuid(),
  values: z.record(z.string(), z.unknown()),
});

/**
 * One edit to the notebook of a CUSTOM source.
 *
 * Cell-granular rather than "here is the whole notebook": the author is usually
 * looking at the notebook while the assistant works, and replacing every cell to
 * change one of them throws away their cursor, their scroll position and any
 * cell the model did not think to repeat.
 */
const assistantNotebookOperationSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("set_cell"),
    /** Existing cell id. The source replaces the cell entirely. */
    cellId: z.string().min(1),
    source: z.string(),
  }),
  z.object({
    op: z.literal("insert_cell"),
    cellType: z.enum(["code", "markdown"]).default("code"),
    source: z.string().default(""),
    /** Insert after this cell; omitted/null appends to the end. */
    afterCellId: z.string().nullable().optional(),
  }),
  z.object({
    op: z.literal("delete_cell"),
    cellId: z.string().min(1),
  }),
]);

export type AssistantNotebookOperation = z.infer<
  typeof assistantNotebookOperationSchema
>;

const assistantNotebookEditActionSchema = z.object({
  type: z.literal("notebook_edit"),
  operations: z.array(assistantNotebookOperationSchema).min(1),
  /** One line for the transcript, e.g. "rewrote extract() to page the API". */
  summary: z.string().optional(),
});

/**
 * Replace the detector selection on the source form.
 *
 * Detectors are not part of the source JSON schema, so `patch_fields` cannot
 * reach them; without this the assistant can describe a detector change but
 * never make one.
 */
const assistantSetDetectorsActionSchema = z.object({
  type: z.literal("set_detectors"),
  detectors: z.array(
    z.object({
      type: z.string().min(1),
      enabled: z.boolean().default(true),
      config: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
});

/**
 * Put SQL into the Data Product designer. The canvas follows it: tables,
 * joins, columns and filters are drawn from what the SQL says.
 */
const assistantSetSqlActionSchema = z.object({
  type: z.literal("set_sql"),
  sql: z.string().min(1).max(100_000),
  /** One line for the transcript: what the query now answers. */
  summary: z.string().optional(),
});

/** Open the Data Product designer with what was worked out in the chat. */
const assistantStartDataProductActionSchema = z.object({
  type: z.literal("start_data_product"),
  name: z.string().max(120).optional(),
  description: z.string().max(4000).optional(),
  domains: z.array(z.string().min(1).max(120)).max(10).optional(),
  glossaryTerms: z.array(z.string().min(1).max(200)).max(20).optional(),
  sql: z.string().max(100_000).optional(),
});

const assistantAttachResultActionSchema = z.object({
  type: z.literal("attach_result"),
  kind: z.enum(["source_test", "detector_train", "operation"]),
  title: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});

export const assistantUiActionSchema = z.discriminatedUnion("type", [
  assistantToastActionSchema,
  assistantPatchFieldsActionSchema,
  assistantNavigateActionSchema,
  assistantSyncSourceActionSchema,
  assistantSyncDetectorActionSchema,
  assistantNotebookEditActionSchema,
  assistantSetDetectorsActionSchema,
  assistantSetSqlActionSchema,
  assistantStartDataProductActionSchema,
  assistantAttachResultActionSchema,
]);

export type AssistantUiAction = z.infer<typeof assistantUiActionSchema>;

export const assistantToolCallSummarySchema = z.object({
  name: z.string().min(1),
  status: z.enum(["success", "error"]),
  detail: z.string().min(1),
});

export type AssistantToolCallSummary = z.infer<
  typeof assistantToolCallSummarySchema
>;

export const assistantChatRequestSchema = z.object({
  messages: z.array(assistantChatMessageSchema).min(1),
  context: assistantPageContextSchema,
  pendingConfirmation: assistantPendingConfirmationSchema.nullable().optional(),
  /**
   * Set by the client when the user pressed the explicit Confirm/Cancel
   * buttons, so intent never depends on free-text parsing. Free-text
   * "confirm"/"cancel" still works as a fallback.
   */
  confirmationDecision: z.enum(["confirm", "cancel"]).nullable().optional(),
});

export type AssistantChatRequest = z.infer<typeof assistantChatRequestSchema>;

export const assistantChatResponseSchema = z.object({
  reply: z.string().min(1),
  actions: z.array(assistantUiActionSchema),
  pendingConfirmation: assistantPendingConfirmationSchema.nullable(),
  toolCalls: z.array(assistantToolCallSummarySchema),
});

export type AssistantChatResponse = z.infer<typeof assistantChatResponseSchema>;

export const assistantContextRegistrySchema = z.record(
  assistantContextKeySchema,
  z.object({
    title: z.string().min(1),
    summary: z.string().min(1),
  }),
);

export const assistantContexts = assistantContextRegistrySchema.parse({
  "source.create": {
    title: "Custom Source Builder",
    summary:
      "I build custom connectors with you: I can write and rewrite notebook cells, add documentation, set variables, secrets and packages, pick detectors, and validate the whole thing before you save. Reference things with @ — @cell:2, @file:name, @detector:name.",
  },
  "source.edit": {
    title: "Custom Source Builder",
    summary:
      "I edit this connector's notebook with you: rewrite cells, add documentation, adjust packages, variables and detectors, then test the connection. Reference things with @ — @cell:2, @file:name, @detector:name.",
  },
  "detector.create": {
    title: "Detector Studio Assistant",
    summary:
      "Brainstorm detector structure, patch detector fields, and confirm detector creation, testing, or training.",
  },
  "detector.edit": {
    title: "Detector Tuning Assistant",
    summary:
      "Review, test, retrain, and refine an existing custom detector.",
  },
  "fingerprints.tune": {
    title: "Fingerprints Tuning Assistant",
    summary:
      "Explore correlation results and retune label weights, thresholds, and exclusions.",
  },
  "inquiry.create": {
    title: "Inquiry Builder Assistant",
    summary:
      "Build and preview inquiry matchers over sources, detectors, and findings before saving.",
  },
  "inquiry.manage": {
    title: "Inquiry Assistant",
    summary:
      "Review matches, search related assets and findings, and refine or rematch this inquiry.",
  },
  "case.create": {
    title: "Case Builder Assistant",
    summary:
      "Create a case and seed it with evidence from inquiries or findings.",
  },
  "case.manage": {
    title: "Case Assistant",
    summary:
      "Manage this case: hypotheses, threads, evidence, and summaries of the investigation so far.",
  },
  "data-product.create": {
    title: "Data Product Assistant",
    summary:
      "Say what the data should answer. I look for tables you may use, write the SQL, draw it on the canvas and fill in the rest with you. Nothing is saved until you confirm.",
  },
  "data-product.edit": {
    title: "Data Product Assistant",
    summary:
      "Tell me what to change: the query, the description, who it is for. I change it on the page and you decide what gets published.",
  },
  "app.global": {
    title: "Classifyre Assistant",
    summary:
      "Ask about anything in the workspace: data and Data Products, sources, detectors, findings, inquiries and cases. I can start a Data Product with you, or take you to the right page.",
  },
});

export type AssistantContextRegistry = typeof assistantContexts;
