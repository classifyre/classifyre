"use client";

import * as React from "react";
import type {
  WorkflowDetailDto,
  WorkflowRunDetailDto,
} from "@workspace/api-client";
import type { AssistantUiAction } from "@workspace/schemas/assistant";
import type { EmbeddedSurface } from "@/components/embedded-assistant/surface";
import { useTranslation } from "@/hooks/use-translation";
import type { TranslationKey } from "@/i18n";
import { notebookText } from "@/lib/assistant-transcript";
import type { QueryCatalog, QueryCatalogTable } from "@/lib/data-query";
import {
  formatPackage,
  isRunOver,
  parsePackage,
  type WorkflowDraft,
} from "@/lib/workflows";
import { catalogTables } from "./workflow-tables";

const FIELD_LABELS: Record<string, TranslationKey> = {
  name: "workflows.fields.name",
  description: "workflows.fields.description",
  inputs: "workflows.inputs.title",
  outputs: "workflows.outputs.title",
  packages: "notebook.packages.title",
};

/** A table's columns in one line each, as the workflow's code gets them. */
function columnLines(table: QueryCatalogTable): string[] {
  return table.columns.map((column) => {
    const access =
      column.access === "mask"
        ? ` [masked: ${column.mask ?? "redact"}]`
        : column.access === "restrict" || column.access === "hide"
          ? " [never delivered]"
          : "";
    return `${column.name} ${column.type}${access}`;
  });
}

/** What the chat put on the page, to take it back. */
type Before = Partial<
  Pick<
    WorkflowDraft,
    "cells" | "inputs" | "outputs" | "packages" | "name" | "description"
  >
>;

/**
 * The workflow's page as the chat sees it: the notebook and its tables with
 * their real columns and masks, and how its proposals land on the page.
 */
