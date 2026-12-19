"use client";

import { useCan } from "@/hooks/use-me";
import * as React from "react";
import { Sparkles } from "lucide-react";
import { APPLY_PAGE_CHANGES_TOOL } from "@workspace/api-client";
import type { AssistantContextKey } from "@workspace/schemas/assistant";
import { AssistantWorkflowPanel } from "@workspace/ui/components";
import type {
  AssistantPageBridge,
  AssistantWorkflowContextValue,
} from "@/components/assistant-workflow-types";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import {
  useAssistantChanges,
  useAssistantRunAction,
} from "@/hooks/use-assistant-changes";
import { useAssistantPanelLabels } from "@/hooks/use-assistant-panel-labels";
import { useAssistantSend } from "@/hooks/use-assistant-send";
import { useAssistantThreads } from "@/hooks/use-assistant-threads";
import { useAssistantUploads } from "@/hooks/use-assistant-uploads";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { nextId } from "@/lib/assistant-transcript";

const contextText = <Name extends string>(name: Name) => ({
  title: `assistant.contexts.${name}.title` as const,
  summary: `assistant.contexts.${name}.summary` as const,
});

/** What each kind of page's assistant is called and says first. */
const CONTEXT_TEXT: Record<
  AssistantContextKey,
  { title: TranslationKey; summary: TranslationKey }
> = {
  "source.create": contextText("sourceCreate"),
  "source.edit": contextText("sourceEdit"),
  "detector.create": contextText("detectorCreate"),
  "detector.edit": contextText("detectorEdit"),
  "fingerprints.tune": contextText("fingerprintsTune"),
  "inquiry.create": contextText("inquiryCreate"),
  "inquiry.manage": contextText("inquiryManage"),
  "case.create": contextText("caseCreate"),
  "case.manage": contextText("caseManage"),
  "data-product.create": contextText("dataProductCreate"),
  "data-product.edit": contextText("dataProductEdit"),
  "app.global": contextText("appGlobal"),
};
export type {
  AssistantPageBridge,
  AssistantWorkflowContextValue,
} from "@/components/assistant-workflow-types";
export type { AssistantMention } from "@/lib/assistant-transcript";

const AssistantWorkflowContext =
  React.createContext<AssistantWorkflowContextValue | null>(null);

/**
 * The assistant of every page: the conversation, the page that registered
 * itself (the bridge), and the panel. The work is in the hooks it wires:
 * threads, sending, proposed changes, uploads.
 */
