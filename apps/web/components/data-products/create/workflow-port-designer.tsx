"use client";

import * as React from "react";
import {
  api,
  type WorkflowDetailDto,
  type WorkflowDto,
} from "@workspace/api-client";
import {
  Alert,
  AlertDescription,
  Input,
  Label,
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components";
import { RunsOn, useWorkflowEngines } from "@/components/workflows/runs-on";
import { useNewWorkflow } from "@/components/workflows/use-new-workflow";
import { WorkflowStorage } from "@/components/workflows/workflow-storage";
import { WorkflowTablesEditor } from "@/components/workflows/workflow-tables";
import { useTranslation } from "@/hooks/use-translation";
import type { QueryCatalog } from "@/lib/data-query";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import { workflowChoices, type SharedTable } from "@/lib/workflow-ports";
import {
  EMPTY_EXTERNAL,
  ExternalTableDesigner,
  type ExternalDraft,
} from "../editor/external-table-designer";
import { StepCard } from "../editor/step-card";
import { PublishOnFirstRun } from "../workflow-port";
import { WorkflowPicker } from "./workflow-picker";

/** What a new workflow starts with, so that its canvas is there at once. */
const FIRST_OUTPUT = [{ name: "result" }];

export type WorkflowPort = ReturnType<typeof useWorkflowPort>;

/**
 * The workflows behind new output ports: one made here, or any number of those
 * there are. Each table they build is a port of its own. Without a run there
 * is no table yet; the columns of a single one that is there are chosen as for
 * a table built elsewhere.
 */
export function useWorkflowPort({
  enabled,
  mayBuild,
  spark,
  productId,
  productName,
  given,
}: {
  enabled: boolean;
  /** May make a workflow, not only use one. */
  mayBuild: boolean;
  /** It runs on a Spark engine; null: not asked, so both are offered. */
  spark: boolean | null;
  /** The product the ports are added to; null for a new one. */
  productId: string | null;
  /** What a new workflow is called, until somebody names it. */
  productName: string;
  /** Chosen before the page opened; without an output, all of them. */
  given: { workflowId: string; output: string } | null;
}) {
  const [picked, setPicked] = React.useState<"new" | "existing">(
    given ? "existing" : "new",
  );
  const mode = mayBuild ? picked : "existing";
  const isNew = enabled && mode === "new";

  // ── A new one ─────────────────────────────────────────────────────────────
  const fresh = useNewWorkflow({ enabled: isNew, outputs: FIRST_OUTPUT });
  const [typedName, setTypedName] = React.useState<string | null>(null);
  const name = typedName ?? productName;
  const firstEngine = fresh.engines?.[0]?.id;
  const { patch } = fresh;
  React.useEffect(() => {
    if (spark === null || (spark && !firstEngine)) return;
    patch({ engineSourceId: spark ? firstEngine : null });
  }, [spark, firstEngine, patch]);

  // ── Those there are ───────────────────────────────────────────────────────
  const [workflows, setWorkflows] = React.useState<WorkflowDto[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  /** The chosen ones, and which of their outputs; null: all of them. */
  const [chosen, setChosen] = React.useState<Record<string, string[] | null>>(
    () =>
      given ? { [given.workflowId]: given.output ? [given.output] : null } : {},
  );
  const [details, setDetails] = React.useState<
    Record<string, WorkflowDetailDto>
  >({});
  const [columns, setColumns] = React.useState<ExternalDraft>(EMPTY_EXTERNAL);
  const isExisting = enabled && mode === "existing";
  /** Only what they are called: the list knows their ids. */
  const { engines } = useWorkflowEngines(isExisting && spark !== false);
  React.useEffect(() => {
    if (!isExisting) return;
    let alive = true;
    api.workflows
      .workflowsControllerList()
      .then((list) => alive && setWorkflows(list))
      .catch(async (cause) => {
        const message = await extractApiErrorMessage(cause, "");
        if (!alive) return;
        setWorkflows([]);
        setError(message);
      });
    return () => {
      alive = false;
    };
  }, [isExisting]);
  const missing = isExisting
    ? Object.keys(chosen).find((id) => !details[id])
    : undefined;
  React.useEffect(() => {
    if (!missing) return;
    let alive = true;
    setError(null);
    api.workflows
      .workflowsControllerGet({ id: missing })
      .then(
        (next) =>
          alive && setDetails((current) => ({ ...current, [missing]: next })),
      )
      .catch(async (cause) => {
        const message = await extractApiErrorMessage(cause, "");
        if (!alive) return;
        setError(message);
        setChosen(({ [missing]: _gone, ...rest }) => rest);
      });
    return () => {
      alive = false;
    };
  }, [missing]);

  /** An output that is a port of this very product already. */
  const isPort = (workflowId: string, output: string) =>
    productId !== null &&
    Boolean(
      details[workflowId]?.dataProducts.some(
        (one) => one.id === productId && one.output === output,
      ),
    );
  const sharedOf = (workflowId: string): string[] => {
    const only = chosen[workflowId];
    return (details[workflowId]?.outputs ?? [])
      .map(({ name }) => name)
      .filter(
        (output) =>
          (!only || only.includes(output)) && !isPort(workflowId, output),
      );
  };

  const tables: SharedTable[] = isNew
    ? fresh.draft.outputs.map((output) => ({
        workflowId: "",
        workflowName: name,
        output: output.name,
        result: null,
      }))
    : Object.keys(chosen).flatMap((workflowId) =>
        sharedOf(workflowId).map((output) => ({
          workflowId,
          workflowName: details[workflowId]!.name,
          output,
          result:
            details[workflowId]!.results.find((one) => one.name === output) ??
            null,
        })),
      );

  /** The table whose columns can be chosen: the only one, once it is there. */
  const target = tables.length === 1 ? (tables[0]!.result?.assetId ?? "") : "";
  const external = React.useMemo(
    () =>
      columns.targetAssetId === target
        ? columns
        : { ...EMPTY_EXTERNAL, targetAssetId: target },
    [columns, target],
  );
  const [publishOnRun, setPublishOnRun] = React.useState(true);

  const needsEngine = isNew && spark === true && !fresh.draft.engineSourceId;
  const ready = isNew
    ? Boolean(name.trim() && tables.length) &&
      fresh.tablesNamed &&
      fresh.stored &&
      !needsEngine
    : !missing && tables.length > 0;

  return {
    mode,
    setMode: setPicked,
    mayBuild,
    spark,
    fresh,
    name,
    setName: setTypedName,
    choices:
      workflows &&
      workflowChoices(workflows, { spark, productId, keep: given?.workflowId }),
    chosen: Object.keys(chosen),
    toggle: (workflowId: string) =>
      setChosen(({ [workflowId]: was, ...rest }) =>
        was === undefined ? { ...rest, [workflowId]: null } : rest,
      ),
    sharedOf,
    isPort,
    toggleOutput: (workflowId: string, output: string) =>
      setChosen((current) => {
        const now = sharedOf(workflowId);
        return {
          ...current,
          [workflowId]: now.includes(output)
            ? now.filter((one) => one !== output)
            : [...now, output],
        };
      }),
    engineName: (id: string) =>
      engines?.find((engine) => engine.id === id)?.name ?? "Spark",
    error,
    tables,
    /** Some have no table before a run. */
    waits: tables.some(({ result }) => !result),
    /** Nothing can be looked at or published before a run. */
    beforeRun: !tables.some(({ result }) => result),
    /** The columns of the only table, where there is one already. */
    external: target ? external : null,
    setExternal: setColumns,
    publishOnRun,
    setPublishOnRun,
    needsEngine,
    ready,
    /**
     * The workflows behind the tables, in their order; one made now if it is
     * new. Null when its storage did not pass the test.
     */
    ensure: async (): Promise<string[] | null> => {
      if (!isNew) return tables.map(({ workflowId }) => workflowId);
      const made = await fresh.save(name);
      return made && tables.map(() => made.id);
    },
  };
}

/** The design step of a Data Product that workflows build. */
export function WorkflowPortDesigner({
  port,
  portNames,
  draftKey,
  catalog,
  catalogFailed,
  onRefreshCatalog,
  canPublish,
  disabled,
}: {
  port: WorkflowPort;
  /** What the port of each table is called. */
  portNames: string[];
  /** What the chat about the canvas is kept with until there is a workflow. */
  draftKey: string;
  catalog: QueryCatalog | null;
  catalogFailed: boolean;
  onRefreshCatalog: () => void;
  /** False for a proposal: nobody could publish it then. */
  canPublish: boolean;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const { fresh, mode } = port;
  const isNew = mode === "new";

  return (
    <div className="space-y-4" data-testid="dp-workflow-designer">
      <StepCard
        title={t("dataProducts.workflow.which")}
        description={t("dataProducts.workflow.whichDesc")}
      >
        {port.mayBuild && (
          <RadioGroup
            value={mode}
            onValueChange={(next) => port.setMode(next as typeof mode)}
            aria-label={t("dataProducts.workflow.which")}
            disabled={disabled}
            className="gap-2 sm:grid-cols-2"
          >
            {(["new", "existing"] as const).map((one) => (
              <label
                key={one}
                className="flex cursor-pointer items-start gap-2.5 rounded-[4px] border-2 border-border/60 px-3 py-2 text-sm has-[[data-state=checked]]:border-foreground"
              >
                <RadioGroupItem
                  value={one}
                  className="mt-0.5"
                  data-testid={`dp-workflow-${one}`}
                />
                <span className="min-w-0">
                  <span className="block font-medium">
                    {t(`dataProducts.workflow.${one}`)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {t(`dataProducts.workflow.${one}Hint`)}
                  </span>
                </span>
              </label>
            ))}
          </RadioGroup>
        )}
        {isNew ? (
          <div className="space-y-1.5 sm:w-1/2">
            <Label htmlFor="dp-workflow-name">
              {t("dataProducts.workflow.name")} *
            </Label>
            <Input
              id="dp-workflow-name"
              value={port.name}
              maxLength={100}
              disabled={disabled}
              onChange={(event) => port.setName(event.target.value)}
              data-testid="dp-workflow-name"
            />
          </div>
        ) : (
          <WorkflowPicker
            choices={port.choices}
            engineName={port.engineName}
            chosen={port.chosen}
            sharedOf={port.sharedOf}
            portOf={port.isPort}
            onToggle={port.toggle}
            onToggleOutput={port.toggleOutput}
            disabled={disabled}
          />
        )}
        {port.error && (
          <Alert variant="destructive">
            <AlertDescription>{port.error}</AlertDescription>
          </Alert>
        )}
        {port.tables.length > 1 && (
          <WorkflowPorts tables={port.tables} portNames={portNames} />
        )}
        {port.tables.length > 0 && port.waits && canPublish && (
          <PublishOnFirstRun
            checked={port.publishOnRun}
            disabled={disabled}
            onChange={port.setPublishOnRun}
          />
        )}
      </StepCard>

      {isNew && (
        <>
          <WorkflowTablesEditor
            draftKey={draftKey}
            tables={{
              inputs: fresh.draft.inputs,
              outputs: fresh.draft.outputs,
              engineSourceId: fresh.draft.engineSourceId,
              cells: fresh.cells,
            }}
            catalog={fresh.catalog}
            catalogFailed={fresh.catalogFailed}
            onRefreshCatalog={fresh.refreshCatalog}
            disabled={disabled}
            onChange={({ inputs, outputs }) => fresh.patch({ inputs, outputs })}
          />
          {port.spark !== false && (
            <RunsOn
              value={fresh.draft.engineSourceId}
              engines={fresh.engines}
              onlySpark={port.spark === true}
              disabled={disabled}
              onChange={(engineSourceId) => fresh.patch({ engineSourceId })}
              onEngineAdded={fresh.reloadEngines}
            />
          )}
          {fresh.keeps && (
            <WorkflowStorage storage={fresh.storage} disabled={disabled} />
          )}
        </>
      )}
      {port.external && (
        <ExternalTableDesigner
          fixed
          catalog={catalog}
          catalogFailed={catalogFailed}
          onRefreshCatalog={onRefreshCatalog}
          value={port.external}
          onChange={port.setExternal}
          disabled={disabled}
        />
      )}
    </div>
  );
}

/** What several tables become: a port each, there now or after a run. */
export function WorkflowPorts({
  tables,
  portNames,
}: {
  tables: SharedTable[];
  portNames: string[];
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5" data-testid="dp-workflow-ports">
      <p className="text-xs text-muted-foreground">
        {t("dataProducts.workflow.portsHint")}
      </p>
      <ul className="divide-y rounded-[4px] border-2 border-border">
        {tables.map(({ workflowId, workflowName, output, result }, index) => (
          <li
            // A new table has no name at first, and two may share one.
            key={`${workflowId}/${index}`}
            data-testid="dp-workflow-port-item"
            className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-sm"
          >
            <span className="font-mono font-medium">{portNames[index]}</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
              {t("dataProducts.workflow.tableOf", {
                table: output,
                name: workflowName,
              })}
            </span>
            <span className="text-xs text-muted-foreground">
              {t(
                result
                  ? "dataProducts.workflow.tableReady"
                  : "dataProducts.workflow.tableWaits",
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
