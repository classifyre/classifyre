"use client";

import { useEffect, useRef, useState } from "react";
import { FunctionSquare, Loader2, Plus, Sigma, X } from "lucide-react";
import { toast } from "sonner";
import {
  Alert,
  AlertDescription,
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Textarea,
} from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { ChoiceTiles } from "@/components/choice-tiles";
import {
  SqlEditor,
  type SqlEditorHandle,
} from "@/components/data-query/sql-editor";
import {
  EmbeddedAssistantLauncher,
  EmbeddedAssistantOverlay,
} from "@/components/embedded-assistant/embedded-assistant";
import { useTranslation } from "@/hooks/use-translation";
import {
  apiErrorMessage,
  type DataProductGlossaryTermDto,
} from "@/lib/data-products";
import {
  AGGREGATIONS,
  BETTER_WHEN,
  CONDITION_OPS,
  METRIC_FORMATS,
  filterValue,
  metricName,
  putMetric,
  putTable,
  semanticsOf,
  type Aggregation,
  type BetterWhen,
  type Calculation,
  type ConditionOp,
  type MetricCondition,
  type MetricFormat,
  type SemanticMetric,
  type SemanticPortDto,
  type SemanticsDraftDto,
  columnsToCalculate,
} from "@/lib/product-metrics";
import { getTerm } from "@/lib/semantic-api";
import { ConfirmDialog } from "../confirm-dialog";
import { GlossaryTermsPicker } from "../glossary-terms-picker";
import { KeyField } from "./key-field";
import { MetricCheckBox } from "./metric-check";
import { useMetricsForm, type MetricsAssistant } from "./use-metrics-assistant";
import type { MetricsDraftApi } from "./use-product-metrics";

const DECIMALS = [0, 1, 2, 3, 4, 5, 6];
const controlClass = "h-9 border-2 border-border rounded-[4px]";

