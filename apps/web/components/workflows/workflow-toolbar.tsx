"use client";

import { FlaskConical, Loader2, Play, Save, Square } from "lucide-react";
import {
  WorkflowRunKind,
  type WorkflowRunDetailDto,
} from "@workspace/api-client";
import { Button } from "@workspace/ui/components";
import { useTranslation } from "@/hooks/use-translation";
import { isRunOver } from "@/lib/workflows";
import { WorkflowRunBadge } from "./workflow-run-badge";

/** Save, test and run, and whether there is something to save. */
export function WorkflowToolbar({
  keepsResults,
  changed,
  saving,
  busy,
  onSave,
  onCancel,
  onStart,
}: {
  /** Its storage works, or there is nothing to keep. */
  keepsResults: boolean;
  changed: boolean;
  saving: boolean;
  /** A run is going on. */
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
  onStart: (kind: WorkflowRunKind) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className="text-xs text-muted-foreground"
        data-testid="workflow-save-state"
      >
        {saving
          ? t("notebook.saving")
          : changed
            ? t("notebook.unsaved")
            : t("notebook.saved")}
      </span>
      <Button
        size="sm"
        variant="outline"
        className="rounded-[4px] border-2"
        disabled={!changed || saving}
        onClick={onSave}
        data-testid="workflow-save"
      >
        <Save className="mr-1.5 size-4" aria-hidden />
        {t("common.save")}
      </Button>
      {busy ? (
        <Button
          size="sm"
          variant="outline"
          className="rounded-[4px] border-2"
          onClick={onCancel}
          data-testid="workflow-cancel"
        >
          <Square className="mr-1.5 size-4" aria-hidden />
          {t("notebook.cancel")}
        </Button>
      ) : (
        <>
          <Button
            size="sm"
            variant="outline"
            className="rounded-[4px] border-2"
            title={t("workflows.testHint")}
            onClick={() => onStart(WorkflowRunKind.Test)}
            data-testid="workflow-test"
          >
            <FlaskConical className="mr-1.5 size-4" aria-hidden />
            {t("workflows.test")}
          </Button>
          <Button
            size="sm"
            className="rounded-[4px]"
            title={
              keepsResults
                ? t("workflows.runHint")
                : t("workflows.noStorage")
            }
            disabled={!keepsResults || saving}
            onClick={() => onStart(WorkflowRunKind.Run)}
            data-testid="workflow-run"
          >
            <Play className="mr-1.5 size-4" aria-hidden />
            {t("workflows.run")}
          </Button>
        </>
      )}
    </div>
  );
}

/** How the run on screen is going, or how it ended. */
export function CurrentRun({
  run,
  onGoToFailed,
}: {
  run: WorkflowRunDetailDto;
  /** Absent when no cell is to blame, or it is gone. */
  onGoToFailed?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-3 rounded-[4px] border px-3 py-2 text-sm"
      data-testid="workflow-current-run"
    >
      <WorkflowRunBadge status={run.status} />
      <span className="text-xs text-muted-foreground">
        {t(`workflows.kind.${run.kind}`)}
      </span>
      {run.error ? (
        <>
          <span className="min-w-0 flex-1 basis-60 break-words text-destructive">
            {run.error.cellId ? `${run.error.code}: ` : ""}
            {run.error.message}
          </span>
          {onGoToFailed && (
            <Button
              size="sm"
              variant="outline"
              onClick={onGoToFailed}
              data-testid="workflow-go-to-failed"
            >
              {t("workflows.goToFailed")}
            </Button>
          )}
        </>
      ) : isRunOver(run.status) ? (
        <span className="font-mono text-xs">
          {run.outputs
            .map((output) =>
              t("workflows.runs.rows", {
                name: output.name,
                count: output.rowCount.toLocaleString(),
              }),
            )
            .join(", ")}
        </span>
      ) : (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
          {t(
            run.status === "CHECKING"
              ? "workflows.checking"
              : run.status === "PENDING"
                ? "workflows.waiting"
                : "workflows.starting",
          )}
        </span>
      )}
    </div>
  );
}
