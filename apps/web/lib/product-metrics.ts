"use client";

import { api } from "@workspace/api-client";
import type {
  CheckedGroupDto,
  MetricFilterDto,
  MetricGrain,
  MetricGroupDto,
  MetricLinkDto,
  MetricQueryDto,
  MetricReadinessDto,
  MetricTableColumnDto,
  MetricTableDto,
  OssieImportDto,
  OssieImportReportDto,
  ProductMetricDto,
  ProductMetricsDto,
  PublishSemanticsDto,
  QueryRunDto,
  SemanticChangeDto,
  SemanticPortDto,
  SemanticProblemDto,
  SemanticsCheckDto,
  SemanticsDraftDto,
  SemanticsNextDto,
  SemanticsSuggestionsDto,
} from "@workspace/api-client";
import type { ProductMetricsProposal } from "@workspace/schemas/assistant";
import { sqlWord } from "./data-products";
import { randomUuid } from "./random-uuid";

export type {
  CheckedGroupDto,
  MetricFilterDto,
  MetricGrain,
  MetricGroupDto,
  MetricLinkDto,
  MetricQueryDto,
  MetricReadinessDto,
  MetricTableColumnDto,
  MetricTableDto,
  ProductMetricDto,
  ProductMetricsDto,
  SemanticChangeDto,
  SemanticPortDto,
  SemanticProblemDto,
  SemanticsCheckDto,
  SemanticsDraftDto,
  SemanticsNextDto,
  SemanticsSuggestionsDto,
};

/**
 * The metrics of a Data Product, the keys of its tables and the links between
 * them, as the draft holds them (docs/prd/semantic_layer/01 §4). Tables are
 * named by the id of their output port.
 */
export const AGGREGATIONS = [
  "sum",
  "avg",
  "min",
  "max",
  "count_rows",
  "count_distinct",
] as const;
export type Aggregation = (typeof AGGREGATIONS)[number];

export const CONDITION_OPS = [
  "in",
  "not_in",
  "gt",
  "gte",
  "lt",
  "lte",
  "is_null",
  "is_not_null",
] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

export const METRIC_FORMATS = [
  "number",
  "currency",
  "percent",
  "duration",
] as const;
export type MetricFormat = (typeof METRIC_FORMATS)[number];

export const BETTER_WHEN = ["higher", "lower", "neither"] as const;
export type BetterWhen = (typeof BETTER_WHEN)[number];

export const GRAINS = ["day", "week", "month", "quarter", "year"] as const;

export type ConditionValue = string | number | boolean;

export interface MetricCondition {
  column: string;
  op: ConditionOp;
  values: ConditionValue[];
}

export type Calculation =
  | {
      kind: "simple";
      aggregation: Aggregation;
      column: string | null;
      where: MetricCondition[];
    }
  | { kind: "formula"; sql: string };

export interface SemanticTable {
  key: string[];
  timeColumn: string | null;
  columns: Record<
    string,
    { label?: string; description?: string; groupBy?: boolean }
  >;
  holds: { termKey: string; properties: Record<string, string> } | null;
}

export interface SemanticLink {
  id: string;
  name: string;
  from: string;
  to: string;
  fromColumns: string[];
  toColumns: string[];
  cardinality: "many_to_one" | "one_to_one";
}

export interface SemanticMetric {
  id: string;
  name: string;
  label: string;
  description: string;
  /** Null for a metric over several tables. */
  table: string | null;
  calculation: Calculation;
  /** How an imported file said it, until somebody writes the formula. */
  foreignFormula?: { dialect: string; expression: string };
  unit: string | null;
  format: MetricFormat;
  decimals: number;
  betterWhen: BetterWhen;
  termId: string | null;
}

export interface Semantics {
  tables: Record<string, SemanticTable>;
  links: SemanticLink[];
  metrics: SemanticMetric[];
}

export const EMPTY_TABLE: SemanticTable = Object.freeze({
  key: [],
  timeColumn: null,
  columns: {},
  holds: null,
});

export const semanticsOf = (draft: SemanticsDraftDto): Semantics =>
  draft.semantics as unknown as Semantics;

// ── the API ──────────────────────────────────────────────────────────────

