"use client";

import * as React from "react";
import type { AssistantUiAction } from "@workspace/schemas/assistant";
import type { WorkflowOutputDto } from "@workspace/api-client";
import {
  VISUAL_QUERY_MAX_TABLES,
  generateVisualQuerySql,
} from "@workspace/schemas/visual-query";
import { createQuerySchemaStore } from "@/components/data-query/query-schema-store";
import { resolveGlossaryTerms } from "@/components/data-products/editor/use-data-product-assistant";
import type { EmbeddedSurface } from "@/components/embedded-assistant/surface";
import {
  resultRows,
  type DescribedColumn,
} from "@/components/visual-schema/lib/result-spec";
import { buildCatalogLookup } from "@/components/visual-schema/lib/spec-reducer";
import { sqlToSpec } from "@/components/visual-schema/lib/sql-to-spec";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { canvasContext } from "@/lib/assistant-canvas";
import { applySetResult } from "@/lib/assistant-set-result";
import type { QueryCatalog } from "@/lib/data-query";
import { designOf, withDesign } from "@/lib/workflow-design";

const LIMIT = { maxTables: VISUAL_QUERY_MAX_TABLES };

const FIELD_LABELS: Record<string, TranslationKey> = {
  name: "workflows.outputs.nameLabel",
  description: "workflows.outputs.descriptionLabel",
  result: "dataProducts.result.proposalColumn",
  resultRemove: "dataProducts.result.proposalRemove",
};

/**
 * The canvas of a workflow's output as the chat beside it sees it. The chat
 * finds tables, joins them and sets the columns; the code follows the canvas
 * as it does when a person draws.
 */
export function useTableAssistant({
  subject,
  draftKey,
  output,
  catalog,
  written,
  onSpark,
  ownCode,
  canEdit,
  onChange,
}: {
  /** The workflow; null while it is not saved yet. */
  subject: string | null;
  draftKey?: string;
  output: WorkflowOutputDto;
  catalog: QueryCatalog | null;
  written?: readonly DescribedColumn[] | null;
  onSpark: boolean;
  ownCode: boolean;
  canEdit: boolean;
  onChange: (output: WorkflowOutputDto) => void;
}): EmbeddedSurface {
  const { t } = useTranslation();
  const latest = { output, catalog, written, onSpark, ownCode, onChange };
  const ref = React.useRef(latest);
  ref.current = latest;

  const page = React.useMemo(() => {
    const spec = designOf(output);
    const { sql, diagnostics } = generateVisualQuerySql(
      spec,
      buildCatalogLookup(catalog),
      LIMIT,
    );
    const rows = resultRows(spec, catalog, written);
    return {
      spec,
      sql,
      rows,
      tables: spec.tables.length,
      columns: rows.length,
      unsourced: rows.filter((row) => row.source.kind === "none").length,
      unlinked: diagnostics.some((one) => one.code === "disconnected_table"),
    };
  }, [output, catalog, written]);
  const pageRef = React.useRef(page);
  pageRef.current = page;

  const { tables, columns, unsourced, unlinked } = page;
  const greeting = React.useMemo<EmbeddedSurface["greeting"]>(() => {
    const ask = "embeddedAssistant.dataProduct.ask";
    const question = (id: string, key: TranslationKey) => ({
      id,
      kind: "question" as const,
      label: t(key),
    });
    const change = (
      id: string,
      key: TranslationKey,
      more: { count?: number; prefill?: string } = {},
    ) => ({
      id,
      kind: "change" as const,
      label: t(
        key,
        more.count === undefined ? undefined : { count: more.count },
      ),
      ...(more.prefill ? { prefill: more.prefill } : {}),
    });
    if (tables === 0) {
      return {
        text: t("embeddedAssistant.workflowTable.empty"),
        suggestions: [
          change("build", "embeddedAssistant.workflow.ask.build", {
            prefill: t("embeddedAssistant.workflow.ask.buildPrefill"),
          }),
          question("find-tables", `${ask}.findTables`),
          change("columns", `${ask}.columns`, {
            prefill: t(`${ask}.columnsPrefill`),
          }),
        ],
      };
    }
    return {
      text: t("embeddedAssistant.dataProduct.reads", {
        tables:
          tables === 1
            ? t("embeddedAssistant.dataProduct.tableOne")
            : t("embeddedAssistant.dataProduct.tableMany", { count: tables }),
        columns:
          columns === 1
            ? t("embeddedAssistant.dataProduct.columnOne")
            : t("embeddedAssistant.dataProduct.columnMany", { count: columns }),
      }),
      suggestions: [
        ...(unlinked
          ? [change("link", "embeddedAssistant.workflowTable.link")]
          : []),
        ...(unsourced === 1
          ? [change("fill", `${ask}.fillOne`)]
          : unsourced > 1
            ? [change("fill", `${ask}.fill`, { count: unsourced })]
            : []),
        change("more", "embeddedAssistant.workflowTable.more"),
        change("filter", `${ask}.filter`),
        change("promise", "embeddedAssistant.workflowTable.promise"),
      ].slice(0, 4),
    };
  }, [t, tables, columns, unsourced, unlinked]);

  const fixed = React.useMemo(() => {
    const put = (output: WorkflowOutputDto) => {
      // The next action of the same proposal starts from this one.
      ref.current = { ...ref.current, output };
      ref.current.onChange(output);
    };
    return {
      surface: "workflow-table" as const,
      fieldLabel: (path: string) =>
        FIELD_LABELS[path] ? t(FIELD_LABELS[path]) : null,
      getContext: () => {
        const { output, onSpark, ownCode } = ref.current;
        const { spec, sql, rows } = pageRef.current;
        return {
          surface: "workflow-table" as const,
          title: output.name || "result",
          entityId: subject,
          values: {
            name: output.name,
            description: output.description ?? "",
            sql,
          },
          metadata: {
            ...canvasContext(spec, rows),
            runsOn: onSpark ? "Spark" : "Classifyre",
            codeIsTheirs: ownCode,
          },
        };
      },
      applyAction: async (action: AssistantUiAction): Promise<void> => {
        const { output, catalog } = ref.current;
        if (action.type === "patch_fields") {
          put(
            action.patches.reduce(
              (next, { path, value }) =>
                path === "name" || path === "description"
                  ? { ...next, [path]: String(value ?? "") }
                  : next,
              output,
            ),
          );
        } else if (action.type === "set_sql" && catalog) {
          const drawn = sqlToSpec(action.sql, designOf(output), catalog, LIMIT);
          if (!drawn.ok) {
            throw new Error(
              t(`dataProducts.sqlMap.${drawn.reason}` as TranslationKey, {
                detail: drawn.detail ?? "",
              }),
            );
          }
          put(withDesign(output, drawn.spec));
        } else if (action.type === "set_result") {
          const store = createQuerySchemaStore({
            initialCatalog: catalog,
            initialSpec: designOf(output),
            maxTables: VISUAL_QUERY_MAX_TABLES,
            prune: false,
          });
          await applySetResult(store, action, async (text) => {
            const found = await resolveGlossaryTerms([text], []);
            return found?.[0] ?? null;
          });
          put(withDesign(output, store.getState().spec));
        }
      },
      snapshotFor: () => ref.current.output,
      restoreSnapshot: (state: unknown) => put(state as WorkflowOutputDto),
    };
  }, [t, subject]);

  return {
    ...fixed,
    subject,
    draftKey,
    title: output.name || t("workflows.outputs.unnamed"),
    canEdit,
    greeting,
    fingerprint: JSON.stringify([page.sql, columns, unsourced]),
    currentSql: page.sql,
  };
}
