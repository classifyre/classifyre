"use client";

import { useCan } from "@/hooks/use-me";
import * as React from "react";
import { Sparkles } from "lucide-react";
import {
  api,
  type AssistantChatMessage,
  type AssistantChatResponse,
  type AssistantPendingConfirmation,
  type AssistantParsedUpload,
  type AssistantToolCallSummary,
  type AssistantUiAction,
  type AssistantPageContext,
  RUN_NOTEBOOK_TOOL,
  SAVE_DATA_PRODUCT_TOOL,
} from "@workspace/api-client";
import { assistantContexts } from "@workspace/schemas/assistant";
import {
  AssistantWorkflowPanel,
  type AssistantPanelMention,
} from "@workspace/ui/components";
import { toast } from "sonner";
import { usePathname, useRouter } from "next/navigation";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useTranslation } from "@/hooks/use-translation";
import { dataProductStartPath } from "@/lib/data-product-start";
import { nsPath } from "@/lib/ns-path";

type AssistantAttachment = Extract<
  AssistantUiAction,
  { type: "attach_result" }
>;

type AssistantTranscriptMessage = AssistantChatMessage & {
  id: string;
  attachments?: AssistantAttachment[];
  toolCalls?: AssistantToolCallSummary[];
  isIntro?: boolean;
};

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

export type AssistantPageBridge = {
  contextKey: keyof typeof assistantContexts;
  canOpen: boolean;
  getContext: () => Promise<AssistantPageContext> | AssistantPageContext;
  applyAction: (action: AssistantUiAction) => Promise<void> | void;
  /**
   * Called on every keystroke while the composer is open, so it must be cheap
   * and read live state (a ref, not a captured value).
   */
  getMentions?: () => AssistantMention[];
  /**
   * Runs the notebook after saving the page, and resolves with what happened.
   *
   * This is what lets the assistant check its own work: it proposes a run, the
   * user confirms, and the result — stdout, or the traceback with the failing
   * line — comes back as the next message for it to react to.
   */
  runNotebook?: (input: {
    mode: "cell" | "all" | "test_connection" | "preview_extract";
    cellId?: string;
  }) => Promise<string>;
  /**
   * Saves the Data Product form (draft or publish) from the browser on confirm,
   * returning a plain-language summary of the outcome for the assistant.
   */
  saveDataProduct?: (input: { intent: "draft" | "publish" }) => Promise<string>;
};

type AssistantThread = {
  id: string;
  title: string;
  messages: AssistantTranscriptMessage[];
  pendingConfirmation: AssistantPendingConfirmation | null;
  uploadedFiles: AssistantParsedUpload[];
};

