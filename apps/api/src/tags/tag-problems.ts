/**
 * What went wrong with tags in a scan, and the words for it
 * (docs/prd/tags/01-model-and-guard.md §6). A tag problem never fails a scan.
 * It is counted once per tag and reason, with up to three names.
 *
 * The CLI words the same problems in `tag_problems.py`;
 * `tag_problem_cases.json` keeps both equal.
 */
export const TAG_PROBLEM_REASONS = [
  'unknown',
  'off',
  'value',
  'size',
  'place',
  'column',
  'stewards',
  'several',
  'shape',
  'person_set',
  'person_removed',
  'missing_asset',
  'own_asset',
  'unsaved',
  'more',
] as const;
export type TagProblemReason = (typeof TAG_PROBLEM_REASONS)[number];

export interface TagProblem {
  reason: TagProblemReason;
  tag?: string;
  count: number;
  names?: string[];
  needs?: string;
  got?: string[];
  hint?: string;
}

/** Names and values shown per problem. The count says the rest. */
const SHOWN = 3;
/** Different problems kept per scan: a notebook can invent a key per asset. */
const KEPT = 50;
const TEXT_MAX = 80;
const NEEDS_MAX = 600;

/** Not a problem of the notebook: a person decided, as they should. */
export function isTagNote(problem: Pick<TagProblem, 'reason'>): boolean {
  return problem.reason === 'person_set' || problem.reason === 'person_removed';
}

/** A value in a warning. Lists and objects are named, never printed. */
export function shownValue(value: unknown): string {
  if (value === null || value === undefined) return 'nothing';
  if (typeof value === 'string') return `"${cut(value, 40)}"`;
  if (Array.isArray(value)) return 'a list';
  if (typeof value === 'object') return 'an object';
  // As Python writes them, because that is where they were written.
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  return typeof value === 'number' ? String(value) : 'an unknown value';
}

/** The one key that was probably meant. */
export function suggestedKey(
  key: string,
  keys: Iterable<string>,
): string | undefined {
  const wanted = plain(key);
  let best: { distance: number; key: string } | undefined;
  for (const candidate of [...keys].sort()) {
    const far = distance(wanted, plain(candidate));
    if (
      far <= Math.min(2, Math.floor((candidate.length - 1) / 2)) &&
      (!best || far < best.distance)
    )
      best = { distance: far, key: candidate };
  }
  return best?.key;
}

export function tagProblemText(problem: TagProblem): string {
  const { count } = problem;
  const tag = `Tag "${problem.tag}"`;
  const got = (problem.got ?? []).join(', ');
  const on = `on ${assets(count)}${names(problem)}`;
  switch (problem.reason) {
    case 'unknown': {
      const meant = problem.hint ? ` Did you mean "${problem.hint}"?` : '';
      return `${tag} does not exist, skipped ${on}.${meant}`;
    }
    case 'off':
      return `${tag} is switched off, skipped ${on}.`;
    case 'value':
      return `${tag} needs ${problem.needs}${got ? `, got ${got}` : ''}, skipped ${on}.`;
    case 'size':
      return `${tag}: the value is over 64 KB, skipped ${on}.`;
    case 'place':
      return `${tag} can only be set on ${problem.needs}, skipped ${on}.`;
    case 'column':
      return `${tag} names a column that does not exist (${got}), skipped ${on}.`;
    case 'stewards':
      return `${tag} is set by owners and stewards only, skipped ${on}.`;
    case 'several':
      return `${tag} takes one value and got several ${on}. The first one counts.`;
    case 'shape':
      return `Tags must be a dictionary of key and value, got ${got}, skipped ${on}.`;
    case 'person_set':
      return `${tag}: a person set another value ${on}. Theirs counts.`;
    case 'person_removed':
      return `${tag} was removed by a person ${on}. It stays removed.`;
    case 'missing_asset':
      return `ctx.tag(): ${assets(count)} ${count === 1 ? 'does' : 'do'} not exist in this workspace, skipped.`;
    case 'own_asset':
      return `ctx.tag(): ${assets(count)} ${count === 1 ? 'belongs' : 'belong'} to this source, skipped${names(problem)}. Use Asset(tags=...) for them.`;
    case 'unsaved':
      return `ctx.tag(): ${count} ${count === 1 ? 'tag' : 'tags'} could not be saved. Tags from earlier scans were left as they are.`;
    case 'more':
      return `And ${count} more ${count === 1 ? 'problem' : 'problems'} with tags.`;
  }
}

