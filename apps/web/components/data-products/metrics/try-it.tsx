"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Info, Loader2, Plus, SquareTerminal, X } from "lucide-react";
import { toast } from "sonner";
import {
  Alert,
  AlertDescription,
  Button,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components";
import { CopyBlock } from "@/components/copy-block";
import { ExportMenu } from "@/components/export-menu";
import { useCan } from "@/hooks/use-me";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  cancelQuery,
  downloadExport,
  fetchRows,
  runErrorMessage,
  waitForRun,
  type ExportFormat,
  type QueryRows,
  type QueryRun,
} from "@/lib/data-query";
import type { DataProductDto } from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";
import {
  CONDITION_OPS,
  GRAINS,
  askMetrics,
  filterValue,
  formatGroup,
  formatMetric,
  isReady,
  questionColumns,
  resultColumns,
  shapeOf,
  withMetrics,
  type ConditionOp,
  type MetricGrain,
  type MetricQuestion,
  type ProductMetricsDto,
  type QuestionColumn,
} from "@/lib/product-metrics";
import { OptionPicker, type PickerOption } from "./column-picker";
import { PickedChip } from "./key-field";
import { MetricChart } from "./metric-chart";
import { useNumberLanguage } from "./metric-words";

const EXPORT_FORMATS: ExportFormat[] = ["xlsx", "csv", "parquet"];
/** Rows shown on the page; the query page and the export have the rest. */
const SHOWN_ROWS = 500;

interface Answer {
  run: QueryRun;
  rows: QueryRows;
}

interface RunNote {
  code: string;
  tables?: string[];
  linkedOnly?: boolean;
  columns?: string[];
}

