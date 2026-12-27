"use client";

import * as React from "react";
import Link from "next/link";
import {
  MessageSquare,
  PanelRightClose,
  PictureInPicture2,
  Settings,
  X,
} from "lucide-react";
import {
  AssistantChat,
  Button,
  type AssistantChatLabels,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import {
  defaultFloatingRect,
  FloatingPanel,
} from "@/components/floating-panel";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useCan } from "@/hooks/use-me";
import { languageIntlTag } from "@/lib/locale-detection";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";
import type { EmbeddedAssistantSession } from "./use-embedded-assistant";

function formatWhen(date: Date, locale: string): string {
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (minutes < 60) return format.format(-Math.max(minutes, 0), "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return format.format(-hours, "hour");
  return format.format(-Math.round(hours / 24), "day");
}

/**
 * The chat of an embedding page, as a panel over the part of the page it
 * talks about, or popped out of it: floating over the whole window, where
 * it can be dragged and resized out of the way. The page places the docked
 * panel (an absolutely positioned box, the same in every browser) and keeps
 * the rest usable, so a change can be watched as it lands while the chat
 * stays open. It is not modal: Escape closes it and gives focus back to
 * whatever opened it. Docked or floating, and where it floated, is
 * remembered with the session. A page with no room beside its content says
 * `floatingOnly`: there it never takes part in the layout. In a drawer it is
 * `dockedOnly`, because a drawer keeps everything outside from being used.
 */
export function EmbeddedAssistantOverlay({
  session,
  placeholder,
  className,
  floatingOnly = false,
  dockedOnly = false,
  notice,
}: {
  session: EmbeddedAssistantSession;
  placeholder: string;
  className?: string;
  /** Always over the page, with no way to dock it. */
  floatingOnly?: boolean;
  /** Never over the page: inside a drawer, which nothing outside can be used with. */
  dockedOnly?: boolean;
  /** Something about this chat the person has to see or choose, above it. */
  notice?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { open, setOpen, dock, setDock, floatRect, setFloatRect } = session;
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const returnFocusRef = React.useRef<HTMLElement | null>(null);
  const floating = !dockedOnly && (floatingOnly || dock === "floating");

  React.useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    if (!panelRef.current?.contains(active)) {
      returnFocusRef.current = active instanceof HTMLElement ? active : null;
    }
    const frame = requestAnimationFrame(() => {
      if (!panelRef.current?.contains(document.activeElement)) {
        (session.inputRef.current ?? panelRef.current)?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
    // When it opens or moves: later renders must not take the focus back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, floating]);

  const close = React.useCallback(() => {
    setOpen(false);
    const back = returnFocusRef.current;
    if (back?.isConnected) requestAnimationFrame(() => back.focus());
  }, [setOpen]);

  const rect = React.useMemo(
    () =>
      floatRect ??
      (floating
        ? defaultFloatingRect(undefined, floatingOnly ? "bottom" : "top")
        : null),
    [floatRect, floating, floatingOnly],
  );

  if (!open) return null;
  const title = t("embeddedAssistant.title");
  const dockToggle =
    floatingOnly || dockedOnly ? undefined : (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 rounded-[4px] text-muted-foreground"
        onClick={() => setDock(floating ? "docked" : "floating")}
        title={t(
          floating ? "embeddedAssistant.dock" : "embeddedAssistant.popOut",
        )}
        aria-label={t(
          floating ? "embeddedAssistant.dock" : "embeddedAssistant.popOut",
        )}
        data-testid="embedded-assistant-dock-toggle"
      >
        {floating ? (
          <PanelRightClose aria-hidden className="size-3.5" />
        ) : (
          <PictureInPicture2 aria-hidden className="size-3.5" />
        )}
      </Button>
    );
  const chat = (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.stopPropagation();
          close();
        }
      }}
      className={cn(
        "flex min-h-0 flex-1 flex-col outline-none",
        !floating &&
          cn(
            "pointer-events-auto h-full w-[min(400px,100%)] flex-none overflow-hidden",
            "rounded-[8px] border-2 border-border bg-background",
            "animate-in fade-in-0 slide-in-from-right-4 duration-200 motion-reduce:animate-none",
            className,
          ),
      )}
      data-testid="embedded-assistant-overlay"
      data-dock={floating ? "floating" : "docked"}
    >
      {notice}
      <EmbeddedAssistant
        session={session}
        placeholder={placeholder}
        className="min-h-0 flex-1"
        onClose={close}
        extraActions={dockToggle}
      />
    </div>
  );

  if (floating && rect) {
    return (
      <FloatingPanel
        rect={rect}
        onRectChange={setFloatRect}
        title={t("embeddedAssistant.move")}
        minWidth={320}
        minHeight={360}
        data-testid="embedded-assistant-floating"
      >
        {chat}
      </FloatingPanel>
    );
  }
  return chat;
}

/**
 * The button that opens the chat over the page; it shows the chat is busy
 * while an answer is on its way.
 */
export function EmbeddedAssistantLauncher({
  session,
  className,
}: {
  session: EmbeddedAssistantSession;
  className?: string;
}) {
  const { t } = useTranslation();
  const label = t("embeddedAssistant.open");
  return (
    <button
      type="button"
      onClick={() => session.setOpen(!session.open)}
      aria-expanded={session.open}
      aria-haspopup="dialog"
      title={label}
      className={cn(
        "relative flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] border-2 border-border px-3 text-xs font-medium outline-none transition-colors",
        "focus-visible:ring-2 focus-visible:ring-ring/50",
        session.open
          ? "bg-foreground text-background"
          : "bg-accent text-accent-foreground hover:bg-accent/85",
        className,
      )}
      data-testid="embedded-assistant-launcher"
    >
      <MessageSquare aria-hidden className="size-3.5" />
      {label}
      {session.working ? (
        <span
          aria-hidden
          className="absolute -right-1 -top-1 size-2.5 rounded-full border-2 border-background bg-foreground animate-pulse motion-reduce:animate-none"
        />
      ) : null}
    </button>
  );
}

/**
 * The chat itself, or, when it cannot be used here, why and what to do
 * about it.
 */
export function EmbeddedAssistant({
  session,
  placeholder,
  className,
  onClose,
  extraActions,
}: {
  session: EmbeddedAssistantSession;
  placeholder: string;
  className?: string;
  /** Shows a close button in its strip. */
  onClose?: () => void;
  /** More buttons in its strip, before the close button. */
  extraActions?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const { resolvedLanguage } = useInstanceSettings();
  const locale = languageIntlTag(resolvedLanguage);

  const labels = React.useMemo<Partial<AssistantChatLabels>>(
    () => ({
      earlier: (count) => t("embeddedAssistant.earlier", { count }),
      earlierHeading: t("embeddedAssistant.earlierHeading"),
      newChat: t("embeddedAssistant.newChat"),
      proposedChange: t("embeddedAssistant.proposal.title"),
      status: {
        pending: t("embeddedAssistant.proposal.pending"),
        applied: t("embeddedAssistant.proposal.applied"),
        declined: t("embeddedAssistant.proposal.declined"),
        undone: t("embeddedAssistant.proposal.undone"),
      },
      saveDraft: t("embeddedAssistant.proposal.saveDraft"),
      publish: t("embeddedAssistant.proposal.publish"),
      apply: t("embeddedAssistant.proposal.apply"),
      notThis: t("embeddedAssistant.proposal.notThis"),
      undo: t("embeddedAssistant.proposal.undo"),
      redo: t("embeddedAssistant.proposal.redo"),
      send: t("embeddedAssistant.send"),
      stop: t("embeddedAssistant.stop"),
      thinking: t("embeddedAssistant.thinking"),
      steps: (count) =>
        count === 1
          ? t("embeddedAssistant.stepsOne")
          : t("embeddedAssistant.stepsMany", { count }),
      pageChanged: t("embeddedAssistant.pageChanged"),
      askNext: t("embeddedAssistant.askNext"),
      suggestChange: t("embeddedAssistant.suggestChange"),
    }),
    [t],
  );

  const closeOnly = onClose ? (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-7 rounded-[4px] text-muted-foreground"
      onClick={onClose}
      title={t("embeddedAssistant.close")}
      aria-label={t("embeddedAssistant.close")}
      data-testid="embedded-assistant-close"
    >
      <X aria-hidden className="size-3.5" />
    </Button>
  ) : null;
  const closeButton =
    extraActions || closeOnly ? (
      <>
        {extraActions}
        {closeOnly}
      </>
    ) : null;

  if (session.block) {
    return (
      <div className={cn("flex h-full min-h-0 flex-col", className)}>
        {closeButton ? (
          <div className="flex h-10 shrink-0 items-center justify-end border-b border-border px-1.5">
            {closeButton}
          </div>
        ) : null}
        <BlockedChat block={session.block} />
      </div>
    );
  }

  const { surface } = session;
  const busy = session.working !== null;
  return (
    <AssistantChat
      className={className}
      subject={surface.title}
      subjectState={surface.state}
      earlier={session.earlier.map((entry) => ({
        id: entry.id,
        title: entry.title,
        when: formatWhen(entry.updatedAt, locale),
      }))}
      onOpenEarlier={session.openEarlier}
      onNewChat={
        session.thread.messages.length > 0 ? session.startNewChat : undefined
      }
      headerActions={closeButton}
      greeting={surface.greeting.text}
      suggestions={session.nextMoves.map((suggestion) => ({
        id: suggestion.id,
        label: suggestion.label,
        kind: suggestion.kind,
        onSelect: () => session.choose(suggestion),
      }))}
      messages={session.messages}
      working={session.working}
      input={session.input}
      onInputChange={session.setInput}
      onSend={() => void session.send(session.input)}
      onStop={busy ? session.stop : undefined}
      placeholder={placeholder}
      onApply={(id) => void session.applyChange(id)}
      onDecline={session.declineChange}
      onUndo={(id) => void session.undoChange(id)}
      labels={labels}
      inputRef={session.inputRef}
    />
  );
}

function BlockedChat({
  block,
}: {
  block: NonNullable<EmbeddedAssistantSession["block"]>;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const canEditSettings = useCan("settings.edit");
  if (block === "no-provider") {
    return (
      <div
        className="flex h-full flex-col justify-center gap-3 p-5"
        data-testid="embedded-assistant-no-provider"
      >
        <div className="max-w-xs space-y-1.5">
          <h4 className="text-sm font-medium">
            {t("embeddedAssistant.noProvider.title")}
          </h4>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t("embeddedAssistant.noProvider.body")}
          </p>
        </div>
        {canEditSettings ? (
          <Button
            size="sm"
            variant="outline"
            className="w-fit rounded-[4px]"
            asChild
            data-testid="embedded-assistant-settings"
          >
            <Link href={href("/settings")}>
              <Settings className="mr-1.5 size-3.5" aria-hidden />
              {t("embeddedAssistant.noProvider.openSettings")}
            </Link>
          </Button>
        ) : (
          <p className="max-w-xs text-xs text-muted-foreground">
            {t("embeddedAssistant.noProvider.askAdmin")}
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className="flex h-full items-center p-5"
      data-testid={`embedded-assistant-${block}`}
    >
      <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
        {t(
          block === "no-access"
            ? "embeddedAssistant.noAccess"
            : "embeddedAssistant.readOnly",
        )}
      </p>
    </div>
  );
}
