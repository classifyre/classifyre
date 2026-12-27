/**
 * The embedded chat's conversations as the browser holds them: the shape of a
 * thread and its messages, and the plain functions that read and build them.
 * Nothing here knows about React or the page.
 */
import {
  pageChangesOf,
  pageFieldText,
  type AssistantChangeStatus,
  type AssistantSuggestion,
  type AssistantToolCallSummary,
  type AssistantUiAction,
  type AssistantWorkflowAction,
} from "@workspace/schemas/assistant";
import { randomUuid } from "@/lib/random-uuid";

export type { AssistantChangeStatus };

/** What the page looked like before a change was applied, and right after. */
export type AssistantChangeBefore = {
  state: unknown;
  /** The same parts right after the change: undo checks nobody edited them. */
  after?: unknown;
};

/**
 * Changes to the page the chat proposed, kept on the message that proposed
 * them. They are applied only when the person says yes, and from then on can
 * be undone and redone from the chat.
 */
export type AssistantChange = {
  actions: AssistantUiAction[];
  status: AssistantChangeStatus;
  /** Null when it cannot be restored (a save, or a page that keeps no snapshot). */
  before: AssistantChangeBefore | null;
  outcome?: string;
};

export type AssistantTranscriptMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Said by the chat itself, not the model: never sent back to it. */
  note?: boolean;
  toolCalls?: AssistantToolCallSummary[];
  /** What the answer offers to ask or change next. */
  suggestions?: AssistantSuggestion[];
  change?: AssistantChange;
  /** The page changed between the answer before this message and this one. */
  pageChangedBefore?: boolean;
};

export type AssistantThread = {
  id: string;
  title: string;
  messages: AssistantTranscriptMessage[];
};

const STATUS_NOTES: Record<AssistantChangeStatus, string> = {
  pending: "[Proposal waiting for the person's answer — not on the page yet]",
  applied: "[Proposal applied]",
  declined: "[Proposal declined — not applied]",
  undone: "[Proposal undone — not on the page]",
};

/** The proposal's state, said to the model: it must not think a declined query is on the page. */
export function modelContent(message: AssistantTranscriptMessage): string {
  const { change } = message;
  if (!change) {
    return message.content;
  }
  const lines = [message.content, STATUS_NOTES[change.status]];
  if (change.outcome) {
    lines.push(`Outcome: ${change.outcome}`);
  }
  const check = pageChangesOf(change.actions).workflow?.check;
  if (check) {
    lines.push(
      check.status === "passed"
        ? "[Its test run passed]"
        : `[${check.status === "failed" ? "Its test run failed" : "It was not tested"}: ${check.note ?? ""}]`,
    );
  }
  const { metrics } = pageChangesOf(change.actions);
  if (metrics?.check?.status === "open") {
    lines.push(`[Still to be checked: ${metrics.check.note ?? ""}]`);
  }
  if (change.status !== "applied") {
    if (metrics) {
      const { type: _type, check: _check, ...proposed } = metrics;
      lines.push(`The proposed metrics were: ${JSON.stringify(proposed)}`);
    }
    // The page does not show it, so the model has to be told what it was.
    const { sql, fields, workflow } = describeChange(change.actions);
    if (workflow) {
      const { type: _type, check: _check, ...proposed } = workflow;
      lines.push(
        `The proposed workflow change was: ${JSON.stringify(proposed)}`,
      );
    }
    if (sql) {
      lines.push(`The proposed SQL was:\n${sql}`);
    }
    if (fields.length > 0) {
      lines.push(
        `The proposed field values were: ${fields
          .map((field) => `${field.label} = ${field.value}`)
          .join("; ")}`,
      );
    }
  }
  return lines.join("\n");
}

/** The conversation as the model reads it: what the chat said itself is left out. */
export function modelHistory(
  messages: readonly AssistantTranscriptMessage[],
): { role: "user" | "assistant"; content: string }[] {
  return messages
    .filter((message) => !message.note)
    .map((message) => ({ role: message.role, content: modelContent(message) }));
}

