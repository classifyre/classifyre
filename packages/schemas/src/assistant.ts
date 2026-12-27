import { z } from "zod";
import type { VisualQueryResultType } from "@workspace/schemas/visual-query";

/**
 * The chat embedded in a page of the app. It is never app-wide: each surface is
 * one kind of page that embeds it, and each conversation is about one thing on
 * that page (a subject, such as one Data Product).
 *
 * Adding a surface means: its name here, its prompt and read tools in the API
 * (`apps/api/src/assistant/surfaces.ts`), and an `EmbeddedSurface` on the page.
 */
export const ASSISTANT_SURFACES = [
  "data-product",
  "data-product-metrics",
  "workflow",
  "workflow-table",
] as const;

export const assistantSurfaceSchema = z.enum(ASSISTANT_SURFACES);

export type AssistantSurface = z.infer<typeof assistantSurfaceSchema>;

export const assistantChatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
});

export type AssistantChatMessage = z.infer<typeof assistantChatMessageSchema>;

/** What the page shows right now, read when a message is sent. */
export const assistantPageContextSchema = z.object({
  surface: assistantSurfaceSchema,
  /** The thing the page is about; null while it is a draft not saved yet. */
  entityId: z.string().nullable(),
  title: z.string().min(1),
  values: z.record(z.string(), z.unknown()),
  validation: z
    .object({
      missingFields: z.array(z.string()),
      errors: z.array(z.string()),
    })
    .default({ missingFields: [], errors: [] }),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

export type AssistantPageContext = z.infer<typeof assistantPageContextSchema>;
/** The context as a page supplies it, before defaults are filled in. */
export type AssistantPageContextInput = z.input<
  typeof assistantPageContextSchema
>;

/** The text without the dots, exclamation marks and spaces it ends with. */
function withoutEnding(text: string): string {
  let end = text.length;
  while (end > 0 && /[.!\s]/.test(text[end - 1]!)) end -= 1;
  return text.slice(0, end);
}

/** "Yes, please" says no more than "yes". */
function withoutPlease(text: string): string {
  const word = ["please", "bitte"].find((polite) => text.endsWith(polite));
  if (!word) return text;
  const before = text.slice(0, -word.length);
  const rest = before.trimEnd();
  // "Yesplease" is no such word.
  if (rest === before) return text;
  return rest.endsWith(",") ? rest.slice(0, -1) : rest;
}

/**
 * Whether a message is nothing but a yes or a no to the pending proposal.
 * "Yes, but call it Revenue" is an instruction, and must not apply anything.
 */
export function confirmationIntent(
  message: string,
): "confirm" | "cancel" | null {
  const text = withoutPlease(withoutEnding(message.trim().toLowerCase()));
  if (
    /^(confirm(ed)?|yes|y|yep|ok|okay|do it|yes,? do it|go ahead|yes,? go ahead|continue|apply|apply it|ship it|ja|ja,? mach das|bestätigen|bestätigt|los)$/.test(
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

// ── Changes the chat proposes to the page ───────────────────────────────────

export const assistantFieldPatchSchema = z.object({
  path: z.string().min(1),
  value: z.unknown(),
});

export type AssistantFieldPatch = z.infer<typeof assistantFieldPatchSchema>;

const assistantPatchFieldsActionSchema = z.object({
  type: z.literal("patch_fields"),
  patches: z.array(assistantFieldPatchSchema).min(1),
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
type AllResultTypesListed = Exclude<
  VisualQueryResultType,
  (typeof RESULT_TYPES)[number]
>;
const allResultTypesListed: [AllResultTypesListed] extends [never]
  ? true
  : never = true;
void allResultTypesListed;

/**
 * Declare columns of the result table on the Data Product canvas: what the
 * query must return. Rows link to the query's outputs by name; columns not
 * listed in `remove` are never taken away.
 */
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

/**
 * Save the Data Product that is open, as a draft or published. The page saves
 * what it shows; it cannot be undone from the chat.
 */
const assistantSaveDataProductActionSchema = z.object({
  type: z.literal("save_data_product"),
  intent: z.enum(["draft", "publish"]),
});

/** What came of running the code the chat proposes, before it was shown. */
export const assistantWorkflowCheckSchema = z.object({
  /** "skipped": it was not run, and `note` says why. */
  status: z.enum(["passed", "failed", "skipped"]),
  note: z.string().max(4000).optional(),
  /** What the test would have written: names, types and counts, no rows. */
  outputs: z
    .array(
      z.object({
        name: z.string(),
        rowCount: z.number().int(),
        columns: z.array(z.object({ name: z.string(), type: z.string() })),
      }),
    )
    .max(10)
    .optional(),
});

export type AssistantWorkflowCheck = z.infer<
  typeof assistantWorkflowCheckSchema
>;

/**
 * Change the workflow that is open: its notebook, the tables it reads and
 * writes, and its packages. Every part that is given replaces that part as a
 * whole; parts left out stay.
 */
const assistantSetWorkflowActionSchema = z.object({
  type: z.literal("set_workflow"),
  cells: z
    .array(
      z.object({
        /** An id from the page changes that cell; without one it is a new cell. */
        id: z
          .string()
          .regex(/^[A-Za-z0-9_-]{1,64}$/)
          .optional(),
        type: z.enum(["code", "markdown"]).optional(),
        /** Left out: the cell stays as it is on the page. */
        source: z.string().max(400_000).optional(),
      }),
    )
    .min(1)
    .max(200)
    .optional(),
  inputs: z
    .array(
      z.object({
        name: z.string().min(1).max(63),
        /** The table's name in SQL: source.schema.table. */
        table: z.string().min(1).max(500),
        /** Filled in by the API, never by the model. */
        assetId: z.string().optional(),
      }),
    )
    .max(20)
    .optional(),
  outputs: z
    .array(
      z.object({
        name: z.string().min(1).max(63),
        description: z.string().max(1000).optional(),
        /** What the table must have; a run that returns something else fails. */
        columns: z
          .array(
            z.object({
              name: z.string().min(1).max(255),
              type: z.enum(RESULT_TYPES).optional(),
              description: z.string().max(2000).optional(),
            }),
          )
          .max(200)
          .optional(),
      }),
    )
    .max(10)
    .optional(),
  packages: z.array(z.string().min(1).max(200)).max(50).optional(),
  /** One line for the transcript: what the code now does. */
  summary: z.string().optional(),
  /** Filled in by the API, never by the model. */
  check: assistantWorkflowCheckSchema.optional(),
});

export type AssistantWorkflowAction = z.infer<
  typeof assistantSetWorkflowActionSchema
>;

const columnName = z.string().min(1).max(255);

/**
 * Metrics, keys and links somebody proposes for a Data Product, in the words
 * a person or an agent uses: tables by their name, never by an id. The API
 * puts them into the draft (`apps/api/src/data-products/metrics-proposal.ts`);
 * the chat and the MCP tool `propose_metrics` send the same.
 */
export const productMetricsProposalShape = {
  tables: z
    .array(
      z.object({
        table: columnName.describe("The table's name in the product."),
        key: z
          .array(columnName)
          .max(8)
          .nullish()
          .describe("The columns that identify one row."),
        timeColumn: columnName
          .nullish()
          .describe('The date column "by month" uses first.'),
      }),
    )
    .max(50)
    .nullish()
    .describe(
      "Keys. Every table a metric or a link uses needs one: give it where it is missing.",
    ),
  links: z
    .array(
      z.object({
        from: columnName.describe("The table with many rows, e.g. orders."),
        fromColumns: z.array(columnName).min(1).max(8),
        to: columnName.describe("The table with one row, e.g. customers."),
        toColumns: z
          .array(columnName)
          .min(1)
          .max(8)
          .describe("The key of that table."),
      }),
    )
    .max(60)
    .nullish()
    .describe("Links that are not there yet, from many rows to one."),
  metrics: z
    .array(
      z.object({
        name: z
          .string()
          .regex(/^[a-z][a-z0-9_]{0,62}$/)
          .describe(
            "Small letters, digits and _. The name of a metric in the draft changes that metric.",
          ),
        label: z.string().min(1).max(120).describe("What people call it."),
        description: z
          .string()
          .min(1)
          .max(2000)
          .describe("What it means, what counts and what does not."),
        table: columnName
          .nullish()
          .describe(
            "The table it is worked out on. Leave out only for a formula over several tables.",
          ),
        aggregation: z
          .enum(["sum", "avg", "min", "max", "count_rows", "count_distinct"])
          .nullish()
          .describe("For a simple calculation; needs no SQL."),
        column: columnName
          .nullish()
          .describe("The column of the aggregation; none for count_rows."),
        where: z
          .array(
            z.object({
              column: columnName,
              op: z.enum([
                "in",
                "not_in",
                "gt",
                "gte",
                "lt",
                "lte",
                "is_null",
                "is_not_null",
              ]),
              values: z
                .array(z.union([z.string(), z.number(), z.boolean()]))
                .max(100)
                .nullish(),
            }),
          )
          .max(10)
          .nullish()
          .describe("Conditions of a simple calculation, all of them hold."),
        formula: z
          .string()
          .min(1)
          .max(4000)
          .nullish()
          .describe(
            "Instead of aggregation: SQL with an aggregate, e.g. SUM(net_amount) / COUNT(DISTINCT order_id). Over several tables write table.column, and other metrics as AGG(table.metric).",
          ),
        unit: z
          .string()
          .max(40)
          .nullish()
          .describe("EUR, kg, …; a currency as its three letters."),
        format: z
          .enum(["number", "currency", "percent", "duration"])
          .nullish()
          .describe(
            "percent for a share between 0 and 1, duration for seconds.",
          ),
        decimals: z.number().int().min(0).max(6).nullish(),
        betterWhen: z.enum(["higher", "lower", "neither"]).nullish(),
      }),
    )
    .max(50)
    .nullish(),
};

export const productMetricsProposalSchema = z.object(
  productMetricsProposalShape,
);

export type ProductMetricsProposal = z.infer<
  typeof productMetricsProposalSchema
>;

/** What came of working the proposed metrics out, before they were shown. */
export const assistantMetricsCheckSchema = z.object({
  /** "open": it fits, but someone who sees more has to check it. */
  status: z.enum(["passed", "open"]),
  note: z.string().max(4000).optional(),
  /** One number per metric, worked out with the rights of the person. */
  values: z
    .array(
      z.object({
        name: z.string(),
        value: z.union([z.string(), z.number()]).nullable(),
      }),
    )
    .max(50),
});

/** Put metrics, keys and links into the draft of the open Data Product. */
const assistantSetProductMetricsActionSchema = z.object({
  type: z.literal("set_product_metrics"),
  ...productMetricsProposalShape,
  /** One line for the transcript: what people can now ask. */
  summary: z.string().optional(),
  /** Filled in by the API, never by the model. */
  check: assistantMetricsCheckSchema.optional(),
});

export type AssistantProductMetricsAction = z.infer<
  typeof assistantSetProductMetricsActionSchema
>;

export const assistantUiActionSchema = z.discriminatedUnion("type", [
  assistantPatchFieldsActionSchema,
  assistantSetSqlActionSchema,
  assistantSetResultActionSchema,
  assistantSaveDataProductActionSchema,
  assistantSetWorkflowActionSchema,
  assistantSetProductMetricsActionSchema,
]);

export type AssistantUiAction = z.infer<typeof assistantUiActionSchema>;

/** What a set of proposed actions would do to the page, read out once. */
export type AssistantPageChanges = {
  /** The query `set_sql` would put on the canvas. */
  sql: string | null;
  /** The chat's own words on what that query answers. */
  sqlSummary: string | null;
  /** The form fields `patch_fields` would fill in, in order. */
  patches: { path: string; value: unknown }[];
  /** The result columns `set_result` would declare, and those it removes. */
  result: { columns: AssistantResultColumn[]; remove: string[] } | null;
  /** Whether it saves the page, and how. */
  save: "draft" | "publish" | null;
  /** The workflow's new notebook, tables and packages, and how they were checked. */
  workflow: AssistantWorkflowAction | null;
  /** Metrics, keys and links for the draft, and how they were checked. */
  metrics: AssistantProductMetricsAction | null;
};

export function pageChangesOf(
  actions: readonly z.input<typeof assistantUiActionSchema>[],
): AssistantPageChanges {
  const changes: AssistantPageChanges = {
    sql: null,
    sqlSummary: null,
    patches: [],
    result: null,
    save: null,
    workflow: null,
    metrics: null,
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
    } else if (action.type === "save_data_product") {
      changes.save = action.intent;
    } else if (action.type === "set_workflow") {
      changes.workflow = { ...changes.workflow, ...action };
    } else if (action.type === "set_product_metrics") {
      changes.metrics = { ...changes.metrics, ...action };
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

// ── One turn ────────────────────────────────────────────────────────────────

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
});

export type AssistantChatRequest = z.infer<typeof assistantChatRequestSchema>;

/**
 * The answer to one message. `actions` are only ever a proposal: nothing on
 * the page changes until the person applies them.
 */
/**
 * A next step the chat offers after an answer: a question to ask, or a
 * change to ask for (which comes back as a proposal, never applied as is).
 */
export const assistantSuggestionSchema = z.object({
  label: z.string().trim().min(1).max(160),
  kind: z.enum(["question", "change"]),
});

export type AssistantSuggestion = z.infer<typeof assistantSuggestionSchema>;

/** How many next steps an answer offers at most. */
export const ASSISTANT_MAX_SUGGESTIONS = 3;

export const assistantChatResponseSchema = z.object({
  reply: z.string().min(1),
  actions: z.array(assistantUiActionSchema),
  toolCalls: z.array(assistantToolCallSummarySchema),
  suggestions: z
    .array(assistantSuggestionSchema)
    .max(ASSISTANT_MAX_SUGGESTIONS)
    .default([]),
});

export type AssistantChatResponse = z.infer<typeof assistantChatResponseSchema>;

/** The step the chat runs to check the SQL it wants to propose. */
export const ASSISTANT_CHECK_SQL_STEP = "check_sql";
/** The step in which the chat runs the workflow code it wants to propose. */
export const ASSISTANT_TEST_RUN_STEP = "test_run";
/** The step in which the metrics it wants to propose are worked out. */
export const ASSISTANT_CHECK_METRICS_STEP = "check_metrics";

/**
 * What the answer streams while it is worked out, one JSON object per line:
 * each step as it starts and ends, then the reply (or an error).
 */
export const assistantStreamEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("step"),
    id: z.string().min(1),
    /** A read tool's name, or one of the ASSISTANT_*_STEP names. */
    tool: z.string().min(1),
    /** What it looks at (a table or product name); never data. */
    detail: z.string().max(120).optional(),
  }),
  z.object({
    type: z.literal("step_done"),
    id: z.string().min(1),
    ok: z.boolean(),
  }),
  z.object({
    type: z.literal("reply"),
    response: assistantChatResponseSchema,
  }),
  z.object({
    type: z.literal("error"),
    message: z.string().min(1),
  }),
]);

export type AssistantStreamEvent = z.infer<typeof assistantStreamEventSchema>;

// ── Kept conversations ──────────────────────────────────────────────────────

/**
 * Which conversation list a chat belongs to: its surface and the id of the
 * thing it is about (`data-product:<uuid>`). A draft has no id and so keeps
 * its chat only on the page, until it is saved.
 */
export function assistantChatSubject(
  surface: AssistantSurface,
  entityId: string,
): string {
  return `${surface}:${entityId}`;
}

const SUBJECT_PATTERN = new RegExp(
  `^(${ASSISTANT_SURFACES.join("|")}):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`,
);

export const assistantChatSubjectSchema = z
  .string()
  .regex(SUBJECT_PATTERN, "Not a conversation subject.");

/** What became of a change the chat proposed to a page. */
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
 * What the page looked like before a change was applied, and right after it.
 * When the page no longer shows the "after" state, someone changed it since,
 * and undo asks before overwriting.
 */
export const assistantUndoSnapshotSchema = z
  .object({
    state: z.unknown(),
    after: z.unknown().optional(),
  })
  .refine(
    (snapshot) =>
      JSON.stringify([snapshot.state ?? null, snapshot.after ?? null]).length <=
      ASSISTANT_UNDO_MAX_SIZE,
    { message: "The page was too large to keep for undo." },
  );

export type AssistantUndoSnapshot = z.infer<typeof assistantUndoSnapshotSchema>;

export const assistantStoredMessageSchema = z.object({
  id: z.string().min(1).max(120),
  role: z.enum(["user", "assistant"]),
  content: z.string().max(100_000),
  /** Said by the chat itself (stopped, not applied): never sent to the model. */
  note: z.boolean().optional(),
  toolCalls: z.array(assistantToolCallSummarySchema).optional(),
  suggestions: z
    .array(assistantSuggestionSchema)
    .max(ASSISTANT_MAX_SUGGESTIONS)
    .optional(),
  change: z
    .object({
      actions: z.array(assistantUiActionSchema),
      status: assistantChangeStatusSchema,
      before: assistantUndoSnapshotSchema.nullable().optional(),
      /** What applying it reported, such as the outcome of a save. */
      outcome: z.string().max(4000).optional(),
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
/** Conversations kept per person and subject; the least recent go first. */
export const ASSISTANT_CHAT_MAX_PER_SUBJECT = 12;

/** What one kept conversation may weigh once serialised (characters of JSON). */
export const ASSISTANT_CHAT_MAX_SIZE = 1_500_000;

/** A conversation the person has not written in yet is not kept. */
export function hasUserMessage(
  messages: readonly { role: "user" | "assistant" }[],
): boolean {
  return messages.some((message) => message.role === "user");
}

export const assistantStoredChatSchema = z.object({
  subject: assistantChatSubjectSchema,
  title: z.string().min(1).max(200),
  // Parsed leniently on purpose: the cut to the latest messages happens when
  // the chat is saved, so a long one is shortened rather than refused.
  messages: z
    .array(assistantStoredMessageSchema)
    .max(500)
    .refine(hasUserMessage, {
      message: "An empty conversation is not kept.",
    }),
});

export type AssistantStoredChat = z.infer<typeof assistantStoredChatSchema>;
