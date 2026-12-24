"use client";

import { Badge, Spinner } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { STATUS_TONE, statusBadgeClass } from "@/lib/status-tone";

const TONE: Record<string, string> = {
  PENDING: STATUS_TONE.idle,
  RUNNING: STATUS_TONE.active,
  CHECKING: STATUS_TONE.active,
  SUCCESS: STATUS_TONE.done,
  ERROR: STATUS_TONE.error,
  CANCELLED: STATUS_TONE.archived,
};

/** Where a run is; CHECKING is the look for personal data before publishing. */
export function WorkflowRunBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return (
    <Badge
      variant="outline"
      className={`${statusBadgeClass} ${TONE[status] ?? STATUS_TONE.idle}`}
      data-testid="workflow-run-status"
      data-status={status}
    >
      {(status === "RUNNING" || status === "CHECKING") && (
        <Spinner
          size="sm"
          className="gap-0 [&_svg]:size-3"
          data-icon="inline-start"
        />
      )}
      {t(`workflows.status.${status}` as TranslationKey)}
    </Badge>
  );
}
