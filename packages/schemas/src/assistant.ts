import { z } from "zod";
import type { VisualQueryResultType } from "@workspace/schemas/visual-query";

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

/**
 * Changes to the open page (SQL on the canvas, form fields) that the assistant
 * proposes and the person approves first.
 *
 * `input.actions` holds the UI actions that run when they say yes. Nothing on
 * the page changes before that, and an approved change can be undone and redone
 * from the chat.
 */
export const APPLY_PAGE_CHANGES_TOOL = "apply_page_changes";

/** Operations the browser runs on confirm; the server never executes them. */
export const CLIENT_RUN_TOOLS: readonly string[] = [
  RUN_NOTEBOOK_TOOL,
  SAVE_DATA_PRODUCT_TOOL,
  APPLY_PAGE_CHANGES_TOOL,
];

/**
 * Whether a message is nothing but a yes or a no to the pending proposal.
 * "Yes, but call it Revenue" is an instruction, and must not run anything.
 */
export function confirmationIntent(
  message: string,
): "confirm" | "cancel" | null {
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

/**
 * Declare columns of the result table on the Data Product canvas: what the
 * query must return. Rows link to the query's outputs by name; columns not
 * listed in `remove` are never taken away.
 */
/**
 * The result types of visual-query.ts, listed here because a package-internal
 * runtime import does not resolve in every consumer; the compiler fails when
 * the two lists drift apart.
 */
const RESULT_TYPES = [
  "any",
  "text",
  "integer",
  "decimal",
  "date",
  "timestamp",
  "boolean",
] as const satisfies readonly VisualQueryResultType[];
type AllResultTypesListed = Exclude<VisualQueryResultType, (typeof RESULT_TYPES)[number]>;
const allResultTypesListed: [AllResultTypesListed] extends [never] ? true : never = true;
void allResultTypesListed;

const assistantSetResultActionSchema = z.object({
  type: z.literal("set_result"),
  columns: z
    .array(
      z.object({
        name: z.string().min(1).max(255),
        description: z.string().max(2000).optional(),
        type: z.enum(RESULT_TYPES).optional(),
        examples: z.array(z.string().min(1).max(200)).max(5).optional(),
        /** A glossary term, by its name or key. */
        term: z.string().min(1).max(255).optional(),
      }),
    )
    .max(200),
  remove: z.array(z.string().min(1).max(255)).max(200).optional(),
  summary: z.string().optional(),
});

export type AssistantResultColumn = z.infer<
  typeof assistantSetResultActionSchema
>["columns"][number];

/** Open the Data Product designer with what was worked out in the chat. */
const assistantStartDataProductActionSchema = z.object({
  type: z.literal("start_data_product"),
  name: z.string().max(120).optional(),
  description: z.string().max(4000).optional(),
  domains: z.array(z.string().min(1).max(120)).max(10).optional(),
  glossaryTerms: z.array(z.string().min(1).max(200)).max(20).optional(),
  sql: z.string().max(100_000).optional(),
});

export const assistantAttachResultActionSchema = z.object({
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
  assistantSetResultActionSchema,
  assistantStartDataProductActionSchema,
  assistantAttachResultActionSchema,
]);

export type AssistantUiAction = z.infer<typeof assistantUiActionSchema>;

/** What a set of page changes would put on the page, read out of the actions. */
export type AssistantPageChanges = {
  /** The query `set_sql` would put on the canvas. */
  sql: string | null;
  /** The assistant's own words on what that query answers. */
  sqlSummary: string | null;
  /** The form fields `patch_fields` would fill in, in order. */
  patches: { path: string; value: unknown }[];
  /** The draft `start_data_product` would open the designer with. */
  draft: {
    name?: string;
    description?: string;
    domains?: string[];
    glossaryTerms?: string[];
    sql?: string;
  } | null;
  /** The result columns `set_result` would declare, and those it removes. */
  result: { columns: AssistantResultColumn[]; remove: string[] } | null;
};

/**
 * Walks the actions once so that whoever words them (the server, asking the
 * person; the chat, showing what is proposed) does not walk them again.
 * Actions that change nothing on the page are of no interest here.
 */
export function pageChangesOf(
  actions: readonly z.input<typeof assistantUiActionSchema>[],
): AssistantPageChanges {
  const changes: AssistantPageChanges = {
    sql: null,
    sqlSummary: null,
    patches: [],
    draft: null,
    result: null,
  };
  for (const action of actions) {
    if (action.type === "set_sql") {
      changes.sql = action.sql;
      changes.sqlSummary = action.summary?.trim() || null;
    } else if (action.type === "patch_fields") {
      changes.patches.push(...action.patches);
    } else if (action.type === "set_result") {
      changes.result ??= { columns: [], remove: [] };
      changes.result.columns.push(...action.columns);
      changes.result.remove.push(...(action.remove ?? []));
    } else if (action.type === "start_data_product") {
      changes.draft = {
        name: action.name,
        description: action.description,
        domains: action.domains,
        glossaryTerms: action.glossaryTerms,
        sql: action.sql,
      };
    }
  }
  return changes;
}

/** A form value as one line of text: a list joined, a term by its name. */
export function pageFieldText(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(pageFieldText).join(", ");
  }
  if (value && typeof value === "object") {
    const named = value as { term?: unknown; name?: unknown };
    if (typeof named.term === "string") return named.term;
    if (typeof named.name === "string") return named.name;
    return JSON.stringify(value);
  }
  return String(value ?? "");
}

