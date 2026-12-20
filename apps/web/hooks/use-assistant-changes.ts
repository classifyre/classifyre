"use client";

import * as React from "react";
import type { AssistantUiAction } from "@workspace/api-client";
import type {
  AssistantPanelMessage,
  AssistantPanelProposal,
} from "@workspace/ui/components";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { AssistantPageBridge } from "@/components/assistant-workflow-types";
import type { useAssistantThreads } from "@/hooks/use-assistant-threads";
import { useTranslation } from "@/hooks/use-translation";
import { dataProductStartPath } from "@/lib/data-product-start";
import {
  describeChange,
  nextId,
  sameState,
  type AssistantChangeBefore,
  type AssistantTranscriptMessage,
} from "@/lib/assistant-transcript";
import { nsPath } from "@/lib/ns-path";

type Threads = ReturnType<typeof useAssistantThreads>;

/**
 * Runs one action the assistant sent. Navigation is handled here so it works
 * on every page, with or without a page bridge; everything else is the page's
 * to apply.
 */
export function useAssistantRunAction({
  bridgeRef,
  threads,
  closePanel,
}: {
  bridgeRef: React.RefObject<AssistantPageBridge | null>;
  threads: Pick<Threads, "activeThreadIdRef" | "handoffThreadRef">;
  closePanel: () => void;
}) {
  const router = useRouter();
  const { activeThreadIdRef, handoffThreadRef } = threads;
  return React.useCallback(
    async (action: AssistantUiAction) => {
      if (action.type === "show_toast") {
        const showToast =
          action.tone === "success"
            ? toast.success
            : action.tone === "error"
              ? toast.error
              : toast;
        showToast(action.title, { description: action.description });
        return;
      }
      if (action.type === "attach_result") {
        return;
      }
      // Only app-internal paths are accepted.
      if (action.type === "navigate") {
        if (action.route.startsWith("/") && !action.route.startsWith("//")) {
          router.push(nsPath(action.route));
        }
        return;
      }
      // Hand off a natural-language draft from global chat straight into the
      // Data Product designer while keeping this exact conversation thread.
      if (action.type === "start_data_product") {
        const { path } = dataProductStartPath({
          name: action.name,
          description: action.description,
          domains: action.domains,
          glossaryTerms: action.glossaryTerms,
          sql: action.sql,
        });
        handoffThreadRef.current = activeThreadIdRef.current;
        closePanel();
        router.push(nsPath(path));
        return;
      }
      await bridgeRef.current?.applyAction(action);
    },
    [router, activeThreadIdRef, handoffThreadRef, bridgeRef, closePanel],
  );
}

/** Whether a snapshot can be put back on the page that is open now. */
function undoableHere(
  before: AssistantChangeBefore | null | undefined,
  bridge: AssistantPageBridge | null,
): boolean {
  if (!before) return false;
  // A snapshot without a page is from this page session: the page is the same.
  return before.page === null || before.page === (bridge?.pageId ?? null);
}

/**
 * The page changes the assistant proposes: applying them (yes), declining
 * them (no), undoing and redoing them, and what the panel shows of each.
 */