/** A condition being written: column, comparison, value. */
function FilterPopover({
  columns,
  onAdd,
}: {
  columns: readonly QuestionColumn[];
  onAdd: (filter: MetricQuestion["filters"][number]) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [ref, setRef] = useState("");
  const [op, setOp] = useState<ConditionOp>("in");
  const [text, setText] = useState("");
  const column = columns.find((one) => one.ref === ref);
  const bare = op.startsWith("is_");
  const dates = column?.isDate && !op.endsWith("in");
  const values = bare
    ? []
    : (op.endsWith("in") ? text.split(",") : [text])
        .filter((part) => part.trim())
        .map((part) => filterValue(column?.type ?? "", part));
  const add = () => {
    onAdd({ column: ref, op, values });
    setOpen(false);
    setText("");
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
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
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)]" align="start">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <div className="space-y-1.5">
            <Label>{t("dataProducts.metrics.try.filterColumn")}</Label>
            <Select
              value={ref}
              onValueChange={(next) => {
                setRef(next);
                // Dates are asked for by a beginning or an end.
                const isDate = columns.find((one) => one.ref === next)?.isDate;
                if (isDate) setOp("gte");
              }}
            >
              <SelectTrigger
                className="w-full rounded-[4px] border-2 border-border"
                aria-label={t("dataProducts.metrics.try.filterColumn")}
                data-testid="metric-try-filter-column"
              >
                <SelectValue
                  placeholder={t("dataProducts.metrics.editor.chooseColumn")}
                />
              </SelectTrigger>
              <SelectContent>
                {columns.map((one) => (
                  <SelectItem
                    key={one.ref}
                    value={one.ref}
                    disabled={Boolean(one.unreachableFrom) || !one.canFilter}
                  >
                    {one.tableLabel}: {one.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t("dataProducts.metrics.try.filterOp")}</Label>
            <Select
              value={op}
              onValueChange={(next) => setOp(next as ConditionOp)}
            >
              <SelectTrigger
                className="w-full rounded-[4px] border-2 border-border"
                aria-label={t("dataProducts.metrics.try.filterOp")}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CONDITION_OPS.map((one) => (
                  <SelectItem key={one} value={one}>
                    {t(`dataProducts.metrics.op.${one}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {!bare && (
            <div className="space-y-1.5">
              <Label htmlFor="metric-try-filter-value">
                {t("dataProducts.metrics.editor.value")}
              </Label>
              <Input
                id="metric-try-filter-value"
                type={dates ? "date" : "text"}
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="rounded-[4px] border-2 border-border"
                data-testid="metric-try-filter-value"
              />
              {op.endsWith("in") && (
                <p className="text-xs text-muted-foreground">
                  {t("dataProducts.metrics.editor.valuesHint")}
                </p>
              )}
            </div>
          )}
          <Button
            type="submit"
            size="sm"
            disabled={!column || (!bare && values.length === 0)}
            data-testid="metric-try-filter-add"
          >
            {t("dataProducts.metrics.try.addThis")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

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

function AnswerView({
  answer,
  published,
}: {
  answer: Answer;
  published: ProductMetricsDto;
}) {
  const { t } = useTranslation();
  const language = useNumberLanguage();
  const [asTable, setAsTable] = useState(false);
  const { run, rows } = answer;
  const columns = useMemo(() => resultColumns(run), [run]);
  const metricOf = useCallback(
    (reference: string) =>
      published.metrics.find((metric) => metric.reference === reference),
    [published.metrics],
  );
  const shape = shapeOf(columns, rows.rows.length, metricOf);
  const drawn = shape === "line" || shape === "bar";
  const labelOf = (column: (typeof columns)[number]) => {
    if (column.kind === "metric") return metricOf(column.of)?.label;
    return questionColumns(published, []).find((one) => one.ref === column.of)
      ?.label;
  };
  const empty = t("dataProducts.metrics.try.noValue");
  const notes = ((run.metricQuery?.notes ?? []) as unknown as RunNote[]).map(
    (note) => {
      const tables = (note.tables ?? [])
        .map(
          (name) =>
            published.tables.find((table) => table.name === name)?.label ??
            name,
        )
        .join(", ");
      if (note.code === "hashed_groups") {
        return t("dataProducts.metrics.try.hashedGroups", {
          columns: (note.columns ?? []).join(", "),
        });
      }
      return note.linkedOnly
        ? t("dataProducts.metrics.try.rowFilteredLinked", { tables })
        : t("dataProducts.metrics.try.rowFiltered", { tables });
    },
  );
  const at = (name: string) =>
    rows.columns.findIndex((column) => column.name === name);

  return (
    <div className="space-y-3" data-testid="metric-answer" data-shape={shape}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          {notes.map((note) => (
            <p
              key={note}
              className="flex items-start gap-1.5 text-sm"
              data-testid="metric-note"
            >
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              {note}
            </p>
          ))}
        </div>
        {drawn && (
          <Tabs
            value={asTable ? "table" : "chart"}
            onValueChange={(next) => setAsTable(next === "table")}
          >
            <TabsList className="h-8">
              <TabsTrigger value="chart">
                {t("dataProducts.metrics.try.chart")}
              </TabsTrigger>
              <TabsTrigger value="table" data-testid="metric-as-table">
                {t("dataProducts.metrics.try.table")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
      </div>

      {rows.rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t("dataProducts.metrics.try.noRows")}
        </p>
      ) : shape === "number" ? (
        <dl className="flex flex-wrap gap-x-10 gap-y-4 py-2">
          {columns.map((column) => {
            const metric = metricOf(column.of);
            return (
              <div key={column.name}>
                <dt className="text-sm text-muted-foreground">
                  {labelOf(column) ?? column.name}
                </dt>
                <dd
                  className="text-3xl font-semibold tabular-nums [overflow-wrap:anywhere]"
                  data-testid={`metric-value-${column.name}`}
                >
                  {metric
                    ? formatMetric(
                        rows.rows[0]![at(column.name)],
                        metric,
                        language,
                      )
                    : String(rows.rows[0]![at(column.name)])}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : drawn && !asTable ? (
        <MetricChart
          shape={shape}
          columns={columns}
          result={rows}
          metricOf={metricOf}
        />
      ) : (
        <div className="max-h-[420px] overflow-auto rounded-[4px] border border-border">
          <Table>
            <TableHeader className="sticky top-0 bg-card">
              <TableRow>
                {columns.map((column) => (
                  <TableHead
                    key={column.name}
                    className={
                      column.kind === "metric" ? "text-right" : undefined
                    }
                  >
                    {labelOf(column) ?? column.name}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.rows.slice(0, SHOWN_ROWS).map((row, index) => (
                <TableRow key={index}>
                  {columns.map((column) => {
                    const value = row[at(column.name)];
                    const metric =
                      column.kind === "metric" ? metricOf(column.of) : null;
                    return (
                      <TableCell
                        key={column.name}
                        className={
                          column.kind === "metric"
                            ? "text-right tabular-nums"
                            : undefined
                        }
                      >
                        {metric
                          ? formatMetric(value, metric, language)
                          : formatGroup(value, column.grain, language, empty)}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

/**
 * Asks the published metrics a question: what to show, by which columns, for
 * which rows. Nothing is calculated before a click, because it reads data.
 */
export function TryIt({
  product,
  published,
  question,
  onQuestionChange,
  onRequestAccess,
}: {
  product: DataProductDto;
  published: ProductMetricsDto;
  question: MetricQuestion | null;
  onQuestionChange: (next: MetricQuestion) => void;
  onRequestAccess?: () => void;
}) {
  const { t } = useTranslation();
  const href = useNsPath();
  const canExport = useCan("data.export");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [run, setRun] = useState<QueryRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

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

  const change = (next: MetricQuestion) => {
    // The old answer is not the answer to the new question.
    stop.current?.abort();
    setAnswer(null);
    setError(null);
    setBusy(false);
    onQuestionChange(next);
  };
  const labelOf = (ref: string) =>
    columns.find((column) => column.ref === ref)?.label ?? ref;

  const calculate = async () => {
    stop.current?.abort();
    const control = new AbortController();
    stop.current = control;
    setBusy(true);
    setAnswer(null);
    setError(null);
    setRun(null);
    try {
      const started = await askMetrics(product.id, question);
      const done = await waitForRun(
        started.id,
        (next) => !control.signal.aborted && setRun(next),
        control.signal,
      );
      const failed = runErrorMessage(done);
      if (failed || done.status !== "SUCCESS") {
        setError(failed ?? t("dataQuery.export.failed"));
        return;
      }
      const rows = await fetchRows(done);
      if (!control.signal.aborted) setAnswer({ run: done, rows });
    } catch (cause) {
      if (control.signal.aborted) return;
      setError(await apiErrorMessage(cause));
    } finally {
      if (stop.current === control) setBusy(false);
    }
  };
  const cancel = () => {
    stop.current?.abort();
    setBusy(false);
    if (run) void cancelQuery(run.id).catch(() => undefined);
  };

  const exportAs = async (format: ExportFormat) => {
    try {
      const started = await askMetrics(product.id, { ...question, format });
      const done = await waitForRun(started.id, () => undefined);
      const failed = runErrorMessage(done);
      if (failed) throw new Error(failed);
      await downloadExport(done);
      toast.success(t("dataQuery.export.done", { count: done.rowCount ?? 0 }));
    } catch (cause) {
      toast.error(await apiErrorMessage(cause));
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
  const groupOptions: PickerOption[] = columns
    .filter(
      (column) => !question.groupBy.some((one) => one.column === column.ref),
    )
    .map((column) => ({
      value: column.ref,
      label: column.label,
      group: column.tableLabel,
      disabledReason: column.unreachableFrom
        ? t("dataProducts.metrics.try.unreachable", {
            metric: column.unreachableFrom,
          })
        : column.canGroup
          ? null
          : t("dataProducts.metrics.try.notYours"),
    }));

  const rowClass = "grid gap-2 sm:grid-cols-[8rem_1fr] sm:items-start";
  const rowLabel = "text-sm font-medium sm:pt-1.5";

  return (
    <div
      className="rounded-[4px] border-2 border-border bg-card"
      data-testid="metrics-question"
    >
      <div className="space-y-3 border-b-2 border-border p-4">
        <div className={rowClass}>
          <span className={rowLabel}>{t("dataProducts.metrics.try.show")}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {chosen.map((metric) => (
              <PickedChip
                key={metric.id}
                name={metric.label}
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
                name={labelOf(group.column)}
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
                name={labelOf(filter.column)}
                onRemove={() =>
                  change({
                    ...question,
                    filters: question.filters.filter((one) => one !== filter),
                  })
                }
              >
                <span className="truncate">
                  {labelOf(filter.column)}{" "}
                  {t(`dataProducts.metrics.op.${filter.op}`)}{" "}
                  {(filter.values ?? []).map(String).join(", ")}
                </span>
              </PickedChip>
            ))}
            <FilterPopover
              columns={columns}
              onAdd={(filter) =>
                change({ ...question, filters: [...question.filters, filter] })
              }
            />
            <div className="ml-auto">
              {busy ? (
                <Button size="sm" variant="outline" onClick={cancel}>
                  <X className="mr-1.5 size-4" aria-hidden />
                  {t("dataProducts.metrics.try.stop")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={question.metrics.length === 0}
                  onClick={() => void calculate()}
                  data-testid="metric-calculate"
                >
                  {t("dataProducts.metrics.try.calculate")}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="p-4" aria-live="polite">
        {busy && (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {t(
              run?.status === "RUNNING"
                ? "dataProducts.metrics.try.running"
                : "dataProducts.metrics.try.waiting",
            )}
          </p>
        )}
        {!busy && error && (
          <Alert variant="destructive" data-testid="metric-try-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {!busy && !error && !answer && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t("dataProducts.metrics.try.intro")}
          </p>
        )}
        {answer && <AnswerView answer={answer} published={published} />}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-2.5">
        {answer && (
          <span className="mr-auto text-xs text-muted-foreground">
            {t("dataProducts.metrics.try.summary", {
              rows: answer.run.rowCount ?? answer.rows.rows.length,
              seconds: (
                ((answer.run.finishedAt?.getTime() ?? 0) -
                  (answer.run.startedAt?.getTime() ?? 0)) /
                1000
              ).toFixed(1),
            })}
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {answer && (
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
          {answer && canExport && (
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