export const fetchProductMetrics = (id: string): Promise<ProductMetricsDto> =>
  api.dataProducts.productSemanticsControllerMetrics({ id });

export const askMetrics = (
  id: string,
  metricQueryDto: MetricQueryDto,
): Promise<QueryRunDto> =>
  api.dataProducts.productSemanticsControllerQuery({ id, metricQueryDto });

export const fetchMetricsDraft = (id: string): Promise<SemanticsDraftDto> =>
  api.dataProducts.productSemanticsControllerDraft({ id });

export const saveMetricsDraft = (
  id: string,
  draftVersion: number,
  semantics: Semantics,
): Promise<SemanticsDraftDto> =>
  api.dataProducts.productSemanticsControllerSaveDraft({
    id,
    saveSemanticsDraftDto: { draftVersion, semantics: { ...semantics } },
  });

/** What the chat proposed, put into the draft by the names it uses. */
export const applyMetricsProposal = (
  id: string,
  draftVersion: number,
  proposal: ProductMetricsProposal,
): Promise<SemanticsDraftDto> =>
  api.dataProducts.productSemanticsControllerApplyProposal({
    id,
    applyMetricsProposalDto: { draftVersion, proposal: { ...proposal } },
  });

export type ImportChoices = Omit<OssieImportDto, "draftVersion">;

/** Apache Ossie files: a report, and with `apply` the new draft. */
export const importMetricsFiles = (
  id: string,
  draftVersion: number,
  choices: ImportChoices,
): Promise<OssieImportReportDto> =>
  api.dataProducts.productSemanticsControllerImportOssie({
    id,
    ossieImportDto: { draftVersion, ...choices },
  });

export const discardMetricsDraft = (
  id: string,
  draftVersion: number,
): Promise<SemanticsDraftDto> =>
  api.dataProducts.productSemanticsControllerDiscardDraft({ id, draftVersion });

export const startMetricsCheck = (
  id: string,
  draftVersion: number,
): Promise<SemanticsDraftDto> =>
  api.dataProducts.productSemanticsControllerCheck({
    id,
    semanticsDraftVersionDto: { draftVersion },
  });

export const publishMetrics = (
  id: string,
  publishSemanticsDto: PublishSemanticsDto,
): Promise<SemanticsDraftDto> =>
  api.dataProducts.productSemanticsControllerPublish({
    id,
    publishSemanticsDto,
  });

export const fetchMetricSuggestions = (
  id: string,
): Promise<SemanticsSuggestionsDto> =>
  api.dataProducts.productSemanticsControllerSuggestions({ id });

// ── the list ─────────────────────────────────────────────────────────────

/** What an editor's draft does to a metric readers may have. */
export type MetricDraftState = "added" | "changed" | "removed";

/** One metric in the list: as published, and as the draft has it. */
export interface MetricRow {
  id: string;
  name: string;
  label: string;
  description: string;
  unit: string | null;
  /** What its table is called; null for a formula over several. */
  table: string | null;
  published: ProductMetricDto | null;
  draft: SemanticMetric | null;
  change: MetricDraftState | null;
}

const sameJson = (a: unknown, b: unknown): boolean => {
  const sorted = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(sorted)
      : typeof value === "object" && value !== null
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([x], [y]) => (x < y ? -1 : 1))
              .map(([key, inner]) => [key, sorted(inner)]),
          )
        : value;
  return JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
};

const facts = (metric: SemanticMetric | ProductMetricDto) => [
  metric.name,
  metric.label,
  metric.description,
  metric.table,
  metric.calculation,
  metric.unit,
  metric.format,
  metric.decimals,
  metric.betterWhen,
  metric.termId,
];

