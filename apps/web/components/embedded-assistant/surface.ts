import type {
  AssistantPageContextInput,
  AssistantSurface,
  AssistantUiAction,
} from "@workspace/schemas/assistant";

/** A next move offered under the latest answer (or the greeting). */
export type EmbeddedSuggestion = {
  id: string;
  label: string;
  /** A question to ask, or a change to ask for: it is shown as one or the other. */
  kind: "question" | "change";
  /** Put this in the composer for the person to finish, instead of sending the label. */
  prefill?: string;
};

/**
 * What a page supplies to have a chat about what it shows. The page owns the
 * chat (through `useEmbeddedAssistant`) and shows it over itself with
 * `EmbeddedAssistantOverlay`; any control on the page may open it or ask it
 * something through the session. Nothing is registered globally.
 *
 * Values (`title`, `greeting`, `fingerprint`, …) are read on every render, so
 * they must say what the page shows right now. Functions may read the page
 * through refs: they are called at the moment of asking or applying.
 */
export interface EmbeddedSurface {
  surface: AssistantSurface;
  /** What the chat is about: an id once it is saved, null while it is a draft. */
  subject: string | null;
  /**
   * A draft's own key, so its chat can move along when it is saved
   * (`carryDraftChat` in `lib/assistant-chats`).
   */
  draftKey?: string;
  /** The strip on top: what is open, and a word about its state. */
  title: string;
  state?: string;
  /** Whether the person may change what the chat is about. */
  canEdit: boolean;
  /**
   * Said first, from what the page shows now, with moves to offer. The moves
   * also stand in after an answer that offers none of its own.
   */
  greeting: { text: string; suggestions: EmbeddedSuggestion[] };
  /** Changes when the page changes in a way the chat should notice. */
  fingerprint: string;
  /** The SQL on the page now: a proposal's query is shown against it. */
  currentSql?: string;
  /** The notebook on the page now, as `notebookText` writes it. */
  currentCode?: string;
  /** What the model is told about the page. */
  getContext: () =>
    AssistantPageContextInput | Promise<AssistantPageContextInput>;
  /** Puts one proposed change on the page; may say what it did (a save). */
  applyAction: (action: AssistantUiAction) => Promise<string | void>;
  /** The parts a change touches, as they are now, so it can be undone. */
  snapshotFor?: (actions: AssistantUiAction[]) => unknown;
  restoreSnapshot?: (state: unknown) => Promise<void> | void;
  /** A proposal in the page's own words, where fields and SQL do not say it. */
  describeProposal?: (actions: readonly AssistantUiAction[]) => {
    fields: { label: string; value: string }[];
    check?: { status: "passed" | "failed" | "skipped"; text: string };
  } | null;
  /** The page's own label for a field the chat may change. */
  fieldLabel?: (path: string) => string | null;
}
