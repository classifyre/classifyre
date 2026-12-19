/**
 * What the assistant provider offers the pages: the bridge a page registers, and
 * the value the chat's own components read.
 */
import type {
  AssistantPageContext,
  AssistantPendingConfirmation,
  AssistantUiAction,
} from "@workspace/api-client";
import type { assistantContexts } from "@workspace/schemas/assistant";
import type { AssistantPanelMessage } from "@workspace/ui/components";
import type { AssistantMention } from "@/lib/assistant-transcript";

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
  /**
   * Takes what the given actions are about to change, so that applying them can
   * be undone from the chat. Omit it and a change cannot be undone.
   */
  snapshotFor?: (actions: AssistantUiAction[]) => unknown;
  /**
   * Which page this is (`data-product:<id>`), when it is one that can be
   * opened again. Set it, and a change applied here can still be undone after
   * a reload, on this same page; the snapshot must then be plain JSON.
   */
  pageId?: string | null;
  /** The page's own name for a field the assistant may change, if it has one. */
  fieldLabel?: (path: string) => string | null;
  /** Puts back what `snapshotFor` took. */
  restoreSnapshot?: (snapshot: unknown) => Promise<void> | void;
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
  messages: readonly AssistantPanelMessage[];
  pendingConfirmation: AssistantPendingConfirmation | null;
  /** Undo and redo over the changes applied from this chat, newest first. */
  history: {
    canUndo: boolean;
    canRedo: boolean;
    undo: () => void;
    redo: () => void;
  };
  applyProposal: (messageId: string) => Promise<void>;
  declineProposal: (messageId: string) => void;
  undoProposal: (messageId: string) => Promise<void>;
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