/** Published metrics and, for an editor, what the draft adds to them. */
export function metricRows(
  published: ProductMetricsDto,
  draft: SemanticsDraftDto | null,
): MetricRow[] {
  const labels = new Map([
    ...published.tables.map((table) => [table.id, table.label] as const),
    ...(draft?.tables ?? []).map((table) => [table.id, table.label] as const),
  ]);
  const own = (table: string | null) =>
    table ? (labels.get(table) ?? null) : null;
  const drafted = draft?.hasDraft ? semanticsOf(draft).metrics : null;
  // A metric deleted and written again under its name is the same to readers,
  // as it is for the version (`compareSemantics`).
  const nowOf = (metric: ProductMetricDto) =>
    drafted?.find((one) => one.id === metric.id) ??
    drafted?.find(
      (one) =>
        one.name === metric.name &&
        !published.metrics.some((other) => other.id === one.id),
    ) ??
    null;
  const rows = published.metrics.map((metric): MetricRow => {
    const now = nowOf(metric);
    return {
      id: now?.id ?? metric.id,
      name: now?.name ?? metric.name,
      label: now?.label ?? metric.label,
      description: now?.description ?? metric.description,
      unit: now ? now.unit : metric.unit,
      table: own(now ? now.table : metric.table),
      published: metric,
      draft: now,
      change: !drafted
        ? null
        : !now
          ? "removed"
          : sameJson(facts(now), facts(metric))
            ? null
            : "changed",
    };
  });
  const added = (drafted ?? [])
    .filter((one) => !rows.some((row) => row.draft?.id === one.id))
    .map((one): MetricRow => ({
      id: one.id,
      name: one.name,
      label: one.label,
      description: one.description,
      unit: one.unit,
      table: own(one.table),
      published: null,
      draft: one,
      change: "added",
    }));
  return [...rows, ...added];
}

export const isReady = (metric: ProductMetricDto | null): boolean =>
  metric?.readiness.state === "ready" ||
  metric?.readiness.state === "ready_filtered";

/** In the filter by table: the metrics over more than one. */
export const SEVERAL_TABLES = "several";

export interface MetricFilters {
  search: string;
  table: string | null;
  readyOnly: boolean;
}

export function filterMetrics(
  rows: readonly MetricRow[],
  filters: MetricFilters,
): MetricRow[] {
  const words = filters.search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  return rows.filter((row) => {
    const text = `${row.label} ${row.name} ${row.description}`.toLowerCase();
    return (
      words.every((word) => text.includes(word)) &&
      (!filters.table ||
        ((row.draft ?? row.published)?.table ?? SEVERAL_TABLES) ===
          filters.table) &&
      (!filters.readyOnly || isReady(row.published))
    );
  });
}

export const METRIC_SORTS = ["metric", "table", "unit", "forYou"] as const;
export type MetricSort = (typeof METRIC_SORTS)[number];

const READINESS_ORDER = [
  "ready",
  "ready_filtered",
  "refused",
  "no_access",
  "unavailable",
];

/** Sorted by one column; rows that are the same there go by their label. */
export function sortMetrics(
  rows: readonly MetricRow[],
  sort: MetricSort,
  descending: boolean,
): MetricRow[] {
  const keyOf = (row: MetricRow): string => {
    if (sort === "table") return row.table ?? "";
    if (sort === "unit") return row.unit ?? "";
    if (sort === "metric") return row.label;
    const at = READINESS_ORDER.indexOf(row.published?.readiness.state ?? "");
    return String(at < 0 ? READINESS_ORDER.length : at);
  };
  return [...rows].sort((a, b) => {
    const order = keyOf(a).localeCompare(keyOf(b));
    return (descending ? -order : order) || a.label.localeCompare(b.label);
  });
}

// ── a question ───────────────────────────────────────────────────────────

/** A column a question can be split or filtered by, or why it cannot. */
export interface QuestionColumn {
  /** What a question calls it: `customers.region`. */
  ref: string;
  label: string;
  tableId: string;
  tableLabel: string;
  isDate: boolean;
  type: string;
  /** Only without a mask can values be compared. */
  canFilter: boolean;
  canGroup: boolean;
  /** The label of a chosen metric that cannot reach this table. */
  unreachableFrom: string | null;
}

/** Every column of the tables, with what the chosen metrics can do with it. */
export function questionColumns(
  published: ProductMetricsDto,
  chosen: readonly ProductMetricDto[],
): QuestionColumn[] {
  return published.tables
    .filter((table) => table.access === "readable")
    .flatMap((table) => {
      const far = chosen.find((metric) => !metric.splitBy.includes(table.id));
      return table.columns.map((column) => ({
        ref: `${table.name}.${column.name}`,
        label: column.label ?? column.name,
        tableId: table.id,
        tableLabel: table.label,
        isDate: column.isDate,
        type: column.type,
        canFilter: column.mask === null,
        canGroup: column.canGroup,
        unreachableFrom: far?.label ?? null,
      }));
    });
}

