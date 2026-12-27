"use client";

import * as React from "react";
import { api, getActiveNamespaceSlug } from "@workspace/api-client";
import {
  assistantChatSubject,
  assistantStreamEventSchema,
  confirmationIntent,
  hasUserMessage,
  type AssistantChatResponse,
  type AssistantToolCallSummary,
  type AssistantUiAction,
} from "@workspace/schemas/assistant";
import type {
  AssistantChatMessage,
  AssistantChatStep,
  AssistantChatTakenStep,
} from "@workspace/ui/components";
import { toast } from "sonner";
import { useCan, useMe } from "@/hooks/use-me";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useTranslation } from "@/hooks/use-translation";
import {
  createChatSaver,
  loadKeptThreads,
  rememberDraftChat,
  takeCarriedChat,
  type KeptThread,
} from "@/lib/assistant-chats";
import {
  describeChange,
  lineDiff,
  modelHistory,
  notebookText,
  newThread,
  nextId,
  sameState,
  threadTitle,
  undoRedoTargets,
  type AssistantChange,
  type AssistantChangeBefore,
  type AssistantThread,
  type AssistantTranscriptMessage,
} from "@/lib/assistant-transcript";
import {
  assistantUiCookieName,
  EMPTY_ASSISTANT_UI,
  readAssistantUi,
  rememberThread,
  writeAssistantUi,
  type AssistantDock,
  type AssistantUiState,
  type FloatingRect,
} from "@/lib/assistant-ui-cookie";
import type { EmbeddedSuggestion, EmbeddedSurface } from "./surface";

/** A transcript message with the steps that led to it, for the chat to show. */
type SessionMessage = AssistantTranscriptMessage & {
  steps?: AssistantChatTakenStep[];
};

/** A step as the system names it: the tool, and what it looked at. */
function technicalName(tool: string, detail?: string): string {
  const text = detail ? `${tool} · ${detail}` : tool;
  return text.length > 200 ? `${text.slice(0, 199)}…` : text;
}

function stepsOf(calls: readonly AssistantToolCallSummary[]) {
  return calls.map((call) => ({
    tool: call.name,
    detail: call.detail,
    failed: call.status === "error",
  }));
}
type SessionThread = Omit<AssistantThread, "messages"> & {
  messages: SessionMessage[];
};

/** Why the chat cannot be used here, if it cannot. */
export type EmbeddedAssistantBlock = "no-provider" | "no-access" | "read-only";

const nextFrame = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });

/**
 * One chat, owned by the page it is embedded in and always about what that
 * page shows. A saved subject opens on the conversation that was in front
 * the last time (a fresh one the first time), with its earlier ones a click
 * away; a draft's chat lives on the page and moves along when the draft is
 * saved. Whether the chat was open, docked in the page or floating, and
 * where it floated, is remembered too (`assistant-ui-cookie.ts`).
 */
