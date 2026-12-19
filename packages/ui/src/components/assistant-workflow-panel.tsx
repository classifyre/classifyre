"use client";

import * as React from "react";
import {
  Bot,
  Check,
  Loader2,
  MessageSquarePlus,
  Redo2,
  Send,
  Undo2,
  Upload,
  X,
} from "lucide-react";

import { cn } from "../lib/utils";
import { Badge } from "./badge";
import { Button } from "./button";
import { Textarea } from "./textarea";

export type AssistantPanelAttachment = {
  kind?: string;
  title: string;
  payload: unknown;
};

export type AssistantPanelToolCall = {
  name: string;
  status: string;
};

/**
 * A change to the page the assistant proposes. It is shown in full before
 * anything happens: the person says yes to it, says no and explains, or — once
 * it is applied — takes it back and brings it forward again.
 */
export type AssistantPanelProposal = {
  status: "pending" | "applied" | "declined" | "undone";
  sql: string | null;
  fields: { label: string; value: string }[];
  /** Applying it opens another page instead of changing this one. */
  opensDesigner?: boolean;
  /** This is the newest applied change, so it is the one Undo reaches. */
  canUndo: boolean;
  /** This is the next change Redo brings back. */
  canRedo: boolean;
};

export type AssistantPanelMessage = {
  id: string;
  role: "assistant" | "user";
  content: string;
  attachments?: AssistantPanelAttachment[];
  toolCalls?: AssistantPanelToolCall[];
  proposal?: AssistantPanelProposal;
};

export type AssistantPanelHistory = {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

/**
 * Every word the panel itself says (what the assistant and the person say is
 * passed in). English by default; a host that translates passes its own.
 */
export type AssistantPanelLabels = {
  undoLast: string;
  redoLast: string;
  newChat: string;
  chats: (count: number) => string;
  current: string;
  closeAssistant: string;
  draftToOpen: string;
  proposedChange: string;
  status: Record<AssistantPanelProposal["status"], string>;
  yesOpen: string;
  yesApply: string;
  noChange: string;
  undo: string;
  redo: string;
  confirmationRequired: string;
  confirm: string;
  cancel: string;
  upload: string;
  uploading: string;
  send: string;
  processing: string;
};

export const DEFAULT_ASSISTANT_PANEL_LABELS: AssistantPanelLabels = {
  undoLast: "Undo the last applied change",
  redoLast: "Bring back the change you undid",
  newChat: "New chat",
  chats: (count) => `Chats (${count})`,
  current: "current",
  closeAssistant: "Close assistant",
  draftToOpen: "Draft to open",
  proposedChange: "Proposed change",
  status: {
    pending: "Proposed — not applied yet",
    applied: "Applied",
    declined: "Not applied",
    undone: "Undone",
  },
  yesOpen: "Yes, open it",
  yesApply: "Yes, apply",
  noChange: "No, change it",
  undo: "Undo",
  redo: "Redo",
  confirmationRequired: "Confirmation required",
  confirm: "Confirm",
  cancel: "Cancel",
  upload: "Upload",
  uploading: "Uploading...",
  send: "Send",
  processing: "Processing",
};

export type AssistantPanelPendingConfirmation = {
  title: string;
  detail: string;
};

export type AssistantPanelUploadedFile = {
  id: string;
  label: string;
};

/**
 * One thing the user can point the assistant at with "@".
 *
 * `token` is what gets inserted into the message ("@cell:2"); `group` only
 * drives the heading the option is listed under. The panel does not know what
 * a cell or a detector is — the page that owns them supplies these.
 */
export type AssistantPanelMention = {
  token: string;
  label: string;
  hint?: string;
  group: string;
};

export type AssistantPanelThread = {
  id: string;
  title: string;
};

/** How far back from the caret a mention token may start. */
const MENTION_MAX_LENGTH = 64;

/**
 * The "@..." the caret currently sits inside, or null.
 *
 * A mention starts at an "@" that follows the start of the text or whitespace,
 * and runs to the caret with no whitespace in between — so "email @ me" and a
 * finished "@cell:2 now" both close the menu, while "@cel" keeps it open.
 */
export function activeMentionQuery(
  value: string,
  caret: number,
): { start: number; query: string } | null {
  const from = Math.max(0, caret - MENTION_MAX_LENGTH);
  const slice = value.slice(from, caret);
  const at = slice.lastIndexOf("@");
  if (at === -1) {
    return null;
  }
  const start = from + at;
  const before = start === 0 ? "" : value[start - 1];
  if (before && !/\s/.test(before)) {
    return null;
  }
  const query = value.slice(start + 1, caret);
  if (/\s/.test(query)) {
    return null;
  }
  return { start, query };
}

/** Mentions matching what has been typed after the "@", best-effort substring. */
export function filterMentions(
  mentions: readonly AssistantPanelMention[],
  query: string,
): AssistantPanelMention[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return mentions.slice(0, 40);
  }
  return mentions
    .filter((mention) =>
      `${mention.token} ${mention.label}`.toLowerCase().includes(needle),
    )
    .slice(0, 40);
}

