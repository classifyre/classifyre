import { randomUUID } from 'node:crypto';
import type { ProductMetricsProposal } from '@workspace/schemas/assistant';
import {
  namedPorts,
  problemsOf,
  readDraftSemantics,
  type ProductSemantics,
  type SemanticMetric,
  type SemanticPort,
  type SemanticProblem,
  type SemanticTable,
} from './product-semantics';

/** A proposal put into a draft, or why it cannot be. */
export interface PlacedProposal {
  semantics: ProductSemantics;
  /** Ids of the metrics and links it adds or changes, and of its tables. */
  touched: { metrics: Set<string>; links: Set<string>; tables: Set<string> };
  /** What does not fit, in words an agent can act on. */
  problems: string[];
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const pair = (a: string, b: string) => [a, b].sort().join();
const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.some((y) => same(x, y)));

const NO_TABLE: SemanticTable = {
  key: [],
  keyChecked: null,
  timeColumn: null,
  columns: {},
  holds: null,
};

/**
 * Puts what an agent proposes into the draft. Tables come by name; metrics
 * the draft has under the same name are changed in place, so a correction is
 * not a second metric. With `keep`, whatever is in there already was approved
 * by a person: it stays as it is, and the agent hears why (R7).
 */
export function withProposal(
  draft: ProductSemantics,
  ports: readonly SemanticPort[],
  proposal: ProductMetricsProposal,
  keep?: ProductSemantics,
): PlacedProposal {
  const problems: string[] = [];
  const touched = {
    metrics: new Set<string>(),
    links: new Set<string>(),
    tables: new Set<string>(),
  };
  const portNamed = (name: string): SemanticPort | undefined => {
    const word = name.trim().split('.').at(-1) ?? '';
    const port =
      ports.find((one) => same(one.portName, word)) ??
      ports.find((one) => same(one.displayName, name.trim()));
    if (!port) {
      problems.push(
        `There is no table ${name} in this Data Product. It has: ${ports.map((one) => one.portName).join(', ')}.`,
      );
    }
    return port;
  };
  /** As the table spells it; an unknown name stays for the check to name. */
  const column = (port: SemanticPort, name: string) =>
    port.columns.find((one) => same(one.name, name))?.name ?? name;

  const tables = { ...draft.tables };
  for (const { table, key, timeColumn } of proposal.tables ?? []) {
    const port = portNamed(table);
    if (!port) continue;
    const now = tables[port.id] ?? NO_TABLE;
    const wanted = (key ?? []).map((name) => column(port, name));
    const approved = keep?.tables[port.id]?.key ?? [];
    if (wanted.length && approved.length && !sameSet(wanted, approved)) {
      problems.push(
        `The key of ${port.portName} is ${approved.join(', ')} and is published. Only a person changes it.`,
      );
      continue;
    }
    tables[port.id] = {
      ...now,
      ...(wanted.length ? { key: wanted } : {}),
      ...(timeColumn && !(keep?.tables[port.id]?.timeColumn && now.timeColumn)
        ? { timeColumn: column(port, timeColumn) }
        : {}),
    };
    touched.tables.add(port.id);
  }

  const links = [...draft.links];
  for (const link of proposal.links ?? []) {
    const [from, to] = [portNamed(link.from), portNamed(link.to)];
    if (!from || !to) continue;
    const fromColumns = link.fromColumns.map((name) => column(from, name));
    const toColumns = link.toColumns.map((name) => column(to, name));
    const at = links.findIndex(
      (one) => pair(one.from, one.to) === pair(from.id, to.id),
    );
    if (at >= 0) {
      const { id, fromColumns: a, toColumns: b } = links[at];
      if (
        links[at].from === from.id &&
        sameSet(a, fromColumns) &&
        sameSet(b, toColumns)
      ) {
        continue;
      }
      if (keep?.links.some((one) => one.id === id)) {
        problems.push(
          `${from.portName} and ${to.portName} are linked already, and the link is published. Only a person changes it.`,
        );
        continue;
      }
    }
    const id = at >= 0 ? links[at].id : randomUUID();
    const next = {
      name: '',
      cardinality: 'many_to_one' as const,
      ...(at >= 0 ? links[at] : {}),
      id,
      from: from.id,
      to: to.id,
      fromColumns,
      toColumns,
      hashSafe: false,
    };
    if (at >= 0) links[at] = next;
    else links.push(next);
    touched.links.add(id);
  }

  const metrics = [...draft.metrics];
  for (const one of proposal.metrics ?? []) {
    const port = one.table ? portNamed(one.table) : null;
    if (port === undefined) continue;
    if (keep?.metrics.some((metric) => same(metric.name, one.name))) {
      problems.push(
        `The metric ${one.name} is published. Only a person changes it: use another name, or tell them what should change.`,
      );
      continue;
    }
    if (Boolean(one.aggregation) === Boolean(one.formula)) {
      problems.push(
        `${one.name} needs either an aggregation or a formula${one.formula ? ', not both' : ''}.`,
      );
      continue;
    }
    const at = metrics.findIndex((metric) => same(metric.name, one.name));
    const now = at >= 0 ? metrics[at] : null;
    const name = (word: string) => (port ? column(port, word) : word);
    const next = {
      id: now?.id ?? randomUUID(),
      name: one.name,
      label: one.label,
      description: one.description,
      table: port?.id ?? null,
      calculation: one.formula
        ? { kind: 'formula' as const, sql: one.formula }
        : {
            kind: 'simple' as const,
            aggregation: one.aggregation!,
            column: one.column ? name(one.column) : null,
            where: (one.where ?? []).map((condition) => ({
              column: name(condition.column),
              op: condition.op,
              values: condition.values ?? [],
            })),
          },
      unit: one.unit ?? now?.unit ?? null,
      format: one.format ?? now?.format ?? 'number',
      decimals:
        one.decimals ?? now?.decimals ?? defaultDecimals(one.aggregation),
      betterWhen: one.betterWhen ?? now?.betterWhen ?? 'neither',
      termId: now?.termId ?? null,
      sql: null,
      uses: [],
      ...(now?.extensions ? { extensions: now.extensions } : {}),
    } satisfies SemanticMetric;
    if (at >= 0) metrics[at] = next;
    else metrics.push(next);
    touched.metrics.add(next.id);
  }

  return {
    // Read like any other draft, so its limits hold.
    semantics: readDraftSemantics({ ...draft, tables, links, metrics }),
    touched,
    problems,
  };
}