export function AssistantWorkflowProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { settings } = useInstanceSettings();
  const { t } = useTranslation();
  const panelLabels = useAssistantPanelLabels();
  // Read-only people (a viewer, a visitor of a public workspace) get no
  // assistant: it acts in the workspace.
  const canUseAgent = useCan("agent.use");
  const [bridge, setBridge] = React.useState<AssistantPageBridge | null>(null);
  const [open, setOpen] = React.useState(false);
  const [docked, setDocked] = React.useState(false);
  const [input, setInput] = React.useState("");

  const bridgeRef = React.useRef(bridge);
  bridgeRef.current = bridge;
  // Reset the conversation only when the assistant context actually changes
  // (e.g. navigating from source.create to detector.create). Incidental bridge
  // re-registration on the same page must NOT slam the panel closed. Pages
  // without a bridge share the "app.global" context, so the conversation
  // survives navigation between them.
  const contextKey = bridge?.contextKey ?? "app.global";

  const threads = useAssistantThreads({
    contextKey,
    onPageChange: ({ carried }) => {
      setInput("");
      if (!carried) {
        setOpen(false);
      }
    },
  });
  const {
    threads: threadEntries,
    activeThread,
    activeThreadId,
    setActiveThreadId,
    setMessages,
    startThread: startNewThread,
  } = threads;
  const startThread = React.useCallback(() => {
    startNewThread();
    setInput("");
  }, [startNewThread]);
  const messages = activeThread.messages;
  const pendingConfirmation = activeThread.pendingConfirmation;

  const registerBridge = React.useCallback(
    (nextBridge: AssistantPageBridge | null) => {
      setBridge(nextBridge);
    },
    [],
  );

  const closePanel = React.useCallback(() => setOpen(false), []);
  const runAction = useAssistantRunAction({ bridgeRef, threads, closePanel });
  const { applyChange, declineChange, undoChange, panelMessages, history } =
    useAssistantChanges({ bridge, bridgeRef, threads, messages, runAction });
  const { submitting, sendMessage, confirmPending, cancelConfirmation } =
    useAssistantSend({
      bridge,
      threads,
      pendingConfirmation,
      runAction,
      applyChange,
      declineChange,
      setInput,
    });
  const {
    uploadInputRef,
    uploadingFile,
    triggerUpload,
    handleFileUpload,
    supportsUpload,
    formattedUploads,
  } = useAssistantUploads({
    bridge,
    uploadedFiles: activeThread.uploadedFiles,
    threads,
  });

  // Provider assignment is the Assistant enablement switch. Pages with a
  // bridge can veto via canOpen; pages without one use the global context.
  const providerConfigured = Boolean(settings.aiProviderConfigId);
  const active =
    (bridge ? bridge.canOpen : true) && providerConfigured && canUseAgent;

  // The title and greeting of the page's assistant, in the workspace language.
  const pageText = active
    ? CONTEXT_TEXT[bridge?.contextKey ?? "app.global"]
    : null;
  const introMessage = pageText
    ? t(pageText.summary)
    : t("assistant.intro.fallback");

  React.useEffect(() => {
    if ((!open && !docked) || !active) {
      return;
    }
    setMessages((current) => {
      if (current.length > 0) {
        return current;
      }
      return [
        {
          id: nextId("assistant"),
          role: "assistant",
          content: introMessage,
          isIntro: true,
        },
      ];
    });
  }, [active, docked, introMessage, open, setMessages]);

  // Recomputed on every render (so every keystroke) rather than memoized: the
  // bridge reads live page state, and a memo keyed on anything cheaper than
  // "the notebook" would hand the menu stale cells.
  const mentions =
    (open || docked) && active ? (bridge?.getMentions?.() ?? []) : [];

  const threadList = React.useMemo(
    () =>
      threadEntries.map((thread) => ({
        id: thread.id,
        title: thread.title,
      })),
    [threadEntries],
  );

  const title = pageText ? t(pageText.title) : t("assistant.title");

  // A page change has its Yes and No inside the message that proposes it.
  const visiblePendingConfirmation =
    pendingConfirmation?.tool === APPLY_PAGE_CHANGES_TOOL
      ? null
      : pendingConfirmation;

  const contextValue = React.useMemo<AssistantWorkflowContextValue>(
    () => ({
      active,
      providerConfigured,
      canUseAgent,
      open,
      setOpen,
      docked,
      setDocked,
      bridge,
      registerBridge,
      title,
      messages: panelMessages,
      pendingConfirmation: visiblePendingConfirmation,
      history,
      applyProposal: applyChange,
      declineProposal: declineChange,
      undoProposal: undoChange,
      input,
      setInput,
      submitting,
      uploadingFile,
      uploadedFiles: formattedUploads,
      supportsUpload,
      mentions,
      threads: threadList,
      activeThreadId,
      sendMessage,
      confirmPending,
      cancelConfirmation,
      startThread,
      setActiveThreadId,
      triggerUpload,
    }),
    [
      active,
      providerConfigured,
      canUseAgent,
      open,
      docked,
      bridge,
      registerBridge,
      title,
      panelMessages,
      visiblePendingConfirmation,
      history,
      applyChange,
      declineChange,
      undoChange,
      input,
      submitting,
      uploadingFile,
      formattedUploads,
      supportsUpload,
      mentions,
      threadList,
      activeThreadId,
      setActiveThreadId,
      sendMessage,
      confirmPending,
      cancelConfirmation,
      startThread,
      triggerUpload,
    ],
  );

  return (
    <AssistantWorkflowContext.Provider value={contextValue}>
      {children}
      <input
        ref={uploadInputRef}
        type="file"
        accept=".csv,.tsv,.txt,.md,.log,.json,.xlsx,text/plain,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        onChange={(event) => void handleFileUpload(event)}
      />
      {active && open && !docked ? (
        // Anchored to the bottom-right; on narrow viewports it stretches to
        // fill the screen. Fixed placement (no drag/resize) means it can never
        // open off-screen.
        <div className="fixed inset-x-3 bottom-3 top-16 z-[60] flex flex-col sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-auto sm:h-[min(680px,calc(100dvh-6rem))] sm:w-[min(440px,calc(100vw-2rem))]">
          <AssistantWorkflowPanel
            labels={panelLabels}
            title={title}
            messages={panelMessages}
            pendingConfirmation={visiblePendingConfirmation}
            onConfirm={() => void confirmPending()}
            onCancelConfirmation={cancelConfirmation}
            onApplyProposal={(id) => void applyChange(id)}
            onDeclineProposal={declineChange}
            onUndoProposal={(id) => void undoChange(id)}
            history={{
              canUndo: history.canUndo,
              canRedo: history.canRedo,
              onUndo: history.undo,
              onRedo: history.redo,
            }}
            input={input}
            onInputChange={setInput}
            onSend={() => void sendMessage(input)}
            canSend={active && !submitting && Boolean(input.trim())}
            disabled={!active || submitting}
            submitting={submitting}
            placeholder={
              active
                ? t("assistant.composer.placeholder")
                : t("assistant.composer.unavailable")
            }
            uploadedFiles={formattedUploads}
            // A source page has its own uploader, whose files the connector can
            // actually read. A second button here uploaded into the chat
            // instead, which looked identical and did something else.
            onUploadClick={supportsUpload ? triggerUpload : undefined}
            uploadDisabled={!active || submitting || uploadingFile}
            uploadingFile={uploadingFile}
            footerNote={active ? undefined : t("assistant.composer.enableAi")}
            onClose={() => setOpen(false)}
            mentions={mentions}
            threads={threadList}
            activeThreadId={activeThreadId}
            onNewThread={startThread}
            onSelectThread={setActiveThreadId}
          />
        </div>
      ) : null}
    </AssistantWorkflowContext.Provider>
  );
}

