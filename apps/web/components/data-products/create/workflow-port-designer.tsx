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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components";
import { RunsOn } from "@/components/workflows/runs-on";
import { useNewWorkflow } from "@/components/workflows/use-new-workflow";
import { WorkflowStorage } from "@/components/workflows/workflow-storage";
import { WorkflowTablesEditor } from "@/components/workflows/workflow-tables";
import { useTranslation } from "@/hooks/use-translation";
import type { QueryCatalog } from "@/lib/data-query";
import { extractApiErrorMessage } from "@/lib/extract-api-error-message";
import {
  EMPTY_EXTERNAL,
  ExternalTableDesigner,
  type ExternalDraft,
} from "../editor/external-table-designer";
import { StepCard } from "../editor/step-card";
import { PublishOnFirstRun } from "../workflow-port";

/** What a new workflow starts with, so that its canvas is there at once. */
const FIRST_OUTPUT = [{ name: "result" }];

export type WorkflowPort = ReturnType<typeof useWorkflowPort>;

/**
 * The workflow behind a new output port: one made here, or one there is. A
 * port shares one output of it. Without a run there is no table yet; with one
 * the columns are chosen as for a table built elsewhere.
 */
export function useWorkflowPort({
  enabled,
  mayBuild,
  spark,
  productName,
  given,
}: {
  enabled: boolean;
  /** May make a workflow, not only use one. */
  mayBuild: boolean;
  /** It runs on a Spark source; null: not asked, so both are offered. */
  spark: boolean | null;
  /** What a new workflow is called, until somebody names it. */
  productName: string;
  /** Chosen before the page opened. */
  given: { workflowId: string; output: string } | null;
}) {
  const [picked, setPicked] = React.useState<"new" | "existing">(
    given ? "existing" : "new",
  );
  const mode = mayBuild ? picked : "existing";
  const isNew = enabled && mode === "new";

  // ── A new one ─────────────────────────────────────────────────────────────
  const fresh = useNewWorkflow({
    enabled: isNew,
    outputs: FIRST_OUTPUT,
  });
  const [typedName, setTypedName] = React.useState<string | null>(null);
  const name = typedName ?? productName;
  const firstEngine = fresh.engines?.[0]?.id;
  const { patch } = fresh;
  React.useEffect(() => {
    if (spark === null || (spark && !firstEngine)) return;
    patch({ engineSourceId: spark ? firstEngine : null });
  }, [spark, firstEngine, patch]);
  const [freshOutput, setFreshOutput] = React.useState("");

  // ── One there is ──────────────────────────────────────────────────────────
  const [workflows, setWorkflows] = React.useState<WorkflowDto[] | null>(null);
  const [workflowId, setWorkflowId] = React.useState(given?.workflowId ?? "");
  const [detail, setDetail] = React.useState<WorkflowDetailDto | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [existingOutput, setExistingOutput] = React.useState(
    given?.output ?? "",
  );
  const [columns, setColumns] = React.useState<ExternalDraft>(EMPTY_EXTERNAL);
  const isExisting = enabled && mode === "existing";
  React.useEffect(() => {
    if (!isExisting) return;
    let alive = true;
    api.workflows
      .workflowsControllerList()
      .then((list) => {
        if (alive) setWorkflows(list.filter((one) => one.outputs.length > 0));
      })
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
  React.useEffect(() => {
    setDetail(null);
    if (!isExisting || !workflowId) return;
    let alive = true;
    setError(null);
    api.workflows
      .workflowsControllerGet({ id: workflowId })
      .then((next) => alive && setDetail(next))
      .catch(async (cause) => {
        const message = await extractApiErrorMessage(cause, "");
        if (alive) setError(message);
      });
    return () => {
      alive = false;
    };
  }, [isExisting, workflowId]);

  const outputs = isNew ? fresh.draft.outputs : (detail?.outputs ?? []);
  const wanted = isNew ? freshOutput : existingOutput;
  const output =
    outputs.find(({ name }) => name === wanted)?.name ?? outputs[0]?.name ?? "";
  /** The table a run made of it already. */
  const result = isNew
    ? null
    : (detail?.results.find(({ name }) => name === output) ?? null);
  const external = React.useMemo(
    () =>
      columns.targetAssetId === (result?.assetId ?? "")
        ? columns
        : { ...EMPTY_EXTERNAL, targetAssetId: result?.assetId ?? "" },
    [columns, result?.assetId],
  );
  const [publishOnRun, setPublishOnRun] = React.useState(true);

  const ready = isNew
    ? Boolean(name.trim() && output) && fresh.tablesNamed && fresh.stored
    : Boolean(detail && output);

  return {
    mode,
    setMode: setPicked,
    mayBuild,
    spark,
    fresh,
    name,
    setName: setTypedName,
    workflows,
    workflowId,
    setWorkflowId: (id: string) => {
      setWorkflowId(id);
      setExistingOutput("");
    },
    error,
    outputs,
    output,
    setOutput: isNew ? setFreshOutput : setExistingOutput,
    result,
    /** The columns of a table that is there already; null before a run. */
    external: result ? external : null,
    setExternal: setColumns,
    publishOnRun,
    setPublishOnRun,
    ready,
    /**
     * The workflow this port belongs to, made now if it is new. Null when its
     * storage did not pass the test.
     */
    ensure: async (): Promise<{
      workflowId: string;
      output: string;
    } | null> => {
      if (!isNew) return { workflowId, output };
      const made = await fresh.save(name);
      return made && { workflowId: made.id, output };
    },
  };
}

/** The design step of a Data Product that a workflow builds. */
export function WorkflowPortDesigner({
  port,
  draftKey,
  catalog,
  catalogFailed,
  onRefreshCatalog,
  canPublish,
  disabled,
}: {
  port: WorkflowPort;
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
  const engines = port.spark === false ? [] : fresh.engines;

  const pickOutput = port.outputs.length > 1 && (
    <div className="space-y-1.5">
      <Label htmlFor="dp-workflow-output">
        {t("dataProducts.workflow.output")}
      </Label>
      <Select
        value={port.output}
        onValueChange={port.setOutput}
        disabled={disabled}
      >
        <SelectTrigger
          id="dp-workflow-output"
          className="font-mono"
          data-testid="dp-workflow-output"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {port.outputs
            .filter(({ name }) => name)
            .map(({ name }) => (
              <SelectItem key={name} value={name} className="font-mono">
                {name}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      <p className="text-[11px] text-muted-foreground">
        {t("dataProducts.workflow.outputHint")}
      </p>
    </div>
  );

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
        <div className="grid gap-4 sm:grid-cols-2">
          {isNew ? (
            <div className="space-y-1.5">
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
            <div className="space-y-1.5">
              <Label htmlFor="dp-workflow-pick">
                {t("dataProducts.workflow.pick")} *
              </Label>
              <Select
                value={port.workflowId}
                onValueChange={port.setWorkflowId}
                disabled={disabled || !port.workflows?.length}
              >
                <SelectTrigger
                  id="dp-workflow-pick"
                  data-testid="dp-workflow-pick"
                >
                  <SelectValue
                    placeholder={t(
                      port.workflows === null
                        ? "common.loading"
                        : port.workflows.length === 0
                          ? "dataProducts.workflow.noneYet"
                          : "dataProducts.workflow.pickPlaceholder",
                    )}
                  />
                </SelectTrigger>
                <SelectContent>
                  {(port.workflows ?? []).map((one) => (
                    <SelectItem key={one.id} value={one.id}>
                      {one.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {pickOutput}
        </div>
        {port.error && (
          <Alert variant="destructive">
            <AlertDescription>{port.error}</AlertDescription>
          </Alert>
        )}
        {port.output && !port.result && canPublish && (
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
          <RunsOn
            value={fresh.draft.engineSourceId}
            engines={engines}
            onlySpark={port.spark === true}
            disabled={disabled}
            onChange={(engineSourceId) => fresh.patch({ engineSourceId })}
          />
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