/**
 * Every field a set of page changes fills in, in order: the draft's own
 * fields first (`draft: true`), then the form patches. The chat shows them
 * all; the server, asking the person, names only the patched ones, since it
 * already says a draft opens. One list, so the two never disagree.
 */
export function pageChangeFields(
  changes: AssistantPageChanges,
): { path: string; value: string; draft: boolean }[] {
  const { draft, patches } = changes;
  const fromDraft = (path: string, value: unknown) =>
    value === undefined ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
      ? []
      : [{ path, value: pageFieldText(value), draft: true }];
  return [
    ...fromDraft("name", draft?.name),
    ...fromDraft("description", draft?.description),
    ...fromDraft("domains", draft?.domains),
    ...fromDraft("glossaryTerms", draft?.glossaryTerms),
    ...patches.map((patch) => ({
      path: patch.path,
      value: pageFieldText(patch.value),
      draft: false,
    })),
  ];
}

export const assistantToolCallSummarySchema = z.object({
  name: z.string().min(1),
  status: z.enum(["success", "error"]),
  detail: z.string().min(1),
});

export type AssistantToolCallSummary = z.infer<
  typeof assistantToolCallSummarySchema
>;

// ── Kept conversations ──────────────────────────────────────────────────────

/**
 * The kind of page a conversation was held on. Create and edit of a Data
 * Product are one kind: saving a draft moves the person from one to the other
 * and it is the same piece of work.
 */
export const ASSISTANT_CHAT_SCOPES = [
  "source.create",
  "source.edit",
  "detector.create",
  "detector.edit",
  "fingerprints.tune",
  "inquiry.create",
  "inquiry.manage",
  "case.create",
  "case.manage",
  "data-product",
  "app.global",
] as const;

export const assistantChatScopeSchema = z.enum(ASSISTANT_CHAT_SCOPES);

export type AssistantChatScope = z.infer<typeof assistantChatScopeSchema>;

export function assistantChatScopeOf(
  key: AssistantContextKey,
): AssistantChatScope {
  return key === "data-product.create" || key === "data-product.edit"
    ? "data-product"
    : key;
}

/** What became of a change the assistant proposed to a page. */
export const assistantChangeStatusSchema = z.enum([
  "pending",
  "applied",
  "declined",
  "undone",
]);

export type AssistantChangeStatus = z.infer<typeof assistantChangeStatusSchema>;