type AssistantWorkflowPanelProps = {
  title: string;
  subtitle?: string;
  messages: readonly AssistantPanelMessage[];
  pendingConfirmation?: AssistantPanelPendingConfirmation | null;
  onConfirm?: () => void;
  onCancelConfirmation?: () => void;
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  canSend: boolean;
  disabled?: boolean;
  submitting?: boolean;
  placeholder: string;
  footerNote?: React.ReactNode;
  uploadedFiles?: readonly AssistantPanelUploadedFile[];
  onUploadClick?: () => void;
  uploadDisabled?: boolean;
  uploadingFile?: boolean;
  onClose?: () => void;
  className?: string;
  headerClassName?: string;
  /** Things the user can reference with "@". Omit to disable the menu. */
  mentions?: readonly AssistantPanelMention[];
  /** Past conversations in this context. Omit to hide the thread controls. */
  threads?: readonly AssistantPanelThread[];
  activeThreadId?: string | null;
  onNewThread?: () => void;
  onSelectThread?: (id: string) => void;
  /** Yes to a proposed change (also Redo, once it was undone). */
  onApplyProposal?: (messageId: string) => void;
  /** No to a proposed change: nothing is applied and the person says why. */
  onDeclineProposal?: (messageId: string) => void;
  onUndoProposal?: (messageId: string) => void;
  /** Back and forward over the changes applied from this chat. */
  history?: AssistantPanelHistory;
  /** The panel's own words; whatever is left out stays English. */
  labels?: Partial<AssistantPanelLabels>;
};

