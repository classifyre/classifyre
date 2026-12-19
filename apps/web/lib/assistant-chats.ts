/**
 * The assistant's conversations are kept by the server, per signed-in person, so
 * a reload, another page or another device finds them again. This module is the
 * browser's side of that: what is sent, what is accepted back, and when.
 *
 * Nothing here may break the chat: a conversation that cannot be kept or read is
 * left out, and the chat goes on without it.
 */
import {
  api,
  type AssistantPendingConfirmation,
  type SaveAssistantChatDto,
} from "@workspace/api-client";
import {
  ASSISTANT_UNDO_MAX_SIZE,
  assistantPendingConfirmationSchema,
  assistantStoredMessageSchema,
  isUntouchedAssistantChat,
  keepUndoSnapshots,
  type AssistantChatScope,
} from "@workspace/schemas/assistant";
import { z } from "zod";
import type { AssistantChangeBefore } from "@/lib/assistant-transcript";

/**
 * A message as the chat holds it: the stored one (in the shape the page builds
 * it, before defaults are filled in), plus what an undo needs.
 */
type StoredMessage = z.input<typeof assistantStoredMessageSchema>;
export type KeptMessage = Omit<StoredMessage, "change"> & {
  change?: Omit<NonNullable<StoredMessage["change"]>, "before"> & {
    /** What the page looked like before; kept only when it names its page. */
    before: AssistantChangeBefore | null;
  };
};

/** The snapshot as it is kept, or nothing when it is not kept at all. */
function keptBefore(
  before: AssistantChangeBefore | null,
): { page: string; state: unknown; after?: unknown } | null {
  if (!before || before.page === null) return null;
  try {
    return JSON.stringify([before.state ?? null, before.after ?? null])
      .length <= ASSISTANT_UNDO_MAX_SIZE
      ? {
          page: before.page,
          state: before.state,
          ...(before.after === undefined ? {} : { after: before.after }),
        }
      : null;
  } catch {
    return null;
  }
}

/** The parts of a conversation the server keeps. */
export interface KeptThread {
  id: string;
  title: string;
  messages: KeptMessage[];
  pendingConfirmation: AssistantPendingConfirmation | null;
}

const messagesSchema = z.array(assistantStoredMessageSchema);
const pendingSchema = assistantPendingConfirmationSchema.nullable();

/**
 * What to send for a conversation, or null when there is nothing to keep yet.
 * The undo snapshot goes along only for the newest applied changes, and only
 * when it names its page: after a reload, undo works on that page alone.
 */
export function toSavedChat(
  scope: AssistantChatScope,
  thread: KeptThread,
): SaveAssistantChatDto | null {
  if (isUntouchedAssistantChat(thread.messages)) {
    return null;
  }
  return {
    scope,
    title: thread.title,
    messages: keepUndoSnapshots(thread.messages).map(
      ({ change, ...message }) => {
        if (!change) return message;
        const before = keptBefore(change.before);
        return {
          ...message,
          change: {
            actions: change.actions,
            status: change.status,
            ...(before ? { before } : {}),
          },
        };
      },
    ),
    pendingConfirmation: thread.pendingConfirmation,
  };
}

/** The conversations of one kind of page, oldest first; none when they cannot be had. */
export async function loadKeptThreads(
  scope: AssistantChatScope,
): Promise<KeptThread[]> {
  try {
    const chats = await api.assistantChats.assistantChatsControllerList({
      scope,
    });
    return chats.flatMap((chat) => {
      const messages = messagesSchema.safeParse(chat.messages);
      const pending = pendingSchema.safeParse(chat.pendingConfirmation);
      if (!messages.success || !pending.success) {
        return [];
      }
      return [
        {
          id: chat.id,
          title: chat.title,
          // A kept snapshot undoes its change on the page it names.
          messages: messages.data.map(({ change, ...message }) =>
            change
              ? {
                  ...message,
                  change: {
                    actions: change.actions,
                    status: change.status,
                    before: change.before
                      ? {
                          page: change.before.page,
                          state: change.before.state,
                          after: change.before.after,
                        }
                      : null,
                  },
                }
              : message,
          ),
          pendingConfirmation:
            pending.data as AssistantPendingConfirmation | null,
        },
      ];
    });
  } catch {
    return [];
  }
}

/**
 * Sends conversations to the server as they change.
 *
 * One at a time and in order, so an older version of a conversation never lands
 * after a newer one. What the server already has is not sent again; a failed
 * send is simply tried again with the next change.
 */
export function createChatSaver() {
  const sent = new Map<string, string>();
  let queue: Promise<void> = Promise.resolve();

  return {
    save(scope: AssistantChatScope, threads: readonly KeptThread[]): void {
      for (const thread of threads) {
        const body = toSavedChat(scope, thread);
        if (!body) {
          continue;
        }
        const fingerprint = JSON.stringify(body);
        if (sent.get(thread.id) === fingerprint) {
          continue;
        }
        sent.set(thread.id, fingerprint);
        queue = queue.then(async () => {
          try {
            await api.assistantChats.assistantChatsControllerSave({
              id: thread.id,
              saveAssistantChatDto: body,
            });
          } catch {
            // Sent again with the next change; the chat works without it.
            sent.delete(thread.id);
          }
        });
      }
    },
    /** What was loaded from the server is already kept. */
    markKept(scope: AssistantChatScope, threads: readonly KeptThread[]): void {
      for (const thread of threads) {
        const body = toSavedChat(scope, thread);
        if (body) {
          sent.set(thread.id, JSON.stringify(body));
        }
      }
    },
    /** Another person, or another workspace: start over. */
    reset(): void {
      sent.clear();
    },
  };
}
