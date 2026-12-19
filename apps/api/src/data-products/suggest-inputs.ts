import type { CatalogRelation } from '../data-query/query-catalog.service';

/**
 * Which tables a Data Product could be built from: the words of its name and
 * description, what the search finds, and how tables hang together (foreign
 * keys, lineage, key columns). Pure, so the ranking is tested without a
 * database. `candidates` are the tables the person sees, with the columns they
 * see: nothing outside it can be suggested or named in a reason.
 */

export interface SuggestionCandidate {
  assetId: string;
  /** Last part of the SQL name. */
  table: string;
  sqlName: string;
  columns: ReadonlyArray<{ name: string }>;
}

export type SuggestionReasonKind =
  'words' | 'search' | 'foreign_key' | 'lineage' | 'key_column';

export interface SuggestionReason {
  kind: SuggestionReasonKind;
  /** The table it is connected to (SQL name). */
  via?: string;
  /** The words or the column that matched. */
  terms?: string[];
}

export interface InputSuggestion {
  assetId: string;
  score: number;
  reasons: SuggestionReason[];
}

export interface RankInput {
  text: string;
  candidates: readonly SuggestionCandidate[];
  /** Asset ids the search returned, best first. */
  searchHits: readonly string[];
  relations: readonly CatalogRelation[];
  /** Data flows from one asset into the other. */
  lineage: ReadonlyArray<{ fromId: string; toId: string }>;
  /** Tables already chosen: never suggested again, and what others link to. */
  picked: readonly string[];
  limit?: number;
}

const DEFAULT_LIMIT = 12;
/** The search always returns its nearest: only the first ones say something. */
const SEARCH_DEPTH = 12;
/** Without a choice yet, the best matches stand in for it. */
const SEEDS = 3;

const WEIGHT = {
  nameWord: 4,
  columnWord: 1,
  columnWordsMax: 3,
  search: 4,
  foreignKey: 10,
  lineage: 6,
  keyColumn: 5,
} as const;
/** How much a link counts when nobody chose the table it leads to. */
const SEED_SHARE = 0.3;

const STOP_WORDS = new Set(
  (
    'a an and any are as at be by can data dataset for from have in into is it ' +
    'its main new of on or our per product products table tables that the their ' +
    'them this to we what when which who will with you your all each every ' +
    'der die das den dem des ein eine einer eines und oder für von vom zum zur ' +
    'mit im ist sind auf aus bei als nach über alle jede jeder daten tabelle tabellen'
  ).split(' '),
);

function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(ses|xes|ches|shes)$/.test(word)) {
    return word.slice(0, -2);
  }
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) {
    return word.slice(0, -1);
  }
  return word;
}

/** Words of a name or sentence: `orderItems`, `order_items` → order, item. */
export function wordsOf(text: string): string[] {
  const words = text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word))
    .map(singular);
  return [...new Set(words)];
}

/** The key columns a table offers others: `customer_id` for `customers`. */
function keyNames(candidate: SuggestionCandidate): string[] {
  const leaf = candidate.table.toLowerCase();
  const one = singular(leaf);
  return one.length < 2 ? [] : [`${one}_id`, `${leaf}_id`, `${one}id`];
}

/** The column that ties two tables by name, if one does. */
function sharedKey(
  a: SuggestionCandidate,
  b: SuggestionCandidate,
): string | null {
  const columnOf = (table: SuggestionCandidate, names: string[]) =>
    table.columns.find((c) => names.includes(c.name.toLowerCase()))?.name;
  const direct = columnOf(a, keyNames(b)) ?? columnOf(b, keyNames(a));
  if (direct) return direct;
  const theirs = new Set(b.columns.map((c) => c.name.toLowerCase()));
  return (
    a.columns.find(
      (c) => /.+_id$/i.test(c.name) && theirs.has(c.name.toLowerCase()),
    )?.name ?? null
  );
}

