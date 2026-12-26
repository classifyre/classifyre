"use client";

import * as React from "react";
import { api, type WorkflowEngineDto } from "@workspace/api-client";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components";
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/radio-group";
import { useTranslation } from "@/hooks/use-translation";

/** The Spark sources the person may run workflows on; null while unknown. */
export function useWorkflowEngines(enabled = true): WorkflowEngineDto[] | null {
  const [engines, setEngines] = React.useState<WorkflowEngineDto[] | null>(
    null,
  );
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    api.workflows
      .workflowsControllerListEngines()
      .then((next) => alive && setEngines(next))
      // Classifyre itself is always there to run on.
      .catch(() => alive && setEngines([]));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return engines;
}

/**
 * Where a workflow's heavy work runs: here, or on a Spark source. Without one
 * there is nothing to choose, and nothing is shown.
 */
export function RunsOn({
  value,
  name,
  engines,
  onlySpark = false,
  disabled,
  onChange,
}: {
  value: string | null;
  /** What the chosen source is called, for whoever may not use it. */
  name?: string | null;
  engines: WorkflowEngineDto[] | null;
  /** Spark was chosen before: only which one is left to say. */
  onlySpark?: boolean;
  disabled: boolean;
  onChange: (engineSourceId: string | null) => void;
}) {
  const { t } = useTranslation();
  const known = engines ?? [];
  const foreign = value !== null && !known.some(({ id }) => id === value);
  if (!known.length && !foreign) return null;
  const options = [
    ...(onlySpark
      ? []
      : [{ id: "", title: "Classifyre", hint: t("workflows.runsOn.here") }]),
    ...known.map((engine) => ({
      id: engine.id,
      title: engine.name,
      hint: `Spark · ${engine.address}`,
    })),
    ...(foreign && engines
      ? [
          {
            id: value,
            title: name ?? t("workflows.runsOn.unknown"),
            hint: t("workflows.runsOn.noAccess"),
          },
        ]
      : []),
  ];
  return (
    <Card data-testid="workflow-runs-on">
      <CardHeader className="pb-3">
        <CardTitle className="text-base" id="workflow-runs-on">
          {t("workflows.runsOn.title")}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {t("workflows.runsOn.description")}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <RadioGroup
          aria-labelledby="workflow-runs-on"
          value={value ?? ""}
          onValueChange={(next) => onChange(next || null)}
          disabled={disabled}
          className="gap-2"
        >
          {options.map(({ id, title, hint }) => (
            <label
              key={id}
              className="flex cursor-pointer items-start gap-2.5 rounded-[4px] border-2 border-border/60 px-3 py-2 text-sm has-[[data-state=checked]]:border-foreground has-[[data-disabled]]:cursor-default"
            >
              <RadioGroupItem
                value={id}
                className="mt-0.5"
                data-testid={`runs-on-${id || "classifyre"}`}
              />
              <span className="min-w-0">
                <span className="block font-medium">{title}</span>
                <span className="block break-words text-xs text-muted-foreground">
                  {hint}
                </span>
              </span>
            </label>
          ))}
        </RadioGroup>
        {value && (
          <p className="text-xs text-muted-foreground">
            {t("workflows.runsOn.code")}{" "}
            <code className="font-mono">
              ctx.spark_read(&quot;orders&quot;)
            </code>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
