"use client";

import Link from "next/link";
import { Clock3, NotebookPen, TriangleAlert } from "lucide-react";
import type { PortWorkflowDto } from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Label,
  Switch,
} from "@workspace/ui/components";
import { WorkflowRunBadge } from "@/components/workflows/workflow-run-badge";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import { formatRelative } from "@/lib/date";
import { useNsPath } from "@/lib/ns-path";

/**
 * The workflow that builds a port's table: which one, on what, and how its
 * last run ended. Before the first run it says what the port waits for, and
 * afterwards why it was not published, where somebody asked for that.
 */
export function PortWorkflowNote({ workflow }: { workflow: PortWorkflowDto }) {
  const { t } = useTranslation();
  const href = useNsPath();
  const mayOpen = useCan("workflow.view");
  return (
    <div className="space-y-2" data-testid="dp-port-workflow">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[4px] border-2 border-border px-3 py-2 text-sm">
        <NotebookPen
          className="size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <span className="text-muted-foreground">
          {t("dataProducts.workflow.builtBy")}
        </span>
        {workflow.id && workflow.name && mayOpen ? (
          <Link
            href={href(`/workflows/${workflow.id}`)}
            className="font-semibold underline underline-offset-4"
            data-testid="dp-port-workflow-link"
          >
            {workflow.name}
          </Link>
        ) : (
          <span className="font-semibold">
            {workflow.name ?? t("dataProducts.workflow.unnamed")}
          </span>
        )}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
          {workflow.output}
        </code>
        {workflow.engineName && (
          <span className="text-muted-foreground">
            {t("dataProducts.workflow.onSpark", { name: workflow.engineName })}
          </span>
        )}
        {workflow.lastRunStatus && workflow.lastRunAt && (
          <span className="flex items-center gap-2 text-xs text-muted-foreground sm:ml-auto">
            <WorkflowRunBadge status={workflow.lastRunStatus} />
            {formatRelative(workflow.lastRunAt)}
          </span>
        )}
      </p>
      {!workflow.hasResult && (
        <Alert data-testid="dp-port-waiting">
          <Clock3 className="size-4" aria-hidden />
          <AlertDescription>
            {t(
              workflow.publishOnFirstRun
                ? "dataProducts.workflow.waitingPublish"
                : "dataProducts.workflow.waiting",
            )}
          </AlertDescription>
        </Alert>
      )}
      {workflow.heldBecause && (
        <Alert data-testid="dp-port-held">
          <TriangleAlert className="size-4" aria-hidden />
          <AlertDescription>
            {t("dataProducts.workflow.held", { reason: workflow.heldBecause })}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

/**
 * Each workflow that builds a product once: first the port that waits for it.
 * People who may not see workflows get one note per table instead.
 */
export function ProductWorkflows({
  ports,
}: {
  ports: readonly { workflow?: PortWorkflowDto | null }[];
}) {
  const byWorkflow = new Map<string, PortWorkflowDto>();
  for (const { workflow } of ports) {
    if (!workflow) continue;
    const key = workflow.id ?? `output ${workflow.output}`;
    const shown = byWorkflow.get(key);
    if (!shown || (shown.hasResult && !shown.heldBecause)) {
      byWorkflow.set(key, workflow);
    }
  }
  return [...byWorkflow].map(([key, workflow]) => (
    <PortWorkflowNote key={key} workflow={workflow} />
  ));
}

/** Publishing without coming back: asked before a workflow has run. */
export function PublishOnFirstRun({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-start gap-3 rounded-[4px] border-2 border-border p-3">
      <Switch
        id="dp-publish-on-run"
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        data-testid="dp-publish-on-run"
      />
      <div className="min-w-0 space-y-0.5">
        <Label htmlFor="dp-publish-on-run">
          {t("dataProducts.workflow.publishOnRun")}
        </Label>
        <p className="text-xs text-muted-foreground">
          {t("dataProducts.workflow.publishOnRunHint")}
        </p>
      </div>
    </div>
  );
}
