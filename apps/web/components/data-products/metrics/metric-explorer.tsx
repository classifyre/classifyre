"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Copy, Loader2, Play, Plus, SquareTerminal, X } from "lucide-react";
import { toast } from "sonner";
import {
  Alert,
  AlertDescription,
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import { CopyBlock } from "@/components/copy-block";
import { ExportMenu } from "@/components/export-menu";
import { OptionPicker, type PickerOption } from "@/components/option-picker";
import { PickedChip } from "@/components/picked-chip";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  downloadExport,
  runErrorMessage,
  waitForRun,
  type ExportFormat,
} from "@/lib/data-query";
import type { DataProductDto } from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";
import {
  GRAINS,
  askMetrics,
  isReady,
  questionColumns,
  questionFor,
  withMetrics,
  type MetricGrain,
  type MetricQuestion,
  type ProductMetricsDto,
} from "@/lib/product-metrics";
import { MetricFilterPopover } from "./metric-filter";
import { MetricResult, type ResultView } from "./metric-result";
import { questionKey, type MetricAnswerApi } from "./use-metric-answer";

const EXPORT_FORMATS: ExportFormat[] = ["xlsx", "csv", "parquet"];
const QUICK_STARTS = 4;
/** What the server says when a mask would make the number wrong. */
const MASKED = ["metric_masked", "metric_key_masked"];

/** The same question for a program and for an AI agent. */
function CopyCall({
  product,
  question,
  labels,
}: {
  product: DataProductDto;
  question: MetricQuestion;
  labels: { metrics: string; groups: string };
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  // The API answers under /api, in the same workspace as this page.
  const call = [
    `curl -X POST '${origin}/api${href(`/data-products/${product.id}/metrics/query`)}' \\`,
    `  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \\`,
    `  -d '${JSON.stringify(question).replaceAll("'", "'\\''")}'`,
  ].join("\n");
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" data-testid="metric-copy-call">
          <Copy className="mr-1.5 size-4" aria-hidden />
          {t("dataProducts.metrics.try.copyCall")}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[32rem] max-w-[calc(100vw-2rem)] space-y-3"
        align="end"
      >
        <div>
          <p className="text-sm font-semibold">
            {t("dataProducts.metrics.try.copyTitle")}
          </p>
          <p className="text-xs text-muted-foreground">
            {t("dataProducts.metrics.try.copyDesc")}
          </p>
        </div>
        <CopyBlock label={t("dataProducts.metrics.try.rest")} text={call} />
        <CopyBlock
          label={t("dataProducts.metrics.try.agent")}
          text={t("dataProducts.metrics.try.agentText", {
            product: product.name,
            metrics: labels.metrics,
            by: labels.groups
              ? t("dataProducts.metrics.try.agentBy", {
                  columns: labels.groups,
                })
              : "",
          })}
        />
      </PopoverContent>
    </Popover>
  );
}

/**
 * Asks the published metrics: what to show, by which columns, for which rows.
 * The question is in the address; the answer stands only under its question.
 */