export type AssistantWorkflowContextValue = {
  active: boolean;
  providerConfigured: boolean;
  canUseAgent: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
  docked: boolean;
  setDocked: (docked: boolean) => void;
  bridge: AssistantPageBridge | null;
  registerBridge: (bridge: AssistantPageBridge | null) => void;
  title: string;
  messages: readonly AssistantTranscriptMessage[];
  pendingConfirmation: AssistantPendingConfirmation | null;
  input: string;
  setInput: (value: string) => void;
  submitting: boolean;
  uploadingFile: boolean;
  uploadedFiles: readonly { id: string; label: string }[];
  supportsUpload: boolean;
  mentions: readonly AssistantMention[];
  threads: readonly { id: string; title: string }[];
  activeThreadId: string;
  sendMessage: (
    content: string,
    confirmationDecision?: "confirm" | "cancel" | null,
  ) => Promise<void>;
  confirmPending: () => Promise<void>;
  cancelConfirmation: () => void;
  startThread: () => void;
  setActiveThreadId: (id: string) => void;
  triggerUpload: () => void;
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
function threadTitle(messages: AssistantTranscriptMessage[]): string {
  const firstUser = messages.find((message) => message.role === "user");
  if (!firstUser) {
    return "New chat";
  }
  const text = firstUser.content.replace(/\s+/g, " ").trim();
  return text.length > 48 ? `${text.slice(0, 48)}…` : text;
}

function newThread(): AssistantThread {
  return {
    id: nextId("thread"),
    title: "New chat",
    messages: [],
    pendingConfirmation: null,
    uploadedFiles: [],
  };
}

const AssistantWorkflowContext =
  React.createContext<AssistantWorkflowContextValue | null>(null);

function nextId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function formatBytes(value: number) {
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

export function AssistantWorkflowProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { settings } = useInstanceSettings();
  // Read-only people (a viewer, a visitor of a public workspace) get no
  // assistant: it acts in the workspace.
  const canUseAgent = useCan("agent.use");
  const router = useRouter();
  const pathname = usePathname();
  const [bridge, setBridge] = React.useState<AssistantPageBridge | null>(null);
  const [open, setOpen] = React.useState(false);
  const [docked, setDocked] = React.useState(false);
  /** Keeps the active conversation when handing off from global chat into DP designer. */
  const preserveThreadForContextRef = React.useRef<string | null>(null);
  // Several conversations per context. One long thread that drifts from "write
  // extract()" to "why does the token fail" makes both harder for the model, so
  // starting a fresh one is a button rather than a page reload.
  const [threads, setThreads] = React.useState<AssistantThread[]>(() => [
    newThread(),
  ]);
  const [activeThreadId, setActiveThreadId] = React.useState<string>(
    () => threads[0]!.id,
  );
  const [input, setInput] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [uploadingFile, setUploadingFile] = React.useState(false);
  const uploadInputRef = React.useRef<HTMLInputElement | null>(null);

  const activeThread =
    threads.find((thread) => thread.id === activeThreadId) ?? threads[0]!;
  const messages = activeThread.messages;
  const pendingConfirmation = activeThread.pendingConfirmation;
  const uploadedFiles = activeThread.uploadedFiles;

  const patchActiveThread = React.useCallback(
    (change: (thread: AssistantThread) => AssistantThread) => {
      setThreads((current) =>
        current.map((thread) => {
          if (thread.id !== activeThreadId) {
            return thread;
          }
          const next = change(thread);
          return { ...next, title: threadTitle(next.messages) };
        }),
      );
    },
    [activeThreadId],
  );

  const setMessages = React.useCallback(
    (
      update:
        | AssistantTranscriptMessage[]
        | ((
            current: AssistantTranscriptMessage[],
          ) => AssistantTranscriptMessage[]),
    ) => {
      patchActiveThread((thread) => ({
        ...thread,
        messages:
          typeof update === "function" ? update(thread.messages) : update,
      }));
    },
    [patchActiveThread],
  );

  const setPendingConfirmation = React.useCallback(
    (next: AssistantPendingConfirmation | null) => {
      patchActiveThread((thread) => ({
        ...thread,
        pendingConfirmation: next,
      }));
    },
    [patchActiveThread],
  );

  const setUploadedFiles = React.useCallback(
    (
      update:
        | AssistantParsedUpload[]
        | ((current: AssistantParsedUpload[]) => AssistantParsedUpload[]),
    ) => {
      patchActiveThread((thread) => ({
        ...thread,
        uploadedFiles:
          typeof update === "function" ? update(thread.uploadedFiles) : update,
      }));
    },
    [patchActiveThread],
  );

  const startThread = React.useCallback(() => {
    const thread = newThread();
    setThreads((current) => [...current, thread]);
    setActiveThreadId(thread.id);
    setInput("");
  }, []);

  // Reset the conversation only when the assistant context actually changes
  // (e.g. navigating from source.create to detector.create). Incidental bridge
  // re-registration on the same page must NOT slam the panel closed. Pages
  // without a bridge share the "app.global" context, so the conversation
  // survives navigation between them.
  const contextKey = bridge?.contextKey ?? "app.global";
  const prevContextKeyRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (prevContextKeyRef.current === contextKey) {
      return;
    }
    prevContextKeyRef.current = contextKey;
    if (preserveThreadForContextRef.current === contextKey) {
      preserveThreadForContextRef.current = null;
      return;
    }
    const fresh = newThread();
    setThreads([fresh]);
    setActiveThreadId(fresh.id);
    setInput("");
    setOpen(false);
  }, [contextKey]);

  const registerBridge = React.useCallback(
    (nextBridge: AssistantPageBridge | null) => {
      setBridge(nextBridge);
    },
    [],
  );

  const handleResponse = React.useCallback(
    async (response: AssistantChatResponse) => {
      const attachments = response.actions.filter(
        (action): action is AssistantAttachment =>
          action.type === "attach_result",
      );

      for (const action of response.actions) {
        if (action.type === "show_toast") {
          const showToast =
            action.tone === "success"
              ? toast.success
              : action.tone === "error"
                ? toast.error
                : toast;
          showToast(action.title, {
            description: action.description,
          });
          continue;
        }

        if (action.type === "attach_result") {
          continue;
        }

        // Navigation is handled centrally so it works on every page, with or
        // without a page bridge. Only app-internal paths are accepted.
        if (action.type === "navigate") {
          if (action.route.startsWith("/") && !action.route.startsWith("//")) {
            router.push(nsPath(action.route));
          }
          continue;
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
          preserveThreadForContextRef.current = "data-product.create";
          setOpen(false);
          router.push(nsPath(path));
          continue;
        }

        await bridge?.applyAction(action);
      }

      setMessages((current) => [
        ...current,
        {
          id: nextId("assistant"),
          role: "assistant",
          content: response.reply,
          attachments,
          toolCalls: response.toolCalls,
        },
      ]);
      setPendingConfirmation(response.pendingConfirmation);
    },
    [bridge, router],
  );

  // Pages without a bridge still get a context-aware assistant: read-only
  // tools plus navigation, keyed to the current route.
  const buildGlobalContext = React.useCallback((): AssistantPageContext => {
    return {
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
    };
  }, [pathname]);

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

      const nextUserMessage: AssistantTranscriptMessage = {
        id: nextId("user"),
        role: "user",
        content: trimmed,
      };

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
      setMessages((current) => [...current, nextUserMessage]);
      setInput("");

      try {
        const context = bridge
          ? await bridge.getContext()
          : buildGlobalContext();
        const response = await api.assistantRespond({
          messages: [...messages, nextUserMessage].map(
            ({ role, content: text }) => ({
              role,
              content: text,
            }),
          ),
          confirmationDecision: confirmationDecision ?? null,
          context: {
            ...context,
            metadata: {
              ...(context.metadata ?? {}),
              ...(referenced.length > 0 ? { mentions: referenced } : {}),
              assistant_uploads: uploadedFiles.map((file) => ({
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
          pendingConfirmation,
        });

        await handleResponse(response);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Assistant request failed";
        toast.error("Assistant request failed", {
          description: message,
        });
        setMessages((current) => [
          ...current,
          {
            id: nextId("assistant"),
            role: "assistant",
            content: `I hit an error while calling the assistant workflow.\n\n${message}`,
          },
        ]);
      } finally {
        setSubmitting(false);
      }
    },
    [
      bridge,
      buildGlobalContext,
      handleResponse,
      messages,
      pendingConfirmation,
      setMessages,
      setPendingConfirmation,
      uploadedFiles,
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
        outcome = `The run could not be started: ${
          error instanceof Error ? error.message : "unknown error"
        }`;
      } finally {
        setSubmitting(false);
      }
      await sendMessage(`Result of the run you asked for:\n\n${outcome}`);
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
        outcome = `Could not save the Data Product: ${
          error instanceof Error ? error.message : "unknown error"
        }`;
      } finally {
        setSubmitting(false);
      }
      await sendMessage(`Result of saving the Data Product:\n\n${outcome}`);
      return;
    }
    await sendMessage("Confirm", "confirm");
  }, [bridge, pendingConfirmation, sendMessage, setPendingConfirmation]);

  const cancelConfirmation = React.useCallback(() => {
    setPendingConfirmation(null);
    toast("Assistant action cancelled");
  }, [setPendingConfirmation]);

  const triggerUpload = React.useCallback(() => {
    uploadInputRef.current?.click();
  }, []);

  const handleFileUpload = React.useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) {
        return;
      }

      setUploadingFile(true);
      try {
        const parsed = await api.assistantParseUpload(file, file.name);
        setUploadedFiles((current) => [...current, parsed].slice(-5));
        setMessages((current) => [
          ...current,
          {
            id: nextId("assistant"),
            role: "assistant",
            content: `Attached "${parsed.fileName}" (${formatBytes(parsed.bytes)}). ${parsed.summary}`,
          },
        ]);
        toast.success(`Uploaded ${parsed.fileName}`, {
          description: parsed.summary,
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Failed to parse uploaded file";
        toast.error("File upload failed", {
          description: message,
        });
      } finally {
        setUploadingFile(false);
      }
    },
    [setMessages, setUploadedFiles],
  );

  // Provider assignment is the Assistant enablement switch. Pages with a
  // bridge can veto via canOpen; pages without one use the global context.
  const providerConfigured = Boolean(settings.aiProviderConfigId);
  const active =
    (bridge ? bridge.canOpen : true) && providerConfigured && canUseAgent;

  const contextMeta = React.useMemo(() => {
    if (!active) {
      return null;
    }

    return assistantContexts[bridge?.contextKey ?? "app.global"];
  }, [active, bridge]);
  const introMessage =
    contextMeta?.summary?.trim() ||
    "Use the assistant to patch the current page and confirm MCP actions.";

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

  // Chat-side uploads exist so the assistant can read a spreadsheet you are
  // asking questions *about*. On a source page that is the wrong door: the
  // page's own uploader puts the file where the connector will find it.
  const supportsUpload =
    bridge?.contextKey !== "source.create" &&
    bridge?.contextKey !== "source.edit" &&
    bridge?.contextKey !== "data-product.create" &&
    bridge?.contextKey !== "data-product.edit";

  const formattedUploads = React.useMemo(
    () =>
      supportsUpload
        ? uploadedFiles.map((file, index) => ({
            id: `${file.fileName}-${index}`,
            label: `${file.fileName} · ${formatBytes(file.bytes)}`,
          }))
        : [],
    [supportsUpload, uploadedFiles],
  );

  const threadList = React.useMemo(
    () =>
      threads.map((thread) => ({
        id: thread.id,
        title: thread.title,
      })),
    [threads],
  );

  const title = contextMeta?.title ?? "Assistant";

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
      messages,
      pendingConfirmation,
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
      messages,
      pendingConfirmation,
      input,
      submitting,
      uploadingFile,
      formattedUploads,
      supportsUpload,
      mentions,
      threadList,
      activeThreadId,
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
            title={title}
            messages={messages}
            pendingConfirmation={pendingConfirmation}
            onConfirm={() => void confirmPending()}
            onCancelConfirmation={cancelConfirmation}
            input={input}
            onInputChange={setInput}
            onSend={() => void sendMessage(input)}
            canSend={active && !submitting && Boolean(input.trim())}
            disabled={!active || submitting}
            submitting={submitting}
            placeholder={
              active
                ? "Describe what you want built. Type @ to reference a cell, an uploaded file or a detector…"
                : "Assistant is unavailable for this page."
            }
            uploadedFiles={formattedUploads}
            // A source page has its own uploader, whose files the connector can
            // actually read. A second button here uploaded into the chat
            // instead, which looked identical and did something else.
            onUploadClick={supportsUpload ? triggerUpload : undefined}
            uploadDisabled={!active || submitting || uploadingFile}
            uploadingFile={uploadingFile}
            footerNote={
              active ? undefined : "Enable AI in settings to activate the assistant."
            }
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
