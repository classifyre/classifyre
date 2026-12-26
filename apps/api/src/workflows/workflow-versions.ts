import type { Workflow } from '@prisma/client';
import {
  isReordered,
  packageName,
  stableJson,
} from '@workspace/schemas/workflow-versions';
import type {
  WorkflowCell,
  WorkflowDefinition,
  WorkflowInput,
  WorkflowOutput,
} from './workflow-rules';

/**
 * What a workflow was at one revision (docs/prd/WF-workflows.md §6a). Secrets
 * are named, never kept: a version must not bring back a value taken away.
 */
export interface WorkflowSnapshot extends WorkflowDefinition {
  name: string;
  description: string | null;
  secretNames: string[];
  schedule: { cron: string | null; timezone: string | null } | null;
}

export const WORKFLOW_PARTS = [
  'name',
  'description',
  'cell',
  'order',
  'input',
  'output',
  'package',
  'variable',
  'secret',
  'engine',
  'storage',
  'schedule',
  'owner',
] as const;
export type WorkflowPart = (typeof WORKFLOW_PARTS)[number];

export interface WorkflowChange {
  what: WorkflowPart;
  change: 'added' | 'changed' | 'removed';
  /** Which one: a cell's id, a table's name in the code, a package, … */
  name?: string;
}

/** The columns a version is made of; the rest of a workflow is not versioned. */
type Versioned = Pick<
  Workflow,
  | 'name'
  | 'description'
  | 'cells'
  | 'inputs'
  | 'outputs'
  | 'packages'
  | 'variables'
  | 'engineSourceId'
  | 'storagePlaceId'
  | 'secrets'
  | 'scheduleEnabled'
  | 'scheduleCron'
  | 'scheduleTimezone'
>;

export function snapshotOf(workflow: Versioned): WorkflowSnapshot {
  return {
    name: workflow.name,
    description: workflow.description,
    cells: workflow.cells as unknown as WorkflowCell[],
    inputs: workflow.inputs as unknown as WorkflowInput[],
    outputs: workflow.outputs as unknown as WorkflowOutput[],
    packages: workflow.packages as unknown as string[],
    variables: workflow.variables as Record<string, string>,
    engineSourceId: workflow.engineSourceId ?? null,
    storagePlaceId: workflow.storagePlaceId ?? null,
    secretNames: Object.keys((workflow.secrets ?? {}) as object).sort(),
    schedule: workflow.scheduleEnabled
      ? {
          cron: workflow.scheduleCron,
          timezone: workflow.scheduleTimezone,
        }
      : null,
  };
}

/** Compare named things, whatever their order. */
function named(
  what: WorkflowPart,
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): WorkflowChange[] {
  return [
    ...[...after].flatMap(([name, value]): WorkflowChange[] =>
      !before.has(name)
        ? [{ what, change: 'added', name }]
        : before.get(name) === value
          ? []
          : [{ what, change: 'changed', name }],
    ),
    ...[...before.keys()]
      .filter((name) => !after.has(name))
      .map((name): WorkflowChange => ({ what, change: 'removed', name })),
  ];
}

const by = <T>(
  entries: readonly T[],
  key: (entry: T) => string,
  value: (entry: T) => string,
) => new Map(entries.map((entry) => [key(entry), value(entry)]));

export function changesBetween(
  before: WorkflowSnapshot,
  after: WorkflowSnapshot,
): WorkflowChange[] {
  const changes: WorkflowChange[] = [];
  if (before.name !== after.name) {
    changes.push({ what: 'name', change: 'changed' });
  }
  if ((before.description ?? '') !== (after.description ?? '')) {
    changes.push({ what: 'description', change: 'changed' });
  }
  const cells = (snapshot: WorkflowSnapshot) =>
    by(
      snapshot.cells,
      (cell) => cell.id,
      (cell) => `${cell.type}\n${cell.source}`,
    );
  changes.push(...named('cell', cells(before), cells(after)));
  if (isReordered(before.cells, after.cells)) {
    changes.push({ what: 'order', change: 'changed' });
  }
  const inputs = (snapshot: WorkflowSnapshot) =>
    by(
      snapshot.inputs,
      (entry) => entry.name,
      (entry) => entry.assetId,
    );
  const outputs = (snapshot: WorkflowSnapshot) =>
    by(
      snapshot.outputs,
      (entry) => entry.name,
      ({ name: _name, ...rest }) => stableJson(rest),
    );
  const packages = (snapshot: WorkflowSnapshot) =>
    by(snapshot.packages, packageName, (entry) => entry);
  const variables = (snapshot: WorkflowSnapshot) =>
    new Map(Object.entries(snapshot.variables));
  const secrets = (snapshot: WorkflowSnapshot) =>
    by(
      snapshot.secretNames,
      (name) => name,
      () => '',
    );
  changes.push(
    ...named('input', inputs(before), inputs(after)),
    ...named('output', outputs(before), outputs(after)),
    ...named('package', packages(before), packages(after)),
    ...named('variable', variables(before), variables(after)),
    ...named('secret', secrets(before), secrets(after)),
  );
  // Versions from before the choice existed ran here, which is null too.
  if ((before.engineSourceId ?? null) !== (after.engineSourceId ?? null)) {
    changes.push({ what: 'engine', change: 'changed' });
  }
  if ((before.storagePlaceId ?? null) !== (after.storagePlaceId ?? null)) {
    changes.push({ what: 'storage', change: 'changed' });
  }
  if (JSON.stringify(before.schedule) !== JSON.stringify(after.schedule)) {
    changes.push({
      what: 'schedule',
      change: !before.schedule
        ? 'added'
        : after.schedule
          ? 'changed'
          : 'removed',
    });
  }
  return changes;
}

/** One line for the activity log: names, never contents. */
export function describeChanges(changes: readonly WorkflowChange[]): string {
  return changes
    .map(({ what, change, name }) =>
      name ? `${what} ${name} ${change}` : `${what} ${change}`,
    )
    .join(', ');
}