export function MetricExplorer({
  product,
  published,
  question,
  answers,
  onQuestionChange,
  onRequestAccess,
}: {
  product: DataProductDto;
  published: ProductMetricsDto;
  question: MetricQuestion | null;
  answers: MetricAnswerApi;
  onQuestionChange: (next: MetricQuestion) => void;
  onRequestAccess?: () => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const canExport = useCan("data.export");
  const [view, setView] = useState<ResultView>("chart");
  const [exporting, setExporting] = useState(false);
  const chosen = useMemo(
    () =>
      published.metrics.filter((metric) =>
        question?.metrics.includes(metric.reference),
      ),
    [published.metrics, question?.metrics],
  );
  const columns = useMemo(
    () => questionColumns(published, chosen),
    [published, chosen],
  );

  if (!question) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-[4px] border-2 border-border p-4 text-sm">
        <p>{t("dataProducts.metrics.try.noneReady")}</p>
        {onRequestAccess && (
          <Button size="sm" variant="outline" onClick={onRequestAccess}>
            {t("dataProducts.metrics.try.requestAccess")}
          </Button>
        )}
      </div>
    );
  }

  const answer =
    answers.answer?.key === questionKey(question) ? answers.answer : null;
  const busy = answer?.state === "busy";
  const change = (next: MetricQuestion) => {
    // Nobody waits for the answer to the old question.
    answers.stop();
    onQuestionChange(next);
  };
  const ask = (next: MetricQuestion) => {
    if (next.metrics.length === 0) return;
    onQuestionChange(next);
    void answers.calculate(next);
  };
  const labelOf = (ref: string) =>
    columns.find((column) => column.ref === ref)?.label ?? ref;
  const removeLabel = (name: string) =>
    t("dataProducts.metrics.try.remove", { name });

  const exportAs = async (format: ExportFormat) => {
    setExporting(true);
    try {
      const started = await askMetrics(product.id, { ...question, format });
      const done = await waitForRun(started.id, () => undefined);
      const failed = runErrorMessage(done);
      if (failed) throw new Error(failed);
      await downloadExport(done);
      toast.success(t("dataQuery.export.done", { count: done.rowCount ?? 0 }));
    } catch (cause) {
      toast.error(await apiErrorMessage(cause));
    } finally {
      setExporting(false);
    }
  };

  const metricOptions: PickerOption[] = published.metrics
    .filter((metric) => !question.metrics.includes(metric.reference))
    .map((metric) => ({
      value: metric.reference,
      label: metric.label,
      disabledReason: isReady(metric)
        ? null
        : t("dataProducts.metrics.try.notYours"),
    }));
  const columnOptions = (can: "canGroup" | "canFilter"): PickerOption[] =>
    columns.map((column) => ({
      value: column.ref,
      label: column.label,
      group: column.tableLabel,
      disabledReason: column.unreachableFrom
        ? t("dataProducts.metrics.try.unreachable", {
            metric: column.unreachableFrom,
          })
        : column[can]
          ? null
          : t("dataProducts.metrics.try.notYours"),
    }));
  const groupOptions = columnOptions("canGroup").filter(
    ({ value }) => !question.groupBy.some((one) => one.column === value),
  );
  const filterOptions = columnOptions("canFilter");
  const starts = answer
    ? []
    : published.metrics
        .filter(isReady)
        .slice(0, QUICK_STARTS)
        .map((metric) => {
          const start = questionFor(published, metric);
          const grain = start.groupBy[0]?.grain;
          return {
            start,
            label: grain
              ? `${metric.label}, ${t(`dataProducts.metrics.grain.${grain}`)}`
              : metric.label,
          };
        });
  const seconds =
    answer?.run?.startedAt && answer.run.finishedAt
      ? (
          (answer.run.finishedAt.getTime() - answer.run.startedAt.getTime()) /
          1000
        ).toFixed(1)
      : null;

  const rowClass = "grid gap-2 sm:grid-cols-[8rem_1fr] sm:items-start";
  const rowLabel = "text-sm font-medium sm:pt-1.5";

  return (
    <div
      className="rounded-[4px] border-2 border-border bg-card"
      data-testid="metrics-question"
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          ask(question);
        }
      }}
    >
      <div className="space-y-3 border-b-2 border-border p-4">
        <div className={rowClass}>
          <span className={rowLabel}>{t("dataProducts.metrics.try.show")}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {chosen.map((metric) => (
              <PickedChip
                key={metric.id}
                removeLabel={removeLabel(metric.label)}
                testId={`metric-try-shown-${metric.name}`}
                onRemove={() =>
                  change(
                    withMetrics(
                      published,
                      question,
                      question.metrics.filter(
                        (one) => one !== metric.reference,
                      ),
                    ),
                  )
                }
              >
                <span className="truncate">{metric.label}</span>
              </PickedChip>
            ))}
            <OptionPicker
              options={metricOptions}
              searchLabel={t("dataProducts.metrics.try.addMetric")}
              onPick={(reference) =>
                change(
                  withMetrics(published, question, [
                    ...question.metrics,
                    reference,
                  ]),
                )
              }
            >
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="size-8"
                aria-label={t("dataProducts.metrics.try.addMetric")}
                title={t("dataProducts.metrics.try.addMetric")}
                data-testid="metric-try-add-metric"
              >
                <Plus className="size-4" aria-hidden />
              </Button>
            </OptionPicker>
          </div>
        </div>

        <div className={rowClass}>
          <span className={rowLabel}>
            {t("dataProducts.metrics.try.groupBy")}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {question.groupBy.map((group) => (
              <PickedChip
                key={group.column}
                removeLabel={removeLabel(labelOf(group.column))}
                testId={`metric-try-group-${group.column}`}
                onRemove={() =>
                  change({
                    ...question,
                    groupBy: question.groupBy.filter((one) => one !== group),
                  })
                }
              >
                <span className="truncate">{labelOf(group.column)}</span>
                {columns.find((one) => one.ref === group.column)?.isDate && (
                  <Select
                    value={group.grain ?? "month"}
                    onValueChange={(grain) =>
                      change({
                        ...question,
                        groupBy: question.groupBy.map((one) =>
                          one === group
                            ? { ...group, grain: grain as MetricGrain }
                            : one,
                        ),
                      })
                    }
                  >
                    <SelectTrigger
                      size="sm"
                      className="h-6 border-0 px-1 shadow-none"
                      aria-label={labelOf(group.column)}
                      data-testid="metric-try-grain"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {GRAINS.map((grain) => (
                        <SelectItem key={grain} value={grain}>
                          {t(`dataProducts.metrics.grain.${grain}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </PickedChip>
            ))}
            <OptionPicker
              options={groupOptions}
              searchLabel={t("dataProducts.metrics.try.addGroup")}
              onPick={(column) =>
                change({
                  ...question,
                  groupBy: [
                    ...question.groupBy,
                    columns.find((one) => one.ref === column)?.isDate
                      ? { column, grain: "month" }
                      : { column },
                  ],
                })
              }
            >
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="size-8"
                aria-label={t("dataProducts.metrics.try.addGroup")}
                title={t("dataProducts.metrics.try.addGroup")}
                data-testid="metric-try-add-group"
              >
                <Plus className="size-4" aria-hidden />
              </Button>
            </OptionPicker>
          </div>
        </div>

        <div className={rowClass}>
          <span className={rowLabel}>{t("dataProducts.metrics.try.only")}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {question.filters.map((filter, index) => (
              <PickedChip
                key={index}
                removeLabel={removeLabel(labelOf(filter.column))}
                onRemove={() =>
                  change({
                    ...question,
                    filters: question.filters.filter((one) => one !== filter),
                  })
                }
              >
                <MetricFilterPopover
                  columns={columns}
                  options={filterOptions}
                  filter={filter}
                  onSave={(next) =>
                    change({
                      ...question,
                      filters: question.filters.map((one) =>
                        one === filter ? next : one,
                      ),
                    })
                  }
                >
                  <button
                    type="button"
                    className="cursor-pointer truncate underline-offset-4 hover:underline"
                    data-testid={`metric-try-filter-${filter.column}`}
                  >
                    {labelOf(filter.column)}{" "}
                    {t(`dataProducts.metrics.op.${filter.op}`)}{" "}
                    {(filter.values ?? []).map(String).join(", ")}
                  </button>
                </MetricFilterPopover>
              </PickedChip>
            ))}
            <MetricFilterPopover
              columns={columns}
              options={filterOptions}
              onSave={(filter) =>
                change({ ...question, filters: [...question.filters, filter] })
              }
            >
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="size-8"
                aria-label={t("dataProducts.metrics.try.addFilter")}
                title={t("dataProducts.metrics.try.addFilter")}
                data-testid="metric-try-add-filter"
              >
                <Plus className="size-4" aria-hidden />
              </Button>
            </MetricFilterPopover>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            data-testid="metric-quick-starts"
          >
            {starts.length > 0 && (
              <>
                <span className="mr-1 text-xs text-muted-foreground">
                  {t("dataProducts.metrics.try.startWith")}
                </span>
                {starts.map(({ start, label }) => (
                  <Button
                    key={label}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 rounded-[4px] px-2 text-xs font-normal"
                    onClick={() => ask(start)}
                  >
                    {label}
                  </Button>
                ))}
              </>
            )}
          </div>
          {busy ? (
            <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              onClick={answers.stop}
            >
              <X className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.metrics.try.stop")}
            </Button>
          ) : (
            <Button
              size="sm"
              className="ml-auto"
              disabled={question.metrics.length === 0}
              onClick={() => ask(question)}
              title={t("dataProducts.metrics.try.shortcut")}
              aria-keyshortcuts="Meta+Enter Control+Enter"
              data-testid="metric-calculate"
            >
              <Play className="mr-1.5 size-4" aria-hidden />
              {t("dataProducts.metrics.try.calculate")}
            </Button>
          )}
        </div>
      </div>

      <div className="p-4" aria-live="polite">
        {busy && (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t(
              answer.run?.status === "RUNNING"
                ? "dataProducts.metrics.try.running"
                : "dataProducts.metrics.try.waiting",
            )}
          </p>
        )}
        {answer?.state === "failed" && (
          <Alert variant="destructive" data-testid="metric-try-error">
            <AlertDescription>
              <p>{answer.error}</p>
              {MASKED.includes(answer.code ?? "") && (
                <ul className="list-disc space-y-0.5 pl-5">
                  <li>{t("dataProducts.metrics.reason.wayOwner")}</li>
                  <li>{t("dataProducts.metrics.reason.wayTotals")}</li>
                </ul>
              )}
            </AlertDescription>
          </Alert>
        )}
        {!answer && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t("dataProducts.metrics.try.intro")}
          </p>
        )}
        {answer?.run && answer.rows && (
          <MetricResult
            run={answer.run}
            rows={answer.rows}
            published={published}
            view={view}
            onViewChange={setView}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2.5">
        {answer?.rows && (
          <span className="mr-auto text-xs text-muted-foreground">
            {seconds
              ? t("dataProducts.metrics.try.summary", {
                  rows: answer.run?.rowCount ?? answer.rows.rows.length,
                  seconds,
                })
              : t("common.rows", {
                  size: answer.run?.rowCount ?? answer.rows.rows.length,
                })}
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {answer?.rows && answer.run && (
            <Button size="sm" variant="outline" asChild>
              <Link
                href={href(`/query?sql=${encodeURIComponent(answer.run.sql)}`)}
                data-testid="metric-open-query"
              >
                <SquareTerminal className="mr-1.5 size-4" aria-hidden />
                {t("dataProducts.metrics.try.openInQuery")}
              </Link>
            </Button>
          )}
          {exporting && (
            <Loader2
              className="size-4 animate-spin"
              aria-label={t("dataProducts.metrics.try.running")}
            />
          )}
          {answer?.rows && canExport && !exporting && (
            <ExportMenu
              formats={EXPORT_FORMATS}
              onExport={(format) => void exportAs(format)}
              testId="metric-export"
            />
          )}
          {question.metrics.length > 0 && (
            <CopyCall
              product={product}
              question={question}
              labels={{
                metrics: chosen.map((metric) => metric.label).join(", "),
                groups: question.groupBy
                  .map((group) => labelOf(group.column))
                  .join(", "),
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
