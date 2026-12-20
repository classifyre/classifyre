"use client";

import * as React from "react";
import Link from "next/link";
import { Settings } from "lucide-react";
import {
  AssistantChat,
  Button,
  type AssistantChatLabels,
} from "@workspace/ui/components";
import { useInstanceSettings } from "@/components/instance-settings-provider";
import { useCan } from "@/hooks/use-me";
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
 * The chat of an embedding page, where the page puts it. When it cannot be
 * used here, it says why and what to do about it instead.
 */
export function EmbeddedAssistant({
  session,
  placeholder,
  className,
}: {
  session: EmbeddedAssistantSession;
  placeholder: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const canEditSettings = useCan("settings.edit");
  const { resolvedLanguage: locale } = useInstanceSettings();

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
    }),
    [t],
  );

  if (session.block === "no-provider") {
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

  if (session.block) {
    return (
      <div
        className="flex h-full items-center p-5"
        data-testid={`embedded-assistant-${session.block}`}
      >
        <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
          {t(
            session.block === "no-access"
              ? "embeddedAssistant.noAccess"
              : "embeddedAssistant.readOnly",
          )}
        </p>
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
      greeting={{
        text: surface.greeting.text,
        suggestions: surface.greeting.suggestions.map((suggestion) => ({
          id: suggestion.id,
          label: suggestion.label,
          onSelect: () =>
            suggestion.prefill
              ? session.prefill(suggestion.prefill)
              : void session.send(suggestion.label),
        })),
      }}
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
