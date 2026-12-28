"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  api,
  WorkflowRunKind,
  type WorkflowRunDto,
} from "@workspace/api-client";
import {
  Badge,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableRow,
} from "@workspace/ui/components";
import {
  DataTableHead,
  DataTableHeader,
  DataTableScroll,
} from "@/components/data-table-parts";
import { ActorChip } from "@/components/actor-chip";
import { useFormatDuration } from "@/hooks/use-format-duration";
import { useTranslation } from "@/hooks/use-translation";
import { formatDate } from "@/lib/date";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { useNsPath } from "@/lib/ns-path";
import { workflowScanPath } from "@/lib/scan-path";
import { isRunOver } from "@/lib/workflows";
import { LoadFailed } from "@/components/load-failed";
import { WorkflowRunBadge } from "./workflow-run-badge";
import { WorkflowRunLog } from "./workflow-run-log";

const REFRESH_MS = 5000;

/** The runs that publish; `refreshKey` changes when the page knows of news. */
export function WorkflowRunList({
  workflowId,
  refreshKey,
  logsOf,
  cellNumber,
  onOpenVersion,
}: {
  workflowId: string;
  refreshKey: string;
  /** Whose runs show what their cells printed: only the reader's own do. */
  logsOf: string | null;
  cellNumber: (cellId: string) => number | null;
  onOpenVersion: (revision: number) => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const duration = useFormatDuration();
  const [runs, setRuns] = React.useState<WorkflowRunDto[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const [opened, setOpened] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const next = await api.workflows.workflowsControllerRuns({
          id: workflowId,
        });
        if (!alive) return;
        setRuns(next);
        setError(null);
        if (next.some((run) => !isRunOver(run.status))) {
          timer = setTimeout(() => void load(), REFRESH_MS);
        }
      } catch (cause) {
        const why = await extractApiErrorMessage(
          cause,
          t("workflows.loadFailed"),
        );
        if (alive) setError(why);
      }
    };
    void load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [workflowId, refreshKey, attempt, t]);

  if (error) {
    return (
      <LoadFailed
        message={error}
        onRetry={() => setAttempt((count) => count + 1)}
      />
    );
  }
  if (!runs) return <Skeleton className="h-40 w-full" />;
  if (!runs.length) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("workflows.runs.empty")}
      </p>
    );
  }
  return (
    <DataTableScroll>
      <Table data-testid="workflow-runs">
        <DataTableHeader>
          <TableRow>
            <DataTableHead>{t("workflows.runs.status")}</DataTableHead>
            <DataTableHead>{t("workflows.runs.started")}</DataTableHead>
            <DataTableHead>{t("workflows.runs.duration")}</DataTableHead>
            <DataTableHead>{t("workflows.runs.ranAs")}</DataTableHead>
            <DataTableHead>{t("workflows.runs.version")}</DataTableHead>
            <DataTableHead>{t("workflows.runs.results")}</DataTableHead>
          </TableRow>
        </DataTableHeader>
        <TableBody>
          {runs.map((run) => (
            <React.Fragment key={run.id}>
              <TableRow>
                <TableCell className="align-top">
                  <div className="flex items-center gap-2">
                    <WorkflowRunBadge status={run.status} />
                    {run.published && (
                      <Badge variant="outline" className="rounded-[4px]">
                        {t("workflows.runs.live")}
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="align-top text-xs">
                  <span className="block">
                    {formatDate(run.startedAt ?? run.createdAt)}
                  </span>
                  <ActorChip
                    actorRef={run.triggeredBy}
                    className="text-muted-foreground"
                  />
                </TableCell>
                <TableCell className="align-top text-xs">
                  {run.startedAt && run.finishedAt
                    ? duration(
                        new Date(run.finishedAt).getTime() -
                          new Date(run.startedAt).getTime(),
                      )
                    : "—"}
                </TableCell>
                <TableCell className="align-top text-xs">
                  {run.runAs.displayName}
                </TableCell>
                <TableCell className="align-top text-xs">
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={() => onOpenVersion(run.revision)}
                  >
                    {t("workflows.versions.number", { version: run.revision })}
                  </button>
                </TableCell>
                <TableCell className="max-w-[460px] whitespace-normal align-top text-xs">
                  {run.error ? (
                    <span className="text-destructive">
                      {run.error.message}
                    </span>
                  ) : (
                    <span className="font-mono">
                      {run.outputs
                        .map((output) =>
                          t("workflows.runs.rows", {
                            name: output.name,
                            count: output.rowCount.toLocaleString(),
                          }),
                        )
                        .join(", ") || "—"}
                    </span>
                  )}
                  {run.runnerId && run.kind === WorkflowRunKind.Run && (
                    <Link
                      href={href(workflowScanPath(workflowId, run.runnerId))}
                      className="ml-2 underline"
                    >
                      {t("workflows.runs.check")}
                    </Link>
                  )}
                  {run.runAs.ref === logsOf && isRunOver(run.status) && (
                    <button
                      type="button"
                      className="ml-2 inline-flex items-center gap-0.5 underline underline-offset-2"
                      aria-expanded={opened === run.id}
                      data-testid="workflow-run-logs"
                      onClick={() =>
                        setOpened((id) => (id === run.id ? null : run.id))
                      }
                    >
                      {opened === run.id ? (
                        <ChevronDown className="size-3" aria-hidden />
                      ) : (
                        <ChevronRight className="size-3" aria-hidden />
                      )}
                      {t("scans.tabLogs")}
                    </button>
                  )}
                </TableCell>
              </TableRow>
              {opened === run.id && (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={6} className="whitespace-normal">
                    <WorkflowRunLog runId={run.id} cellNumber={cellNumber} />
                  </TableCell>
                </TableRow>
              )}
            </React.Fragment>
          ))}
        </TableBody>
      </Table>
    </DataTableScroll>
  );
}
