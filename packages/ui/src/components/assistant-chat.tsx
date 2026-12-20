"use client";

import * as React from "react";
import {
  ArrowUp,
  Check,
  History,
  Plus,
  Redo2,
  Square,
  Undo2,
  X,
} from "lucide-react";

import { cn } from "../lib/utils";
import { Button } from "./button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "./dropdown-menu";

/**
 * The chat embedded in a page: a working column beside what it talks about,
 * not a window over it. It has no header of its own. A one-line strip says
 * what the chat is about; the greeting and the suggestions are the first
 * thing in the transcript; while an answer is worked out, its steps appear in
 * the transcript where the answer will land.
 *
 * It knows nothing of the page. The host passes every word (`labels`) and
 * decides what a suggestion or an Apply does.
 */

export type AssistantChatStep = {
  id: string;
  label: string;
  status: "running" | "done" | "failed";
};

export type AssistantChatDiffLine = {
  kind: "same" | "added" | "removed";
  text: string;
};

/** A change to the page the chat proposes, shown in full before anything happens. */
export type AssistantChatProposal = {
  status: "pending" | "applied" | "declined" | "undone";
  /** The query it puts on the page, line by line against what is there now. */
  sql: AssistantChatDiffLine[] | null;
  fields: { label: string; value: string }[];
  /** It saves the page instead of (or as well as) changing it. */
  save: "draft" | "publish" | null;
  /** What applying it reported, such as the outcome of a save. */
  outcome?: string;
  /** This is the newest applied change, so it is the one Undo reaches. */
  canUndo: boolean;
  /** This is the next change Redo brings back. */
  canRedo: boolean;
};

export type AssistantChatMessage = {
  id: string;
  role: "assistant" | "user";
  content: string;
  /** Said by the chat itself (stopped, not applied): quieter. */
  note?: boolean;
  /** The steps it took to get to this answer. */
  steps?: { label: string; status: "done" | "failed" }[];
  proposal?: AssistantChatProposal;
  /** The page changed between the answer before and this message. */
  pageChangedBefore?: boolean;
};

export type AssistantChatSuggestion = {
  id: string;
  label: string;
  onSelect: () => void;
};

export type AssistantChatEarlier = {
  id: string;
  title: string;
  /** When it was last written in, already formatted. */
  when: string;
};

export type AssistantChatLabels = {
  earlier: (count: number) => string;
  earlierHeading: string;
  newChat: string;
  proposedChange: string;
  status: Record<AssistantChatProposal["status"], string>;
  saveDraft: string;
  publish: string;
  apply: string;
  notThis: string;
  undo: string;
  redo: string;
  send: string;
  stop: string;
  thinking: string;
  steps: (count: number) => string;
  pageChanged: string;
};

export const DEFAULT_ASSISTANT_CHAT_LABELS: AssistantChatLabels = {
  earlier: (count) => `Earlier (${count})`,
  earlierHeading: "Earlier chats about this",
  newChat: "New chat",
  proposedChange: "Proposed change",
  status: {
    pending: "Not applied yet",
    applied: "Applied",
    declined: "Not applied",
    undone: "Undone",
  },
  saveDraft: "Save as draft",
  publish: "Publish",
  apply: "Apply",
  notThis: "Not this",
  undo: "Undo",
  redo: "Redo",
  send: "Send",
  stop: "Stop",
  thinking: "Reading the page",
  steps: (count) => (count === 1 ? "1 step" : `${count} steps`),
  pageChanged: "You changed the page since this answer",
};

export type AssistantChatProps = {
  /** What the chat is about, in the strip on top. */
  subject: string;
  /** A word after it, such as "draft". */
  subjectState?: string;
  earlier?: readonly AssistantChatEarlier[];
  onOpenEarlier?: (id: string) => void;
  /** Start over; omitted while there is nothing to start over from. */
  onNewChat?: () => void;
  /** Shown first, and with its suggestions only until the person writes. */
  greeting?: {
    text: string;
    suggestions: readonly AssistantChatSuggestion[];
  } | null;
  messages: readonly AssistantChatMessage[];
  /** An answer being worked out, with the steps so far. */
  working?: { steps: readonly AssistantChatStep[] } | null;
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onStop?: () => void;
  placeholder: string;
  disabled?: boolean;
  onApply?: (messageId: string) => void;
  onDecline?: (messageId: string) => void;
  onUndo?: (messageId: string) => void;
  labels?: Partial<AssistantChatLabels>;
  className?: string;
  /** Lets the host put the caret in the composer (after a prefill). */
  inputRef?: React.Ref<HTMLTextAreaElement>;
};