export function AssistantWorkflowPanel({
  title,
  subtitle,
  messages,
  pendingConfirmation = null,
  onConfirm,
  onCancelConfirmation,
  input,
  onInputChange,
  onSend,
  canSend,
  disabled = false,
  submitting = false,
  placeholder,
  footerNote,
  uploadedFiles = [],
  onUploadClick,
  uploadDisabled = false,
  uploadingFile = false,
  onClose,
  className,
  headerClassName,
  mentions,
  threads,
  activeThreadId = null,
  onNewThread,
  onSelectThread,
  onApplyProposal,
  onDeclineProposal,
  onUndoProposal,
  history,
  labels: labelOverrides,
}: AssistantWorkflowPanelProps) {
  const labels = React.useMemo(
    () => ({ ...DEFAULT_ASSISTANT_PANEL_LABELS, ...labelOverrides }),
    [labelOverrides],
  );
  const messagesScrollRef = React.useRef<HTMLDivElement | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [caret, setCaret] = React.useState(0);
  const [mentionOpen, setMentionOpen] = React.useState(false);
  const [highlighted, setHighlighted] = React.useState(0);
  const [threadsOpen, setThreadsOpen] = React.useState(false);

  const mentionQuery =
    mentions && mentions.length > 0 && mentionOpen
      ? activeMentionQuery(input, caret)
      : null;
  const mentionMatches = React.useMemo(
    () =>
      mentionQuery ? filterMentions(mentions ?? [], mentionQuery.query) : [],
    [mentionQuery, mentions],
  );
  const mentionActive = mentionMatches.length > 0;

  React.useEffect(() => {
    setHighlighted(0);
  }, [mentionQuery?.query]);

  /** Swap the "@..." under the caret for the chosen token, then keep typing. */
  const insertMention = React.useCallback(
    (mention: AssistantPanelMention) => {
      if (!mentionQuery) {
        return;
      }
      const next = `${input.slice(0, mentionQuery.start)}${mention.token} ${input.slice(caret)}`;
      const nextCaret = mentionQuery.start + mention.token.length + 1;
      onInputChange(next);
      setMentionOpen(false);
      requestAnimationFrame(() => {
        const element = inputRef.current;
        if (!element) {
          return;
        }
        element.focus();
        element.setSelectionRange(nextCaret, nextCaret);
        setCaret(nextCaret);
      });
    },
    [caret, input, mentionQuery, onInputChange],
  );

  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const container = messagesScrollRef.current;
      if (!container) {
        return;
      }

      container.scrollTo({
        top: container.scrollHeight,
        behavior: messages.length > 1 ? "smooth" : "auto",
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [messages]);

  return (
    <section
      className={cn(
        "flex h-full min-h-0 flex-col overflow-hidden rounded-[8px] border-2 border-border bg-card text-card-foreground ",
        className,
      )}
    >
      <header
        className={cn(
          "shrink-0 border-b-2 border-border bg-foreground px-4 py-3 text-primary-foreground",
          headerClassName,
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border border-primary-foreground/45 bg-primary-foreground/10">
                <Bot className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-[0.08em]">
                  {title}
                </h3>
                {subtitle ? (
                  <p className="text-[11px] uppercase tracking-[0.14em] text-primary-foreground/60">
                    {subtitle}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {history && (history.canUndo || history.canRedo) ? (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="rounded-[4px] border border-primary-foreground/30 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground disabled:opacity-40"
                  onClick={history.onUndo}
                  disabled={!history.canUndo || submitting}
                  title={labels.undoLast}
                  data-testid="assistant-history-undo"
                >
                  <Undo2 className="h-4 w-4" />
                  <span className="sr-only">{labels.undoLast}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="rounded-[4px] border border-primary-foreground/30 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground disabled:opacity-40"
                  onClick={history.onRedo}
                  disabled={!history.canRedo || submitting}
                  title={labels.redoLast}
                  data-testid="assistant-history-redo"
                >
                  <Redo2 className="h-4 w-4" />
                  <span className="sr-only">{labels.redoLast}</span>
                </Button>
              </>
            ) : null}
            {onNewThread ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="rounded-[4px] border border-primary-foreground/30 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
                onClick={() => {
                  setThreadsOpen(false);
                  onNewThread();
                }}
                title={labels.newChat}
                data-testid="assistant-new-thread"
              >
                <MessageSquarePlus className="h-4 w-4" />
                <span className="sr-only">{labels.newChat}</span>
              </Button>
            ) : null}
            {threads && threads.length > 1 && onSelectThread ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-[4px] border border-primary-foreground/30 px-2 font-mono text-[10px] uppercase tracking-[0.14em] text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
                onClick={() => setThreadsOpen((open) => !open)}
                data-testid="assistant-threads-toggle"
              >
                {labels.chats(threads.length)}
              </Button>
            ) : null}
            {onClose ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="rounded-[4px] border border-primary-foreground/30 text-primary-foreground hover:bg-primary-foreground/15 hover:text-primary-foreground"
                onClick={onClose}
              >
                <X className="h-4 w-4" />
                <span className="sr-only">{labels.closeAssistant}</span>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      {threadsOpen && threads && onSelectThread ? (
        <div
          className="max-h-40 shrink-0 overflow-y-auto border-b-2 border-border bg-muted/40"
          data-testid="assistant-thread-list"
        >
          {threads.map((thread) => (
            <button
              key={thread.id}
              type="button"
              onClick={() => {
                onSelectThread(thread.id);
                setThreadsOpen(false);
              }}
              className={cn(
                "flex w-full items-center justify-between gap-2 border-b border-border/60 px-4 py-2 text-left text-xs last:border-b-0 hover:bg-accent hover:text-accent-foreground",
                thread.id === activeThreadId && "bg-accent/60 font-semibold",
              )}
              data-testid={`assistant-thread-${thread.id}`}
            >
              <span className="truncate">{thread.title}</span>
              {thread.id === activeThreadId ? (
                <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
                  {labels.current}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      <div className="assistant-window-body flex min-h-0 flex-1 flex-col">
        <div
          ref={messagesScrollRef}
          className="assistant-scroll-area min-h-0 flex-1 overflow-y-auto px-4 py-4"
        >
          <div className="space-y-3 pr-1">
            {messages.map((message) => (
              <div
                key={message.id}
                className={cn(
                  "flex",
                  message.role === "user" ? "justify-end" : "justify-start",
                )}
              >
                <div
                  className={cn(
                    "min-w-0 max-w-[92%] rounded-[6px] border-2 px-4 py-3 ",
                    message.role === "user"
                      ? "border-black bg-foreground text-primary-foreground"
                      : "border-border bg-card",
                  )}
                >
                  <div className="whitespace-pre-wrap text-sm leading-6 break-words [overflow-wrap:anywhere]">
                    {message.content}
                  </div>

                  {message.proposal ? (
                    <div
                      className="mt-3 rounded-[4px] border-2 border-border bg-background px-3 py-2"
                      data-testid="assistant-proposal"
                      data-status={message.proposal.status}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
                          {message.proposal.opensDesigner
                            ? labels.draftToOpen
                            : labels.proposedChange}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn(
                            "rounded-[4px] border-black font-mono text-[10px]",
                            message.proposal.status === "applied" &&
                              "bg-accent text-accent-foreground",
                          )}
                        >
                          {labels.status[message.proposal.status]}
                        </Badge>
                      </div>
                      {message.proposal.sql ? (
                        <pre
                          className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-[4px] border border-border bg-muted/40 p-2 font-mono text-[11px] leading-5"
                          data-testid="assistant-proposal-sql"
                        >
                          {message.proposal.sql}
                        </pre>
                      ) : null}
                      {message.proposal.fields.length > 0 ? (
                        <dl className="mt-2 space-y-1.5 text-xs">
                          {/* Label above value: the panel can be narrow. */}
                          {message.proposal.fields.map((field) => (
                            <div key={field.label} className="min-w-0">
                              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                                {field.label}
                              </dt>
                              <dd className="min-w-0 break-words [overflow-wrap:anywhere]">
                                {field.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {message.proposal.status === "pending" ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => onApplyProposal?.(message.id)}
                              disabled={submitting || !onApplyProposal}
                              className="h-auto min-h-8 max-w-full whitespace-normal rounded-[4px] border-2 border-black bg-foreground text-primary-foreground"
                              data-testid="assistant-proposal-apply"
                            >
                              <Check className="mr-1.5 h-3.5 w-3.5" />
                              {message.proposal.opensDesigner
                                ? labels.yesOpen
                                : labels.yesApply}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                onDeclineProposal?.(message.id);
                                inputRef.current?.focus();
                              }}
                              disabled={submitting || !onDeclineProposal}
                              className="h-auto min-h-8 max-w-full whitespace-normal rounded-[4px] border-2 border-black bg-background"
                              data-testid="assistant-proposal-decline"
                            >
                              <X className="mr-1.5 h-3.5 w-3.5" />
                              {labels.noChange}
                            </Button>
                          </>
                        ) : null}
                        {message.proposal.canUndo ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onUndoProposal?.(message.id)}
                            disabled={submitting || !onUndoProposal}
                            className="h-auto min-h-8 max-w-full whitespace-normal rounded-[4px] border-2 border-black bg-background"
                            data-testid="assistant-proposal-undo"
                          >
                            <Undo2 className="mr-1.5 h-3.5 w-3.5" />
                            {labels.undo}
                          </Button>
                        ) : null}
                        {message.proposal.canRedo ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onApplyProposal?.(message.id)}
                            disabled={submitting || !onApplyProposal}
                            className="h-auto min-h-8 max-w-full whitespace-normal rounded-[4px] border-2 border-black bg-background"
                            data-testid="assistant-proposal-redo"
                          >
                            <Redo2 className="mr-1.5 h-3.5 w-3.5" />
                            {labels.redo}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  {message.attachments?.map((attachment) => (
                    <div
                      key={`${message.id}-${attachment.kind ?? attachment.title}`}
                      className="mt-3 rounded-[4px] border-2 border-border bg-background px-3 py-2"
                    >
                      <div className="text-[11px] font-mono uppercase tracking-[0.16em] text-muted-foreground">
                        {attachment.title}
                      </div>
                      <pre className="mt-2 overflow-x-auto text-xs leading-5 text-foreground/80">
                        {JSON.stringify(attachment.payload, null, 2)}
                      </pre>
                    </div>
                  ))}

                  {message.toolCalls?.length ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {message.toolCalls.map((toolCall) => (
                        <Badge
                          key={`${message.id}-${toolCall.name}`}
                          variant="outline"
                          className="rounded-[4px] border-black font-mono text-[10px]"
                        >
                          {toolCall.name}: {toolCall.status}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>

        {pendingConfirmation ? (
          <div className="shrink-0 border-t-2 border-border px-4 py-4">
            <div className="rounded-[6px] border-2 border-black bg-[var(--color-accent)] px-4 py-3 text-[var(--color-accent-foreground)]">
              <div className="text-[11px] font-mono uppercase tracking-[0.16em]">
                {labels.confirmationRequired}
              </div>
              <div className="mt-1 text-sm font-semibold">
                {pendingConfirmation.title}
              </div>
              <div className="mt-1 text-sm opacity-80">
                {pendingConfirmation.detail}
              </div>
              <div className="mt-3 flex gap-2">
                <Button
                  type="button"
                  onClick={onConfirm}
                  disabled={submitting || !onConfirm}
                  className="rounded-[4px] border-2 border-black bg-foreground text-primary-foreground"
                >
                  {labels.confirm}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={onCancelConfirmation}
                  disabled={submitting || !onCancelConfirmation}
                  className="rounded-[4px] border-2 border-black bg-background"
                >
                  {labels.cancel}
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        <div className="shrink-0 border-t-2 border-border px-4 py-4">
          <div className="space-y-3">
            <div className="relative">
              {mentionActive && mentionQuery ? (
                <div
                  className="absolute bottom-full left-0 z-10 mb-1 max-h-56 w-full overflow-y-auto rounded-[6px] border-2 border-black bg-popover text-popover-foreground"
                  data-testid="assistant-mention-menu"
                >
                  {mentionMatches.map((mention, index) => (
                    <button
                      key={mention.token}
                      type="button"
                      // Mouse-down, not click: a click fires after the textarea
                      // has already lost focus and moved the caret.
                      onMouseDown={(event) => {
                        event.preventDefault();
                        insertMention(mention);
                      }}
                      onMouseEnter={() => setHighlighted(index)}
                      className={cn(
                        "flex w-full flex-col items-start gap-0.5 border-b border-border/60 px-3 py-1.5 text-left last:border-b-0",
                        index === highlighted &&
                          "bg-accent text-accent-foreground",
                      )}
                      data-testid={`assistant-mention-${mention.token}`}
                    >
                      <span className="font-mono text-[11px]">
                        {mention.token}
                        <span className="ml-2 font-sans text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                          {mention.group}
                        </span>
                      </span>
                      <span className="truncate text-xs">{mention.label}</span>
                      {mention.hint ? (
                        <span className="truncate text-[10px] text-muted-foreground">
                          {mention.hint}
                        </span>
                      ) : null}
                    </button>
                  ))}
                </div>
              ) : null}
              <Textarea
                ref={inputRef}
                value={input}
                onChange={(event) => {
                  onInputChange(event.target.value);
                  setCaret(event.target.selectionStart ?? 0);
                  setMentionOpen(true);
                }}
                onSelect={(event) =>
                  setCaret(event.currentTarget.selectionStart ?? 0)
                }
                onBlur={() => setMentionOpen(false)}
                onKeyDown={(event) => {
                  // While the mention menu is up it owns the arrows, Enter/Tab
                  // and Escape; otherwise Enter still sends.
                  if (mentionActive) {
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setHighlighted(
                        (current) => (current + 1) % mentionMatches.length,
                      );
                      return;
                    }
                    if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setHighlighted(
                        (current) =>
                          (current - 1 + mentionMatches.length) %
                          mentionMatches.length,
                      );
                      return;
                    }
                    if (event.key === "Enter" || event.key === "Tab") {
                      const chosen = mentionMatches[highlighted];
                      if (chosen) {
                        event.preventDefault();
                        insertMention(chosen);
                        return;
                      }
                    }
                    if (event.key === "Escape") {
                      event.preventDefault();
                      setMentionOpen(false);
                      return;
                    }
                  }
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    onSend();
                  }
                }}
                disabled={disabled}
                placeholder={placeholder}
                className="min-h-[108px] rounded-[6px] border-2 border-black bg-background"
                data-testid="assistant-input"
              />
            </div>
            {uploadedFiles.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {uploadedFiles.map((file) => (
                  <Badge
                    key={file.id}
                    variant="outline"
                    className="rounded-[4px] border-border font-mono text-[10px]"
                  >
                    {file.label}
                  </Badge>
                ))}
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3">
              <div className="text-xs text-muted-foreground">{footerNote}</div>
              <div className="flex items-center gap-2">
                {onUploadClick ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onUploadClick}
                    disabled={uploadDisabled}
                    className="rounded-[4px] border-2 border-border bg-background"
                  >
                    {uploadingFile ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="mr-2 h-4 w-4" />
                    )}
                    {uploadingFile ? labels.uploading : labels.upload}
                  </Button>
                ) : null}
                {submitting ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled
                    className="rounded-[4px] border-2 border-border bg-background text-muted-foreground"
                  >
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {labels.processing}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  onClick={onSend}
                  disabled={!canSend}
                  className="rounded-[4px] border-2 border-black bg-foreground text-primary-foreground"
                >
                  <Send className="mr-2 h-4 w-4" />
                  {labels.send}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