export interface MetricQuestion {
  metrics: string[];
  groupBy: MetricGroupDto[];
  filters: MetricFilterDto[];
}

/** By month over the time column nearest to the metric, or just the number. */
export function questionFor(
  published: ProductMetricsDto,
  metric: ProductMetricDto,
): MetricQuestion {
  const near = published.tables
    .filter(
      (table) =>
        metric.splitBy.includes(table.id) && table.access === "readable",
    )
    .sort(
      (a, b) => Number(b.id === metric.table) - Number(a.id === metric.table),
    );
  const by = near.flatMap((table) => {
    const usable = (name: string | null) =>
      table.columns.some(
        (column) => column.name === name && column.canGroup && column.isDate,
      );
    return usable(table.timeColumn)
      ? [`${table.name}.${table.timeColumn}`]
      : [];
  })[0];
  return {
    metrics: [metric.reference],
    groupBy: by ? [{ column: by, grain: "month" }] : [],
    filters: [],
  };
}

/** What to start with, so that nobody faces an empty form. */
export function firstQuestion(
  published: ProductMetricsDto,
): MetricQuestion | null {
  const metric = published.metrics.find(isReady);
  return metric ? questionFor(published, metric) : null;
}

/** The question an address holds, without what is not there any more. */
export function readQuestion(
  published: ProductMetricsDto,
  text: string | null,
): MetricQuestion | null {
  let raw: Partial<Record<keyof MetricQuestion, unknown>>;
  try {
    raw = JSON.parse(text ?? "null") as typeof raw;
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const listOf = <T>(value: unknown): Partial<T>[] =>
    Array.isArray(value)
      ? value.filter((one) => typeof one === "object" && one !== null)
      : [];
  const known = new Set(published.metrics.map((metric) => metric.reference));
  const metrics = Array.isArray(raw.metrics)
    ? raw.metrics.filter((one): one is string => known.has(one as string))
    : [];
  return withMetrics(
    published,
    {
      metrics,
      groupBy: listOf<MetricGroupDto>(raw.groupBy).map((group) => ({
        column: String(group.column),
        ...(GRAINS.some((grain) => grain === group.grain)
          ? { grain: group.grain }
          : {}),
      })),
      filters: listOf<MetricFilterDto>(raw.filters)
        .filter((filter) => CONDITION_OPS.some((op) => op === filter.op))
        .map((filter) => ({
          column: String(filter.column),
          op: filter.op!,
          values: (Array.isArray(filter.values) ? filter.values : []).filter(
            (value) => ["string", "number", "boolean"].includes(typeof value),
          ),
        })),
    },
    metrics,
  );
}

/** Without the columns and filters that `metrics` cannot reach together. */
export function withMetrics(
  published: ProductMetricsDto,
  question: MetricQuestion,
  metrics: string[],
): MetricQuestion {
  const chosen = published.metrics.filter((one) =>
    metrics.includes(one.reference),
  );
  const open = new Set(
    questionColumns(published, chosen)
      .filter((column) => !column.unreachableFrom)
      .map((column) => column.ref),
  );
  return {
    metrics,
    groupBy: question.groupBy.filter((group) => open.has(group.column)),
    filters: question.filters.filter((filter) => open.has(filter.column)),
  };
}

// As the API's check: a type nobody knows may well hold numbers.
const NOT_NUMBERS =
  /^(VARCHAR|CHAR|TEXT|STRING|BOOL|DATE|TIME|UUID|BLOB|JSON|STRUCT|MAP|INTERVAL)|\]$/i;

/** The columns a calculation can use; `chosen` stays, so nothing vanishes. */
export const columnsToCalculate = <T extends { name: string; type: string }>(
  columns: readonly T[],
  aggregation: string,
  chosen?: string | null,
): T[] =>
  columns.filter(
    ({ name, type }) =>
      name === chosen ||
      !["sum", "avg"].includes(aggregation) ||
      !NOT_NUMBERS.test(type.trim()),
  );