/** What one undo snapshot may weigh once serialised (characters of JSON). */
export const ASSISTANT_UNDO_MAX_SIZE = 256_000;
/** Applied changes of a conversation that keep their undo snapshot, newest. */
export const ASSISTANT_UNDO_KEPT = 5;

/**
 * What a page looked like before a change was applied, and which page that
 * was (`data-product:<id>`). Undo puts it back only on that same page, so a
 * reload, or the same product on another device, can still undo it.
 */
export const assistantUndoSnapshotSchema = z
  .object({
    page: z.string().min(1).max(300),
    state: z.unknown(),
    /**
     * The same parts right after the change: when the page no longer shows
     * them, someone changed it since, and undo asks before overwriting.
     */
    after: z.unknown().optional(),
  })
  .refine(
    (snapshot) =>
      JSON.stringify([snapshot.state ?? null, snapshot.after ?? null]).length <=
      ASSISTANT_UNDO_MAX_SIZE,
    { message: "The page was too large to keep for undo." },
  );

export type AssistantUndoSnapshot = z.infer<typeof assistantUndoSnapshotSchema>;

/**
 * A message of a kept conversation. An applied change keeps the snapshot to
 * undo it when its page said which page it is; otherwise undo ends with the
 * page session.
 */
export const assistantStoredMessageSchema = z.object({
  id: z.string().min(1).max(120),
  role: z.enum(["user", "assistant"]),
  content: z.string().max(100_000),
  isIntro: z.boolean().optional(),
  attachments: z.array(assistantAttachResultActionSchema).optional(),
  toolCalls: z.array(assistantToolCallSummarySchema).optional(),
  change: z
    .object({
      actions: z.array(assistantUiActionSchema),
      status: assistantChangeStatusSchema,
      before: assistantUndoSnapshotSchema.nullable().optional(),
    })
    .optional(),
});

export type AssistantStoredMessage = z.infer<
  typeof assistantStoredMessageSchema
>;

/**
 * Keeps the undo snapshots of the newest applied changes only (`keep` of
 * them; none with 0). Undone and declined changes need none: redo applies
 * the actions again.
 */
export function keepUndoSnapshots<
  T extends {
    change?: { status: AssistantChangeStatus; before?: unknown } | undefined;
  },
>(messages: readonly T[], keep: number = ASSISTANT_UNDO_KEPT): T[] {
  let left = keep;
  const out = [...messages];
  for (let index = out.length - 1; index >= 0; index -= 1) {
    const message = out[index]!;
    const change = message.change;
    if (!change || change.before == null) continue;
    if (change.status === "applied" && left > 0) {
      left -= 1;
      continue;
    }
    out[index] = { ...message, change: { ...change, before: null } };
  }
  return out;
}

/** A conversation is cut to its latest messages when it is kept. */
export const ASSISTANT_CHAT_MAX_MESSAGES = 80;
/** Conversations kept per person and kind of page; the least recent go first. */
export const ASSISTANT_CHAT_MAX_PER_SCOPE = 12;

/** What one kept conversation may weigh once serialised (characters of JSON). */
export const ASSISTANT_CHAT_MAX_SIZE = 1_500_000;

/** A conversation nobody has written in yet (only the greeting) is not kept. */
export function isUntouchedAssistantChat(
  messages: readonly { isIntro?: boolean | undefined }[],
): boolean {
  return messages.every((message) => message.isIntro === true);
}

export const assistantStoredChatSchema = z.object({
  scope: assistantChatScopeSchema,
  title: z.string().min(1).max(200),
  // Parsed leniently on purpose: the cut to the latest messages happens when
  // the chat is saved, so a long one is shortened rather than refused.
  messages: z
    .array(assistantStoredMessageSchema)
    .max(500)
    .refine((messages) => !isUntouchedAssistantChat(messages), {
      message: "An empty conversation is not kept.",
    }),
  pendingConfirmation: assistantPendingConfirmationSchema.nullable(),
});

export type AssistantStoredChat = z.infer<typeof assistantStoredChatSchema>;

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
    summary: "Review, test, retrain, and refine an existing custom detector.",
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
