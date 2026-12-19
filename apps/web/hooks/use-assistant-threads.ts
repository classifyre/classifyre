"use client";

import * as React from "react";
import {
  APPLY_PAGE_CHANGES_TOOL,
  getActiveNamespaceSlug,
  type AssistantParsedUpload,
  type AssistantPendingConfirmation,
} from "@workspace/api-client";
import {
  assistantChatScopeOf,
  type AssistantChatScope,
  type AssistantContextKey,
} from "@workspace/schemas/assistant";
import { useMe } from "@/hooks/use-me";
import { createChatSaver, loadKeptThreads } from "@/lib/assistant-chats";
import {
  newThread,
  threadTitle,
  withKeptThreads,
  type AssistantChangeBefore,
  type AssistantChangeStatus,
  type AssistantThread,
  type AssistantTranscriptMessage,
  type ThreadGroup,
} from "@/lib/assistant-transcript";

/**
 * The assistant's conversations: the ones of the page the person is on, the ones
 * of the pages they left, and keeping them on the server.
 */
export function useAssistantThreads({
  contextKey,
  onPageChange,
}: {
  contextKey: AssistantContextKey;
  /** The person moved to another kind of page; `carried` when a chat moved along. */
  onPageChange: (change: { carried: boolean }) => void;
}) {
  const onPageChangeRef = React.useRef(onPageChange);
  onPageChangeRef.current = onPageChange;

  /**
   * The conversation to carry along when global chat hands off into the Data
   * Product designer: it moves to that page's conversations instead of staying
   * behind in the global chat.
   */
  const handoffThreadRef = React.useRef<string | null>(null);
  // Several conversations per context. One long thread that drifts from "write
  // extract()" to "why does the token fail" makes both harder for the model, so
  // starting a fresh one is a button rather than a page reload.
  const [threads, setThreads] = React.useState<AssistantThread[]>(() => [
    newThread(),
  ]);
  const [activeThreadId, setActiveThreadId] = React.useState<string>(
    () => threads[0]!.id,
  );
  const activeThread =
    threads.find((thread) => thread.id === activeThreadId) ?? threads[0]!;

  // The conversation an answer belongs to is the one the question was asked in.
  // Writing to "whichever thread is active when the answer arrives" (or to the
  // one a stale closure remembers) drops the assistant's reply on the floor the
  // moment the thread list has been replaced since — the changes still landed,
  // but the chat stayed silent.
  const activeThreadIdRef = React.useRef(activeThreadId);
  activeThreadIdRef.current = activeThreadId;
  const threadsRef = React.useRef(threads);
  threadsRef.current = threads;

  const patchThread = React.useCallback(
    (
      threadId: string,
      change: (thread: AssistantThread) => AssistantThread,
    ) => {
      setThreads((current) =>
        current.map((thread) => {
          if (thread.id !== threadId) {
            return thread;
          }
          const next = change(thread);
          return { ...next, title: threadTitle(next.messages) };
        }),
      );
    },
    [],
  );

  const setMessages = React.useCallback(
    (
      update:
        | AssistantTranscriptMessage[]
        | ((
            current: AssistantTranscriptMessage[],
          ) => AssistantTranscriptMessage[]),
      threadId: string = activeThreadIdRef.current,
    ) => {
      patchThread(threadId, (thread) => ({
        ...thread,
        messages:
          typeof update === "function" ? update(thread.messages) : update,
      }));
    },
    [patchThread],
  );

  const setPendingConfirmation = React.useCallback(
    (
      next: AssistantPendingConfirmation | null,
      threadId: string = activeThreadIdRef.current,
    ) => {
      patchThread(threadId, (thread) => ({
        ...thread,
        pendingConfirmation: next,
      }));
    },
    [patchThread],
  );

  const setUploadedFiles = React.useCallback(
    (
      update:
        | AssistantParsedUpload[]
        | ((current: AssistantParsedUpload[]) => AssistantParsedUpload[]),
    ) => {
      patchThread(activeThreadIdRef.current, (thread) => ({
        ...thread,
        uploadedFiles:
          typeof update === "function" ? update(thread.uploadedFiles) : update,
      }));
    },
    [patchThread],
  );

  /** Change what became of one proposal, wherever in the transcript it is. */
  const setChangeStatus = React.useCallback(
    (
      threadId: string,
      messageId: string,
      status: AssistantChangeStatus,
      before?: AssistantChangeBefore | null,
    ) => {
      patchThread(threadId, (thread) => ({
        ...thread,
        // A proposal that is not pending any more is not waiting on a yes.
        pendingConfirmation:
          thread.pendingConfirmation?.tool === APPLY_PAGE_CHANGES_TOOL &&
          status !== "pending"
            ? null
            : thread.pendingConfirmation,
        messages: thread.messages.map((message) =>
          message.id === messageId && message.change
            ? {
                ...message,
                change: {
                  ...message.change,
                  status,
                  before: before === undefined ? message.change.before : before,
                },
              }
            : message,
        ),
      }));
    },
    [patchThread],
  );

  const startThread = React.useCallback(() => {
    const thread = newThread();
    setThreads((current) => [...current, thread]);
    setActiveThreadId(thread.id);
  }, []);

  // Conversations are kept by the server per kind of page and per person. The
  // ones of the pages the person is not on sit in `otherGroupsRef`; the ones of
  // the page they are on live in `threads`, and are sent whenever they change.
  const me = useMe();
  const actorId = me?.actor.id ?? null;
  const identity = actorId
    ? `${getActiveNamespaceSlug() ?? "-"}:${actorId}`
    : null;
  const scope = assistantChatScopeOf(contextKey);
  const chatSaver = React.useMemo(() => createChatSaver(), []);
  const otherGroupsRef = React.useRef<
    Partial<Record<AssistantChatScope, ThreadGroup>>
  >({});
  const scopeRef = React.useRef<AssistantChatScope>("app.global");
  const identityRef = React.useRef<string | null>(null);
  const requestedRef = React.useRef(new Set<string>());

  // Another person (or none) in front of the same page: nothing of the one
  // before may stay in the chat.
  React.useEffect(() => {
    const before = identityRef.current;
    identityRef.current = identity;
    if (before === null || before === identity) {
      return;
    }
    otherGroupsRef.current = {};
    requestedRef.current.clear();
    chatSaver.reset();
    const fresh = newThread();
    setThreads([fresh]);
    setActiveThreadId(fresh.id);
  }, [identity, chatSaver]);

  // Moving to another kind of page puts its own conversations in front: the
  // ones that were here are kept for when the person comes back. Create and
  // edit of a Data Product are one kind of page, so saving a draft does not
  // start a new chat.
  React.useEffect(() => {
    if (scopeRef.current === scope) {
      return;
    }
    let outgoing = threadsRef.current;
    let outgoingActive = activeThreadIdRef.current;
    let carried: AssistantThread | null = null;
    if (handoffThreadRef.current && scope === "data-product") {
      carried =
        outgoing.find((thread) => thread.id === handoffThreadRef.current) ??
        null;
      handoffThreadRef.current = null;
      if (carried) {
        outgoing = outgoing.filter((thread) => thread.id !== carried!.id);
      }
    }
    if (outgoing.length === 0) {
      outgoing = [newThread()];
    }
    if (!outgoing.some((thread) => thread.id === outgoingActive)) {
      outgoingActive = outgoing[outgoing.length - 1]!.id;
    }
    // What was said here is sent now: the timer below belongs to this page.
    chatSaver.save(scopeRef.current, outgoing);
    otherGroupsRef.current = {
      ...otherGroupsRef.current,
      [scopeRef.current]: { threads: outgoing, activeThreadId: outgoingActive },
    };
    scopeRef.current = scope;

    const existing = otherGroupsRef.current[scope];
    const nextThreads = [
      ...(existing?.threads ?? []),
      ...(carried ? [carried] : []),
    ];
    if (nextThreads.length === 0) {
      nextThreads.push(newThread());
    }
    setThreads(nextThreads);
    setActiveThreadId(
      carried?.id ?? existing?.activeThreadId ?? nextThreads[0]!.id,
    );
    onPageChangeRef.current({ carried: carried !== null });
  }, [scope, chatSaver, threadsRef, activeThreadIdRef, handoffThreadRef]);

  // The conversations the person left on this kind of page, fetched once per
  // person and kind of page.
  React.useEffect(() => {
    const requested = identity ? `${identity}|${scope}` : null;
    if (!identity || !requested || requestedRef.current.has(requested)) {
      return;
    }
    requestedRef.current.add(requested);
    void loadKeptThreads(scope).then((kept) => {
      if (identityRef.current !== identity || kept.length === 0) {
        return;
      }
      chatSaver.markKept(scope, kept);
      if (scopeRef.current === scope) {
        const merged = withKeptThreads(kept, {
          threads: threadsRef.current,
          activeThreadId: activeThreadIdRef.current,
        });
        setThreads(merged.threads);
        setActiveThreadId(merged.activeThreadId);
        return;
      }
      // The person moved on while it loaded: it waits for their return.
      const waiting = otherGroupsRef.current[scope];
      otherGroupsRef.current[scope] = withKeptThreads(
        kept,
        waiting ?? { threads: [], activeThreadId: "" },
      );
    });
  }, [identity, scope, chatSaver]);

  React.useEffect(() => {
    if (!identity) {
      return;
    }
    // Typing a reply makes many small changes; send once it settles. Sent under
    // the kind of page these conversations belong to, which may be a different
    // one by the time the timer fires.
    const heldOn = scopeRef.current;
    const timer = setTimeout(() => chatSaver.save(heldOn, threads), 500);
    return () => clearTimeout(timer);
  }, [threads, identity, chatSaver]);

  React.useEffect(() => {
    // A page that goes to the background may never come back: send what is new.
    const flushNow = () => {
      if (document.visibilityState === "hidden" && identityRef.current) {
        chatSaver.save(scopeRef.current, threadsRef.current);
      }
    };
    document.addEventListener("visibilitychange", flushNow);
    return () => document.removeEventListener("visibilitychange", flushNow);
  }, [chatSaver]);

  return {
    threads,
    activeThread,
    activeThreadId,
    setActiveThreadId,
    activeThreadIdRef,
    threadsRef,
    handoffThreadRef,
    setMessages,
    setPendingConfirmation,
    setUploadedFiles,
    setChangeStatus,
    startThread,
  };
}