/** Text typed for a column, as the value the API compares with. */
export function filterValue(type: string, text: string): ConditionValue {
  const clean = text.trim();
  if (
    /^(U?(TINY|SMALL|BIG|HUGE)?INT(?!ERVAL)|FLOAT|REAL|DOUBLE|DECIMAL|NUMERIC)/i.test(
      type,
    ) &&
    clean !== "" &&
    Number.isFinite(Number(clean))
  ) {
    return Number(clean);
  }
  if (/^BOOL/i.test(type) && /^(true|false)$/i.test(clean)) {
    return clean.toLowerCase() === "true";
  }
  return clean;
}

// ── a result ─────────────────────────────────────────────────────────────

export interface ResultColumn {
  name: string;
  kind: "metric" | "group";
  of: string;
  grain?: MetricGrain;
}

/** What each column of a result is; the run says it. */
export function resultColumns(run: QueryRunDto): ResultColumn[] {
  const columns = (run.metricQuery as { columns?: ResultColumn[] } | null)
    ?.columns;
  return (columns ?? []).map((column) => ({
    ...column,
    kind: column.kind === "metric" ? "metric" : "group",
  }));
}

export type ResultShape = "number" | "line" | "bar" | "table";

/** More bars or lines than this are read better in a table. */
const MAX_BARS = 40;
const MAX_METRICS_DRAWN = 4;

/**
 * How a result is best looked at: numbers, one line per metric over time, bars
 * over one other column, else the table. Metrics of different units would
 * need two scales, so they are not drawn together.
 */
export function shapeOf(
  columns: readonly ResultColumn[],
  rowCount: number,
  metricOf: (reference: string) => ProductMetricDto | undefined,
): ResultShape {
  const metrics = columns.filter((column) => column.kind === "metric");
  const groups = columns.filter((column) => column.kind === "group");
  if (!groups.length) return rowCount === 1 ? "number" : "table";
  const scales = new Set(
    metrics.map(({ of }) => {
      const metric = metricOf(of);
      return `${metric?.format}/${metric?.unit ?? ""}`;
    }),
  );
  if (
    groups.length > 1 ||
    scales.size > 1 ||
    metrics.length > MAX_METRICS_DRAWN ||
    rowCount < 2
  ) {
    return "table";
  }
  if (groups[0]!.grain) return "line";
  return rowCount <= MAX_BARS ? "bar" : "table";
}

type Formatted = Pick<ProductMetricDto, "format" | "unit" | "decimals">;

/** A value in the reader's language: `1,284,310.55 €`, `12.4 %`, `3:05 h`. */
export function formatMetric(
  value: unknown,
  metric: Formatted,
  language: string,
): string {
  if (value === null || value === undefined || value === "") return "–";
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return String(value);
  const digits = {
    minimumFractionDigits: metric.decimals,
    maximumFractionDigits: metric.decimals,
  };
  if (metric.format === "percent") {
    return new Intl.NumberFormat(language, {
      style: "percent",
      ...digits,
    }).format(number);
  }
  if (metric.format === "duration") {
    const total = Math.round(Math.abs(number));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const two = (n: number) => String(n).padStart(2, "0");
    return `${number < 0 ? "-" : ""}${hours}:${two(minutes)}:${two(total % 60)}`;
  }
  if (metric.format === "currency" && /^[A-Z]{3}$/.test(metric.unit ?? "")) {
    try {
      return new Intl.NumberFormat(language, {
        style: "currency",
        currency: metric.unit!,
        ...digits,
      }).format(number);
    } catch {
      /* not a currency the browser knows: as a number with its unit */
    }
  }
  const text = new Intl.NumberFormat(language, digits).format(number);
  return metric.unit ? `${text} ${metric.unit}` : text;
}

