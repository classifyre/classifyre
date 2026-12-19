"use client";

import * as React from "react";
import {
  api,
  type AssistantChatResponse,
  type AssistantPageContext,
  type AssistantPendingConfirmation,
  type AssistantUiAction,
  APPLY_PAGE_CHANGES_TOOL,
  RUN_NOTEBOOK_TOOL,
  SAVE_DATA_PRODUCT_TOOL,
} from "@workspace/api-client";
import { confirmationIntent } from "@workspace/schemas/assistant";
import { toast } from "sonner";
import { usePathname } from "next/navigation";
import type { AssistantPageBridge } from "@/components/assistant-workflow-types";
import type { useAssistantThreads } from "@/hooks/use-assistant-threads";
import { useTranslation } from "@/hooks/use-translation";
import {
  mentionsInMessage,
  modelContent,
  nextId,
  type AssistantAttachment,
  type AssistantTranscriptMessage,
} from "@/lib/assistant-transcript";

type Threads = ReturnType<typeof useAssistantThreads>;

/**
 * Talking to the assistant: sending what the person wrote with the page's
 * context, taking in its answer, and answering what it asks to confirm.
 */
export function useAssistantSend({
  bridge,
  threads,
  pendingConfirmation,
  runAction,
  applyChange,
  declineChange,
  setInput,
}: {
  bridge: AssistantPageBridge | null;
  threads: Pick<
    Threads,
    | "activeThreadIdRef"
    | "threadsRef"
    | "setMessages"
    | "setPendingConfirmation"
    | "setChangeStatus"
  >;
  pendingConfirmation: AssistantPendingConfirmation | null;
  runAction: (action: AssistantUiAction) => Promise<void>;
  applyChange: (messageId: string, threadId?: string) => Promise<void>;
  declineChange: (messageId: string, threadId?: string) => void;
  setInput: (value: string) => void;
}) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const {
    activeThreadIdRef,
    threadsRef,
    setMessages,
    setPendingConfirmation,
    setChangeStatus,
  } = threads;
  const [submitting, setSubmitting] = React.useState(false);

  const handleResponse = React.useCallback(
    async (response: AssistantChatResponse, threadId: string) => {
      const attachments = response.actions.filter(
        (action): action is AssistantAttachment =>
          action.type === "attach_result",
      );
      for (const action of response.actions) {
        await runAction(action);
      }
      // Changes to the page come as a proposal, not as something already done:
      // they sit on this message until the person answers yes or no.
      const pending = response.pendingConfirmation;
      const proposedActions =
        pending?.tool === APPLY_PAGE_CHANGES_TOOL &&
        Array.isArray(pending.input?.actions)
          ? (pending.input.actions as AssistantUiAction[])
          : null;
      setMessages(
        (current) => [
          ...current,
          {
            id: nextId("assistant"),
            role: "assistant",
            content: response.reply,
            attachments,
            toolCalls: response.toolCalls,
            ...(proposedActions
              ? {
                  change: {
                    actions: proposedActions,
                    status: "pending" as const,
                    before: null,
                  },
                }
              : {}),
          },
        ],
        threadId,
      );
      setPendingConfirmation(pending, threadId);
    },
    [runAction, setMessages, setPendingConfirmation],
  );

  // Pages without a bridge still get a context-aware assistant: read-only
  // tools plus navigation, keyed to the current route.
  const buildGlobalContext = React.useCallback(
    (): AssistantPageContext => ({
      key: "app.global",
      route: pathname || "/",
      title:
        typeof document !== "undefined" && document.title
          ? document.title
          : "Classifyre",
      entityId: null,
      values: {},
      schema: null,
      validation: { isValid: true, missingFields: [], errors: [] },
      metadata: {},
    }),
    [pathname],
  );

  const sendMessage = React.useCallback(
    async (
      content: string,
      confirmationDecision?: "confirm" | "cancel" | null,
    ) => {
      if (bridge && !bridge.canOpen) {
        return;
      }
      const trimmed = content.trim();
      if (!trimmed) {
        return;
      }

      const threadId = activeThreadIdRef.current;
      const thread = threadsRef.current.find((entry) => entry.id === threadId);
      const pendingChange = thread?.messages.find(
        (message) => message.change?.status === "pending",
      );
      const nextUserMessage: AssistantTranscriptMessage = {
        id: nextId("user"),
        role: "user",
        content: trimmed,
      };

      // A proposal is waiting on a yes or a no. A bare yes or no answers it here,
      // without a model call; anything else is the person telling the assistant
      // what to do instead, so the proposal is left unapplied and the message
      // goes on as the next instruction.
      if (pendingChange) {
        const intent = confirmationIntent(trimmed);
        if (intent) {
          setMessages((current) => [...current, nextUserMessage], threadId);
          setInput("");
          if (intent === "confirm") {
            await applyChange(pendingChange.id, threadId);
          } else {
            declineChange(pendingChange.id, threadId);
          }
          return;
        }
        setChangeStatus(threadId, pendingChange.id, "declined");
      }

      // Resolved here rather than server-side: only the page knows what
      // "@cell:2" points at, and it knows it right now, before the user's next
      // edit changes it.
      const referenced = mentionsInMessage(
        trimmed,
        bridge?.getMentions?.() ?? [],
      ).map((mention) => ({
        token: mention.token,
        label: mention.label,
        body: mention.body,
      }));

      setSubmitting(true);
      setMessages((current) => [...current, nextUserMessage], threadId);
      setInput("");

      // Page changes are answered on this side of the wire; the server only
      // ever hears about a proposal that is a real operation.
      const pendingForServer =
        thread?.pendingConfirmation?.tool === APPLY_PAGE_CHANGES_TOOL
          ? null
          : (thread?.pendingConfirmation ?? null);
      const history = [...(thread?.messages ?? []), nextUserMessage].map(
        (message) =>
          message.id === pendingChange?.id && message.change
            ? {
                ...message,
                change: { ...message.change, status: "declined" as const },
              }
            : message,
      );
      if (pendingChange) {
        setPendingConfirmation(null, threadId);
      }

      try {
        const context = bridge
          ? await bridge.getContext()
          : buildGlobalContext();
        const response = await api.assistantRespond({
          messages: history.map((message) => ({
            role: message.role,
            content: modelContent(message),
          })),
          confirmationDecision: confirmationDecision ?? null,
          context: {
            ...context,
            metadata: {
              ...(context.metadata ?? {}),
              ...(referenced.length > 0 ? { mentions: referenced } : {}),
              assistant_uploads: (thread?.uploadedFiles ?? []).map((file) => ({
                fileName: file.fileName,
                fileType: file.fileType,
                bytes: file.bytes,
                summary: file.summary,
                truncated: file.truncated,
                rowCount: file.rowCount,
                lineCount: file.lineCount,
                columns: file.columns,
                sampleRows: file.sampleRows,
                topLevelKeys: file.topLevelKeys,
                jsonPreview: file.jsonPreview,
                textPreview: file.textPreview,
              })),
            },
          },
          pendingConfirmation: pendingForServer,
        });
        await handleResponse(response, threadId);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : t("assistant.toast.requestFailed");
        toast.error(t("assistant.toast.requestFailed"), {
          description: message,
        });
        setMessages(
          (current) => [
            ...current,
            {
              id: nextId("assistant"),
              role: "assistant",
              content: t("assistant.reply.requestError", { message }),
            },
          ],
          threadId,
        );
      } finally {
        setSubmitting(false);
      }
    },
    [
      applyChange,
      bridge,
      buildGlobalContext,
      declineChange,
      handleResponse,
      setChangeStatus,
      setMessages,
      setPendingConfirmation,
      setInput,
      t,
      activeThreadIdRef,
      threadsRef,
    ],
  );

  /**
   * Confirm the pending proposal.
   *
   * A notebook run is executed here rather than by the API: the notebook is in
   * the browser, and running it means saving the page's form first. Its outcome
   * is then sent as an ordinary message, so the assistant reads the traceback
   * the same way it would read anything else the user told it.
   */
  const confirmPending = React.useCallback(async () => {
    const pending = pendingConfirmation;
    const failure = (error: unknown) =>
      error instanceof Error ? error.message : t("assistant.reply.unknownError");
    if (pending?.tool === RUN_NOTEBOOK_TOOL && bridge?.runNotebook) {
      setPendingConfirmation(null);
      setSubmitting(true);
      let outcome: string;
      try {
        outcome = await bridge.runNotebook({
          mode:
            (pending.input?.mode as
              | "cell"
              | "all"
              | "test_connection"
              | "preview_extract") ?? "all",
          cellId:
            typeof pending.input?.cellId === "string"
              ? pending.input.cellId
              : undefined,
        });
      } catch (error) {
        outcome = t("assistant.reply.runNotStarted", {
          error: failure(error),
        });
      } finally {
        setSubmitting(false);
      }
      await sendMessage(t("assistant.reply.runResult", { outcome }));
      return;
    }
    if (pending?.tool === SAVE_DATA_PRODUCT_TOOL && bridge?.saveDataProduct) {
      setPendingConfirmation(null);
      setSubmitting(true);
      let outcome: string;
      try {
        outcome = await bridge.saveDataProduct({
          intent: pending.input?.intent === "publish" ? "publish" : "draft",
        });
      } catch (error) {
        outcome = t("assistant.reply.saveFailed", { error: failure(error) });
      } finally {
        setSubmitting(false);
      }
      await sendMessage(t("assistant.reply.saveResult", { outcome }));
      return;
    }
    await sendMessage(t("assistant.panel.confirm"), "confirm");
  }, [bridge, pendingConfirmation, sendMessage, setPendingConfirmation, t]);

  const cancelConfirmation = React.useCallback(() => {
    setPendingConfirmation(null);
    toast(t("assistant.toast.cancelled"));
  }, [setPendingConfirmation, t]);

  return { submitting, sendMessage, confirmPending, cancelConfirmation };
}