export function useEmbeddedAssistant(surface: EmbeddedSurface) {
  const { t } = useTranslation();
  const { settings } = useInstanceSettings();
  const canUseAgent = useCan("agent.use");
  const block: EmbeddedAssistantBlock | null = !settings.aiProviderConfigId
    ? "no-provider"
    : !canUseAgent
      ? "no-access"
      : !surface.canEdit
        ? "read-only"
        : null;

  const surfaceRef = React.useRef(surface);
  surfaceRef.current = surface;

  const subjectKey = surface.subject
    ? assistantChatSubject(surface.surface, surface.subject)
    : null;

  // ── The conversation in front, and the earlier ones ──────────────────────
  const [thread, setThread] = React.useState<SessionThread>(
    () => (subjectKey && takeCarriedChat(subjectKey)) || newThread(),
  );
  const threadRef = React.useRef(thread);
  threadRef.current = thread;
  const [kept, setKept] = React.useState<KeptThread[]>([]);
  const [shownSubject, setShownSubject] = React.useState(subjectKey);
  if (shownSubject !== subjectKey) {
    // Another subject in the same page: its own chat, never the last one's.
    setShownSubject(subjectKey);
    setThread((subjectKey && takeCarriedChat(subjectKey)) || newThread());
    setKept([]);
  }

  const [input, setInput] = React.useState("");
  /** The chat shows over the page only when someone opened it. */
  const [open, setOpen] = React.useState(false);
  const [working, setWorking] = React.useState<{
    steps: AssistantChatStep[];
  } | null>(null);
  const abortRef = React.useRef<AbortController | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  /** What the page looked like when the chat last answered or changed it. */
  const seenFingerprintRef = React.useRef<string | null>(null);

  // Every change goes through the ref first, so what an answer or an apply
  // reads is never a render behind, and a draft's chat is handed over as it
  // is even when the page is already on its way out.
  const draftKeyRef = React.useRef<string | null>(null);
  draftKeyRef.current = subjectKey ? null : (surface.draftKey ?? null);
  const updateThread = React.useCallback(
    (change: (current: SessionThread) => SessionThread) => {
      const next = change(threadRef.current);
      const updated = { ...next, title: threadTitle(next.messages) };
      threadRef.current = updated;
      if (draftKeyRef.current) rememberDraftChat(draftKeyRef.current, updated);
      setThread(updated);
    },
    [],
  );
  const replaceThread = React.useCallback((next: SessionThread) => {
    threadRef.current = next;
    setThread(next);
  }, []);
  const append = React.useCallback(
    (...messages: SessionMessage[]) =>
      updateThread((current) => ({
        ...current,
        messages: [...current.messages, ...messages],
      })),
    [updateThread],
  );
  const patchChange = React.useCallback(
    (messageId: string, change: Partial<AssistantChange>) =>
      updateThread((current) => ({
        ...current,
        messages: current.messages.map((message) =>
          message.id === messageId && message.change
            ? { ...message, change: { ...message.change, ...change } }
            : message,
        ),
      })),
    [updateThread],
  );

  // ── Keeping it: per person, per workspace, per subject ───────────────────
  const me = useMe();
  const identity = me?.actor.id
    ? `${getActiveNamespaceSlug() ?? "-"}:${me.actor.id}`
    : null;
  const saver = React.useMemo(() => createChatSaver(), []);
  const identityRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const before = identityRef.current;
    identityRef.current = identity;
    if (before !== null && before !== identity) {
      // Someone else in front of the same page: nothing of theirs stays.
      saver.reset();
      replaceThread(newThread());
      setKept([]);
    }
  }, [identity, saver, replaceThread]);

  // ── How it was left: open or not, docked or floating, which chat ─────────
  const [dock, setDock] = React.useState<AssistantDock>("docked");
  const [floatRect, setFloatRect] = React.useState<FloatingRect | null>(null);
  const cookieName = me?.actor.id
    ? assistantUiCookieName(me.actor.id, getActiveNamespaceSlug() ?? "-")
    : null;
  const uiRef = React.useRef<AssistantUiState>(EMPTY_ASSISTANT_UI);
  // The cookie that was read: nothing is written before it, so a first
  // render never overwrites what the last visit left.
  const [uiReadFrom, setUiReadFrom] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!cookieName) return;
    const saved = readAssistantUi(cookieName);
    uiRef.current = saved;
    setOpen(saved.open);
    setDock(saved.dock);
    setFloatRect(saved.rect);
    setUiReadFrom(cookieName);
  }, [cookieName]);
  const uiReady = cookieName !== null && uiReadFrom === cookieName;
  const writeUi = React.useCallback(
    (patch: Partial<AssistantUiState>) => {
      if (!cookieName) return;
      uiRef.current = { ...uiRef.current, ...patch };
      writeAssistantUi(cookieName, uiRef.current);
    },
    [cookieName],
  );
  React.useEffect(() => {
    if (uiReady) writeUi({ open, dock, rect: floatRect });
  }, [uiReady, writeUi, open, dock, floatRect]);

  /** The subject whose last conversation was looked for (and put in front). */
  const [restoredFor, setRestoredFor] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!identity || !subjectKey || block || !uiReady) return;
    let current = true;
    void loadKeptThreads(subjectKey).then((threads) => {
      if (!current) return;
      threads.forEach((entry) => saver.markKept(subjectKey, entry));
      setKept(threads);
      // The conversation that was in front last time, unless one has been
      // started (or carried over from the draft) since.
      const wanted = uiRef.current.threads[subjectKey];
      const chosen = wanted
        ? threads.find((entry) => entry.id === wanted)
        : undefined;
      if (chosen && !hasUserMessage(threadRef.current.messages)) {
        replaceThread({
          id: chosen.id,
          title: chosen.title,
          messages: chosen.messages,
        });
      }
      setRestoredFor(subjectKey);
    });
    return () => {
      current = false;
    };
  }, [identity, subjectKey, block, saver, uiReady, replaceThread]);

  React.useEffect(() => {
    if (subjectKey && identity) saver.save(subjectKey, thread);
  }, [thread, subjectKey, identity, saver]);

  // Which conversation is in front, for the next visit: a new chat that
  // has nothing in it yet is a fresh start then too.
  React.useEffect(() => {
    if (!uiReady || !subjectKey || restoredFor !== subjectKey) return;
    const threads = { ...uiRef.current.threads };
    if (hasUserMessage(thread.messages)) {
      writeUi({ threads: rememberThread(threads, subjectKey, thread.id) });
    } else if (threads[subjectKey]) {
      delete threads[subjectKey];
      writeUi({ threads });
    }
  }, [uiReady, subjectKey, restoredFor, thread, writeUi]);

  // Leaving the page stops an answer nobody is waiting for.
  React.useEffect(() => () => abortRef.current?.abort(), []);

  /** The current chat goes to the earlier ones when another takes its place. */
  const shelveCurrent = React.useCallback(() => {
    const current = threadRef.current;
    if (!hasUserMessage(current.messages)) return;
    setKept((list) =>
      list.some((entry) => entry.id === current.id)
        ? list.map((entry) =>
            entry.id === current.id
              ? { ...current, updatedAt: new Date() }
              : entry,
          )
        : [{ ...current, updatedAt: new Date() }, ...list],
    );
  }, []);

  const startNewChat = React.useCallback(() => {
    if (abortRef.current) return;
    shelveCurrent();
    replaceThread(newThread());
    seenFingerprintRef.current = null;
    setInput("");
  }, [shelveCurrent, replaceThread]);

  const openEarlier = React.useCallback(
    (id: string) => {
      if (abortRef.current) return;
      const chosen = kept.find((entry) => entry.id === id);
      if (!chosen) return;
      shelveCurrent();
      replaceThread({
        id: chosen.id,
        title: chosen.title,
        messages: chosen.messages,
      });
      seenFingerprintRef.current = null;
    },
    [kept, shelveCurrent, replaceThread],
  );

  // ── Applying what it proposes ────────────────────────────────────────────
  /** The chat changed the page itself: that is no change to point out. */
  const acceptPageAsSeen = React.useCallback(async () => {
    await nextFrame();
    seenFingerprintRef.current = surfaceRef.current.fingerprint;
  }, []);

  const applyChange = React.useCallback(
    async (messageId: string) => {
      const change = threadRef.current.messages.find(
        (message) => message.id === messageId,
      )?.change;
      if (!change || change.status === "applied") return;
      const page = surfaceRef.current;
      const saves = change.actions.some(
        (action) => action.type === "save_data_product",
      );
      const state = saves ? undefined : page.snapshotFor?.(change.actions);
      let outcome: string | undefined;
      try {
        for (const action of change.actions) {
          const said = await page.applyAction(action);
          if (typeof said === "string" && said) outcome = said;
        }
      } catch (error) {
        toast.error(t("embeddedAssistant.toast.applyFailed"), {
          description: error instanceof Error ? error.message : undefined,
        });
        return;
      }
      if (state === undefined) {
        // A save: nothing to undo, and the page may be leaving already.
        patchChange(messageId, {
          status: "applied",
          before: null,
          ...(outcome ? { outcome } : {}),
        });
        return;
      }
      await nextFrame();
      const after = surfaceRef.current.snapshotFor?.(change.actions);
      const before: AssistantChangeBefore = { state, after };
      patchChange(messageId, {
        status: "applied",
        before,
        ...(outcome ? { outcome } : {}),
      });
      await acceptPageAsSeen();
    },
    [patchChange, acceptPageAsSeen, t],
  );

  const declineChange = React.useCallback(
    (messageId: string) => {
      patchChange(messageId, { status: "declined" });
      // Nothing was applied, and no model call is spent on a no: the person's
      // next words are what it works from.
      append({
        id: nextId("note"),
        role: "assistant",
        content: t("embeddedAssistant.reply.declined"),
        note: true,
      });
    },
    [patchChange, append, t],
  );

  const undoChange = React.useCallback(
    async (messageId: string, force = false): Promise<void> => {
      const change = threadRef.current.messages.find(
        (message) => message.id === messageId,
      )?.change;
      if (!change || change.status !== "applied" || !change.before) return;
      const page = surfaceRef.current;
      // Changed by hand since: undo would overwrite that too, so it asks first.
      if (
        !force &&
        change.before.after !== undefined &&
        !sameState(page.snapshotFor?.(change.actions), change.before.after)
      ) {
        toast.warning(t("embeddedAssistant.toast.changedSince"), {
          description: t("embeddedAssistant.toast.changedSinceDetail"),
          action: {
            label: t("embeddedAssistant.toast.undoAnyway"),
            onClick: () => void undoChange(messageId, true),
          },
        });
        return;
      }
      try {
        await page.restoreSnapshot?.(change.before.state);
      } catch (error) {
        toast.error(t("embeddedAssistant.toast.undoFailed"), {
          description: error instanceof Error ? error.message : undefined,
        });
        return;
      }
      patchChange(messageId, { status: "undone" });
      await acceptPageAsSeen();
    },
    [patchChange, acceptPageAsSeen, t],
  );

  // ── Asking ───────────────────────────────────────────────────────────────
  const stepLabel = React.useCallback(
    (tool: string, detail?: string) => {
      const key = `embeddedAssistant.steps.${tool}`;
      const name = t(key as never);
      const label = name === key ? t("embeddedAssistant.steps.other") : name;
      return detail ? `${label}: ${detail}` : label;
    },
    [t],
  );

  const send = React.useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || abortRef.current || block) return;
      const page = surfaceRef.current;
      const history = threadRef.current.messages;
      const pending = [...history]
        .reverse()
        .find((message) => message.change?.status === "pending");
      const seen = seenFingerprintRef.current;
      const question: SessionMessage = {
        id: nextId("user"),
        role: "user",
        content: trimmed,
        ...(seen !== null && seen !== page.fingerprint
          ? { pageChangedBefore: true }
          : {}),
      };
      setInput("");

      // A bare yes or no answers the waiting proposal here, without a model
      // call. Anything else is the next instruction, and the proposal stays
      // unapplied.
      if (pending) {
        const intent = confirmationIntent(trimmed);
        if (intent) {
          append({ ...question, pageChangedBefore: undefined });
          if (intent === "confirm") await applyChange(pending.id);
          else declineChange(pending.id);
          return;
        }
        patchChange(pending.id, { status: "declined" });
      }
      append(question);

      const controller = new AbortController();
      abortRef.current = controller;
      const steps: AssistantChatStep[] = [];
      setWorking({ steps: [] });
      let response: AssistantChatResponse | null = null;
      let failure: string | null = null;
      try {
        const context = await page.getContext();
        const asked = [...threadRef.current.messages];
        await api.assistantRespondStream(
          { messages: modelHistory(asked), context },
          {
            signal: controller.signal,
            onEvent: (raw) => {
              const parsed = assistantStreamEventSchema.safeParse(raw);
              if (!parsed.success) return;
              const event = parsed.data;
              if (event.type === "step") {
                steps.push({
                  id: event.id,
                  label: stepLabel(event.tool, event.detail),
                  status: "running",
                  technical: technicalName(event.tool, event.detail),
                });
              } else if (event.type === "step_done") {
                const step = steps.find((entry) => entry.id === event.id);
                if (step) step.status = event.ok ? "done" : "failed";
              } else if (event.type === "reply") {
                response = event.response;
                return;
              } else {
                failure = event.message;
                return;
              }
              setWorking({ steps: steps.map((step) => ({ ...step })) });
            },
          },
        );
      } catch (error) {
        if (!controller.signal.aborted) {
          failure =
            error instanceof Error
              ? error.message
              : t("embeddedAssistant.reply.failed");
        }
      } finally {
        abortRef.current = null;
        setWorking(null);
      }

      const taken = steps.map((step): AssistantChatTakenStep => ({
        label: step.label,
        status: step.status === "failed" ? "failed" : "done",
        ...(step.technical ? { technical: step.technical } : {}),
      }));
      const answer = response as AssistantChatResponse | null;
      if (controller.signal.aborted) {
        append({
          id: nextId("note"),
          role: "assistant",
          content: t("embeddedAssistant.reply.stopped"),
          note: true,
          ...(taken.length ? { steps: taken } : {}),
        });
      } else if (answer) {
        const actions: AssistantUiAction[] = answer.actions;
        append({
          id: nextId("assistant"),
          role: "assistant",
          content: answer.reply,
          toolCalls: answer.toolCalls,
          ...(answer.suggestions?.length
            ? { suggestions: answer.suggestions }
            : {}),
          ...(taken.length ? { steps: taken } : {}),
          ...(actions.length
            ? { change: { actions, status: "pending" as const, before: null } }
            : {}),
        });
      } else {
        append({
          id: nextId("note"),
          role: "assistant",
          content: t("embeddedAssistant.reply.error", {
            message: failure ?? t("embeddedAssistant.reply.failed"),
          }),
          note: true,
          ...(taken.length ? { steps: taken } : {}),
        });
      }
      seenFingerprintRef.current = surfaceRef.current.fingerprint;
    },
    [append, applyChange, declineChange, patchChange, stepLabel, block, t],
  );

  const stop = React.useCallback(() => abortRef.current?.abort(), []);

  /** Opens the chat and asks it, from anywhere on the page. */
  const ask = React.useCallback(
    (text: string) => {
      setOpen(true);
      void send(text);
    },
    [send],
  );

  /** Opens the chat with text in the composer for the person to finish. */
  const prefill = React.useCallback((text: string) => {
    setOpen(true);
    setInput(text);
    requestAnimationFrame(() => {
      const element = inputRef.current;
      if (!element) return;
      element.focus();
      element.setSelectionRange(text.length, text.length);
    });
  }, []);

  // ── What the chat shows ──────────────────────────────────────────────────
  const messages = React.useMemo<AssistantChatMessage[]>(() => {
    const { undo, redo } = undoRedoTargets(thread.messages);
    const label = (path: string) => surface.fieldLabel?.(path) ?? path;
    return thread.messages.map((message, index) => {
      const { change, steps, toolCalls, ...rest } = message;
      const shownSteps =
        steps ??
        stepsOf(toolCalls ?? []).map((call): AssistantChatTakenStep => ({
          label: stepLabel(call.tool),
          status: call.failed ? "failed" : "done",
          technical: technicalName(call.tool, call.detail),
        }));
      const base: AssistantChatMessage = {
        id: rest.id,
        role: rest.role,
        content: rest.content,
        note: rest.note,
        pageChangedBefore: rest.pageChangedBefore,
        ...(shownSteps?.length ? { steps: shownSteps } : {}),
      };
      if (!change) return base;
      const described = describeChange(change.actions);
      const own = surface.describeProposal?.(change.actions) ?? null;
      const { workflow } = described;
      const code = workflow?.cells ? notebookText(workflow.cells) : null;
      const proposed = described.sql ?? code;
      const current = described.sql ? surface.currentSql : surface.currentCode;
      const check = workflow?.check;
      const fields = [
        ...(own?.fields ?? []),
        ...(workflow?.inputs
          ? [
              {
                label: label("inputs"),
                value:
                  workflow.inputs
                    .map((entry) => `${entry.name} = ${entry.table}`)
                    .join("\n") || "—",
              },
            ]
          : []),
        ...(workflow?.outputs
          ? [
              {
                label: label("outputs"),
                value:
                  workflow.outputs.map((entry) => entry.name).join(", ") || "—",
              },
            ]
          : []),
        ...(workflow?.packages
          ? [
              {
                label: label("packages"),
                value: workflow.packages.join(", ") || "—",
              },
            ]
          : []),
        ...described.fields.map((field) => ({
          label: label(field.label),
          value: field.value,
        })),
        ...(described.result?.columns ?? []).map((column) => ({
          label: label("result"),
          value: column.description
            ? `${column.name} — ${column.description}`
            : column.name,
        })),
        ...(described.result?.removed.length
          ? [
              {
                label: label("resultRemove"),
                value: described.result.removed.join(", "),
              },
            ]
          : []),
      ];
      return {
        ...base,
        proposal: {
          status: change.status,
          sql: proposed
            ? change.status === "pending"
              ? lineDiff(current ?? "", proposed)
              : proposed
                  .split("\n")
                  .map((text) => ({ kind: "same" as const, text }))
            : null,
          fields,
          save: described.save,
          ...(check
            ? {
                check: {
                  status: check.status,
                  text:
                    check.status === "passed"
                      ? [
                          t("embeddedAssistant.check.passed"),
                          ...(check.outputs ?? []).map((output) =>
                            t("embeddedAssistant.check.output", {
                              name: output.name,
                              rows: output.rowCount.toLocaleString(),
                              columns: output.columns
                                .map((column) => column.name)
                                .join(", "),
                            }),
                          ),
                        ].join("\n")
                      : t(
                          check.status === "failed"
                            ? "embeddedAssistant.check.failed"
                            : "embeddedAssistant.check.skipped",
                          { note: check.note ?? "" },
                        ),
                },
              }
            : own?.check
              ? { check: own.check }
              : {}),
          outcome: change.outcome,
          canUndo: index === undo && change.before !== null,
          canRedo: index === redo,
        },
      };
    });
  }, [thread.messages, surface, stepLabel, t]);

  // What to ask or change next: what the latest answer offers, or else what
  // the page itself suggests now, so there is always somewhere to go.
  const lastAnswer = [...thread.messages]
    .reverse()
    .find((message) => message.role === "assistant");
  const nextMoves = React.useMemo<EmbeddedSuggestion[]>(() => {
    const offered = lastAnswer?.suggestions ?? [];
    // A proposal waits: Apply or Not this is the next move, unless the
    // answer itself offers others.
    if (offered.length === 0 && lastAnswer?.change?.status === "pending") {
      return [];
    }
    if (offered.length > 0) {
      return offered.map((suggestion, index) => ({
        id: `${lastAnswer!.id}-${index}`,
        label: suggestion.label,
        kind: suggestion.kind,
      }));
    }
    const asked = new Set(
      thread.messages
        .filter((message) => message.role === "user")
        .map((message) => message.content.trim().toLowerCase()),
    );
    return surface.greeting.suggestions.filter(
      (suggestion) => !asked.has(suggestion.label.trim().toLowerCase()),
    );
  }, [lastAnswer, thread.messages, surface.greeting.suggestions]);

  const choose = React.useCallback(
    (suggestion: EmbeddedSuggestion) =>
      suggestion.prefill ? prefill(suggestion.prefill) : ask(suggestion.label),
    [prefill, ask],
  );

  const earlier = React.useMemo(
    () =>
      kept
        .filter((entry) => entry.id !== thread.id)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()),
    [kept, thread.id],
  );

  return {
    block,
    surface,
    thread,
    messages,
    earlier,
    working,
    nextMoves,
    choose,
    input,
    setInput,
    inputRef,
    open,
    setOpen,
    dock,
    setDock,
    floatRect,
    setFloatRect,
    send,
    ask,
    stop,
    prefill,
    startNewChat,
    openEarlier,
    applyChange,
    declineChange,
    undoChange,
  };
}

export type EmbeddedAssistantSession = ReturnType<typeof useEmbeddedAssistant>;