const ROW = "grid grid-cols-[6px_minmax(0,1fr)] gap-x-2.5";

/** The chat's own mark: a small square, pulsing while it works. */
function Mark({
  busy = false,
  quiet = false,
}: {
  busy?: boolean;
  quiet?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "mt-[9px] block size-1.5",
        quiet ? "bg-muted-foreground/50" : "bg-foreground",
        busy && "animate-pulse motion-reduce:animate-none",
      )}
    />
  );
}

function StepIcon({ status }: { status: AssistantChatStep["status"] }) {
  if (status === "done") {
    return (
      <Check aria-hidden className="size-3 shrink-0 text-muted-foreground" />
    );
  }
  if (status === "failed") {
    return <X aria-hidden className="size-3 shrink-0 text-destructive" />;
  }
  return (
    <span
      aria-hidden
      className="mx-[2px] block size-2 shrink-0 border border-foreground animate-pulse motion-reduce:animate-none"
    />
  );
}

function StepList({
  steps,
}: {
  steps: readonly {
    id?: string;
    label: string;
    status: AssistantChatStep["status"];
  }[];
}) {
  return (
    <ol className="space-y-1">
      {steps.map((step, index) => (
        <li
          key={step.id ?? index}
          className={cn(
            "flex items-center gap-2 text-xs leading-5",
            step.status === "running"
              ? "text-foreground"
              : "text-muted-foreground",
          )}
          data-testid="assistant-step"
          data-status={step.status}
        >
          <StepIcon status={step.status} />
          <span className="min-w-0 truncate">{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

function SqlDiff({ lines }: { lines: readonly AssistantChatDiffLine[] }) {
  return (
    <pre
      className="max-h-56 overflow-auto bg-muted/40 py-1.5 font-mono text-[11px] leading-5"
      data-testid="assistant-proposal-sql"
    >
      {lines.map((line, index) => (
        <div
          key={index}
          className={cn(
            "grid grid-cols-[1.25rem_minmax(0,1fr)] whitespace-pre-wrap break-words pr-2",
            line.kind === "added" &&
              "bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
            line.kind === "removed" && "bg-destructive/10 text-destructive",
          )}
          data-kind={line.kind}
        >
          <span aria-hidden className="select-none text-center opacity-60">
            {line.kind === "added" ? "+" : line.kind === "removed" ? "−" : ""}
          </span>
          <span>{line.text || " "}</span>
        </div>
      ))}
    </pre>
  );
}

function Proposal({
  id,
  proposal,
  labels,
  disabled,
  onApply,
  onDecline,
  onUndo,
}: {
  id: string;
  proposal: AssistantChatProposal;
  labels: AssistantChatLabels;
  disabled: boolean;
  onApply?: (id: string) => void;
  onDecline?: (id: string) => void;
  onUndo?: (id: string) => void;
}) {
  const settled =
    proposal.status === "declined" || proposal.status === "undone";
  return (
    <div
      className={cn(
        "mt-2.5 overflow-hidden rounded-[4px] border-2 border-border bg-background",
        settled && "opacity-70",
      )}
      data-testid="assistant-proposal"
      data-status={proposal.status}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-1.5 text-xs">
        <span className="font-medium">
          {proposal.save && !proposal.sql && proposal.fields.length === 0
            ? proposal.save === "publish"
              ? labels.publish
              : labels.saveDraft
            : labels.proposedChange}
        </span>
        <span
          className={cn(
            "flex items-center gap-1",
            proposal.status === "applied"
              ? "text-foreground"
              : "text-muted-foreground",
          )}
        >
          {proposal.status === "applied" ? (
            <Check aria-hidden className="size-3" />
          ) : null}
          {labels.status[proposal.status]}
        </span>
      </div>
      {proposal.sql ? <SqlDiff lines={proposal.sql} /> : null}
      {proposal.fields.length > 0 ? (
        <dl className="space-y-1.5 px-2.5 py-2 text-xs">
          {proposal.fields.map((field, index) => (
            <div key={`${field.label}-${index}`} className="min-w-0">
              <dt className="text-muted-foreground">{field.label}</dt>
              <dd className="min-w-0 break-words [overflow-wrap:anywhere]">
                {field.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {proposal.save && (proposal.sql || proposal.fields.length > 0) ? (
        <p className="px-2.5 pb-2 text-xs">
          {proposal.save === "publish" ? labels.publish : labels.saveDraft}
        </p>
      ) : null}
      {proposal.outcome ? (
        <p className="border-t border-border px-2.5 py-1.5 text-xs text-muted-foreground">
          {proposal.outcome}
        </p>
      ) : null}
      {proposal.status === "pending" || proposal.canUndo || proposal.canRedo ? (
        <div className="flex flex-wrap gap-1.5 border-t border-border px-2.5 py-2">
          {proposal.status === "pending" ? (
            <>
              <Button
                type="button"
                size="sm"
                className="h-7 rounded-[4px] px-2.5 text-xs"
                onClick={() => onApply?.(id)}
                disabled={disabled || !onApply}
                data-testid="assistant-proposal-apply"
              >
                <Check aria-hidden className="mr-1 size-3.5" />
                {labels.apply}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 rounded-[4px] px-2.5 text-xs"
                onClick={() => onDecline?.(id)}
                disabled={disabled || !onDecline}
                data-testid="assistant-proposal-decline"
              >
                {labels.notThis}
              </Button>
            </>
          ) : null}
          {proposal.canUndo ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-[4px] px-2.5 text-xs"
              onClick={() => onUndo?.(id)}
              disabled={disabled || !onUndo}
              data-testid="assistant-proposal-undo"
            >
              <Undo2 aria-hidden className="mr-1 size-3.5" />
              {labels.undo}
            </Button>
          ) : null}
          {proposal.canRedo ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-[4px] px-2.5 text-xs"
              onClick={() => onApply?.(id)}
              disabled={disabled || !onApply}
              data-testid="assistant-proposal-redo"
            >
              <Redo2 aria-hidden className="mr-1 size-3.5" />
              {labels.redo}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Lines of text the composer grows to before it scrolls. */
const COMPOSER_MAX_HEIGHT = 144;

export function AssistantChat({
  subject,
  subjectState,
  earlier = [],
  onOpenEarlier,
  onNewChat,
  greeting = null,
  messages,
  working = null,
  input,
  onInputChange,
  onSend,
  onStop,
  placeholder,
  disabled = false,
  onApply,
  onDecline,
  onUndo,
  labels: labelOverrides,
  className,
  inputRef,
}: AssistantChatProps) {
  const labels = React.useMemo(
    () => ({ ...DEFAULT_ASSISTANT_CHAT_LABELS, ...labelOverrides }),
    [labelOverrides],
  );
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const ownInputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const setInputRef = React.useCallback(
    (element: HTMLTextAreaElement | null) => {
      ownInputRef.current = element;
      if (typeof inputRef === "function") inputRef(element);
      else if (inputRef)
        (
          inputRef as React.MutableRefObject<HTMLTextAreaElement | null>
        ).current = element;
    },
    [inputRef],
  );
  const busy = working !== null;
  const wrote = messages.some((message) => message.role === "user");

  // Follow the conversation: a new message, a new step.
  const stepCount = working?.steps.length ?? -1;
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const container = scrollRef.current;
      if (!container) return;
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [messages.length, stepCount]);

  // The composer grows with what is typed, up to a few lines.
  React.useLayoutEffect(() => {
    const element = ownInputRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, COMPOSER_MAX_HEIGHT)}px`;
  }, [input]);

  const canSend = !disabled && !busy && input.trim().length > 0;

  return (
    <section
      className={cn(
        "flex h-full min-h-0 flex-col bg-background text-foreground",
        className,
      )}
      data-testid="assistant-chat"
    >
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border/60 pl-3 pr-1.5 text-xs">
        <span
          className="min-w-0 flex-1 truncate"
          data-testid="assistant-subject"
        >
          <span className="font-medium">{subject}</span>
          {subjectState ? (
            <span className="text-muted-foreground"> · {subjectState}</span>
          ) : null}
        </span>
        {earlier.length > 0 && onOpenEarlier ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 rounded-[4px] px-2 text-xs text-muted-foreground"
                disabled={busy}
                data-testid="assistant-earlier"
              >
                <History aria-hidden className="mr-1 size-3.5" />
                {labels.earlier(earlier.length)}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72 rounded-[4px]">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                {labels.earlierHeading}
              </DropdownMenuLabel>
              {earlier.map((thread) => (
                <DropdownMenuItem
                  key={thread.id}
                  onSelect={() => onOpenEarlier(thread.id)}
                  className="flex items-baseline justify-between gap-3 text-xs"
                  data-testid={`assistant-earlier-${thread.id}`}
                >
                  <span className="min-w-0 truncate">{thread.title}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {thread.when}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {onNewChat ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 rounded-[4px] text-muted-foreground"
            onClick={onNewChat}
            disabled={busy}
            title={labels.newChat}
            aria-label={labels.newChat}
            data-testid="assistant-new-chat"
          >
            <Plus aria-hidden className="size-3.5" />
          </Button>
        ) : null}
      </div>

      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3"
        data-testid="assistant-log"
      >
        {greeting ? (
          <div className={ROW} data-testid="assistant-greeting">
            <Mark />
            <div className="min-w-0">
              <p className="whitespace-pre-wrap text-sm leading-6">
                {greeting.text}
              </p>
              {!wrote && greeting.suggestions.length > 0 ? (
                <ul
                  className="mt-2.5 divide-y divide-border overflow-hidden rounded-[4px] border border-border"
                  data-testid="assistant-suggestions"
                >
                  {greeting.suggestions.map((suggestion) => (
                    <li key={suggestion.id}>
                      <button
                        type="button"
                        onClick={suggestion.onSelect}
                        disabled={disabled || busy}
                        className="block w-full px-2.5 py-2 text-left text-sm leading-5 outline-none transition-colors hover:bg-muted focus-visible:bg-muted disabled:opacity-50"
                        data-testid={`assistant-suggestion-${suggestion.id}`}
                      >
                        {suggestion.label}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        ) : null}

        {messages.map((message) => (
          <React.Fragment key={message.id}>
            {message.pageChangedBefore ? (
              <div
                className="flex items-center gap-2 text-[11px] text-muted-foreground"
                data-testid="assistant-page-changed"
              >
                <span aria-hidden className="h-px flex-1 bg-border" />
                {labels.pageChanged}
                <span aria-hidden className="h-px flex-1 bg-border" />
              </div>
            ) : null}
            {message.role === "user" ? (
              <div
                className="flex justify-end"
                data-testid="assistant-message"
                data-role="user"
              >
                <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-[4px] bg-muted px-3 py-2 text-sm leading-6 [overflow-wrap:anywhere]">
                  {message.content}
                </p>
              </div>
            ) : (
              <div
                className={ROW}
                data-testid="assistant-message"
                data-role="assistant"
              >
                <Mark quiet={message.note} />
                <div className="min-w-0">
                  {message.steps?.length ? (
                    <details className="group mb-1">
                      <summary className="cursor-pointer list-none text-[11px] text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                        {labels.steps(message.steps.length)}
                      </summary>
                      <div className="mt-1">
                        <StepList steps={message.steps} />
                      </div>
                    </details>
                  ) : null}
                  <p
                    className={cn(
                      "whitespace-pre-wrap break-words leading-6 [overflow-wrap:anywhere]",
                      message.note
                        ? "text-xs text-muted-foreground"
                        : "text-sm",
                    )}
                  >
                    {message.content}
                  </p>
                  {message.proposal ? (
                    <Proposal
                      id={message.id}
                      proposal={message.proposal}
                      labels={labels}
                      disabled={disabled || busy}
                      onApply={onApply}
                      onDecline={(id) => {
                        onDecline?.(id);
                        ownInputRef.current?.focus();
                      }}
                      onUndo={onUndo}
                    />
                  ) : null}
                </div>
              </div>
            )}
          </React.Fragment>
        ))}

        {working ? (
          <div className={ROW} data-testid="assistant-working" aria-busy="true">
            <Mark busy />
            <div className="min-w-0 pt-[3px]">
              {working.steps.length > 0 ? (
                <StepList steps={working.steps} />
              ) : (
                <StepList
                  steps={[
                    {
                      id: "thinking",
                      label: labels.thinking,
                      status: "running",
                    },
                  ]}
                />
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-border/60 p-2">
        <div className="flex items-end gap-1.5 rounded-[4px] border-2 border-border bg-background py-1 pl-2.5 pr-1 transition-colors focus-within:border-foreground">
          <textarea
            ref={setInputRef}
            rows={1}
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                if (canSend) onSend();
              }
            }}
            disabled={disabled}
            placeholder={placeholder}
            aria-label={placeholder}
            className="min-h-7 flex-1 resize-none bg-transparent py-1 text-sm leading-5 outline-none placeholder:text-muted-foreground disabled:opacity-50"
            data-testid="assistant-input"
          />
          {busy ? (
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-7 shrink-0 rounded-[4px]"
              onClick={onStop}
              disabled={!onStop}
              title={labels.stop}
              aria-label={labels.stop}
              data-testid="assistant-stop"
            >
              <Square aria-hidden className="size-3 fill-current" />
            </Button>
          ) : (
            <Button
              type="button"
              size="icon"
              className="size-7 shrink-0 rounded-[4px]"
              onClick={onSend}
              disabled={!canSend}
              title={labels.send}
              aria-label={labels.send}
              data-testid="assistant-send"
            >
              <ArrowUp aria-hidden className="size-4" />
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
