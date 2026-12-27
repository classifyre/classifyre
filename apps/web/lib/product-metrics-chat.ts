import type { ProductMetricsProposal } from "@workspace/schemas/assistant";
import {
  EMPTY_TABLE,
  type SemanticPortDto,
  type Semantics,
  type SemanticsSuggestionsDto,
} from "./product-metrics";

/**
 * The metrics of a Data Product as its chat reads and writes them: tables by
 * their name instead of the id of their port, in the words of
 * `productMetricsProposalShape`.
 */
export function metricsForChat(
  tables: readonly SemanticPortDto[],
  semantics: Semantics,
) {
  const name = namesOf(tables);
  return {
    tables: tables.map((table) => {
      const { key, timeColumn } = semantics.tables[table.id] ?? EMPTY_TABLE;
      return {
        table: table.name,
        columns: table.columns.map((one) => `${one.name} ${one.type}`),
        key,
        timeColumn,
      };
    }),
    links: semantics.links.map((link) => ({
      from: name(link.from),
      fromColumns: link.fromColumns,
      to: name(link.to),
      toColumns: link.toColumns,
    })),
    metrics: semantics.metrics.map(
      ({ calculation, table, unit, format, decimals, betterWhen, ...one }) => ({
        name: one.name,
        label: one.label,
        description: one.description,
        ...(table ? { table: name(table) } : {}),
        ...(calculation.kind === "formula"
          ? { formula: calculation.sql }
          : {
              aggregation: calculation.aggregation,
              ...(calculation.column ? { column: calculation.column } : {}),
              ...(calculation.where.length ? { where: calculation.where } : {}),
            }),
        ...(unit ? { unit } : {}),
        format,
        decimals,
        betterWhen,
      }),
    ),
  };
}

/** Keys and links the catalog knows, for the chat to use or not. */
export function suggestionsForChat(
  tables: readonly SemanticPortDto[],
  { keys, links }: SemanticsSuggestionsDto,
) {
  const name = namesOf(tables);
  return {
    keys: keys.map((key) => ({ table: name(key.table), key: key.columns })),
    links: links.map((link) => ({
      from: name(link.from),
      fromColumns: link.fromColumns,
      to: name(link.to),
      toColumns: link.toColumns,
    })),
  };
}

const namesOf = (tables: readonly SemanticPortDto[]) => (id: string) =>
  tables.find((table) => table.id === id)?.name ?? id;

type ProposedMetric = NonNullable<ProductMetricsProposal["metrics"]>[number];

const COMPARE: Record<string, string> = {
  in: "IN",
  not_in: "NOT IN",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  is_null: "IS NULL",
  is_not_null: "IS NOT NULL",
};

/** A proposed calculation in one line, as SQL people know. */
export function proposedCalculation(metric: ProposedMetric): string {
  if (metric.formula) return metric.formula;
  const column = metric.column ?? "";
  const call =
    metric.aggregation === "count_rows"
      ? "COUNT(*)"
      : metric.aggregation === "count_distinct"
        ? `COUNT(DISTINCT ${column})`
        : `${(metric.aggregation ?? "").toUpperCase()}(${column})`;
  const where = (metric.where ?? []).map(({ column: on, op, values }) => {
    const list = values?.length ? ` ${values.join(", ")}` : "";
    return `${on} ${COMPARE[op]}${list}`;
  });
  return where.length ? `${call} WHERE ${where.join(" AND ")}` : call;
}