/**
 * Floating action button for the assistant. Lives at the bottom-right of the
 * dashboard shell — not in the top bar, so the assistant stays reachable from
 * anywhere on the page without competing with the header's utility icons.
 * Disappears while the panel is open (the panel occupies the same corner).
 */
export function AssistantFab() {
  const context = useAssistantWorkflow();
  const { t } = useTranslation();

  // `context.active` already accounts for provider assignment + demo mode.
  // Hide when the assistant is already docked inline on the page.
  if (!context.active || context.open || context.docked) {
    return null;
  }

  const label = t("assistant.open");

  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => context.setOpen(true)}
      className="group fixed bottom-5 right-5 z-50 flex h-12 items-center gap-2 rounded-full bg-[#d97706] px-3.5 text-white shadow-[0_6px_20px_rgba(217,119,6,0.32)] transition-all duration-200 hover:bg-[#b45309] hover:shadow-[0_10px_28px_rgba(217,119,6,0.42)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d97706] focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-95"
    >
      <Sparkles className="size-5 shrink-0" />
      <span className="max-w-0 overflow-hidden whitespace-nowrap text-sm font-medium tracking-tight opacity-0 transition-all duration-200 group-hover:max-w-[14rem] group-hover:opacity-100 group-focus-visible:max-w-[14rem] group-focus-visible:opacity-100">
        {label}
      </span>
    </button>
  );
}

export function useOptionalAssistantWorkflow(): AssistantWorkflowContextValue | null {
  return React.useContext(AssistantWorkflowContext);
}

export function useAssistantWorkflow() {
  const value = React.useContext(AssistantWorkflowContext);

  if (!value) {
    throw new Error(
      "useAssistantWorkflow must be used within AssistantWorkflowProvider",
    );
  }

  return value;
}

export function useRegisterAssistantBridge(bridge: AssistantPageBridge | null) {
  const ctx = useOptionalAssistantWorkflow();
  const registerBridge = ctx?.registerBridge;

  React.useEffect(() => {
    if (!registerBridge) return;
    registerBridge(bridge);
    return () => registerBridge(null);
  }, [bridge, registerBridge]);
}
