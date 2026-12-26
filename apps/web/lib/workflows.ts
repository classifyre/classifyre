import type {
  StoragePlaceDto,
  UpdateWorkflowDto,
  WorkflowDetailDto,
  WorkflowDraftDto,
  WorkflowInputDto,
  WorkflowOutputDto,
  WorkflowRunDetailDto,
} from "@workspace/api-client";
import type { ScheduleValue } from "@/components/schedule-card";
import {
  entriesToRecord,
  recordToEntries,
  secretEntriesToPatch,
  secretKeysToEntries,
  type KeyValueEntry,
} from "@/lib/key-value";
import { describeCronLocal } from "@/lib/date";
import { stableJson } from "@workspace/schemas/workflow-versions";
import { designOf, withDesign } from "@/lib/workflow-design";
import type { NotebookCell } from "@/lib/notebook-cells";
import type { NotebookPackage } from "@/lib/notebook-packages";

/** The page's copy of a workflow while somebody edits it. */
export interface WorkflowDraft {
  name: string;
  description: string;
  cells: NotebookCell[];
  inputs: WorkflowInputDto[];
  outputs: WorkflowOutputDto[];
  packages: NotebookPackage[];
  variables: KeyValueEntry[];
  secrets: KeyValueEntry[];
  /** The Spark source it runs on; null: in Classifyre. */
  engineSourceId: string | null;
  /** The bucket results are kept in; null: this server, or not chosen yet. */
  storage: StoragePlaceDto | null;
  schedule: ScheduleValue;
}

/** Mirrors TABLE_NAME in apps/api/src/workflows/workflow-rules.ts. */
export const TABLE_NAME = /^[a-z][a-z0-9_]{0,62}$/;

/** Mirrors MAX_OUTPUTS in the same file. */
export const MAX_OUTPUTS = 10;

export type TableNameProblem = "empty" | "invalid" | "duplicate";

export function tableNameProblem(
  name: string,
  all: readonly { name: string }[],
): TableNameProblem | null {
  if (!name) return "empty";
  if (!TABLE_NAME.test(name)) return "invalid";
  return all.filter((other) => other.name === name).length > 1
    ? "duplicate"
    : null;
}

/** A name code and SQL can use, from a table's own name; not yet taken. */
export function inputNameFor(
  table: string,
  taken: readonly { name: string }[],
): string {
  const base =
    table
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^[^a-z]+/, "")
      .slice(0, 58) || "table";
  const names = new Set(taken.map((entry) => entry.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base}_${n}`)) n += 1;
  return `${base}_${n}`;
}

/** `humanize==4.9` as the package table shows it, and back. */
export function parsePackage(text: string): NotebookPackage {
  const match = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(.*)$/.exec(text.trim());
  return match
    ? { name: match[1]!, version: match[2]!.replace(/^==\s*/, "") }
    : { name: text, version: "" };
}
export function formatPackage({ name, version }: NotebookPackage): string {
  const wanted = version?.trim() ?? "";
  if (!wanted) return name.trim();
  return /^[0-9]/.test(wanted)
    ? `${name.trim()}==${wanted}`
    : `${name.trim()}${wanted}`;
}

export function draftOf(workflow: WorkflowDetailDto): WorkflowDraft {
  return {
    name: workflow.name,
    description: workflow.description ?? "",
    cells: workflow.cells.map(({ id, type, source }) => ({ id, type, source })),
    inputs: workflow.inputs,
    outputs: workflow.outputs,
    packages: workflow.packages.map(parsePackage),
    variables: recordToEntries(workflow.variables as Record<string, string>),
    secrets: secretKeysToEntries(workflow.secretNames),
    engineSourceId: workflow.engineSourceId ?? null,
    storage: workflow.storage ?? null,
    schedule: {
      enabled: workflow.scheduleEnabled,
      preset: workflow.scheduleEnabled ? "custom" : "none",
      cron: workflow.scheduleCron ?? "",
      timezone: workflow.scheduleTimezone ?? "UTC",
    },
  };
}

/** What decides what a run does: sent with a test of changes not yet saved. */
export function runnableDraft(draft: WorkflowDraft): WorkflowDraftDto {
  return {
    cells: draft.cells,
    inputs: draft.inputs,
    outputs: draft.outputs.map((output) => ({
      ...withDesign({ name: output.name }, designOf(output)),
      ...(output.description?.trim()
        ? { description: output.description.trim() }
        : {}),
    })),
    packages: draft.packages
      .filter((entry) => entry.name.trim())
      .map(formatPackage),
    variables: entriesToRecord(draft.variables),
    engineSourceId: draft.engineSourceId,
  };
}

/** The whole draft as a save sends it; secrets only when they were touched. */
export function updateOf(
  draft: WorkflowDraft,
  saved: Pick<
    WorkflowDetailDto,
    | "revision"
    | "secretNames"
    | "scheduleEnabled"
    | "scheduleCron"
    | "scheduleTimezone"
  >,
): UpdateWorkflowDto {
  const { enabled, cron, timezone } = draft.schedule;
  const sameSchedule =
    enabled === saved.scheduleEnabled &&
    (!enabled ||
      (cron === (saved.scheduleCron ?? "") &&
        timezone === (saved.scheduleTimezone ?? "UTC")));
  return {
    revision: saved.revision,
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    ...runnableDraft(draft),
    storagePlaceId: draft.storage?.id ?? null,
    secrets: secretEntriesToPatch(draft.secrets, saved.secretNames),
    ...(sameSchedule
      ? {}
      : {
          scheduleEnabled: enabled,
          ...(enabled
            ? { scheduleCron: cron, scheduleTimezone: timezone }
            : {}),
        }),
  };
}

/** Whether the page holds changes the server does not have. */
export function isChanged(
  draft: WorkflowDraft,
  saved: WorkflowDetailDto,
): boolean {
  // The draft of what is stored, sent back, is what "unchanged" looks like.
  return (
    stableJson(updateOf(draft, saved)) !==
    stableJson(updateOf(draftOf(saved), saved))
  );
}

export const isRunOver = (status: string): boolean =>
  status === "SUCCESS" || status === "ERROR" || status === "CANCELLED";

/** The cell outputs of a run, in the notebook's own shape. */
export function cellResults(run: WorkflowRunDetailDto | null) {
  const cells = (run?.result as { cells?: unknown } | null | undefined)?.cells;
  return new Map(
    (Array.isArray(cells) ? cells : []).map((entry) => {
      const cell = entry as {
        cellId: string;
        durationMs?: number;
        outputs?: unknown[];
      };
      return [cell.cellId, cell] as const;
    }),
  );
}

/** When it runs: in words for a UTC schedule, as written for any other zone. */
export function scheduleText(cron: string, timezone?: string | null): string {
  return !timezone || timezone === "UTC"
    ? describeCronLocal(cron)
    : `${cron} (${timezone})`;
}

/** The columns a run or test wrote, by output. */
export function writtenBy(
  run: WorkflowRunDetailDto | null,
): Map<string, { name: string; type: string }[]> {
  const { result } = (run?.result ?? {}) as { result?: { outputs?: unknown } };
  return new Map(
    (Array.isArray(result?.outputs) ? result.outputs : []).flatMap((entry) => {
      const { name, columns } = entry as {
        name?: string;
        columns?: { name: string; type: string }[];
      };
      return name && Array.isArray(columns) ? [[name, columns] as const] : [];
    }),
  );
}
