import type {
  WorkflowChangeDto,
  WorkflowDetailDto,
  WorkflowSnapshotDto,
} from "@workspace/api-client";
import { isReordered, packageName } from "@workspace/schemas/workflow-versions";
import type { NotebookCell } from "@/lib/notebook-cells";
import { diffCount, diffLines, type DiffLine } from "@/lib/line-diff";
import { cellTitle } from "@/lib/notebook-outline";

export type Change = "added" | "changed" | "removed";
/** What a version holds beside its cells, in the order it is shown. */
export type VersionPart =
  | "name"
  | "description"
  | "input"
  | "output"
  | "package"
  | "variable"
  | "secret"
  | "engine"
  | "schedule";

export interface CellDiff {
  id: string;
  type: NotebookCell["type"];
  title: string | null;
  change: Change;
  lines: DiffLine[];
  added: number;
  removed: number;
}
export interface PartDiff {
  what: VersionPart;
  name?: string;
  change: Change;
  before?: string;
  after?: string;
}
export interface VersionDiff {
  cells: CellDiff[];
  /** The same cells, in another order. */
  reordered: boolean;
  parts: PartDiff[];
}

type Snapshot = WorkflowSnapshotDto;

/** What is stored now, in the shape a version is kept in. */
export function snapshotOfWorkflow(workflow: WorkflowDetailDto): Snapshot {
  return {
    name: workflow.name,
    description: workflow.description ?? null,
    cells: workflow.cells,
    inputs: workflow.inputs,
    outputs: workflow.outputs,
    packages: workflow.packages,
    variables: workflow.variables,
    secretNames: workflow.secretNames,
    engineSourceId: workflow.engineSourceId ?? null,
    schedule:
      workflow.scheduleEnabled && workflow.scheduleCron
        ? {
            cron: workflow.scheduleCron,
            timezone: workflow.scheduleTimezone ?? "UTC",
          }
        : null,
  } as Snapshot;
}

/**
 * What restoring a version would leave: the version, with the secrets and the
 * schedule of today, which a restore does not touch.
 */
export function afterRestoring(version: Snapshot, now: Snapshot): Snapshot {
  return { ...version, secretNames: now.secretNames, schedule: now.schedule };
}

/**
 * Everything of a snapshot beside its cells, as text by name. `tableName` is
 * asked for the Spark source it runs on as well.
 */
function partsOf(
  snapshot: Snapshot | null,
  tableName: (assetId: string) => string,
): Map<string, { what: VersionPart; name?: string; text: string }> {
  const parts = new Map<
    string,
    { what: VersionPart; name?: string; text: string }
  >();
  if (!snapshot) return parts;
  const put = (what: VersionPart, text: string, name?: string) =>
    parts.set(`${what}:${name ?? ""}`, { what, name, text });
  put("name", snapshot.name);
  if (snapshot.description) put("description", snapshot.description);
  for (const input of snapshot.inputs) {
    put("input", tableName(input.assetId), input.name);
  }
  for (const output of snapshot.outputs) {
    put("output", output.description ?? "", output.name);
  }
  for (const entry of snapshot.packages) {
    put("package", entry, packageName(entry));
  }
  for (const [name, value] of Object.entries(snapshot.variables)) {
    put("variable", String(value), name);
  }
  // Only that there is one: its value is never kept with a version.
  for (const name of snapshot.secretNames) put("secret", "", name);
  if (snapshot.engineSourceId) {
    put("engine", tableName(snapshot.engineSourceId));
  }
  if (snapshot.schedule) {
    const { cron, timezone } = snapshot.schedule;
    put("schedule", `${cron} (${timezone})`);
  }
  return parts;
}

const ORDER: VersionPart[] = [
  "name",
  "description",
  "input",
  "output",
  "package",
  "variable",
  "secret",
  "engine",
  "schedule",
];

/** What it takes to get from one snapshot to another; null is "nothing yet". */
export function compareSnapshots(
  before: Snapshot | null,
  after: Snapshot,
  tableName: (assetId: string) => string = (id) => id,
): VersionDiff {
  const old = new Map((before?.cells ?? []).map((cell) => [cell.id, cell]));
  const now = new Map(after.cells.map((cell) => [cell.id, cell]));
  const cells: CellDiff[] = [];
  const add = (
    cell: Snapshot["cells"][number],
    change: Change,
    from: string,
    to: string,
  ) => {
    const lines = diffLines(from, to);
    cells.push({
      id: cell.id,
      type: cell.type,
      title: cellTitle(cell),
      change,
      lines,
      ...diffCount(lines),
    });
  };
  for (const cell of after.cells) {
    const was = old.get(cell.id);
    if (!was) add(cell, "added", "", cell.source);
    else if (was.source !== cell.source || was.type !== cell.type) {
      add(cell, "changed", was.source, cell.source);
    }
  }
  for (const cell of before?.cells ?? []) {
    if (!now.has(cell.id)) add(cell, "removed", cell.source, "");
  }

  const was = partsOf(before, tableName);
  const is = partsOf(after, tableName);
  const parts: PartDiff[] = [];
  for (const key of new Set([...was.keys(), ...is.keys()])) {
    const a = was.get(key);
    const b = is.get(key);
    if (a && b && a.text === b.text) continue;
    const { what, name } = (b ?? a)!;
    parts.push({
      what,
      name,
      change: !a ? "added" : !b ? "removed" : "changed",
      ...(a?.text ? { before: a.text } : {}),
      ...(b?.text ? { after: b.text } : {}),
    });
  }
  parts.sort((a, b) => ORDER.indexOf(a.what) - ORDER.indexOf(b.what));

  return {
    cells,
    reordered: before !== null && isReordered(before.cells, after.cells),
    parts,
  };
}

/** How many cells were added, changed and removed; everything else by name. */
export function summarize(changes: readonly WorkflowChangeDto[]): {
  cells: Partial<Record<Change, number>>;
  others: WorkflowChangeDto[];
} {
  const cells: Partial<Record<Change, number>> = {};
  const others: WorkflowChangeDto[] = [];
  for (const change of changes) {
    if (change.what === "cell") {
      cells[change.change] = (cells[change.change] ?? 0) + 1;
    } else {
      others.push(change);
    }
  }
  return { cells, others };
}