export function rankInputSuggestions(input: RankInput): InputSuggestion[] {
  const byId = new Map(input.candidates.map((c) => [c.assetId, c]));
  const picked = new Set(input.picked);
  const scores = new Map<string, InputSuggestion>();
  const add = (assetId: string, score: number, reason: SuggestionReason) => {
    if (!byId.has(assetId) || picked.has(assetId)) return;
    const entry = scores.get(assetId) ?? { assetId, score: 0, reasons: [] };
    entry.score += score;
    entry.reasons.push(reason);
    scores.set(assetId, entry);
  };

  const wanted = new Set(wordsOf(input.text));
  for (const candidate of wanted.size ? input.candidates : []) {
    const inName = wordsOf(candidate.table).filter((w) => wanted.has(w));
    const inColumns = [
      ...new Set(candidate.columns.flatMap((c) => wordsOf(c.name))),
    ].filter((w) => wanted.has(w) && !inName.includes(w));
    const score =
      inName.length * WEIGHT.nameWord +
      Math.min(inColumns.length * WEIGHT.columnWord, WEIGHT.columnWordsMax);
    if (score) {
      add(candidate.assetId, score, {
        kind: 'words',
        terms: [...inName, ...inColumns].slice(0, 4),
      });
    }
  }
  input.searchHits
    .filter((id) => byId.has(id))
    .slice(0, SEARCH_DEPTH)
    .forEach((id, rank) => {
      add(id, WEIGHT.search * (1 - rank / SEARCH_DEPTH), { kind: 'search' });
    });

  const order = (a: InputSuggestion, b: InputSuggestion) =>
    b.score - a.score ||
    byId.get(a.assetId)!.sqlName.localeCompare(byId.get(b.assetId)!.sqlName);

  const chosen = input.picked.filter((id) => byId.has(id));
  const anchors = chosen.length
    ? chosen
    : [...scores.values()]
        .sort(order)
        .slice(0, SEEDS)
        .map((s) => s.assetId);
  const share = chosen.length ? 1 : SEED_SHARE;

  // One reason of a kind per table: the first table it is connected to.
  const told = new Set<string>();
  const link = (
    assetId: string,
    anchorId: string,
    kind: SuggestionReasonKind,
    weight: number,
    terms?: string[],
  ) => {
    const key = `${assetId}:${kind}`;
    if (assetId === anchorId || told.has(key)) return;
    told.add(key);
    add(assetId, weight * share, {
      kind,
      via: byId.get(anchorId)!.sqlName,
      ...(terms ? { terms } : {}),
    });
  };
  for (const anchorId of anchors) {
    const anchor = byId.get(anchorId)!;
    const tied = new Set<string>();
    for (const rel of input.relations) {
      if (rel.fromAssetId !== anchorId && rel.toAssetId !== anchorId) continue;
      const other =
        rel.fromAssetId === anchorId ? rel.toAssetId : rel.fromAssetId;
      tied.add(other);
      link(
        other,
        anchorId,
        'foreign_key',
        WEIGHT.foreignKey,
        rel.fromColumn ? [rel.fromColumn] : undefined,
      );
    }
    for (const flow of input.lineage) {
      if (flow.fromId === anchorId) {
        link(flow.toId, anchorId, 'lineage', WEIGHT.lineage);
      } else if (flow.toId === anchorId) {
        link(flow.fromId, anchorId, 'lineage', WEIGHT.lineage);
      }
    }
    for (const candidate of input.candidates) {
      // A foreign key says it already, and says it better.
      if (candidate.assetId === anchorId || tied.has(candidate.assetId)) {
        continue;
      }
      const column = sharedKey(candidate, anchor);
      if (column) {
        link(candidate.assetId, anchorId, 'key_column', WEIGHT.keyColumn, [
          column,
        ]);
      }
    }
  }

  return [...scores.values()]
    .sort(order)
    .slice(0, input.limit ?? DEFAULT_LIMIT);
}

export interface AiPick {
  assetId: string;
  note: string;
}

/**
 * A model's order over the same suggestions: it may sort and explain them,
 * never bring in a table. What it leaves out follows in the old order.
 */
export function applyAiOrder<T extends { assetId: string }>(
  suggestions: readonly T[],
  picks: readonly AiPick[],
): Array<T & { note: string | null }> {
  const left = new Map(suggestions.map((s) => [s.assetId, s]));
  const out: Array<T & { note: string | null }> = [];
  for (const pick of picks) {
    const found = left.get(pick.assetId);
    if (!found) continue;
    left.delete(pick.assetId);
    out.push({ ...found, note: pick.note.trim().slice(0, 240) || null });
  }
  return [...out, ...[...left.values()].map((s) => ({ ...s, note: null }))];
}
