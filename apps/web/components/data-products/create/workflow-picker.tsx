"use client";

import * as React from "react";
import { Search } from "lucide-react";
import type { WorkflowDto } from "@workspace/api-client";
import { Checkbox, Input, Skeleton } from "@workspace/ui/components";
import { cn } from "@workspace/ui/lib/utils";
import { WorkflowRunBadge } from "@/components/workflows/workflow-run-badge";
import { useTranslation } from "@/hooks/use-translation";
import type { workflowChoices } from "@/lib/workflow-ports";

/** From here on a list is searched, not only read. */
const MANY = 8;

/**
 * The workflows a Data Product takes its tables from, any number of them. One
 * that builds another product stays in the list, and says which: a workflow
 * builds one product only.
 */
export function WorkflowPicker({
  choices,
  engineName,
  chosen,
  sharedOf,
  portOf,
  onToggle,
  onToggleOutput,
  disabled,
}: {
  /** null while they load. */
  choices: ReturnType<typeof workflowChoices> | null;
  engineName: (engineSourceId: string) => string;
  chosen: string[];
  /** The outputs of a chosen one that are shared. */
  sharedOf: (workflowId: string) => string[];
  /** Outputs that are a port of this product already. */
  portOf: (workflowId: string, output: string) => boolean;
  onToggle: (workflowId: string) => void;
  onToggleOutput: (workflowId: string, output: string) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = React.useState("");
  if (!choices) {
    return (
      <div className="space-y-2" data-testid="dp-workflows-loading">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }
  if (!choices.length) {
    return (
      <p className="rounded-[4px] border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
        {t("dataProducts.workflow.noneYet")}
      </p>
    );
  }
  const wanted = search.trim().toLowerCase();
  const shown = choices.filter(
    ({ workflow }) =>
      !wanted ||
      [workflow.name, ...workflow.outputs.map(({ name }) => name)].some(
        (text) => text.toLowerCase().includes(wanted),
      ),
  );
  return (
    <div className="space-y-2">
      {choices.length > MANY && (
        <div className="relative">
          <Search
            className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("dataProducts.workflow.search")}
            aria-label={t("dataProducts.workflow.search")}
            className="h-9 rounded-[4px] border-2 border-border pl-8"
            data-testid="dp-workflow-search"
          />
        </div>
      )}
      <ul
        className="max-h-96 divide-y-2 divide-border overflow-y-auto rounded-[4px] border-2 border-border"
        aria-label={t("dataProducts.workflow.pick")}
        data-testid="dp-workflow-list"
      >
        {shown.map(({ workflow, taken }) => (
          <Choice
            key={workflow.id}
            workflow={workflow}
            taken={taken}
            runsOn={
              workflow.engineSourceId
                ? engineName(workflow.engineSourceId)
                : "Classifyre"
            }
            chosen={chosen.includes(workflow.id)}
            shared={sharedOf(workflow.id)}
            isPort={(output) => portOf(workflow.id, output)}
            onToggle={() => onToggle(workflow.id)}
            onToggleOutput={(output) => onToggleOutput(workflow.id, output)}
            disabled={disabled}
          />
        ))}
        {!shown.length && (
          <li className="px-3 py-4 text-center text-sm text-muted-foreground">
            {t("dataProducts.workflow.noMatch")}
          </li>
        )}
      </ul>
    </div>
  );
}

function Choice({
  workflow,
  taken,
  runsOn,
  chosen,
  shared,
  isPort,
  onToggle,
  onToggleOutput,
  disabled,
}: {
  workflow: WorkflowDto;
  taken: boolean;
  runsOn: string;
  chosen: boolean;
  shared: string[];
  isPort: (output: string) => boolean;
  onToggle: () => void;
  onToggleOutput: (output: string) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const id = `dp-workflow-${workflow.id}`;
  const { outputs, lastRun, builds } = workflow;
  return (
    <li className={cn("px-3 py-2.5", taken && "bg-muted/40")}>
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          checked={chosen}
          onCheckedChange={onToggle}
          disabled={disabled || taken}
          aria-describedby={`${id}-about`}
          className="mt-0.5"
          data-testid={id}
        />
        <label
          htmlFor={id}
          className={cn(
            "min-w-0 flex-1 space-y-0.5",
            taken ? "text-muted-foreground" : "cursor-pointer",
          )}
        >
          <span className="block truncate text-sm font-medium">
            {workflow.name}
          </span>
          <span
            id={`${id}-about`}
            className="block text-xs text-muted-foreground"
          >
            {t("dataProducts.workflow.runsOn", { name: runsOn })}
            {" · "}
            <span className="font-mono">
              {outputs.map(({ name }) => name).join(", ")}
            </span>
          </span>
        </label>
        {taken ? (
          <span
            className="shrink-0 rounded-[3px] border border-border px-1.5 py-0.5 text-xs"
            data-testid={`${id}-taken`}
          >
            {builds?.name
              ? t("dataProducts.workflow.taken", { name: builds.name })
              : t("dataProducts.workflow.takenUnnamed")}
          </span>
        ) : (
          lastRun && <WorkflowRunBadge status={lastRun.status} />
        )}
      </div>
      {chosen &&
        (outputs.length > 1 || outputs.some((o) => isPort(o.name))) && (
          <div
            className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 pl-7"
            role="group"
            aria-label={t("dataProducts.workflow.tables", {
              name: workflow.name,
            })}
          >
            {outputs.map(({ name }) => (
              <label
                key={name}
                className="flex items-center gap-2 font-mono text-xs"
              >
                <Checkbox
                  checked={isPort(name) || shared.includes(name)}
                  onCheckedChange={() => onToggleOutput(name)}
                  disabled={disabled || isPort(name)}
                  data-testid={`${id}-${name}`}
                />
                {name}
                {isPort(name) && (
                  <span className="font-sans text-muted-foreground">
                    {t("dataProducts.workflow.portAlready")}
                  </span>
                )}
              </label>
            ))}
          </div>
        )}
    </li>
  );
}
