"use client";

import Link from "next/link";
import { CalendarClock } from "lucide-react";
import type { WorkflowDto } from "@workspace/api-client";
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components";
import {
  DataTableHead,
  DataTableHeader,
  DataTableScroll,
  SortHeadButton,
} from "@/components/data-table-parts";
import { useTranslation } from "@/hooks/use-translation";
import { formatDate, formatRelative } from "@/lib/date";
import { useNsPath } from "@/lib/ns-path";
import type { SortOrder } from "@/lib/sort-data-products";
import {
  isScheduled,
  WORKFLOW_SORTS,
  type WorkflowSort,
} from "@/lib/workflow-list";
import { scheduleText } from "@/lib/workflows";
import { WorkflowRunBadge } from "./workflow-run-badge";

const SHOWN_OUTPUTS = 3;

function When({ date }: { date: Date }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-default whitespace-nowrap text-xs">
          {formatRelative(date)}
        </span>
      </TooltipTrigger>
      <TooltipContent side="left">{formatDate(date)}</TooltipContent>
    </Tooltip>
  );
}

/** Every workflow a row; each column sorts the list. */
export function WorkflowsTable({
  workflows,
  sort,
  order,
  onSort,
}: {
  workflows: readonly WorkflowDto[];
  sort: WorkflowSort;
  order: SortOrder;
  onSort: (sort: WorkflowSort) => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  return (
    <DataTableScroll>
      <Table data-testid="workflows-table">
        <DataTableHeader>
          <TableRow>
            {WORKFLOW_SORTS.map((key) => (
              <DataTableHead key={key}>
                <SortHeadButton
                  label={t(`workflows.list.${key}`)}
                  direction={sort === key ? order : null}
                  onClick={() => onSort(key)}
                  testId={`workflow-sort-${key}`}
                />
              </DataTableHead>
            ))}
          </TableRow>
        </DataTableHeader>
        <TableBody>
          {workflows.map((workflow) => (
            <TableRow key={workflow.id} data-testid="workflow-row">
              <TableCell className="max-w-[320px] py-3">
                <Link
                  href={href(`/workflows/${workflow.id}`)}
                  className="block truncate text-sm font-semibold underline-offset-4 outline-none hover:underline focus-visible:underline"
                >
                  {workflow.name}
                </Link>
                {workflow.description && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <p className="mt-1 cursor-default truncate text-xs text-muted-foreground">
                        {workflow.description}
                      </p>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" className="max-w-[360px]">
                      {workflow.description}
                    </TooltipContent>
                  </Tooltip>
                )}
              </TableCell>
              <TableCell className="max-w-[280px] whitespace-normal">
                {workflow.outputs.length ? (
                  <div className="flex flex-wrap gap-1">
                    {workflow.outputs.slice(0, SHOWN_OUTPUTS).map((output) => (
                      <Badge
                        key={output.name}
                        variant="outline"
                        className="max-w-full rounded-[4px] font-mono text-[11px]"
                      >
                        <span className="truncate">{output.name}</span>
                      </Badge>
                    ))}
                    {workflow.outputs.length > SHOWN_OUTPUTS && (
                      <span className="self-center text-[11px] text-muted-foreground">
                        +{workflow.outputs.length - SHOWN_OUTPUTS}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {t("workflows.list.reads", {
                    count: workflow.inputs.length,
                  })}
                </p>
              </TableCell>
              <TableCell>
                {workflow.lastRun ? (
                  <div className="flex flex-col items-start gap-1">
                    <WorkflowRunBadge status={workflow.lastRun.status} />
                    <When date={workflow.lastRun.createdAt} />
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {t("workflows.never")}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-xs">
                {isScheduled(workflow) ? (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                    {scheduleText(
                      workflow.scheduleCron!,
                      workflow.scheduleTimezone,
                    )}
                  </span>
                ) : (
                  <span className="text-muted-foreground">
                    {t("workflows.manual")}
                  </span>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap text-xs">
                {workflow.mine
                  ? t("workflows.you")
                  : workflow.owner.displayName}
              </TableCell>
              <TableCell>
                <When date={workflow.updatedAt} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </DataTableScroll>
  );
}