export function useAssistantChanges({
  bridge,
  bridgeRef,
  threads,
  messages,
  runAction,
}: {
  bridge: AssistantPageBridge | null;
  bridgeRef: React.RefObject<AssistantPageBridge | null>;
  threads: Pick<
    Threads,
    "activeThreadIdRef" | "threadsRef" | "setMessages" | "setChangeStatus"
  >;
  messages: readonly AssistantTranscriptMessage[];
  runAction: (action: AssistantUiAction) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { activeThreadIdRef, threadsRef, setMessages, setChangeStatus } =
    threads;

  const findChange = React.useCallback(
    (threadId: string, messageId: string) =>
      threadsRef.current
        .find((entry) => entry.id === threadId)
        ?.messages.find((entry) => entry.id === messageId)?.change,
    [threadsRef],
  );

  /**
   * Apply a proposal (yes), or apply it again after an undo (redo).
   *
   * What the page looks like before is taken first, which is what makes the
   * undo possible. A proposal for a page that is not open any more is not
   * applied: it would say "applied" and have done nothing.
   */
  const applyChange = React.useCallback(
    async (messageId: string, threadId: string = activeThreadIdRef.current) => {
      const change = findChange(threadId, messageId);
      if (!change || change.status === "applied") {
        return;
      }
      const page = bridgeRef.current;
      const needsPage = change.actions.some(
        (action) =>
          action.type === "set_sql" ||
          action.type === "set_result" ||
          action.type === "patch_fields",
      );
      if (needsPage && !page) {
        toast.error(t("assistant.toast.openPageToApply"), {
          description: t("assistant.toast.openPageToApplyDetail"),
        });
        return;
      }
      const state = page?.snapshotFor?.(change.actions);
      try {
        for (const action of change.actions) {
          await runAction(action);
        }
      } catch (error) {
        toast.error(t("assistant.toast.applyFailed"), {
          description: error instanceof Error ? error.message : undefined,
        });
        return;
      }
      // The same parts as they are now: undo checks nobody changed them since.
      const after =
        state === undefined ? undefined : page?.snapshotFor?.(change.actions);
      const before: AssistantChangeBefore | null =
        state === undefined
          ? null
          : { page: page?.pageId ?? null, state, after };
      setChangeStatus(threadId, messageId, "applied", before);
    },
    [runAction, setChangeStatus, t, activeThreadIdRef, findChange, bridgeRef],
  );

  const declineChange = React.useCallback(
    (messageId: string, threadId: string = activeThreadIdRef.current) => {
      setChangeStatus(threadId, messageId, "declined");
      // Nothing was applied. The assistant's next words are an invitation: the
      // person's reply is what it works from, so no model call is spent on a no.
      setMessages(
        (current) => [
          ...current,
          {
            id: nextId("assistant"),
            role: "assistant",
            content: t("assistant.reply.declined"),
          },
        ],
        threadId,
      );
    },
    [setChangeStatus, setMessages, activeThreadIdRef, t],
  );

  const undoChange = React.useCallback(
    async (
      messageId: string,
      threadId: string = activeThreadIdRef.current,
      force = false,
    ): Promise<void> => {
      const change = findChange(threadId, messageId);
      if (!change || change.status !== "applied" || !change.before) {
        return;
      }
      const page = bridgeRef.current;
      if (!undoableHere(change.before, page)) {
        toast.error(t("assistant.toast.openPageToUndo"), {
          description: t("assistant.toast.openPageToUndoDetail"),
        });
        return;
      }
      const restore = async () => {
        try {
          await page?.restoreSnapshot?.(change.before!.state);
        } catch (error) {
          toast.error(t("assistant.toast.undoFailed"), {
            description: error instanceof Error ? error.message : undefined,
          });
          return;
        }
        setChangeStatus(threadId, messageId, "undone");
      };
      // Changed since (by someone else, or by hand): undo would overwrite
      // that too, so it asks first.
      if (
        !force &&
        change.before.after !== undefined &&
        !sameState(page?.snapshotFor?.(change.actions), change.before.after)
      ) {
        toast.warning(t("assistant.toast.changedSince"), {
          description: t("assistant.toast.changedSinceDetail"),
          action: {
            label: t("assistant.toast.undoAnyway"),
            onClick: () => void undoChange(messageId, threadId, true),
          },
        });
        return;
      }
      await restore();
    },
    [setChangeStatus, t, activeThreadIdRef, findChange, bridgeRef],
  );

  // What the panel shows of each proposal, and which one Undo and Redo reach:
  // changes are undone newest first and redone oldest first, so going back and
  // forward never leaves the page in a state nobody asked for.
  const { panelMessages, history } = React.useMemo(() => {
    let lastApplied = -1;
    messages.forEach((message, index) => {
      if (message.change?.status === "applied") lastApplied = index;
    });
    let redoIndex = -1;
    for (let index = lastApplied + 1; index < messages.length; index += 1) {
      if (messages[index]?.change?.status === "undone") {
        redoIndex = index;
        break;
      }
    }
    const canUndo =
      lastApplied !== -1 &&
      undoableHere(messages[lastApplied]?.change?.before, bridge);
    const mapped: AssistantPanelMessage[] = messages.map((message, index) => {
      const { change, ...rest } = message;
      if (!change) {
        return rest;
      }
      const { sql, fields, opensDesigner, result } = describeChange(
        change.actions,
      );
      // Result columns read as fields: "Result column: region — Sales region".
      const resultFields = [
        ...(result?.columns ?? []).map((column) => ({
          label: "result",
          value: column.description
            ? `${column.name} — ${column.description}`
            : column.name,
        })),
        ...(result?.removed.length
          ? [{ label: "resultRemove", value: result.removed.join(", ") }]
          : []),
      ];
      const proposal: AssistantPanelProposal = {
        status: change.status,
        sql,
        fields: [...fields, ...resultFields].map((field) => ({
          ...field,
          label: bridge?.fieldLabel?.(field.label) ?? field.label,
        })),
        opensDesigner,
        canUndo: index === lastApplied && canUndo,
        canRedo: index === redoIndex,
      };
      return { ...rest, proposal };
    });
    return {
      panelMessages: mapped,
      history: {
        canUndo,
        canRedo: redoIndex !== -1,
        undo: () => {
          const id = messages[lastApplied]?.id;
          if (id) void undoChange(id);
        },
        redo: () => {
          const id = messages[redoIndex]?.id;
          if (id) void applyChange(id);
        },
      },
    };
  }, [applyChange, messages, undoChange, bridge]);

  return { applyChange, declineChange, undoChange, panelMessages, history };
}
