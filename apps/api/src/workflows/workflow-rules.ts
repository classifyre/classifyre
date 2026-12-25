import { BadRequestException } from '@nestjs/common';
import {
  CELL_ID_PATTERN,
  CONFIG_KEY_PATTERN,
} from '../notebook/dto/notebook.dto';

/**
 * What a workflow may look like (docs/prd/WF-workflows.md §3). Pure
 * functions, shared by saving, running and the chat's check of its own code.
 */

export interface WorkflowCell {
  id: string;
  type: 'code' | 'markdown';
  source: string;
}
export interface WorkflowInput {
  /** What the code calls it: `ctx.read("orders")`. */
  name: string;
  assetId: string;
}
export interface WorkflowOutput {
  name: string;
  description?: string;
}
/** Everything that decides what a run does, except its secrets. */
export interface WorkflowDefinition {
  cells: WorkflowCell[];
  inputs: WorkflowInput[];
  outputs: WorkflowOutput[];
  packages: string[];
  variables: Record<string, string>;
  /** The source whose Spark runs the code; null runs it here (§5b). */
  engineSourceId: string | null;
  /** Where its results are kept; null: on this server (§5a). */
  storagePlaceId: string | null;
}

export const MAX_CELLS = 200;
export const MAX_CODE_BYTES = 400 * 1024;
export const MAX_INPUTS = 20;
export const MAX_OUTPUTS = 10;
export const MAX_PACKAGES = 50;
export const MAX_SETTINGS = 50;
export const TEST_ROWS = 1000;

/** A name code and SQL can both use without quoting. */
export const TABLE_NAME = /^[a-z][a-z0-9_]{0,62}$/;
/** As apps/cli/src/notebook/packages.py takes it: a name, then a version. */
const PACKAGE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\s*((==|>=|<=|~=|!=|>|<).+)?$/;

const fail = (message: string): never => {
  throw new BadRequestException(message);
};
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
function list(value: unknown, what: string, max: number): unknown[] {
  if (!Array.isArray(value)) return fail(`${what} must be a list.`);
  if (value.length > max) return fail(`At most ${max} ${what}.`);
  return value;
}

export function workflowName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) fail('Give the workflow a name.');
  if (name.length > 100) fail('The name is longer than 100 characters.');
  return name;
}

export function workflowCells(value: unknown): WorkflowCell[] {
  const seen = new Set<string>();
  let bytes = 0;
  return list(value, 'cells', MAX_CELLS).map((entry) => {
    const { id, type, source } = record(entry);
    if (typeof id !== 'string' || !CELL_ID_PATTERN.test(id) || seen.has(id)) {
      return fail('Every cell needs an id of its own.');
    }
    seen.add(id);
    if (typeof source !== 'string') return fail('A cell has no source.');
    bytes += Buffer.byteLength(source, 'utf8');
    if (bytes > MAX_CODE_BYTES) return fail('The code is over 400 KB.');
    return { id, type: type === 'markdown' ? 'markdown' : 'code', source };
  });
}

function tableNames(entries: { name: string }[], what: string): void {
  const seen = new Set<string>();
  for (const { name } of entries) {
    if (!TABLE_NAME.test(name)) {
      fail(
        `${what} names start with a letter and use lower-case letters, digits and _, not "${name}".`,
      );
    }
    if (seen.has(name)) fail(`Two ${what.toLowerCase()}s are named "${name}".`);
    seen.add(name);
  }
}

export function workflowInputs(value: unknown): WorkflowInput[] {
  const inputs = list(value, 'inputs', MAX_INPUTS).map((entry) => {
    const { name, assetId } = record(entry);
    if (typeof assetId !== 'string' || !assetId) {
      return fail('Every input names a table.');
    }
    return { name: typeof name === 'string' ? name.trim() : '', assetId };
  });
  tableNames(inputs, 'Input');
  return inputs;
}

export function workflowOutputs(value: unknown): WorkflowOutput[] {
  const outputs = list(value, 'outputs', MAX_OUTPUTS).map((entry) => {
    const { name, description } = record(entry);
    const text = typeof description === 'string' ? description.trim() : '';
    return {
      name: typeof name === 'string' ? name.trim() : '',
      ...(text ? { description: text.slice(0, 1000) } : {}),
    };
  });
  tableNames(outputs, 'Output');
  return outputs;
}

export function workflowPackages(value: unknown): string[] {
  const packages = list(value, 'packages', MAX_PACKAGES).map((entry) =>
    typeof entry === 'string' ? entry.trim() : '',
  );
  for (const name of packages) {
    if (name && (name.length > 200 || !PACKAGE.test(name))) {
      fail(
        `"${name.slice(0, 80)}" is not a package: write its name, or its name and version as in humanize==4.9.`,
      );
    }
  }
  return [...new Set(packages.filter(Boolean))];
}

export function workflowSettings(
  value: unknown,
  what: 'variables' | 'secrets',
): Record<string, string> {
  const entries = Object.entries(record(value));
  if (entries.length > MAX_SETTINGS) fail(`At most ${MAX_SETTINGS} ${what}.`);
  return Object.fromEntries(
    entries.map(([name, text]) => {
      if (!CONFIG_KEY_PATTERN.test(name)) {
        fail(`"${name}" cannot be the name of one of the ${what}.`);
      }
      if (typeof text !== 'string' || text.length > 32_000) {
        fail(`${name} must be text of at most 32,000 characters.`);
      }
      return [name, text as string];
    }),
  );
}

/** A stored or posted definition with every part checked. */
export function workflowDefinition(value: {
  cells: unknown;
  inputs: unknown;
  outputs: unknown;
  packages: unknown;
  variables: unknown;
  /** Missing in what was kept before a workflow could run elsewhere. */
  engineSourceId?: unknown;
  storagePlaceId?: unknown;
}): WorkflowDefinition {
  const { engineSourceId = null, storagePlaceId = null } = value;
  if (engineSourceId !== null && typeof engineSourceId !== 'string') {
    return fail('engineSourceId must name a source, or be null.');
  }
  if (storagePlaceId !== null && typeof storagePlaceId !== 'string') {
    return fail('storagePlaceId must name a storage place, or be null.');
  }
  return {
    cells: workflowCells(value.cells),
    inputs: workflowInputs(value.inputs),
    outputs: workflowOutputs(value.outputs),
    packages: workflowPackages(value.packages),
    variables: workflowSettings(value.variables, 'variables'),
    engineSourceId: engineSourceId || null,
    storagePlaceId: storagePlaceId || null,
  };
}