/** Collects the problems of one request, or reads those of a whole scan. */
export class TagProblems {
  private readonly found = new Map<string, TagProblem>();
  private more = 0;

  add(problem: Omit<TagProblem, 'count'> & { count?: number }): void {
    const { reason, count = 1 } = problem;
    const key = `${reason} ${problem.tag ?? ''}`;
    const known = this.found.get(key);
    if (!known) {
      if (reason === 'more' || this.found.size >= KEPT) this.more += count;
      else this.found.set(key, { ...problem, count });
      return;
    }
    known.count += count;
    for (const field of ['names', 'got'] as const) {
      const all = new Set([...(known[field] ?? []), ...(problem[field] ?? [])]);
      if (all.size) known[field] = [...all].slice(0, SHOWN);
    }
  }

  list(): TagProblem[] {
    const found = [...this.found.values()];
    return this.more ? [...found, { reason: 'more', count: this.more }] : found;
  }
}

/** What a scan sent about itself. Nothing in it is trusted to have its type. */
export function readTagProblems(input: unknown): TagProblem[] {
  const problems = new TagProblems();
  const texts = (value: unknown, max = TEXT_MAX) =>
    (Array.isArray(value) ? value : [])
      .filter((item): item is string => typeof item === 'string')
      .slice(0, SHOWN)
      .map((item) => cut(item, max));
  for (const item of (Array.isArray(input) ? input : []).slice(0, KEPT + 1)) {
    const raw = (item ?? {}) as Record<string, unknown>;
    const reason = TAG_PROBLEM_REASONS.find((known) => known === raw.reason);
    const count = Math.trunc(Number(raw.count));
    if (!reason || !(count > 0)) continue;
    const [names, got] = [texts(raw.names), texts(raw.got)];
    problems.add({
      reason,
      count,
      ...(typeof raw.tag === 'string' ? { tag: cut(raw.tag, TEXT_MAX) } : {}),
      ...(typeof raw.hint === 'string'
        ? { hint: cut(raw.hint, TEXT_MAX) }
        : {}),
      ...(typeof raw.needs === 'string'
        ? { needs: cut(raw.needs, NEEDS_MAX) }
        : {}),
      ...(names.length ? { names } : {}),
      ...(got.length ? { got } : {}),
    });
  }
  return problems.list();
}

const assets = (count: number) =>
  `${count} ${count === 1 ? 'asset' : 'assets'}`;

function names(problem: TagProblem): string {
  if (!problem.names?.length) return '';
  const more = problem.count > problem.names.length ? ' …' : '';
  return ` (${problem.names.join(', ')}${more})`;
}

export function cut(text: string, limit: number): string {
  const line = text.split(/\s+/).filter(Boolean).join(' ');
  return line.length <= limit ? line : `${line.slice(0, limit - 1)}…`;
}

const plain = (key: string) => key.trim().toLowerCase().replace(/[- ]/g, '_');

/** Letters to add, drop or change to get from one to the other. */
function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + Number(a[i - 1] !== b[j - 1]),
      );
      previous = above;
    }
  }
  return row[b.length];
}

/** What a scan keeps: the parts, for the app's own words, and the sentence. */
export type StoredTagProblem = TagProblem & { text: string };

export function storedTagProblems(input: unknown): StoredTagProblem[] {
  return readTagProblems(input).map((problem) => ({
    ...problem,
    text: tagProblemText(problem),
  }));
}
