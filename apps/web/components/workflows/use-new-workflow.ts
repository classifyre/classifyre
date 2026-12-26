"use client";

import * as React from "react";
import {
  api,
  type StoragePlaceDto,
  type WorkflowDetailDto,
} from "@workspace/api-client";
import { useStorageChoice } from "@/components/storage/use-storage-choice";
import { buildCatalogLookup } from "@/components/visual-schema/lib/spec-reducer";
import { useQueryCatalog } from "@/hooks/use-query-catalog";
import { starterCells } from "@/lib/workflow-starter";
import {
  draftOf,
  tableNameProblem,
  updateOf,
  type WorkflowDraft,
} from "@/lib/workflows";
import { useWorkflowEngines } from "./runs-on";

export type NewWorkflow = Pick<
  WorkflowDraft,
  | "name"
  | "description"
  | "inputs"
  | "outputs"
  | "engineSourceId"
  | "storage"
  | "schedule"
>;

/**
 * A workflow that is not made yet: what is asked before its notebook opens,
 * with the code its canvas writes. The same on `/workflows/new` and where a
 * Data Product starts one.
 */
export function useNewWorkflow({
  enabled,
  outputs = [],
}: {
  enabled: boolean;
  /** Tables it starts with. */
  outputs?: NewWorkflow["outputs"];
}) {
  const [draft, setDraft] = React.useState<NewWorkflow>({
    name: "",
    description: "",
    inputs: [],
    outputs,
    engineSourceId: null,
    storage: null,
    schedule: { enabled: false, preset: "none", cron: "", timezone: "UTC" },
  });
  const patch = React.useCallback(
    (change: Partial<NewWorkflow>) =>
      setDraft((current) => ({ ...current, ...change })),
    [],
  );
  const { engines, reload: reloadEngines } = useWorkflowEngines(enabled);
  // Only results are kept: without outputs there is nothing to choose.
  const keeps = draft.outputs.length > 0;
  const storage = useStorageChoice({
    area: "workflows",
    enabled: enabled && keeps,
    value: draft.storage,
    onChange: (place) => patch({ storage: place }),
  });
  const { catalog, failed, refresh } = useQueryCatalog(enabled);
  // The notebook the canvas writes, up to date with every change of it.
  const cells = React.useMemo(
    () =>
      starterCells(
        {
          inputs: draft.inputs,
          outputs: draft.outputs,
          engineSourceId: draft.engineSourceId,
        },
        buildCatalogLookup(catalog),
      ),
    [draft.inputs, draft.outputs, draft.engineSourceId, catalog],
  );
  /** Made already, when only the rest could not be saved: never make it twice. */
  const created = React.useRef<WorkflowDetailDto | null>(null);

  const tablesNamed = [draft.inputs, draft.outputs].every((all) =>
    all.every(({ name }) => tableNameProblem(name, all) === null),
  );
  const stored = !keeps || storage.possible;

  /**
   * Makes it, or saves again what an earlier try made. Null when the storage
   * did not pass its test, which has said why.
   */
  const save = async (name = draft.name): Promise<WorkflowDetailDto | null> => {
    const place: StoragePlaceDto | null | undefined = keeps
      ? await storage.ensure()
      : null;
    if (place === undefined) return null;
    created.current ??= await api.workflows.workflowsControllerCreate({
      createWorkflowDto: { name: name.trim() },
    });
    const made = created.current;
    created.current = await api.workflows.workflowsControllerUpdate({
      id: made.id,
      updateWorkflowDto: updateOf(
        {
          ...draftOf(made),
          ...draft,
          name: name.trim(),
          storage: place,
          // Without tables the notebook starts as every other one.
          ...(cells.length ? { cells } : {}),
        },
        made,
      ),
    });
    return created.current;
  };

  return {
    draft,
    patch,
    engines,
    reloadEngines,
    keeps,
    storage,
    catalog,
    catalogFailed: failed,
    refreshCatalog: refresh,
    cells,
    tablesNamed,
    stored,
    save,
  };
}
