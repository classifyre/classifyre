/**
 * The embedded chat's conversations are kept by the server, per signed-in
 * person and per subject (the one thing they are about, such as a Data
 * Product), so a reload or another device finds them again. This module is the
 * browser's side of that: what is sent, what is accepted back, and when.
 *
 * Nothing here may break the chat: a conversation that cannot be kept or read
 * is left out, and the chat goes on without it.
 */
import { api, type SaveAssistantChatDto } from "@workspace/api-client";
import {
  ASSISTANT_UNDO_MAX_SIZE,
  assistantStoredMessageSchema,
  hasUserMessage,
  keepUndoSnapshots,
} from "@workspace/schemas/assistant";
import { z } from "zod";
import type {
  AssistantChangeBefore,
  AssistantThread,
  AssistantTranscriptMessage,
} from "@/lib/assistant-transcript";

/** An earlier conversation about the same subject. */
export type KeptThread = AssistantThread & { updatedAt: Date };

/** The snapshot as it is kept, or nothing when it is too large to keep. */
function keptBefore(
  before: AssistantChangeBefore | null,
): AssistantChangeBefore | null {
  if (!before) return null;
  try {
    return JSON.stringify([before.state ?? null, before.after ?? null])
      .length <= ASSISTANT_UNDO_MAX_SIZE
      ? {
          state: before.state,
          ...(before.after === undefined ? {} : { after: before.after }),
        }
      : null;
  } catch {
    return null;
  }
}

/**
 * What to send for a conversation, or null when there is nothing to keep yet.
 * The undo snapshot goes along only for the newest applied changes.
 */
export function toSavedChat(
  subject: string,
  thread: AssistantThread,
): SaveAssistantChatDto | null {
  if (!hasUserMessage(thread.messages)) {
    return null;
  }
  return {
    subject,
    title: thread.title,
    messages: keepUndoSnapshots(thread.messages).map(
      ({
        change,
        pageChangedBefore: _shownOnly,
        steps: _shownSteps,
        ...message
      }: AssistantTranscriptMessage & { steps?: unknown }) => {
        if (!change) return message;
        const before = keptBefore(change.before);
        return {
          ...message,
          change: {
            actions: change.actions,
            status: change.status,
            ...(before ? { before } : {}),
            ...(change.outcome ? { outcome: change.outcome } : {}),
          },
        };
      },
    ),
  };
}

const messagesSchema = z.array(assistantStoredMessageSchema);

/** The conversations about one subject, most recent first; none when they cannot be had. */
export async function loadKeptThreads(subject: string): Promise<KeptThread[]> {
  try {
    const chats = await api.assistantChats.assistantChatsControllerList({
      subject,
    });
    return chats.flatMap((chat) => {
      const messages = messagesSchema.safeParse(chat.messages);
      if (!messages.success) return [];
      return [
        {
          id: chat.id,
          title: chat.title,
          updatedAt: new Date(chat.updatedAt),
          messages: messages.data.map(
            ({ change, ...message }): AssistantTranscriptMessage =>
              change
                ? {
                    ...message,
                    change: {
                      actions: change.actions,
                      status: change.status,
                      before: change.before
                        ? {
                            state: change.before.state,
                            after: change.before.after,
                          }
                        : null,
                      ...(change.outcome ? { outcome: change.outcome } : {}),
                    },
                  }
                : message,
          ),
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
 * One at a time and in order, so an older version of a conversation never
 * lands after a newer one. What the server already has is not sent again; a
 * failed send is simply tried again with the next change.
 */
export function createChatSaver() {
  const sent = new Map<string, string>();
  let queue: Promise<void> = Promise.resolve();

  return {
    save(subject: string, thread: AssistantThread): void {
      const body = toSavedChat(subject, thread);
      if (!body) return;
      const fingerprint = JSON.stringify(body);
      if (sent.get(thread.id) === fingerprint) return;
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
    },
    /** What was loaded from the server is already kept. */
    markKept(subject: string, thread: AssistantThread): void {
      const body = toSavedChat(subject, thread);
      if (body) sent.set(thread.id, JSON.stringify(body));
    },
    /** Another person, or another workspace: start over. */
    reset(): void {
      sent.clear();
    },
  };
}

/**
 * A draft has no id, so its chat lives only on the page. When the draft is
 * saved and the person lands on the product's own page, the conversation
 * moves along: the page that saved it says which subject the draft became,
 * and the chat of that subject takes the draft's conversation on opening, as
 * it is by then (the save's own outcome lands in it after the navigation
 * has started).
 */
const drafts = new Map<string, AssistantThread>();
const carried = new Map<string, string>();

/** The chat of a draft, as it is now (called by the chat while it has no id). */
export function rememberDraftChat(draftKey: string, thread: AssistantThread) {
  drafts.set(draftKey, thread);
}

/** The draft was saved as `subject`: its chat goes with it. */
export function carryDraftChat(draftKey: string, subject: string): void {
  carried.set(subject, draftKey);
}

/** The conversation handed over to this subject, once. */
export function takeCarriedChat(subject: string): AssistantThread | null {
  const draftKey = carried.get(subject);
  if (draftKey === undefined) return null;
  carried.delete(subject);
  const thread = drafts.get(draftKey) ?? null;
  drafts.delete(draftKey);
  return thread && hasUserMessage(thread.messages) ? thread : null;
}
