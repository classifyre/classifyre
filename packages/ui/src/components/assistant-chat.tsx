"use client";

import * as React from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  CircleHelp,
  History,
  PencilLine,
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
 * A chat about what the page shows, in the shape people know from
 * messengers: answers in accent bubbles on the left, what the person wrote in
 * quiet bubbles on the right, a typing bubble while an answer is worked out,
 * and the next things to ask or change right under the latest answer. What
 * the chat did to get to an answer folds away in a caption under it.
 *
 * It knows nothing of the page. The host passes every word (`labels`) and
 * decides what a suggestion or an Apply does.
 */

export type AssistantChatStep = {
  id: string;
  label: string;
  status: "running" | "done" | "failed";
  /** The call as the system knows it, such as `list_queryable_tables · sales`. */
  technical?: string;
};

/** A step an answer took, once it is over. */
export type AssistantChatTakenStep = {
  label: string;
  status: "done" | "failed";
  technical?: string;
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
  /** What came of trying it out before it was shown. */
  check?: { status: "passed" | "failed" | "skipped"; text: string };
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
  /** Said by the chat itself (stopped, not applied): a quiet line, no bubble. */
  note?: boolean;
  /** The steps it took to get to this answer. */
  steps?: AssistantChatTakenStep[];
  proposal?: AssistantChatProposal;
  /** The page changed between the answer before and this message. */
  pageChangedBefore?: boolean;
};