const defaultDecimals = (aggregation?: string | null) =>
  aggregation?.startsWith('count') ? 0 : 2;

/** What the proposal breaks: problems the draft did not have before. */
export function newProblems(
  before: ProductSemantics,
  after: ProductSemantics,
  ports: readonly SemanticPort[],
): SemanticProblem[] {
  const known = new Set(problemsOf(before, ports).map((one) => one.message));
  return problemsOf(after, ports).filter((one) => !known.has(one.message));
}

/**
 * The part of a draft it takes to work the proposed metrics out. Whatever is
 * unfinished elsewhere in the draft is not the agent's to fix, and must not
 * keep its metrics from being tried.
 */
export function trialOf(
  { semantics, touched }: PlacedProposal,
  ports: readonly SemanticPort[],
): ProductSemantics {
  const metrics = withNamed(semantics, touched.metrics);
  const links = semantics.links.filter((link) => touched.links.has(link.id));
  const needed = new Set([
    ...touched.tables,
    ...links.flatMap((link) => [link.from, link.to]),
    ...metrics.flatMap((metric) => namedPorts(metric, ports)),
  ]);
  return {
    tables: Object.fromEntries(
      Object.entries(semantics.tables)
        .filter(([id]) => needed.has(id))
        // What a table holds changes no number.
        .map(([id, table]) => [id, { ...table, holds: null }]),
    ),
    links,
    metrics,
  };
}

/** The wanted metrics, and those their formulas name, and so on. */
function withNamed(
  semantics: ProductSemantics,
  wanted: ReadonlySet<string>,
): SemanticMetric[] {
  const ids = new Set(wanted);
  const queue = semantics.metrics.filter((metric) => ids.has(metric.id));
  for (let metric = queue.shift(); metric; metric = queue.shift()) {
    if (metric.calculation.kind !== 'formula') continue;
    const words = new Set(
      metric.calculation.sql.toLowerCase().match(/[a-z][a-z0-9_]*/g) ?? [],
    );
    for (const other of semantics.metrics) {
      if (ids.has(other.id) || !words.has(other.name)) continue;
      ids.add(other.id);
      queue.push(other);
    }
  }
  return semantics.metrics.filter((metric) => ids.has(metric.id));
}

/** Only the rights of whoever asks stand in the way: the proposal may be fine. */
const ABOUT_RIGHTS = new Set(['needs_clear', 'needs_all_rows', 'not_readable']);

export const isAboutRights = (problem: SemanticProblem): boolean =>
  ABOUT_RIGHTS.has(problem.code);
