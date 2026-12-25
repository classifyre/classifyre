import { createHash } from 'crypto';
import type { PrismaClient, WorkflowRun } from '@prisma/client';
import { exposureOf, type ColumnMask, type ColumnPolicy } from './column-masks';

/**
 * What the catalog needs to know of workflow results
 * (docs/prd/WF-workflows.md §4): which file readers see, and under which
 * rules its inputs were read, so a stricter rule closes the result.
 */

/** One table a run read, with the rules on it at that moment. */
export interface ReadRules {
  assetId: string;
  /** The columns it had: a rule on a later column says nothing of this result. */
  columns: string[];
  masks: ColumnMask[];
  /** {@link rowRulesHash} of its row filtering. */
  rows: string;
}

/** One read of a run, as stored in `workflow_runs.reads`. */
export interface WorkflowRead {
  queryRunId: string;
  /** The tables read, and the tables those were made from. */
  rules: ReadRules[];
}

/** One staged or published result, as stored in `workflow_runs.outputs`. */
export interface WorkflowOutputFile {
  name: string;
  key: string;
  bytes: number;
  rowCount: number;
  columns: { name: string; type: string }[];
  /** Column → classification when it was published. */
  classes?: Record<string, string>;
}

export interface PublishedRun {
  workflowId: string;
  runId: string;
  outputs: Map<string, WorkflowOutputFile>;
  rules: ReadRules[];
  /** The tables the workflow declares as inputs now: its next run may read them. */
  inputs: string[];
  /** A newer run was scanned since: findings no longer speak of this file only. */
  scannedAgain: boolean;
}

/** source id → the run whose results its readers see. */
export async function publishedRuns(
  db: Pick<PrismaClient, 'workflow' | 'workflowRun'>,
): Promise<Map<string, PublishedRun>> {
  const workflows = await db.workflow.findMany({
    where: { publishedRunId: { not: null } },
    select: { id: true, sourceId: true, publishedRunId: true, inputs: true },
  });
  if (!workflows.length) return new Map();
  const [runs, scanned] = await Promise.all([
    db.workflowRun.findMany({
      where: { id: { in: workflows.map((w) => w.publishedRunId!) } },
      select: { id: true, outputs: true, reads: true, createdAt: true },
    }),
    db.workflowRun.groupBy({
      by: ['workflowId'],
      where: { runnerId: { not: null } },
      _max: { createdAt: true },
    }),
  ]);
  const runById = new Map(runs.map((run) => [run.id, run]));
  const lastScan = new Map(
    scanned.map((row) => [row.workflowId, row._max.createdAt]),
  );
  const out = new Map<string, PublishedRun>();
  for (const workflow of workflows) {
    const run = runById.get(workflow.publishedRunId!);
    if (!run) continue;
    const newest = lastScan.get(workflow.id);
    out.set(workflow.sourceId, {
      workflowId: workflow.id,
      runId: run.id,
      outputs: new Map(outputsOf(run).map((file) => [file.name, file])),
      rules: readsOf(run).flatMap((read) => read.rules),
      inputs: inputIdsOf(workflow.inputs),
      scannedAgain: !!newest && newest > run.createdAt,
    });
  }
  return out;
}

const inputIdsOf = (inputs: unknown): string[] =>
  Array.isArray(inputs)
    ? (inputs as { assetId: string }[]).map((entry) => entry.assetId)
    : [];

/**
 * The tables the workflow results among `assetIds` were made from, or will be
 * by the next run. Who shares a result shares them too, so their owners are
 * asked (docs/prd/WF-workflows.md §5).
 */
export function madeFrom(
  assetIds: readonly string[],
  sourceOf: (assetId: string) => string | undefined,
  published: ReadonlyMap<string, Pick<PublishedRun, 'rules' | 'inputs'>>,
): string[] {
  const given = new Set(assetIds);
  const seen = new Set(assetIds);
  const next = [...assetIds];
  for (let id = next.pop(); id !== undefined; id = next.pop()) {
    const run = published.get(sourceOf(id) ?? '');
    if (!run) continue;
    for (const from of [
      ...run.inputs,
      ...run.rules.map((rule) => rule.assetId),
    ]) {
      if (seen.has(from)) continue;
      seen.add(from);
      next.push(from);
    }
  }
  return [...seen].filter((id) => !given.has(id));
}

export function outputsOf(
  run: Pick<WorkflowRun, 'outputs'>,
): WorkflowOutputFile[] {
  return Array.isArray(run.outputs)
    ? (run.outputs as unknown as WorkflowOutputFile[])
    : [];
}

export function readsOf(run: Pick<WorkflowRun, 'reads'>): WorkflowRead[] {
  return Array.isArray(run.reads)
    ? (run.reads as unknown as WorkflowRead[])
    : [];
}

/** Identifies a table's row filtering; '' when nothing filters it. */
export function rowRulesHash(
  rules: { principalRef: string; conditions: unknown }[] | undefined,
): string {
  if (!rules) return '';
  const lines = rules
    .map((rule) => `${rule.principalRef} ${JSON.stringify(rule.conditions)}`)
    .sort();
  return createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex');
}

const policyOf = (mask: ColumnMask | undefined): ColumnPolicy =>
  mask
    ? { action: mask.action, mask: mask.mask, fromClassification: false }
    : { action: 'clear', fromClassification: true };

/**
 * Whether a table a result was made from has stricter rules now: a column
 * that shows less than it did, or other row filtering. Loosened masks do not
 * close anything. Row rules close on any change, since whether one set of
 * rows lies within another cannot be told from the rules.
 */
export function stricterNow(
  then: readonly ReadRules[],
  now: {
    masks: ReadonlyMap<string, readonly ColumnMask[]>;
    rows: ReadonlyMap<string, string>;
  },
): boolean {
  return then.some((read) => {
    if ((now.rows.get(read.assetId) ?? '') !== read.rows) return true;
    const before = new Map(read.masks.map((mask) => [mask.column, mask]));
    const known = new Set(read.columns);
    return (now.masks.get(read.assetId) ?? []).some(
      (mask) =>
        known.has(mask.column) &&
        // Not `<`: a mask this version does not know closes the result.
        !(
          exposureOf(policyOf(mask)) >=
          exposureOf(policyOf(before.get(mask.column)))
        ),
    );
  });
}

export const STRICTER_REASON =
  'A table this result was made from has stricter rules now. It opens again after the workflow’s next run.';
