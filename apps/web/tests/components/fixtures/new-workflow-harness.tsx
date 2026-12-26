import * as React from "react";
import { NamespaceProvider } from "@/components/namespace-provider";
import { NewWorkflowPage } from "@/components/workflows/new-workflow-page";
import { useTableAssistant } from "@/components/workflows/use-table-assistant";
import { WorkflowTablesEditor } from "@/components/workflows/workflow-tables";
import type { QueryCatalog } from "@/lib/data-query";
import type { WorkflowTables } from "@/lib/workflow-starter";
import { CATALOG } from "./data-products";

export function NewWorkflowHarness() {
  return (
    <NamespaceProvider slug="shop">
      <NewWorkflowPage />
    </NamespaceProvider>
  );
}

/** The canvas beside a notebook, whose cells it writes. */
export function WorkflowTablesHarness({ start }: { start: WorkflowTables }) {
  const [tables, setTables] = React.useState(start);
  return (
    <NamespaceProvider slug="shop">
      <WorkflowTablesEditor
        tables={tables}
        catalog={CATALOG as unknown as QueryCatalog}
        catalogFailed={false}
        onRefreshCatalog={() => undefined}
        disabled={false}
        onChange={setTables}
      />
      <textarea
        aria-label="cell"
        value={tables.cells[0]?.source ?? ""}
        onChange={(event) =>
          setTables({
            ...tables,
            cells: [
              { id: "main", type: "code", source: event.target.value },
              ...tables.cells.slice(1),
            ],
          })
        }
      />
    </NamespaceProvider>
  );
}

/** What the canvas chat proposes, applied as its Apply button does. */
export function TableAssistantHarness() {
  const [output, setOutput] = React.useState<WorkflowTables["outputs"][number]>(
    { name: "result" },
  );
  const [error, setError] = React.useState("");
  const chat = useTableAssistant({
    subject: null,
    output,
    catalog: CATALOG as unknown as QueryCatalog,
    onSpark: false,
    ownCode: false,
    canEdit: true,
    onChange: setOutput,
  });
  const apply = async (
    ...actions: Parameters<typeof chat.applyAction>[0][]
  ) => {
    try {
      for (const action of actions) await chat.applyAction(action);
    } catch (reason) {
      setError((reason as Error).message);
    }
  };
  return (
    <>
      <button
        onClick={() =>
          void apply(
            {
              type: "set_sql",
              sql: "SELECT o.id AS order_id FROM shop.public.orders o",
            },
            {
              type: "patch_fields",
              patches: [{ path: "name", value: "order_numbers" }],
            },
            {
              type: "set_result",
              columns: [
                { name: "order_id", description: "The number of the order" },
              ],
            },
          )
        }
      >
        Apply
      </button>
      <button
        onClick={() =>
          void apply({
            type: "set_sql",
            sql: "SELECT x.id FROM shop.public.unknown x",
          })
        }
      >
        Apply unknown
      </button>
      <pre data-testid="output">{JSON.stringify(output)}</pre>
      <pre data-testid="sql">{chat.currentSql}</pre>
      <p data-testid="error">{error}</p>
    </>
  );
}