export type AssistantChatSuggestion = {
  id: string;
  label: string;
  /** A question to ask, or a change to ask for (it comes back as a proposal). */
  kind: "question" | "change";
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
  askNext: string;
  suggestChange: string;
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
  askNext: "Ask next",
  suggestChange: "Ask for a change",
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
  /** More buttons in the strip, such as closing the panel the chat is in. */
  headerActions?: React.ReactNode;
  /** The chat's first words, from what the page shows now. */
  greeting?: string | null;
  messages: readonly AssistantChatMessage[];
  /** What to ask or change next, shown under the latest answer. */
  suggestions?: readonly AssistantChatSuggestion[];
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

/** Rounded, with the corner by the speaker kept tight. */
const BUBBLE =
  "rounded-[16px] px-3.5 py-2 text-sm leading-6 whitespace-pre-wrap break-words [overflow-wrap:anywhere]";
const ANSWER_BUBBLE = "rounded-bl-[4px] bg-accent text-accent-foreground";

function StepIcon({ status }: { status: AssistantChatStep["status"] }) {
  if (status === "done") {
    return <Check aria-hidden className="size-3 shrink-0" />;
  }
  if (status === "failed") {
    return <X aria-hidden className="size-3 shrink-0 text-destructive" />;
  }
  return (
    <span
      aria-hidden
      className="mx-[2px] block size-2 shrink-0 rounded-full bg-current animate-pulse motion-reduce:animate-none"
    />
  );
}

/** What the chat did to get to an answer: one small line, opened on demand. */
function StepsCaption({
  steps,
  labels,
}: {
  steps: readonly AssistantChatTakenStep[];
  labels: AssistantChatLabels;
}) {
  const [open, setOpen] = React.useState(false);
  const id = React.useId();
  const failed = steps.some((step) => step.status === "failed");
  return (
    <div className="mt-1 max-w-full" data-testid="assistant-steps">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={id}
        className="inline-flex items-center gap-1 rounded-[4px] px-1 py-0.5 text-[11px] leading-4 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        data-testid="assistant-steps-toggle"
      >
        {labels.steps(steps.length)}
        {failed ? <X aria-hidden className="size-3 text-destructive" /> : null}
        <ChevronDown
          aria-hidden
          className={cn(
            "size-3 transition-transform motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      {open ? (
        <ol
          id={id}
          className="ml-1.5 mt-1 space-y-1.5 border-l-2 border-border pl-2.5"
        >
          {steps.map((step, index) => (
            <li
              key={index}
              className="text-[11px] leading-4 text-muted-foreground"
              data-testid="assistant-step"
              data-status={step.status}
            >
              <span className="flex items-center gap-1.5">
                <StepIcon status={step.status} />
                <span className="min-w-0 break-words">{step.label}</span>
              </span>
              {step.technical ? (
                <code className="mt-0.5 block break-all pl-[18px] font-mono text-[10px] opacity-80">
                  {step.technical}
                </code>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** The next things to ask or change, each kind named for what it does. */
function Suggestions({
  suggestions,
  labels,
  disabled,
}: {
  suggestions: readonly AssistantChatSuggestion[];
  labels: AssistantChatLabels;
  disabled: boolean;
}) {
  const groups = (["question", "change"] as const)
    .map((kind) => ({
      kind,
      items: suggestions.filter((suggestion) => suggestion.kind === kind),
    }))
    .filter((group) => group.items.length > 0);
  if (groups.length === 0) return null;
  return (
    <div className="space-y-2.5 pt-0.5" data-testid="assistant-suggestions">
      {groups.map((group) => {
        const Icon = group.kind === "question" ? CircleHelp : PencilLine;
        const heading =
          group.kind === "question" ? labels.askNext : labels.suggestChange;
        return (
          <div key={group.kind} data-kind={group.kind}>
            <p className="mb-1 flex items-center gap-1 text-[11px] leading-4 text-muted-foreground">
              <Icon aria-hidden className="size-3" />
              {heading}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {group.items.map((suggestion) => (
                <li key={suggestion.id} className="max-w-full">
                  <button
                    type="button"
                    onClick={suggestion.onSelect}
                    disabled={disabled}
                    className={cn(
                      "max-w-full rounded-[14px] border-2 bg-background px-3 py-1 text-left text-xs leading-5 outline-none transition-colors",
                      "hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50",
                      group.kind === "question"
                        ? "border-border"
                        : "border-dashed border-foreground/35 hover:border-foreground/60",
                    )}
                    data-testid={`assistant-suggestion-${suggestion.id}`}
                    data-kind={suggestion.kind}
                  >
                    {suggestion.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** Three dots in an answer bubble: an answer is on its way. */
function TypingBubble() {
  return (
    <div
      aria-hidden
      className={cn(
        "inline-flex h-10 items-center gap-1 rounded-[16px] px-4",
        ANSWER_BUBBLE,
      )}
    >
      {[0, 160, 320].map((delay) => (
        <span
          key={delay}
          className="size-1.5 rounded-full bg-current opacity-70 animate-bounce motion-reduce:animate-none"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </div>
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
        "mt-1.5 w-full overflow-hidden rounded-[12px] border-2 border-border bg-background",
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
              <dd className="min-w-0 whitespace-pre-line break-words [overflow-wrap:anywhere]">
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
      {proposal.check ? (
        <p
          className={cn(
            "whitespace-pre-line border-t border-border px-2.5 py-1.5 text-xs [overflow-wrap:anywhere]",
            proposal.check.status === "failed"
              ? "text-destructive"
              : proposal.check.status === "skipped"
                ? "text-muted-foreground"
                : "text-foreground",
          )}
          data-testid="assistant-proposal-check"
          data-check={proposal.check.status}
        >
          {proposal.check.status === "passed" ? (
            <Check aria-hidden className="mr-1 inline size-3" />
          ) : null}
          {proposal.check.text}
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
                className="h-7 rounded-full px-3 text-xs"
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
                className="h-7 rounded-full px-3 text-xs"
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
              className="h-7 rounded-full px-3 text-xs"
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
              className="h-7 rounded-full px-3 text-xs"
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
  headerActions,
  greeting = null,
  messages,
  suggestions = [],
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
  let lastAnswer: AssistantChatMessage | undefined;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]!.role === "assistant") {
      lastAnswer = messages[index];
      break;
    }
  }
  const showSuggestions = !busy && suggestions.length > 0;

  // Follow the conversation: a new message, a new step.
  const stepCount = working?.steps.length ?? -1;
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const container = scrollRef.current;
      if (!container) return;
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [messages.length, stepCount, busy]);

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
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-border pl-3 pr-1.5 text-xs">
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
        {headerActions}
      </div>

      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3"
        data-testid="assistant-log"
      >
        {greeting ? (
          <div className="flex" data-testid="assistant-greeting">
            <p className={cn(BUBBLE, ANSWER_BUBBLE, "max-w-[90%]")}>
              {greeting}
            </p>
          </div>
        ) : null}
        {showSuggestions && !lastAnswer ? (
          <Suggestions
            suggestions={suggestions}
            labels={labels}
            disabled={disabled}
          />
        ) : null}

        {messages.map((message) => (
          <React.Fragment key={message.id}>
            {message.pageChangedBefore ? (
              <div
                className="flex items-center gap-2 text-[11px] text-muted-foreground"
                data-testid="assistant-page-changed"
              >
                <span aria-hidden className="h-px flex-1 bg-border" />
                <span className="shrink-0">{labels.pageChanged}</span>
                <span aria-hidden className="h-px flex-1 bg-border" />
              </div>
            ) : null}
            {message.role === "user" ? (
              <div
                className="flex justify-end"
                data-testid="assistant-message"
                data-role="user"
              >
                <p
                  className={cn(
                    BUBBLE,
                    "max-w-[85%] rounded-br-[4px] bg-muted text-foreground",
                  )}
                >
                  {message.content}
                </p>
              </div>
            ) : message.note ? (
              <div
                className="flex flex-col items-center px-2 text-center"
                data-testid="assistant-message"
                data-role="assistant"
                data-note="true"
              >
                <p className="text-xs leading-5 text-muted-foreground">
                  {message.content}
                </p>
                {message.steps?.length ? (
                  <StepsCaption steps={message.steps} labels={labels} />
                ) : null}
              </div>
            ) : (
              <div
                className="flex flex-col items-start"
                data-testid="assistant-message"
                data-role="assistant"
              >
                <p className={cn(BUBBLE, ANSWER_BUBBLE, "max-w-[90%]")}>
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
                {message.steps?.length ? (
                  <StepsCaption steps={message.steps} labels={labels} />
                ) : null}
              </div>
            )}
            {showSuggestions && message === lastAnswer ? (
              <Suggestions
                suggestions={suggestions}
                labels={labels}
                disabled={disabled}
              />
            ) : null}
          </React.Fragment>
        ))}

        {working ? (
          <div
            className="flex flex-col items-start"
            data-testid="assistant-working"
            aria-busy="true"
          >
            <TypingBubble />
            <p
              className="mt-1 flex max-w-full items-center gap-1.5 px-1 text-[11px] leading-4 text-muted-foreground"
              data-testid="assistant-step"
              data-status="running"
            >
              <StepIcon status="running" />
              <span className="min-w-0 truncate">
                {working.steps.at(-1)?.label ?? labels.thinking}
              </span>
              {working.steps.length > 1 ? (
                <span className="shrink-0 opacity-70">
                  · {labels.steps(working.steps.length)}
                </span>
              ) : null}
            </p>
          </div>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-border/60 p-2">
        <div className="flex items-end gap-1.5 rounded-[20px] border-2 border-border bg-background py-1 pl-3.5 pr-1 transition-colors focus-within:border-foreground">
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
            className="min-h-8 flex-1 resize-none bg-transparent py-1.5 text-sm leading-5 outline-none placeholder:text-muted-foreground disabled:opacity-50"
            data-testid="assistant-input"
          />
          {busy ? (
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-8 shrink-0 rounded-full"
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
              className="size-8 shrink-0 rounded-full bg-accent text-accent-foreground hover:bg-accent/85 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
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
