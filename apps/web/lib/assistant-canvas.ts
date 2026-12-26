import type { VisualQuerySpec } from "@workspace/schemas/visual-query";
import type { TranslationKey } from "@/i18n";
import type { VisualSchemaAiAsk } from "@/components/visual-schema/types";
import type {
  ResultRow,
  ResultSource,
} from "@/components/visual-schema/lib/result-spec";

type Translate = (
  key: TranslationKey,
  params?: Record<string, string | number>,
) => string;

/** What feeds a result row, as the assistant reads it: text, or "needs a source". */
function sourceText(
  source: ResultSource,
  tableName: (id: string) => string,
): string {
  switch (source.kind) {
    case "column":
      return `${tableName(source.tableId)}.${source.column}`;
    case "aggregate":
    case "formula":
      return source.text;
    case "sql":
      return "written in SQL";
    case "none":
      return "needs a source";
  }
}

/** A canvas as the chat beside it is told of it: its tables and its result. */
export function canvasContext(
  spec: VisualQuerySpec,
  rows: readonly ResultRow[],
) {
  const tableName = (id: string) =>
    spec.tables.find((table) => table.id === id)?.sqlName ?? id;
  return {
    tablesOnCanvas: spec.tables.map(({ sqlName, alias, keep, filters }) => ({
      sqlName,
      alias,
      keep,
      filters,
    })),
    result: rows.map((row) => ({
      name: row.name,
      declared: row.declared,
      ...(row.description ? { description: row.description } : {}),
      ...(row.type ? { type: row.type } : {}),
      ...(row.examples?.length ? { examples: row.examples } : {}),
      ...(row.term ? { term: row.term.term } : {}),
      source: sourceText(row.source, tableName),
    })),
    needsSource: rows
      .filter((row) => row.source.kind === "none")
      .map((row) => row.name),
  };
}

/** What a control on the canvas asks the chat, in words. */
export function canvasQuestion(
  ask: VisualSchemaAiAsk,
  t: Translate,
  aboutTable: TranslationKey,
): string {
  if (ask.kind !== "describe-columns") {
    return t(aboutTable, { table: ask.sqlName });
  }
  return ask.columns.length === 1
    ? t("embeddedAssistant.dataProduct.prompt.describeColumn", {
        column: ask.columns[0] ?? "",
      })
    : t("embeddedAssistant.dataProduct.prompt.describeColumns", {
        columns: ask.columns.join(", "),
      });
}
