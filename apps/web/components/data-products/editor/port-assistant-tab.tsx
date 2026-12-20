"use client";

import * as React from "react";
import Link from "next/link";
import { Settings, Sparkles } from "lucide-react";
import { AssistantWorkflowPanel, Button } from "@workspace/ui/components";
import { useOptionalAssistantWorkflow } from "@/components/assistant-workflow-provider";
import { useCan } from "@/hooks/use-me";
import { useAssistantPanelLabels } from "@/hooks/use-assistant-panel-labels";
import { useTranslation } from "@/hooks/use-translation";
import { useNsPath } from "@/lib/ns-path";

/**
 * Embedded AI Assistant inside the Data Product visual designer's left panel.
 * Shares the workspace AssistantWorkflowProvider thread so a conversation
 * started in global chat continues right here. When AI is not configured yet,
 * the tab stays visible and encourages enabling it in Settings.
 */
export function PortAssistantTab({ hasSql }: { hasSql: boolean }) {
  const { t } = useTranslation();
  const panelLabels = useAssistantPanelLabels();
  const href = useNsPath();
  const assistant = useOptionalAssistantWorkflow();
  const canEditSettings = useCan("settings.edit");

  if (!assistant || !assistant.providerConfigured) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-3 overflow-y-auto p-5 text-center"
        data-testid="dp-ai-disabled"
      >
        <span className="inline-flex size-10 items-center justify-center rounded-[6px] border-2 border-border bg-muted/40">
          <Sparkles className="size-5 text-muted-foreground" aria-hidden />
        </span>
        <div className="max-w-xs space-y-1.5">
          <h4 className="text-sm font-semibold">
            {t("dataProducts.aiTab.enableTitle")}
          </h4>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t("dataProducts.aiTab.enableDesc")}
          </p>
        </div>
        {canEditSettings ? (
          <Button size="sm" asChild data-testid="dp-ai-enable-link">
            <Link href={href("/settings")}>
              <Settings className="mr-1.5 size-3.5" aria-hidden />
              {t("dataProducts.aiTab.openSettings")}
            </Link>
          </Button>
        ) : (
          <p className="max-w-xs text-[11px] text-muted-foreground">
            {t("dataProducts.aiTab.askAdmin")}
          </p>
        )}
      </div>
    );
  }

  if (!assistant.canUseAgent || !assistant.active) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-3 overflow-y-auto p-5 text-center"
        data-testid="dp-ai-no-access"
      >
        <Sparkles className="size-6 text-muted-foreground" aria-hidden />
        <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
          {t("dataProducts.aiTab.noAccess")}
        </p>
      </div>
    );
  }

  const hasUserMessages = assistant.messages.some((m) => m.role === "user");
  const prompts = hasSql
    ? [
        t("dataProducts.aiTab.prompts.refine"),
        t("dataProducts.aiTab.prompts.explain"),
        t("dataProducts.aiTab.prompts.addFilter"),
      ]
    : [
        t("dataProducts.aiTab.prompts.build"),
        t("dataProducts.aiTab.prompts.findTables"),
        t("dataProducts.aiTab.prompts.guide"),
      ];

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="dp-ai-panel">
      <AssistantWorkflowPanel
        labels={panelLabels}
        title={assistant.title}
        messages={assistant.messages}
        pendingConfirmation={assistant.pendingConfirmation}
        onConfirm={() => void assistant.confirmPending()}
        onCancelConfirmation={assistant.cancelConfirmation}
        input={assistant.input}
        onInputChange={assistant.setInput}
        onSend={() => void assistant.sendMessage(assistant.input)}
        canSend={!assistant.submitting && Boolean(assistant.input.trim())}
        disabled={assistant.submitting}
        submitting={assistant.submitting}
        placeholder={t("dataProducts.aiTab.placeholder")}
        mentions={assistant.mentions}
        threads={assistant.threads}
        activeThreadId={assistant.activeThreadId}
        onNewThread={assistant.startThread}
        onSelectThread={assistant.setActiveThreadId}
        onApplyProposal={(id) => void assistant.applyProposal(id)}
        onDeclineProposal={assistant.declineProposal}
        onUndoProposal={(id) => void assistant.undoProposal(id)}
        history={{
          canUndo: assistant.history.canUndo,
          canRedo: assistant.history.canRedo,
          onUndo: assistant.history.undo,
          onRedo: assistant.history.redo,
        }}
        className="h-full rounded-none border-0"
        headerClassName="px-3 py-2"
        footerNote={
          !hasUserMessages ? (
            <div
              className="flex flex-wrap gap-1.5 pt-1"
              data-testid="dp-ai-starters"
            >
              {prompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={assistant.submitting}
                  onClick={() => void assistant.sendMessage(prompt)}
                  className="cursor-pointer rounded-[4px] border border-border bg-muted/40 px-2 py-1 text-left text-[11px] text-foreground hover:bg-muted disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
              {!hasSql && (
                // Starts the message; the person names the columns.
                <button
                  type="button"
                  disabled={assistant.submitting}
                  onClick={() => assistant.setInput(t("dataProducts.result.starter"))}
                  className="cursor-pointer rounded-[4px] border border-dashed border-border px-2 py-1 text-left text-[11px] text-foreground hover:bg-muted disabled:opacity-50"
                  data-testid="dp-ai-starter-columns"
                >
                  {t("dataProducts.result.starter").replace(/:\s*$/, ": …")}
                </button>
              )}
            </div>
          ) : undefined
        }
      />
    </div>
  );
}