export function useWorkflowAssistant({
  workflow,
  draft,
  catalog,
  canEdit,
  run,
  mayUseSecrets,
  patch,
}: {
  workflow: WorkflowDetailDto;
  draft: WorkflowDraft;
  catalog: QueryCatalog | null;
  canEdit: boolean;
  run: WorkflowRunDetailDto | null;
  mayUseSecrets: boolean;
  patch: (change: Partial<WorkflowDraft>) => void;
}): EmbeddedSurface {
  const { t } = useTranslation();
  const latest = { workflow, draft, catalog, run, mayUseSecrets, patch };
  const ref = React.useRef(latest);
  ref.current = latest;

  const code = notebookText(draft.cells);
  const failed = run !== null && run.status === "ERROR";
  const empty = !draft.inputs.length && !draft.outputs.length;

  const greeting = React.useMemo<EmbeddedSurface["greeting"]>(() => {
    const ask = "embeddedAssistant.workflow.ask";
    const suggestions: EmbeddedSurface["greeting"]["suggestions"] = [];
    if (failed) {
      suggestions.push({
        id: "fix",
        kind: "change",
        label: t(`${ask}.fix`),
      });
    }
    if (empty) {
      suggestions.push(
        {
          id: "build",
          kind: "change",
          label: t(`${ask}.build`),
          prefill: t(`${ask}.buildPrefill`),
        },
        { id: "tables", kind: "question", label: t(`${ask}.tables`) },
      );
    } else {
      suggestions.push(
        { id: "explain", kind: "question", label: t(`${ask}.explain`) },
        { id: "check", kind: "change", label: t(`${ask}.check`) },
      );
    }
    return {
      text: t(
        empty
          ? "embeddedAssistant.workflow.empty"
          : "embeddedAssistant.workflow.greeting",
      ),
      suggestions,
    };
  }, [t, failed, empty]);

  const fixed = React.useMemo(
    () => ({
      surface: "workflow" as const,
      fieldLabel: (path: string) =>
        FIELD_LABELS[path] ? t(FIELD_LABELS[path]) : null,
      getContext: () => {
        const { workflow, draft, catalog, run, mayUseSecrets } = ref.current;
        const tables = catalogTables(catalog);
        return {
          surface: "workflow" as const,
          title: draft.name || workflow.name,
          entityId: workflow.id,
          values: {
            name: draft.name,
            description: draft.description,
            cells: draft.cells,
            inputs: draft.inputs.map((input) => ({
              ...input,
              table: tables.get(input.assetId)?.sqlName ?? null,
            })),
            // The canvas is long, and what it says is in the inputs and the code.
            outputs: draft.outputs.flatMap(({ design: _canvas, ...output }) =>
              output.name ? [output] : [],
            ),
            packages: draft.packages
              .filter((entry) => entry.name.trim())
              .map(formatPackage),
            // The chat's checks run where the page says, saved or not.
            engineSourceId: draft.engineSourceId,
          },
          metadata: {
            inputColumns: Object.fromEntries(
              draft.inputs.map((input) => {
                const table = tables.get(input.assetId);
                return [
                  input.name,
                  table?.canQuery
                    ? columnLines(table)
                    : "The person may not query this table.",
                ];
              }),
            ),
            variables: draft.variables.map((entry) => entry.key),
            secrets: draft.secrets.map((entry) => entry.key),
            schedule: draft.schedule.enabled ? draft.schedule.cron : null,
            runsOn: draft.engineSourceId ? "Spark" : "Classifyre",
            mayUseSecrets,
            lastRun:
              run && isRunOver(run.status)
                ? {
                    kind: run.kind,
                    status: run.status,
                    error: run.error,
                    outputs: run.outputs,
                  }
                : null,
          },
        };
      },
      applyAction: (action: AssistantUiAction): Promise<void> => {
        const { patch, draft } = ref.current;
        if (action.type === "patch_fields") {
          for (const { path, value } of action.patches) {
            if (path === "name" || path === "description") {
              patch({ [path]: String(value ?? "") });
            }
          }
        } else if (action.type === "set_workflow") {
          const { cells, inputs, outputs, packages } = action;
          patch({
            ...(cells
              ? {
                  cells: cells.map((cell) => ({
                    id: cell.id!,
                    type: cell.type ?? "code",
                    source: cell.source ?? "",
                  })),
                }
              : {}),
            ...(inputs
              ? {
                  inputs: inputs.flatMap(({ name, assetId }) =>
                    assetId ? [{ name, assetId }] : [],
                  ),
                }
              : {}),
            ...(outputs
              ? {
                  outputs: outputs.map((output) => ({
                    ...output,
                    design: draft.outputs.find(
                      ({ name }) => name === output.name,
                    )?.design,
                  })),
                }
              : {}),
            ...(packages ? { packages: packages.map(parsePackage) } : {}),
          });
        }
        return Promise.resolve();
      },
      snapshotFor: (actions: AssistantUiAction[]): Before => {
        const { draft } = ref.current;
        const before: Before = {};
        for (const action of actions) {
          if (action.type === "patch_fields") {
            for (const { path } of action.patches) {
              if (path === "name" || path === "description") {
                before[path] = draft[path];
              }
            }
          } else if (action.type === "set_workflow") {
            // The code of a canvas follows its tables.
            before.cells = draft.cells;
            if (action.inputs) before.inputs = draft.inputs;
            if (action.outputs) before.outputs = draft.outputs;
            if (action.packages) before.packages = draft.packages;
          }
        }
        return before;
      },
      restoreSnapshot: (state: unknown) => ref.current.patch(state as Before),
    }),
    [t],
  );

  return {
    ...fixed,
    subject: workflow.id,
    title: draft.name || workflow.name,
    canEdit,
    greeting,
    fingerprint: JSON.stringify([
      code,
      draft.inputs,
      draft.outputs,
      draft.packages,
      draft.engineSourceId,
    ]),
    currentCode: code,
  };
}
