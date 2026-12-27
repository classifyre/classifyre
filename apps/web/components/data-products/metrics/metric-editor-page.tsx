"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
  Skeleton,
  Textarea,
} from "@workspace/ui/components";
import { ChoiceTiles } from "@/components/choice-tiles";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  SqlEditor,
  type SqlEditorHandle,
} from "@/components/data-query/sql-editor";
import { DetailBackButton } from "@/components/detail-back-button";
import { useEntityDocumentTitle } from "@/components/document-title-updater";
import {
  EmbeddedAssistantLauncher,
  EmbeddedAssistantOverlay,
} from "@/components/embedded-assistant/embedded-assistant";
import {
  GovernanceSteps,
  type GovernanceStep,
} from "@/components/governance/governance-steps";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import { StickyActionToolbar } from "@/components/sticky-action-toolbar";
import { useTranslation } from "@/hooks/use-translation";
import { editMetricPath, metricPath } from "@/lib/data-product-paths";
import {
  apiErrorMessage,
  useDataProduct,
  type DataProductDto,
  type DataProductGlossaryTermDto,
} from "@/lib/data-products";
import { useNsPath } from "@/lib/ns-path";
import {
  AGGREGATIONS,
  BETTER_WHEN,
  CONDITION_OPS,
  METRIC_FORMATS,
  columnsToCalculate,
  filterValue,
  metricName,
  newMetric,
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
} from "@/lib/product-metrics";
import { getTerm } from "@/lib/semantic-api";
import { StepCard } from "../editor/step-card";
import { GlossaryTermsPicker } from "../glossary-terms-picker";
import { KeyField } from "./key-field";
import { MetricCheck, isMetricChecked } from "./metric-check";
import { useMetricsAssistant, useMetricsForm } from "./use-metrics-assistant";
import {
  useMetricsDraft,
  usePublishedMetrics,
  type MetricsDraftApi,
} from "./use-product-metrics";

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
  foreign,
  tables,
  onChange,
}: {
  metricId: string;
  sql: string;
  /** What an imported file says instead, in the language of another tool. */
  foreign: SemanticMetric["foreignFormula"];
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
      {foreign && !sql.trim() && (
        <div
          className="space-y-1.5 rounded-[4px] border-2 border-border bg-muted/30 p-3"
          data-testid="metric-foreign-formula"
        >
          <p className="text-sm">
            {t("dataProducts.metrics.editor.foreign", {
              dialect: foreign.dialect,
            })}
          </p>
          <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs [overflow-wrap:anywhere]">
            {foreign.expression}
          </pre>
        </div>
      )}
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
            tables={tables}
            height={240}
          />
        </div>
        <div className="max-h-[244px] space-y-2 overflow-y-auto rounded-[4px] border-2 border-border p-2">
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

/** `/data-products/<id>/metrics/new` and `…/metrics/<metric>/edit`. */
export function MetricEditorPage({
  productId,
  metricId,
}: {
  productId: string;
  /** Its id or its name; null for a new one. */
  metricId: string | null;
}) {
  const { t } = useTranslation();
  const { data: product, error, reload } = useDataProduct(productId);
  if (!product) {
    return error ? (
      <LoadFailed message={error} onRetry={reload} />
    ) : (
      <EditorSkeleton />
    );
  }
  const mayEdit =
    product.canEdit &&
    product.lifecycleStatus !== "retired" &&
    product.lifecycleStatus !== "proposed";
  return mayEdit ? (
    <EditMetric product={product} metricId={metricId} />
  ) : (
    <div className="space-y-4">
      <DetailBackButton fallbackHref={metricPath(product)} />
      <Alert>
        <AlertDescription>
          {t("dataProducts.metrics.editor.cannotEdit")}
        </AlertDescription>
      </Alert>
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div className="space-y-4" data-testid="metric-editor-loading">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-64 w-full rounded-[4px]" />
      <Skeleton className="h-64 w-full rounded-[4px]" />
    </div>
  );
}

/** Reads the draft, and finds the metric in it. */
function EditMetric({
  product,
  metricId,
}: {
  product: DataProductDto;
  metricId: string | null;
}) {
  const { t } = useTranslation();
  const api = useMetricsDraft(product.id, true);
  const { draft } = api;
  const [initial, setInitial] = useState<SemanticMetric | "gone" | null>(null);
  useEffect(() => {
    if (!draft || initial) return;
    if (metricId === null) {
      setInitial(
        newMetric(draft.tables.length === 1 ? draft.tables[0]!.id : null),
      );
      return;
    }
    const { metrics } = semanticsOf(draft);
    setInitial(
      metrics.find((one) => one.id === metricId || one.name === metricId) ??
        "gone",
    );
  }, [draft, initial, metricId]);

  if (api.error && !draft) {
    return <LoadFailed message={api.error} onRetry={() => void api.reload()} />;
  }
  if (!draft || !initial) return <EditorSkeleton />;
  if (initial === "gone") {
    return (
      <div className="space-y-4">
        <DetailBackButton fallbackHref={metricPath(product)} />
        <Alert variant="destructive">
          <AlertDescription>
            {t("dataProducts.metrics.detail.notFound", {
              name: metricId ?? "",
            })}
          </AlertDescription>
        </Alert>
      </div>
    );
  }
  return (
    <MetricForm
      product={product}
      api={api}
      draft={draft}
      initial={initial}
      isNew={metricId === null}
    />
  );
}

/**
 * Adds or changes one metric. Everything goes to the draft; *Check* saves it,
 * calculates it once and says who would get no number.
 */
function MetricForm({
  product,
  api,
  draft,
  initial,
  isNew,
}: {
  product: DataProductDto;
  api: MetricsDraftApi;
  draft: SemanticsDraftDto;
  initial: SemanticMetric;
  isNew: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = useNsPath();
  const { published } = usePublishedMetrics(product.id, product.currentVersion);
  const chat = useMetricsAssistant({
    product,
    api,
    published,
    canEdit: true,
    onSaved: () => undefined,
  });
  const [metric, setMetric] = useState(initial);
  const [keys, setKeys] = useState<Record<string, string[]>>({});
  const [named, setNamed] = useState(!isNew);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [term, setTerm] = useState<DataProductGlossaryTermDto | null>(null);
  const [jumpTo, setJumpTo] = useState<{ id: string; at: number } | null>(null);
  // What the other kind of calculation said, for people who switch back.
  const other = useRef<Partial<Record<Calculation["kind"], SemanticMetric>>>(
    {},
  );
  const title = isNew
    ? t("dataProducts.metrics.editor.addTitle")
    : t("dataProducts.metrics.editor.editTitle", {
        name: initial.label || t("dataProducts.metrics.unnamed"),
      });
  useEntityDocumentTitle(title);

  const termId = metric.termId;
  useEffect(() => {
    if (!termId) {
      setTerm(null);
      return;
    }
    let alive = true;
    getTerm(termId)
      .then((found) => alive && setTerm(found))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [termId]);

  // Leaving with changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const semantics = semanticsOf(draft);
  const stored = semantics.metrics.some((one) => one.id === metric.id);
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
      (dirty || !stored) && metric.name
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

  const leave = () =>
    router.push(href(metricPath(product, stored ? metric.id : undefined)));
  const save = async (then: "check" | "save") => {
    setBusy(then);
    setError(null);
    try {
      if (dirty || !stored) {
        let next = putMetric(semantics, metric);
        for (const [id, key] of Object.entries(keys)) {
          next = putTable(next, id, { key });
        }
        await api.save(next);
        setDirty(false);
        if (!stored) {
          // Loading the page again must open this one, not a second new one.
          window.history.replaceState(
            null,
            "",
            href(editMetricPath(product, metric.id)),
          );
        }
      }
      if (then === "check") {
        setJumpTo({ id: "check", at: Date.now() });
        await api.check();
      } else {
        toast.success(t("dataProducts.metrics.editor.savedToast"));
        router.push(href(metricPath(product, metric.id)));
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

  const unsaved = dirty || !stored;
  const steps: GovernanceStep[] = [
    {
      id: "basics",
      title: t("dataProducts.create.basics"),
      description: t("dataProducts.metrics.editor.stepBasics"),
      complete: Boolean(
        metric.label.trim() && metric.name && metric.description.trim(),
      ),
      content: (
        <StepCard
          title={t("dataProducts.create.basics")}
          description={t("dataProducts.metrics.editor.stepBasicsDesc")}
        >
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
        </StepCard>
      ),
    },
    {
      id: "calculation",
      title: t("dataProducts.metrics.editor.calculation"),
      description: t("dataProducts.metrics.editor.stepCalculation"),
      complete:
        calculation.kind === "formula"
          ? calculation.sql.trim() !== ""
          : metric.table !== null &&
            (calculation.aggregation === "count_rows" ||
              calculation.column !== null) &&
            keyOf(metric.table).length > 0,
      content: (
        <StepCard title={t("dataProducts.metrics.editor.calculation")}>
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
              foreign={metric.foreignFormula}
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
                  <Label>{t("dataProducts.metrics.editor.aggregation")}</Label>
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
        </StepCard>
      ),
    },
    {
      id: "display",
      title: t("dataProducts.metrics.editor.display"),
      description: t("dataProducts.metrics.editor.stepDisplay"),
      complete: metric.format !== "currency" || Boolean(metric.unit),
      content: (
        <StepCard title={t("dataProducts.metrics.editor.display")}>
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
        </StepCard>
      ),
    },
    {
      id: "check",
      title: t("dataProducts.metrics.editor.checkTitle"),
      description: t("dataProducts.metrics.editor.stepCheck"),
      complete: !unsaved && isMetricChecked(draft, metric.id),
      content: (
        <StepCard title={t("dataProducts.metrics.editor.checkTitle")}>
          <MetricCheck draft={draft} metricId={metric.id} unsaved={unsaved} />
        </StepCard>
      ),
    },
  ];
  const checking = busy === "check" || draft.check?.status === "running";

  return (
    <div className="space-y-6" data-testid="metric-editor">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <DetailBackButton
            fallbackHref={metricPath(product)}
            className="shrink-0"
            onLeave={dirty ? () => setLeaving(true) : undefined}
          />
          <PageTitle
            title={title}
            description={t("dataProducts.metrics.editor.pageDesc", {
              product: product.name,
            })}
          />
        </div>
        <EmbeddedAssistantLauncher
          session={session}
          className="h-9 rounded-[4px]"
        />
      </div>

      <GovernanceSteps
        label={t("dataProducts.metrics.editor.stepsLabel")}
        steps={steps}
        jumpTo={jumpTo}
        footer={
          <StickyActionToolbar
            notice={
              error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : undefined
            }
            onCancel={() => (dirty ? setLeaving(true) : leave())}
            cancelLabel={t("common.cancel")}
            isBusy={busy !== null}
            onTest={() => void save("check")}
            testDisabled={checking}
            testLabel={t("dataProducts.metrics.editor.check")}
            testTestId="metric-check-run"
            testIcon={
              checking ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
              ) : undefined
            }
            onSaveAndRun={() => void save("save")}
            saveAndRunLabel={t("dataProducts.metrics.editor.save")}
            saveAndRunTestId="metric-save"
            runIcon={
              busy === "save" ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden />
              ) : undefined
            }
          />
        }
      />

      <EmbeddedAssistantOverlay
        session={session}
        placeholder={t("embeddedAssistant.metrics.placeholder")}
        floatingOnly
      />
      <ConfirmDialog
        open={leaving}
        onOpenChange={setLeaving}
        title={t("dataProducts.metrics.editor.leave")}
        description={t("dataProducts.metrics.editor.leaveDesc")}
        action={t("dataProducts.metrics.editor.leaveAction")}
        onConfirm={leave}
        testId="metric-leave-confirm"
      />
    </div>
  );
}
