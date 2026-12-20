/**
 * The assistant's conversations as the browser holds them: the shape of a thread
 * and its messages, and the plain functions that read and build them. Nothing
 * here knows about React or the page.
 */
import type {
  AssistantChatMessage,
  AssistantParsedUpload,
  AssistantPendingConfirmation,
  AssistantToolCallSummary,
  AssistantUiAction,
} from "@workspace/api-client";
import {
  isUntouchedAssistantChat,
  pageChangeFields,
  pageChangesOf,
  pageFieldText,
} from "@workspace/schemas/assistant";
import type { AssistantPanelMention } from "@workspace/ui/components";
import type { KeptThread } from "@/lib/assistant-chats";
import { randomUuid } from "@/lib/random-uuid";

export type AssistantAttachment = Extract<
  AssistantUiAction,
  { type: "attach_result" }
>;

/**
 * Changes to the page the assistant proposed, kept on the message that proposed
 * them. They are applied only when the person says yes, and from then on can be
 * undone and redone from the chat.
 */
export type AssistantChangeStatus =
  "pending" | "applied" | "declined" | "undone";

/**
 * What the page looked like before a change was applied. `page` names the
 * page it belongs to (`data-product:<id>`); null means it is good for this
 * page session only and is never kept.
 */
export type AssistantChangeBefore = {
  page: string | null;
  state: unknown;
  /** The same parts right after the change (see the stored schema). */
  after?: unknown;
};

export type AssistantChange = {
  actions: AssistantUiAction[];
  status: AssistantChangeStatus;
  /** Null when it cannot be restored. */
  before: AssistantChangeBefore | null;
};

export type AssistantTranscriptMessage = AssistantChatMessage & {
  id: string;
  attachments?: AssistantAttachment[];
  toolCalls?: AssistantToolCallSummary[];
  isIntro?: boolean;
  change?: AssistantChange;
};

/** The proposal's state, said to the model: it must not think a declined query is on the page. */
export function modelContent(message: AssistantTranscriptMessage): string {
  const { change } = message;
  if (!change) {
    return message.content;
  }
  const notes: Record<AssistantChangeStatus, string> = {
    pending: "[Proposal waiting for the person's answer — not on the page yet]",
    applied: "[Proposal applied]",
    declined: "[Proposal declined — not applied]",
    undone: "[Proposal undone — not on the page]",
  };
  const lines = [message.content, notes[change.status]];
  if (change.status !== "applied") {
    // The page does not show it, so the model has to be told what it was.
    const { sql, fields } = describeChange(change.actions);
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

/** A form value as one line of text. */
export const fieldValueText = pageFieldText;

/** What a proposal would put on the page, in a form the chat can show. */
export function describeChange(actions: AssistantUiAction[]): {
  sql: string | null;
  fields: { label: string; value: string }[];
  opensDesigner: boolean;
  /** Result columns it declares (`name — description`) and removes. */
  result: {
    columns: { name: string; description: string | null }[];
    removed: string[];
  } | null;
} {
  const changes = pageChangesOf(actions);
  const { sql, draft } = changes;
  const fields = pageChangeFields(changes).map(({ path, value }) => ({
    label: path,
    value,
  }));
  return {
    sql: draft?.sql ?? sql,
    fields,
    opensDesigner: draft !== null,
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

/**
 * One thing the user can point at with "@" in the composer.
 *
 * `body` is what the model is actually shown for the reference — the full text
 * of a notebook cell, a file's metadata, a detector's configuration — so a
 * message saying "rewrite @cell:2" never depends on the model guessing which
 * cell that is.
 */
export type AssistantMention = AssistantPanelMention & {
  body: string;
};

export type AssistantThread = {
  id: string;
  title: string;
  messages: AssistantTranscriptMessage[];
  pendingConfirmation: AssistantPendingConfirmation | null;
  uploadedFiles: AssistantParsedUpload[];
};

/**
 * The mentions a message actually references.
 *
 * Matched by exact token followed by a non-token character, so "@cell:1" in the
 * text never drags in "@cell:12" as well.
 */
export function mentionsInMessage(
  message: string,
  mentions: readonly AssistantMention[],
): AssistantMention[] {
  return mentions.filter((mention) => {
    let from = 0;
    for (;;) {
      const at = message.indexOf(mention.token, from);
      if (at === -1) {
        return false;
      }
      const next = message[at + mention.token.length];
      if (!next || /[\s.,;:!?)\]]/.test(next)) {
        return true;
      }
      from = at + 1;
    }
  });
}

/** A thread's label in the switcher: the first thing the user actually asked. */
export function threadTitle(messages: AssistantTranscriptMessage[]): string {
  const firstUser = messages.find((message) => message.role === "user");
  if (!firstUser) {
    return "New chat";
  }
  const text = firstUser.content.replace(/\s+/g, " ").trim();
  return text.length > 48 ? `${text.slice(0, 48)}…` : text;
}

export function newThread(): AssistantThread {
  return {
    // The server keeps conversations under the id the browser chose.
    id: randomUuid(),
    title: "New chat",
    messages: [],
    pendingConfirmation: null,
    uploadedFiles: [],
  };
}

/** The conversations of one kind of page, and the one in front. */
export type ThreadGroup = {
  threads: AssistantThread[];
  activeThreadId: string;
};

/**
 * Conversations that were kept arrive after the page is already in use. They
 * go in front of what was written meanwhile; a chat nobody has written in gives
 * way to the ones the person left, and the latest of them is shown.
 */
export function withKeptThreads(
  kept: KeptThread[],
  current: ThreadGroup,
): ThreadGroup {
  const known = new Set(current.threads.map((thread) => thread.id));
  const arrived = kept
    .filter((thread) => !known.has(thread.id))
    .map((thread): AssistantThread => ({ ...thread, uploadedFiles: [] }));
  if (arrived.length === 0) {
    return current;
  }
  if (
    current.threads.every((thread) => isUntouchedAssistantChat(thread.messages))
  ) {
    return {
      threads: arrived,
      activeThreadId: arrived[arrived.length - 1]!.id,
    };
  }
  return {
    threads: [...arrived, ...current.threads],
    activeThreadId: current.activeThreadId,
  };
}

export function nextId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB"] as const;
  let size = value;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return `${size >= 10 ? size.toFixed(0) : size.toFixed(1)} ${units[unitIndex]}`;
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
