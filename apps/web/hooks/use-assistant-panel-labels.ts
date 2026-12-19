"use client";

import * as React from "react";
import type { AssistantPanelLabels } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";

/** The assistant panel's own words, in the language of the workspace. */
export function useAssistantPanelLabels(): AssistantPanelLabels {
  const { t } = useTranslation();
  return React.useMemo(
    () => ({
      undoLast: t("assistant.panel.undoLast"),
      redoLast: t("assistant.panel.redoLast"),
      newChat: t("assistant.panel.newChat"),
      chats: (count) => t("assistant.panel.chats", { count }),
      current: t("assistant.panel.current"),
      closeAssistant: t("assistant.panel.closeAssistant"),
      draftToOpen: t("assistant.panel.draftToOpen"),
      proposedChange: t("assistant.panel.proposedChange"),
      status: {
        pending: t("assistant.panel.statusPending"),
        applied: t("assistant.panel.statusApplied"),
        declined: t("assistant.panel.statusDeclined"),
        undone: t("assistant.panel.statusUndone"),
      },
      yesOpen: t("assistant.panel.yesOpen"),
      yesApply: t("assistant.panel.yesApply"),
      noChange: t("assistant.panel.noChange"),
      undo: t("assistant.panel.undo"),
      redo: t("assistant.panel.redo"),
      confirmationRequired: t("assistant.panel.confirmationRequired"),
      confirm: t("assistant.panel.confirm"),
      cancel: t("assistant.panel.cancel"),
      upload: t("assistant.panel.upload"),
      uploading: t("assistant.panel.uploading"),
      send: t("assistant.panel.send"),
      processing: t("assistant.panel.processing"),
    }),
    [t],
  );
}