function FieldSelect<T extends string>({
  label,
  value,
  onChange,
  options,
  placeholder,
  testId,
  className,
}: {
  label: string;
  value: T | null;
  onChange: (value: T) => void;
  options: readonly { value: T; label: string }[];
  placeholder?: string;
  testId: string;
  className?: string;
}) {
  return (
    <Select value={value ?? ""} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger
        className={className ?? `${controlClass} w-full`}
        aria-label={label}
        data-testid={testId}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const oneValue = (op: ConditionOp) => op !== "in" && op !== "not_in";
const noValue = (op: ConditionOp) => op.startsWith("is_");

/** One condition: column, comparison, value. */
function ConditionRow({
  condition,
  table,
  onChange,
  onRemove,
}: {
  condition: MetricCondition;
  table: SemanticPortDto;
  onChange: (next: MetricCondition) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(() =>
    condition.values.map(String).join(", "),
  );
  const values = (op: ConditionOp, typed: string, column: string) => {
    if (noValue(op)) return [];
    const type = table.columns.find((one) => one.name === column)?.type ?? "";
    return (oneValue(op) ? [typed] : typed.split(","))
      .filter((part) => part.trim())
      .map((part) => filterValue(type, part));
  };
  return (
    <div className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_9rem_1fr_auto]">
      <FieldSelect
        label={t("dataProducts.metrics.editor.column")}
        testId="metric-where-column"
        value={condition.column || null}
        placeholder={t("dataProducts.metrics.editor.chooseColumn")}
        options={table.columns.map(({ name }) => ({
          value: name,
          label: name,
        }))}
        onChange={(column) =>
          onChange({
            ...condition,
            column,
            values: values(condition.op, text, column),
          })
        }
      />
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="sm:order-last"
        onClick={onRemove}
        aria-label={t("dataProducts.metrics.editor.removeCondition")}
      >
        <X className="size-4" aria-hidden />
      </Button>
      <FieldSelect
        label={t("dataProducts.metrics.try.filterOp")}
        testId="metric-where-op"
        value={condition.op}
        options={CONDITION_OPS.map((op) => ({
          value: op,
          label: t(`dataProducts.metrics.op.${op}`),
        }))}
        onChange={(op) =>
          onChange({
            ...condition,
            op,
            values: values(op, text, condition.column),
          })
        }
      />
      {!noValue(condition.op) && (
        <Input
          className={controlClass}
          value={text}
          aria-label={t("dataProducts.metrics.editor.value")}
          title={
            oneValue(condition.op)
              ? undefined
              : t("dataProducts.metrics.editor.valuesHint")
          }
          placeholder={t("dataProducts.metrics.editor.value")}
          onChange={(event) => {
            setText(event.target.value);
            onChange({
              ...condition,
              values: values(
                condition.op,
                event.target.value,
                condition.column,
              ),
            });
          }}
          data-testid="metric-where-value"
        />
      )}
    </div>
  );
}

function FormulaFields({
  metricId,
  sql,
  tables,
  onChange,
}: {
  metricId: string;
  sql: string;
  tables: readonly SemanticPortDto[];
  onChange: (sql: string) => void;
}) {
  const { t } = useTranslation();
  const editor = useRef<SqlEditorHandle>(null);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {t("dataProducts.metrics.editor.formulaNote")}
      </p>
      <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <div
          className="min-w-0 overflow-hidden rounded-[4px] border-2 border-border"
          data-testid="metric-formula"
        >
          <SqlEditor
            ref={editor}
            path={`metric-${metricId}`}
            value={sql}
            onChange={onChange}
            onRun={() => undefined}
            catalog={null}
            height={180}
          />
        </div>
        <div className="max-h-[184px] space-y-2 overflow-y-auto rounded-[4px] border-2 border-border p-2">
          {tables.map((table) => (
            <div key={table.id}>
              <p className="text-xs font-semibold">{table.label}</p>
              <ul>
                {table.columns.map((column) => {
                  const name = `${table.name}.${column.name}`;
                  return (
                    <li key={column.name}>
                      <button
                        type="button"
                        className="w-full cursor-pointer truncate rounded-xs px-1 py-0.5 text-left font-mono text-xs hover:bg-muted"
                        title={t("dataProducts.metrics.editor.insert", {
                          column: name,
                        })}
                        onClick={() => editor.current?.insert(name)}
                      >
                        {column.name}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Adds or edits one metric beside the list. Everything goes to the draft;
 * *Check* saves it, calculates it once and says who would get no number.
 */
export function MetricEditor({
  api,
  draft,
  initial,
  isNew,
  chat,
  onClose,
  onSaved,
}: {
  api: MetricsDraftApi;
  draft: SemanticsDraftDto;
  initial: SemanticMetric;
  isNew: boolean;
  chat: MetricsAssistant;
  onClose: () => void;
  /** The draft changed: what is not published yet has to be counted again. */
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [metric, setMetric] = useState(initial);
  const [keys, setKeys] = useState<Record<string, string[]>>({});
  const [named, setNamed] = useState(!isNew);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [term, setTerm] = useState<DataProductGlossaryTermDto | null>(null);
  // What the other kind of calculation said, for people who switch back.
  const other = useRef<Partial<Record<Calculation["kind"], SemanticMetric>>>(
    {},
  );

  useEffect(() => {
    if (!initial.termId) return;
    let alive = true;
    getTerm(initial.termId)
      .then((found) => alive && setTerm(found))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [initial.termId]);

  const semantics = semanticsOf(draft);
  const taken = semantics.metrics
    .filter((one) => one.id !== metric.id)
    .map((one) => one.name);
  const patch = (next: Partial<SemanticMetric>) => {
    setDirty(true);
    setMetric((now) => ({ ...now, ...next }));
  };
  useMetricsForm(chat, {
    // Without a name nobody can say which metric it is.
    semantics:
      (dirty || isNew) && metric.name
        ? putMetric(semantics, metric)
        : semantics,
    metric,
    show: (next) => {
      setMetric(next ?? initial);
      setNamed(next !== null);
      setKeys({});
      setDirty(false);
      other.current = {};
    },
  });
  const { session } = chat;
  const { calculation } = metric;
  const table = draft.tables.find((one) => one.id === metric.table);
  const keyOf = (id: string) => keys[id] ?? semantics.tables[id]?.key ?? [];
  const simple = (next: Partial<Extract<Calculation, { kind: "simple" }>>) =>
    calculation.kind === "simple" &&
    patch({ calculation: { ...calculation, ...next } });

  const switchTo = (kind: Calculation["kind"]) => {
    if (kind === calculation.kind) return;
    other.current[calculation.kind] = metric;
    const before = other.current[kind];
    patch({
      table: before?.table ?? (kind === "simple" ? null : metric.table),
      calculation:
        before?.calculation ??
        (kind === "simple"
          ? { kind, aggregation: "sum", column: null, where: [] }
          : { kind, sql: "" }),
    });
  };

  const save = async (then: "check" | "save") => {
    setBusy(then);
    setError(null);
    try {
      if (dirty || isNew) {
        let next = putMetric(semantics, metric);
        for (const [id, key] of Object.entries(keys)) {
          next = putTable(next, id, { key });
        }
        await api.save(next);
        setDirty(false);
        onSaved();
      }
      if (then === "check") {
        await api.check();
      } else {
        toast.success(t("dataProducts.metrics.editor.savedToast"));
        onClose();
      }
    } catch (cause) {
      setError(await apiErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const pickTerm = (next: DataProductGlossaryTermDto | null) => {
    setTerm(next);
    patch({ termId: next?.id ?? null });
    if (!next) return;
    void getTerm(next.id)
      .then(({ definition }) =>
        setMetric((now) =>
          definition && !now.description && now.termId === next.id
            ? { ...now, description: definition }
            : now,
        ),
      )
      .catch(() => undefined);
  };

  return (
    <Sheet
      open
      onOpenChange={(open) => !open && (dirty ? setLeaving(true) : onClose())}
    >
      <SheetContent
        className={cn(
          "w-full gap-0 sm:max-w-3xl",
          session.open && "lg:max-w-[72rem] lg:pr-[400px]",
        )}
        data-testid="metric-editor"
        onEscapeKeyDown={(event) => {
          // From inside the chat it closes the chat, not the form.
          const at = document.activeElement;
          if (!at?.closest('[data-testid="embedded-assistant-overlay"]'))
            return;
          event.preventDefault();
          session.setOpen(false);
        }}
      >
        <SheetHeader className="border-b border-border p-5 pr-12">
          <SheetTitle>
            {isNew
              ? t("dataProducts.metrics.editor.addTitle")
              : t("dataProducts.metrics.editor.editTitle", {
                  name: initial.label || t("dataProducts.metrics.unnamed"),
                })}
          </SheetTitle>
          <SheetDescription>
            {t("dataProducts.metrics.editor.desc")}
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="metric-label">
                {t("dataProducts.metrics.editor.label")}
              </Label>
              <Input
                id="metric-label"
                className={controlClass}
                value={metric.label}
                maxLength={120}
                placeholder={t("dataProducts.metrics.editor.labelPlaceholder")}
                onChange={({ target }) =>
                  patch({
                    label: target.value,
                    // The name follows until somebody gave it one of its own.
                    ...(named ? {} : { name: metricName(target.value, taken) }),
                  })
                }
                data-testid="metric-label"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="metric-name">
                {t("dataProducts.metrics.editor.name")}
              </Label>
              <Input
                id="metric-name"
                className={`${controlClass} font-mono`}
                value={metric.name}
                maxLength={63}
                aria-describedby="metric-name-hint"
                onChange={({ target }) => {
                  setNamed(true);
                  patch({ name: target.value });
                }}
                data-testid="metric-name"
              />
              <p
                id="metric-name-hint"
                className="text-xs text-muted-foreground"
              >
                {t("dataProducts.metrics.editor.nameHint")}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="metric-meaning">
              {t("dataProducts.metrics.editor.meaning")}
            </Label>
            <Textarea
              className="rounded-[4px] border-2 border-border"
              id="metric-meaning"
              rows={2}
              maxLength={2000}
              value={metric.description}
              placeholder={t("dataProducts.metrics.editor.meaningPlaceholder")}
              onChange={({ target }) => patch({ description: target.value })}
              data-testid="metric-meaning"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="metric-term">
              {t("dataProducts.metrics.editor.term")}
            </Label>
            <GlossaryTermsPicker
              id="metric-term"
              testId="metric-term"
              value={term ? [term] : []}
              onChange={(next) => pickTerm(next.at(-1) ?? null)}
            />
            <p className="text-xs text-muted-foreground">
              {t("dataProducts.metrics.editor.termHint")}
            </p>
          </div>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold">
              {t("dataProducts.metrics.editor.calculation")}
            </h3>
            <ChoiceTiles
              label={t("dataProducts.metrics.editor.calculation")}
              testId="metric-kind"
              value={calculation.kind}
              onChange={switchTo}
              options={[
                {
                  value: "simple",
                  icon: Sigma,
                  label: t("dataProducts.metrics.editor.simple"),
                  hint: t("dataProducts.metrics.editor.simpleHint"),
                },
                {
                  value: "formula",
                  icon: FunctionSquare,
                  label: t("dataProducts.metrics.editor.formula"),
                  hint: t("dataProducts.metrics.editor.formulaHint"),
                },
              ]}
            />
            {calculation.kind === "formula" ? (
              <FormulaFields
                metricId={metric.id}
                sql={calculation.sql}
                tables={draft.tables}
                onChange={(sql) =>
                  sql !== calculation.sql &&
                  patch({ calculation: { kind: "formula", sql } })
                }
              />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>{t("dataProducts.metrics.editor.table")}</Label>
                    <FieldSelect
                      label={t("dataProducts.metrics.editor.table")}
                      testId="metric-table"
                      value={metric.table}
                      placeholder={t("dataProducts.metrics.editor.chooseTable")}
                      options={draft.tables.map((one) => ({
                        value: one.id,
                        label: one.label,
                      }))}
                      onChange={(id) => {
                        if (id === metric.table) return;
                        // Another table has other columns.
                        patch({
                          table: id,
                          calculation: {
                            ...calculation,
                            column: null,
                            where: [],
                          },
                        });
                      }}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>
                      {t("dataProducts.metrics.editor.aggregation")}
                    </Label>
                    <FieldSelect<Aggregation>
                      label={t("dataProducts.metrics.editor.aggregation")}
                      testId="metric-aggregation"
                      value={calculation.aggregation}
                      options={AGGREGATIONS.map((one) => ({
                        value: one,
                        label: t(`dataProducts.metrics.aggregation.${one}`),
                      }))}
                      onChange={(aggregation) =>
                        simple({
                          aggregation,
                          ...(aggregation === "count_rows"
                            ? { column: null }
                            : {}),
                        })
                      }
                    />
                  </div>
                  {calculation.aggregation !== "count_rows" && (
                    <div className="space-y-1.5">
                      <Label>{t("dataProducts.metrics.editor.column")}</Label>
                      <FieldSelect
                        label={t("dataProducts.metrics.editor.column")}
                        testId="metric-column"
                        value={calculation.column}
                        placeholder={t(
                          "dataProducts.metrics.editor.chooseColumn",
                        )}
                        options={columnsToCalculate(
                          table?.columns ?? [],
                          calculation.aggregation,
                          calculation.column,
                        ).map(({ name }) => ({ value: name, label: name }))}
                        onChange={(column) => simple({ column })}
                      />
                    </div>
                  )}
                </div>
                {table && (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Label>
                          {t("dataProducts.metrics.editor.conditions")}
                        </Label>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            simple({
                              where: [
                                ...calculation.where,
                                { column: "", op: "in", values: [] },
                              ],
                            })
                          }
                          data-testid="metric-where-add"
                        >
                          <Plus className="mr-1.5 size-4" aria-hidden />
                          {t("dataProducts.metrics.editor.addCondition")}
                        </Button>
                      </div>
                      {calculation.where.map((condition, index) => (
                        <ConditionRow
                          // A removed row must not hand its text to the next.
                          key={`${calculation.where.length}-${index}`}
                          condition={condition}
                          table={table}
                          onChange={(next) =>
                            simple({
                              where: calculation.where.map((one, at) =>
                                at === index ? next : one,
                              ),
                            })
                          }
                          onRemove={() =>
                            simple({
                              where: calculation.where.filter(
                                (_, at) => at !== index,
                              ),
                            })
                          }
                        />
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <Label>
                        {t("dataProducts.metrics.editor.key", {
                          table: table.label,
                        })}
                      </Label>
                      <KeyField
                        table={table}
                        value={keyOf(table.id)}
                        onChange={(key) => {
                          setDirty(true);
                          setKeys((now) => ({ ...now, [table.id]: key }));
                        }}
                      />
                      <p className="text-xs text-muted-foreground">
                        {t("dataProducts.metrics.editor.keyHint")}
                      </p>
                    </div>
                  </>
                )}
              </>
            )}
          </section>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="metric-unit">
                {t("dataProducts.metrics.editor.unit")}
              </Label>
              <Input
                id="metric-unit"
                className={controlClass}
                value={metric.unit ?? ""}
                maxLength={40}
                placeholder={t("dataProducts.metrics.editor.unitPlaceholder")}
                onChange={({ target }) => patch({ unit: target.value || null })}
                data-testid="metric-unit"
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("dataProducts.metrics.editor.format")}</Label>
              <FieldSelect<MetricFormat>
                label={t("dataProducts.metrics.editor.format")}
                testId="metric-format"
                value={metric.format}
                options={METRIC_FORMATS.map((one) => ({
                  value: one,
                  label: t(`dataProducts.metrics.format.${one}`),
                }))}
                onChange={(format) => patch({ format })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("dataProducts.metrics.editor.decimals")}</Label>
              <FieldSelect
                label={t("dataProducts.metrics.editor.decimals")}
                testId="metric-decimals"
                value={String(metric.decimals)}
                options={DECIMALS.map((n) => ({
                  value: String(n),
                  label: String(n),
                }))}
                onChange={(n) => patch({ decimals: Number(n) })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t("dataProducts.metrics.editor.better")}</Label>
              <FieldSelect<BetterWhen>
                label={t("dataProducts.metrics.editor.better")}
                testId="metric-better"
                value={metric.betterWhen}
                options={BETTER_WHEN.map((one) => ({
                  value: one,
                  label: t(`dataProducts.metrics.editor.${one}`),
                }))}
                onChange={(betterWhen) => patch({ betterWhen })}
              />
            </div>
            <p className="col-span-full text-xs text-muted-foreground">
              {t(`dataProducts.metrics.format.${metric.format}Hint`)}
            </p>
          </div>

          <MetricCheckBox
            draft={draft}
            metricId={metric.id}
            unsaved={
              dirty || !semantics.metrics.some((m) => m.id === metric.id)
            }
          />
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <SheetFooter className="flex-row flex-wrap justify-end gap-2 border-t border-border p-4">
          <EmbeddedAssistantLauncher
            session={session}
            className="mr-auto h-9 rounded-[4px]"
          />
          <Button
            variant="outline"
            onClick={() => (dirty ? setLeaving(true) : onClose())}
          >
            {t("common.cancel")}
          </Button>
          <Button
            variant="outline"
            disabled={busy !== null || draft.check?.status === "running"}
            onClick={() => void save("check")}
            data-testid="metric-check-run"
          >
            {busy === "check" && (
              <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
            )}
            {t("dataProducts.metrics.editor.check")}
          </Button>
          <Button
            disabled={busy !== null}
            onClick={() => void save("save")}
            data-testid="metric-save"
          >
            {busy === "save" && (
              <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
            )}
            {t("dataProducts.metrics.editor.save")}
          </Button>
        </SheetFooter>
        <EmbeddedAssistantOverlay
          session={session}
          placeholder={t("embeddedAssistant.metrics.placeholder")}
          dockedOnly
          className="absolute inset-y-0 right-0 z-10 rounded-none border-y-0 border-r-0"
        />
      </SheetContent>
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title={t("dataProducts.metrics.editor.leave")}
        description={t("dataProducts.metrics.editor.leaveDesc")}
        action={t("dataProducts.metrics.editor.leaveAction")}
        onConfirm={onClose}
        testId="metric-leave-confirm"
      />
    </Sheet>
  );
}