/** What a proposal would put on the page, in a form the chat can show. */
export function describeChange(actions: AssistantUiAction[]): {
  sql: string | null;
  fields: { label: string; value: string }[];
  save: "draft" | "publish" | null;
  /** Result columns it declares (`name — description`) and removes. */
  result: {
    columns: { name: string; description: string | null }[];
    removed: string[];
  } | null;
  workflow: AssistantWorkflowAction | null;
} {
  const changes = pageChangesOf(actions);
  return {
    sql: changes.sql,
    fields: changes.patches.map(({ path, value }) => ({
      label: path,
      value: pageFieldText(value),
    })),
    save: changes.save,
    workflow: changes.workflow,
    result: changes.result
      ? {
          columns: changes.result.columns.map((column) => ({
            name: column.name,
            description: column.description?.trim() || null,
          })),
          removed: changes.result.remove,
        }
      : null,
  };
}

/** A notebook as one text, for showing what a proposal changes in it. */
export function notebookText(
  cells: readonly { type?: string; source?: string }[],
): string {
  return cells
    .map((cell) =>
      cell.type === "markdown"
        ? (cell.source ?? "").replace(/^/gm, "# ")
        : (cell.source ?? ""),
    )
    .map((text) => text.trimEnd())
    .join("\n\n");
}

/** A thread's label in the list of earlier chats: the first thing the person asked. */
export function threadTitle(
  messages: readonly AssistantTranscriptMessage[],
): string {
  const firstUser = messages.find((message) => message.role === "user");
  if (!firstUser) {
    return "New chat";
  }
  const text = firstUser.content.replace(/\s+/g, " ").trim();
  return text.length > 48 ? `${text.slice(0, 48)}…` : text;
}

export function newThread(): AssistantThread {
  // The server keeps conversations under the id the browser chose.
  return { id: randomUuid(), title: "New chat", messages: [] };
}

export function nextId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

/**
 * Whether two page states are the same, whatever order their keys are in: a
 * kept snapshot comes back from the database with its keys reordered.
 */
export function sameState(a: unknown, b: unknown): boolean {
  const canonical = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(canonical)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.keys(value as Record<string, unknown>)
              .sort()
              .filter(
                (key) => (value as Record<string, unknown>)[key] !== undefined,
              )
              .map((key) => [
                key,
                canonical((value as Record<string, unknown>)[key]),
              ]),
          )
        : value;
  return (
    JSON.stringify(canonical(a) ?? null) ===
    JSON.stringify(canonical(b) ?? null)
  );
}

/**
 * Which proposal Undo reaches (the newest applied) and which Redo brings back
 * (the first undone after it): changes are undone newest first and redone
 * oldest first, so going back and forth never leaves the page in a state
 * nobody asked for.
 */
export function undoRedoTargets(
  messages: readonly AssistantTranscriptMessage[],
): { undo: number; redo: number } {
  let undo = -1;
  messages.forEach((message, index) => {
    if (message.change?.status === "applied") undo = index;
  });
  let redo = -1;
  for (let index = undo + 1; index < messages.length; index += 1) {
    if (messages[index]?.change?.status === "undone") {
      redo = index;
      break;
    }
  }
  return { undo, redo };
}

/**
 * A line-by-line comparison of two queries, for showing what a proposal
 * changes: each line of `next` as kept or added, and the lines of `previous`
 * it drops, in order.
 */
export function lineDiff(
  previous: string,
  next: string,
): { kind: "same" | "added" | "removed"; text: string }[] {
  const b = next.split("\n");
  if (!previous.trim()) {
    return b.map((text) => ({ kind: "added" as const, text }));
  }
  const a = previous.split("\n");
  // Longest common subsequence over lines; queries are short.
  const table = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i]![j] =
        a[i] === b[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const out: { kind: "same" | "added" | "removed"; text: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: b[j]! });
      i += 1;
      j += 1;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      out.push({ kind: "removed", text: a[i]! });
      i += 1;
    } else {
      out.push({ kind: "added", text: b[j]! });
      j += 1;
    }
  }
  while (i < a.length) out.push({ kind: "removed", text: a[i++]! });
  while (j < b.length) out.push({ kind: "added", text: b[j++]! });
  return out;
}