/** A group's value: the month a date stands for, not its first day. */
export function formatGroup(
  value: unknown,
  grain: MetricGrain | undefined,
  language: string,
  empty: string,
): string {
  if (value === null || value === undefined || value === "") return empty;
  const text = String(value);
  if (!grain) return text;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(language, { timeZone: "UTC", ...options }).format(
      date,
    );
  if (grain === "year") return format({ year: "numeric" });
  if (grain === "quarter") {
    return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${date.getUTCFullYear()}`;
  }
  if (grain === "month") return format({ month: "short", year: "numeric" });
  return format({ day: "numeric", month: "short", year: "numeric" });
}

// ── editing ──────────────────────────────────────────────────────────────

/** The name a question calls it by, from what people call it. */
export function metricName(label: string, taken: readonly string[]): string {
  const word = sqlWord(label);
  const base = (/^[a-z]/.test(word) ? word : `m_${word}`).slice(0, 58);
  if (!word) return "";
  let name = base;
  for (let n = 2; taken.includes(name); n += 1) name = `${base}_${n}`;
  return name;
}

export function newMetric(table: string | null): SemanticMetric {
  return {
    id: randomUuid(),
    name: "",
    label: "",
    description: "",
    table,
    calculation: {
      kind: "simple",
      aggregation: "sum",
      column: null,
      where: [],
    },
    unit: null,
    format: "number",
    decimals: 2,
    betterWhen: "neither",
    termId: null,
  };
}

/** Put a metric in its place, or at the end when it is new. */
export function putMetric(
  semantics: Semantics,
  metric: SemanticMetric,
): Semantics {
  const known = semantics.metrics.some((one) => one.id === metric.id);
  return {
    ...semantics,
    metrics: known
      ? semantics.metrics.map((one) => (one.id === metric.id ? metric : one))
      : [...semantics.metrics, metric],
  };
}

export const dropMetric = (semantics: Semantics, id: string): Semantics => ({
  ...semantics,
  metrics: semantics.metrics.filter((one) => one.id !== id),
});

export const putTable = (
  semantics: Semantics,
  id: string,
  patch: Partial<SemanticTable>,
): Semantics => ({
  ...semantics,
  tables: {
    ...semantics.tables,
    [id]: { ...EMPTY_TABLE, ...semantics.tables[id], ...patch },
  },
});

/** Everything suggested that the draft does not have yet. */
export function withSuggestions(
  semantics: Semantics,
  suggestions: SemanticsSuggestionsDto,
): { semantics: Semantics; metrics: number } {
  let next = semantics;
  for (const { table, columns } of suggestions.keys) {
    if (!next.tables[table]?.key.length) {
      next = putTable(next, table, { key: columns });
    }
  }
  const pair = (a: string, b: string) => [a, b].sort().join();
  const linked = new Set(next.links.map((link) => pair(link.from, link.to)));
  next = {
    ...next,
    links: [
      ...next.links,
      ...suggestions.links
        // Only a link to a key counts each row once.
        .filter(
          (link) =>
            !linked.has(pair(link.from, link.to)) &&
            sameJson(
              [...(next.tables[link.to]?.key ?? [])].sort(),
              [...link.toColumns].sort(),
            ),
        )
        .map((link) => ({
          id: randomUuid(),
          name: "",
          cardinality: "many_to_one" as const,
          ...link,
        })),
    ],
  };
  const has = (table: string, aggregation: string, column: string | null) =>
    next.metrics.some(
      ({ table: own, calculation }) =>
        own === table &&
        calculation.kind === "simple" &&
        calculation.aggregation === aggregation &&
        calculation.column === column &&
        calculation.where.length === 0,
    );
  const fresh = suggestions.metrics.filter(
    (one) =>
      // Without a key nothing can be counted safely.
      next.tables[one.table]?.key.length &&
      !has(one.table, one.aggregation, one.column),
  );
  const taken = next.metrics.map((metric) => metric.name);
  const added = fresh.map((one): SemanticMetric => {
    const name = metricName(one.name, taken);
    taken.push(name);
    return {
      ...newMetric(one.table),
      name,
      label: one.label,
      calculation: {
        kind: "simple",
        aggregation: one.aggregation,
        column: one.column,
        where: [],
      },
      decimals: one.aggregation === "count_rows" ? 0 : 2,
    };
  });
  return {
    semantics: { ...next, metrics: [...next.metrics, ...added] },
    metrics: added.length,
  };
}

/** The problems of one metric, of the tables it uses, or of everything else. */
export const problemsOfMetric = (
  problems: readonly SemanticProblemDto[],
  id: string,
): SemanticProblemDto[] => problems.filter((one) => one.metricId === id);
