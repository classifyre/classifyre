"use client";

import * as React from "react";
import { toast } from "sonner";
import { useActorName } from "@/hooks/use-actors";
import { useMe } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";

interface Change {
  actor: string | null;
  summary: string;
}

/** Rendered in the toast, so the name appears once it is looked up. */
function ChangedBy({ actor, summary }: Change) {
  const { t } = useTranslation();
  const name = useActorName(actor) ?? t("caseBoard.someone");
  return <>{t("caseBoard.changedBy", { name, summary })}</>;
}

/**
 * Says who changed the open case. Your own changes are left out: an action
 * that is not a canvas edit (claim, deliver) comes back to its own tab. An
 * agent acting for you has a reference of its own and is still shown.
 */
export function useChangedToast(id: string): (change: Change) => void {
  const me = useMe()?.actor.id ?? null;
  return React.useCallback(
    ({ actor, summary }) => {
      if (actor && actor === me) return;
      toast(<ChangedBy actor={actor} summary={summary} />, {
        id,
        duration: 3000,
      });
    },
    [id, me],
  );
}
