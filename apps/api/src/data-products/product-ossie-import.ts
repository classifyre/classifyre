import { keyBase } from '../glossary/glossary-norm';
import {
  AGG,
  DUCKDB_DIALECT,
  mapNames,
  nameIn,
  OSSIE_VENDOR,
  ossieName,
  OWN_DIALECT,
  sqlParts,
  type OssieExtension,
} from '../standards/ossie';
import {
  columnIn,
  type ReadDataset,
  type ReadExpression,
  type ReadMapping,
  type ReadModel,
  type ReadObjectMapping,
} from '../standards/ossie-read';
import { glossaryWords, type Objects } from './product-objects';
import {
  columnOf,
  METRIC_NAME,
  same,
  sameSet,
  type Calculation,
  type ConditionOp,
  type ConditionValue,
  type KeptExtension,
  type MetricCondition,
  type ProductSemantics,
  type SemanticLink,
  type SemanticMetric,
  type SemanticPort,
  type SemanticTable,
} from './product-semantics';

/**
 * An Apache Ossie semantic model as a draft of the metrics, keys and links of
 * one Data Product (docs/prd/semantic_layer/04 §4). A dataset is matched to an
 * output port; it never makes one, adds a source or asks anybody (R8). What
 * cannot be taken over is said with its reason. Pure: no database, no person.
 */
export const IMPORT_ACTIONS = [
  'new',
  'changed',
  'equal',
  /** It is there already, and what is there was chosen to stay. */
  'kept',
  /** Taken over without its calculation, which somebody has to write. */
  'rewrite',
  'left_out',
] as const;
export type ImportAction = (typeof IMPORT_ACTIONS)[number];

export const IMPORT_NOTES = [
  'table_left_out',
  'column_missing',
  'other_dialect',
  'metric_missing',
  'renamed',
  'calculated_fields',
  'term_unknown',
  'object_unknown',
  'property_unknown',
  'several_tables',
  'same_table',
  'not_kept',
  'texts_stay',
] as const;
export type ImportNote = (typeof IMPORT_NOTES)[number];

export interface ImportItem {
  what: 'table' | 'link' | 'metric' | 'object';
  /** As people know it. */
  name: string;
  /** The table of a metric or an object. */
  table: string | null;
  action: ImportAction;
  notes: { code: ImportNote; detail: string }[];
}

export interface ImportedTable {
  /** The name of the dataset in the file. */
  name: string;
  /** Where the file says it is. */
  source: string;
  portId: string | null;
  /** How the table was found; null when nobody chose and nothing matches. */
  matchedBy: 'address' | 'name' | 'choice' | null;
}

export interface ImportInput {
  model: ReadModel;
  mapping: ReadMapping | null;
  ports: readonly (SemanticPort & { sqlName: string; description?: string })[];
  /** What is there now. */
  draft: ProductSemantics;
  objects: Objects;
  /** Concept name in a file → key of the term. */
  concepts: ReadonlyMap<string, string>;
  /** Keys of approved terms → id. */
  terms: ReadonlyMap<string, string>;
  /** Dataset name → port, or null to leave it out. */
  choices?: Readonly<Record<string, string | null>>;
  /** What happens to what is there already under the same name. */
  existing: 'keep' | 'replace';
}

export interface ImportPlan {
  semantics: ProductSemantics;
  tables: ImportedTable[];
  items: ImportItem[];
}

const lower = (text: string) => text.toLowerCase();

/** `OrderLines`, `Net revenue` → `order_lines`, `net_revenue`. */
export function metricNameFor(name: string): string {
  if (METRIC_NAME.test(name)) return name;
  const spaced = name.replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2');
  const base = keyBase(spaced).replace(/[-.]+/g, '_');
  return (/^[a-z]/.test(base) ? base : `m_${base}`).slice(0, 60);
}

const spoken = (name: string) => {
  const words = name.replace(/[_-]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : name;
};

/** Ours is read, everybody else's is kept. */
function split(extensions: OssieExtension[] | undefined) {
  const own = extensions?.find(
    ({ vendor_name }) => vendor_name === OSSIE_VENDOR,
  );
  const others = (extensions ?? []).filter((one) => one !== own);
  return {
    own: own?.data ?? {},
    kept: (others.length ? { extensions: others } : {}) as {
      extensions?: KeptExtension[];
    },
  };
}

const UNUSED = [
  'ai_context',
  'unique_keys',
  'hidden',
  'group_labels',
  'default_aggregation',
  'default_time_granularity',
] as const;

/** Things a file says that nothing here has a place for. */
function notKept(...parts: (object | undefined)[]): ImportItem['notes'] {
  const said = UNUSED.filter((key) =>
    parts.some((part) => part && key in part),
  );
  return said.length ? [{ code: 'not_kept', detail: said.join(', ') }] : [];
}

const textOf = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

// ── datasets and ports ───────────────────────────────────────────────────

const addressOf = ({ source }: ReadDataset): string[] =>
  typeof source === 'string'
    ? source.split('.').map((part) => part.replace(/^"|"$/g, ''))
    : source.identifier;

function matchTables(input: ImportInput): ImportedTable[] {
  const { model, ports, choices = {} } = input;
  const out = model.datasets.map((dataset): ImportedTable => {
    const chosen = Object.hasOwn(choices, dataset.name)
      ? choices[dataset.name]
      : undefined;
    return {
      name: dataset.name,
      source: addressOf(dataset).join('.'),
      portId: ports.find(({ id }) => id === chosen)?.id ?? null,
      matchedBy: chosen === undefined ? null : 'choice',
    };
  });
  const free = (id: string) => !out.some(({ portId }) => portId === id);
  const match = (
    by: 'address' | 'name',
    is: (table: ImportedTable, port: ImportInput['ports'][number]) => boolean,
  ) => {
    for (const table of out) {
      if (table.matchedBy) continue;
      const port = ports.find((one) => free(one.id) && is(table, one));
      if (port) Object.assign(table, { portId: port.id, matchedBy: by });
    }
  };
  match('address', ({ source }, port) => lower(source) === lower(port.sqlName));
  match('name', ({ name }, { portName, displayName }) =>
    [portName, displayName].some((one) => lower(one) === lower(name)),
  );
  return out;
}

// ── simple calculations ──────────────────────────────────────────────────

const AGGREGATES: Record<string, 'sum' | 'avg' | 'min' | 'max'> = {
  SUM: 'sum',
  AVG: 'avg',
  MIN: 'min',
  MAX: 'max',
};
const COMPARISONS: Record<string, ConditionOp> = {
  '>': 'gt',
  '>=': 'gte',
  '<': 'lt',
  '<=': 'lte',
};

/**
 * `SUM(net) FILTER(WHERE region = …)` as the choices a person would have made
 * in the editor. Null for anything it does not know word for word: that stays
 * a formula, which means the same.
 */
export function simpleCalculation(
  sql: string,
  port: SemanticPort,
): Calculation | null {
  const parts = sqlParts(sql);
  let at = 0;
  const is = (...words: string[]) => {
    const found = words.every(
      (word, i) => parts[at + i]?.toUpperCase() === word,
    );
    if (found) at += words.length;
    return found;
  };
  const column = (): string | null => {
    const name = nameIn(parts[at] ?? '');
    const found = name === null ? undefined : columnOf(port, name);
    if (!found) return null;
    at += 1;
    return found.name;
  };
  const value = (): ConditionValue | null => {
    if (is('CAST', '(')) {
      const inner = value();
      const typed =
        is('AS', 'DATE', ')') ||
        is('AS', 'TIMESTAMP', ')') ||
        is('AS', 'TIMESTAMPTZ', ')');
      return typed && typeof inner === 'string' ? inner : null;
    }
    if (is('TRUE')) return true;
    if (is('FALSE')) return false;
    const text = parts[at] ?? '';
    if (text.startsWith("'")) {
      at += 1;
      return text.slice(1, -1).replace(/''/g, "'");
    }
    let digits = '';
    while (/^(?:-|\.|\d)$/.test(parts[at] ?? '')) digits += parts[at++];
    // Digits that are too many for a number keep every one of them as text.
    if (!/^-?\d+(\.\d+)?$/.test(digits)) return null;
    return String(Number(digits)) === digits ? Number(digits) : digits;
  };
  const values = (): ConditionValue[] | null => {
    const out: ConditionValue[] = [];
    if (!is('IN', '(')) return null;
    do {
      const one = value();
      if (one === null) return null;
      out.push(one);
    } while (is(','));
    return is(')') ? out : null;
  };
  const condition = (): MetricCondition | null => {
    const not = is('NOT');
    const name = column();
    if (name === null) return null;
    if (is('IS', 'NULL')) {
      if (!not) return { column: name, op: 'is_null', values: [] };
      // "not in" is written with its empty values said first.
      const before = at;
      if (is('AND', 'NOT') && column() === name) {
        const listed = values();
        if (listed) return { column: name, op: 'not_in', values: listed };
      }
      at = before;
      return { column: name, op: 'is_not_null', values: [] };
    }
    if (not) return null;
    const sign = `${parts[at] ?? ''}${parts[at + 1] === '=' ? '=' : ''}`;
    if (Object.hasOwn(COMPARISONS, sign)) {
      at += sign.length;
      const one = value();
      return one === null
        ? null
        : { column: name, op: COMPARISONS[sign], values: [one] };
    }
    const listed = values();
    return listed && { column: name, op: 'in', values: listed };
  };

  const word = (parts[0] ?? '').toUpperCase();
  let calculation: Extract<Calculation, { kind: 'simple' }>;
  if (is('COUNT', '(', '*', ')')) {
    calculation = {
      kind: 'simple',
      aggregation: 'count_rows',
      column: null,
      where: [],
    };
  } else {
    const distinct = is('COUNT', '(', 'DISTINCT');
    const aggregation = distinct
      ? 'count_distinct'
      : Object.hasOwn(AGGREGATES, word)
        ? AGGREGATES[word]
        : null;
    if (!aggregation || (!distinct && !is(word, '('))) return null;
    const name = column();
    if (name === null || !is(')')) return null;
    calculation = { kind: 'simple', aggregation, column: name, where: [] };
  }
  if (is('FILTER', '(', 'WHERE')) {
    do {
      const one = condition();
      if (!one) return null;
      calculation.where.push(one);
    } while (is('AND'));
    if (!is(')')) return null;
  }
  return at === parts.length ? calculation : null;
}

// ── the plan ─────────────────────────────────────────────────────────────

interface Home {
  dataset: ReadDataset;
  port: SemanticPort;
  /** Field name → how a calculation writes it here. */
  fields: Map<string, { column: string | null; sql: string }>;
}

function homeOf(dataset: ReadDataset, port: SemanticPort): Home {
  const fields: Home['fields'] = new Map();
  for (const { name, expression } of dataset.fields ?? []) {
    if (!expression.sql) continue;
    const named = columnIn(expression.sql);
    const column = named && (columnOf(port, named)?.name ?? named);
    fields.set(lower(name), {
      column,
      sql: column
        ? ossieName(column)
        : `(${mapNames(expression.sql, (one, table) =>
            table === null || lower(table) === 'source'
              ? ossieName(columnOf(port, one)?.name ?? one)
              : null,
          )})`,
    });
  }
  return { dataset, port, fields };
}

/** A name of the file as a column of the port; null when it is none. */
const columnHere = (home: Home, name: string): string | null => {
  const field = home.fields.get(lower(name));
  const wanted = field ? field.column : name;
  return (wanted && columnOf(home.port, wanted)?.name) || null;
};

export function planImport(input: ImportInput): ImportPlan {
  const { model, draft, ports, objects, existing } = input;
  const replace = existing === 'replace';
  const tables = matchTables(input);
  const items: ImportItem[] = [];
  const homes = new Map<string, Home>();
  for (const dataset of model.datasets) {
    const { portId } = tables.find(({ name }) => name === dataset.name)!;
    const port = ports.find(({ id }) => id === portId);
    if (port) homes.set(lower(dataset.name), homeOf(dataset, port));
  }
  const semantics: ProductSemantics = {
    ...structuredClone(draft),
    ...split(model.nonportable_extensions).kept,
  };

  // ── What the tables hold, before their words: a glossary says some of them.
  const holdsOf = new Map<string, NonNullable<SemanticTable['holds']>>();
  for (const entry of input.mapping?.concept_mappings ?? []) {
    const key = input.concepts.get(entry.concept);
    const object = key ? objects.get(key) : undefined;
    const say = (
      table: string | null,
      action: ImportAction,
      notes: ImportItem['notes'] = [],
    ) =>
      items.push({
        what: 'object',
        name: object?.term.term ?? entry.concept,
        table,
        action,
        notes,
      });
    if (!object) {
      say(null, 'left_out', [
        { code: 'object_unknown', detail: entry.concept },
      ]);
      continue;
    }
    const notes = new Map<string, ImportItem['notes']>();
    const found = new Map<string, Record<string, string>>();
    const put = (relationship: string, sql: string | undefined) => {
      const place = sql ? placeIn(sql, homes) : null;
      if (!place) return null;
      const property = object.properties.find(
        ({ name }) => name === relationship,
      );
      const { id } = place.home.port;
      if (property) {
        const own = found.get(id) ?? {};
        own[property.id] ??= place.column;
        found.set(id, own);
      } else {
        notes.set(id, [
          ...(notes.get(id) ?? []),
          { code: 'property_unknown', detail: relationship },
        ]);
      }
      return id;
    };
    const putObject = (mapping: ReadObjectMapping) =>
      new Set(
        (mapping.referent_mappings ?? []).map(({ relationship, expression }) =>
          put(relationship, expression),
        ),
      );
    let several = false;
    for (const mapping of entry.object_mappings ?? []) {
      several ||= putObject(mapping).size > 1;
    }
    for (const { object_mapping, children = [] } of entry.link_mappings ?? []) {
      const at = putObject(object_mapping);
      several ||= at.size > 1;
      for (const child of children) {
        const { expression, referent_mappings = [] } = child.object_mapping;
        if (child.relationship) {
          put(
            child.relationship,
            expression ?? referent_mappings[0]?.expression,
          );
        }
      }
    }
    if (!found.size) {
      say(null, 'left_out', [
        several
          ? { code: 'several_tables', detail: '' }
          : { code: 'column_missing', detail: '' },
      ]);
    }
    for (const [portId, properties] of found) {
      const port = ports.find(({ id }) => id === portId)!;
      const missing = object.properties.filter(
        ({ id, identifies }) => identifies && !properties[id],
      );
      if (missing.length) {
        say(port.displayName, 'left_out', [
          {
            code: 'column_missing',
            detail: missing.map(({ label }) => label).join(', '),
          },
        ]);
        continue;
      }
      const wanted = { termKey: object.term.key, properties };
      const now = semantics.tables[portId]?.holds ?? null;
      const action: ImportAction = same(now, wanted)
        ? 'equal'
        : now === null
          ? 'new'
          : replace
            ? 'changed'
            : 'kept';
      if (action === 'new' || action === 'changed') holdsOf.set(portId, wanted);
      say(port.displayName, action, notes.get(portId));
    }
  }

  // ── Keys and words of the tables
  for (const table of tables) {
    const home = homes.get(lower(table.name));
    if (!home) {
      items.push({
        what: 'table',
        name: table.name,
        table: null,
        action: 'left_out',
        notes: [{ code: 'table_left_out', detail: table.source }],
      });
      continue;
    }
    const { dataset, port } = home;
    const now: SemanticTable = semantics.tables[port.id] ?? {
      key: [],
      keyChecked: null,
      timeColumn: null,
      columns: {},
      holds: null,
    };
    const notes: ImportItem['notes'] = [];
    const missing = new Set<string>();
    const keyNames = dataset.primary_key ?? [];
    const key = keyNames.flatMap((name) => columnHere(home, name) ?? []);
    keyNames
      .filter((name) => !columnHere(home, name))
      .forEach((name) => missing.add(name));
    const holds = holdsOf.get(port.id) ?? now.holds;
    const words = glossaryWords(holds, objects);
    const columns: SemanticTable['columns'] = {};
    const times: string[] = [];
    const calculated: string[] = [];
    for (const field of dataset.fields ?? []) {
      const plain = home.fields.get(lower(field.name));
      if (plain && !plain.column) {
        calculated.push(field.name);
        continue;
      }
      const column = columnHere(home, field.name);
      if (!column) {
        missing.add(field.name);
        continue;
      }
      if (field.dimension?.is_time) times.push(column);
      const { own, kept } = split(field.nonportable_extensions);
      const said = words.get(lower(column));
      const label = textOf(field.display_name ?? field.label);
      const description = textOf(field.description);
      const entry = {
        // What the glossary says already is not said again.
        ...(label && label !== said?.label ? { label } : {}),
        ...(description && description !== said?.description
          ? { description }
          : {}),
        ...(own.group_by === false ? { groupBy: false } : {}),
        ...kept,
      };
      if (Object.keys(entry).length) columns[column] = entry;
    }
    const wanted: SemanticTable = {
      ...now,
      key: key.length === keyNames.length && key.length ? key : now.key,
      timeColumn:
        now.timeColumn && times.some((t) => lower(t) === lower(now.timeColumn!))
          ? now.timeColumn
          : (times[0] ?? now.timeColumn),
      columns: mergedColumns(now.columns, columns),
      holds,
      ...split(dataset.nonportable_extensions).kept,
    };
    if (sameSet(wanted.key, now.key)) wanted.key = now.key;
    else wanted.keyChecked = null;
    const added: SemanticTable = {
      ...wanted,
      key: now.key.length ? now.key : wanted.key,
      keyChecked: now.key.length ? now.keyChecked : null,
      timeColumn: now.timeColumn ?? wanted.timeColumn,
      columns: mergedColumns(columns, now.columns),
      ...(now.extensions ? { extensions: now.extensions } : {}),
    };
    const next = replace ? wanted : added;
    const isEmpty =
      !now.key.length && !now.timeColumn && !Object.keys(now.columns).length;
    if (missing.size) {
      notes.push({ code: 'column_missing', detail: [...missing].join(', ') });
    }
    if (calculated.length) {
      notes.push({ code: 'calculated_fields', detail: calculated.join(', ') });
    }
    // The text and guidance of a table are edited on its output port.
    notes.push(
      ...notKept(
        dataset.unique_keys && { unique_keys: dataset.unique_keys },
        ...(dataset.fields ?? []).map((field) => field.extended_metadata),
      ),
    );
    const about = input.ports.find(({ id }) => id === port.id)?.description;
    const says = textOf(dataset.description);
    if (says && says !== about?.trim()) {
      notes.push({ code: 'texts_stay', detail: '' });
    }
    semantics.tables[port.id] = next;
    // What it holds has its own line in the report.
    const plain = (one: SemanticTable) => ({ ...one, holds: null });
    items.push({
      what: 'table',
      name: port.displayName,
      table: null,
      action: same(plain(now), plain(wanted))
        ? 'equal'
        : isEmpty
          ? 'new'
          : same(plain(now), plain(next))
            ? 'kept'
            : 'changed',
      notes,
    });
  }

  // ── Links
  for (const link of model.relationships ?? []) {
    const flipped = link.cardinality === 'OneToMany';
    const ends = [
      { name: link.from, columns: link.from_columns },
      { name: link.to, columns: link.to_columns },
    ];
    const [a, b] = flipped ? ends.reverse() : ends;
    const [from, to] = [a, b].map(({ name }) => homes.get(lower(name)));
    const say = (
      name: string,
      action: ImportAction,
      notes: ImportItem['notes'] = [],
    ) => items.push({ what: 'link', name, table: null, action, notes });
    if (!from || !to) {
      say(link.name, 'left_out', [
        { code: 'table_left_out', detail: from ? b.name : a.name },
      ]);
      continue;
    }
    const shown = `${from.port.displayName} → ${to.port.displayName}`;
    if (from === to) {
      say(link.name, 'left_out', [{ code: 'same_table', detail: '' }]);
      continue;
    }
    const gone = [
      ...a.columns.filter((name) => !columnHere(from, name)),
      ...b.columns.filter((name) => !columnHere(to, name)),
    ];
    if (gone.length || a.columns.length !== b.columns.length) {
      say(shown, 'left_out', [
        { code: 'column_missing', detail: gone.join(', ') },
      ]);
      continue;
    }
    const fromColumns = a.columns.map((name) => columnHere(from, name)!);
    const toColumns = b.columns.map((name) => columnHere(to, name)!);
    const pairs = (one: Pick<SemanticLink, 'fromColumns' | 'toColumns'>) =>
      one.fromColumns
        .map((name, i) => lower(`${name}\u0000${one.toColumns[i]}`))
        .sort();
    const now = semantics.links.find(
      (one) =>
        one.from === from.port.id &&
        one.to === to.port.id &&
        same(pairs(one), pairs({ fromColumns, toColumns })),
    );
    // The name an export makes up for a link without one.
    const isAutomatic = new RegExp(
      `^${escaped(`${from.port.portName}_to_${to.port.portName}`)}(_\\d+)?$`,
    ).test(link.name);
    const { kept } = split(link.nonportable_extensions);
    const wanted: SemanticLink = {
      id: now?.id ?? '',
      from: from.port.id,
      to: to.port.id,
      fromColumns: now?.fromColumns ?? fromColumns,
      toColumns: now?.toColumns ?? toColumns,
      name: isAutomatic ? (now?.name ?? '') : link.name.slice(0, 120),
      cardinality: link.cardinality
        ? link.cardinality === 'OneToOne'
          ? 'one_to_one'
          : 'many_to_one'
        : (now?.cardinality ?? 'many_to_one'),
      hashSafe: false,
      ...(now?.extensions ? { extensions: now.extensions } : {}),
      ...kept,
    };
    const action: ImportAction = !now
      ? 'new'
      : same({ ...now, hashSafe: false }, wanted)
        ? 'equal'
        : replace
          ? 'changed'
          : 'kept';
    if (action === 'new') semantics.links.push(wanted);
    if (action === 'changed') {
      semantics.links[semantics.links.indexOf(now!)] = wanted;
    }
    say(wanted.name || shown, action, notKept(link));
  }

  planMetrics(input, homes, semantics, items);
  return { semantics, tables, items };
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every column of both; what `wins` says about one counts. */
function mergedColumns(
  base: SemanticTable['columns'],
  wins: SemanticTable['columns'],
): SemanticTable['columns'] {
  const out = { ...base };
  for (const [name, said] of Object.entries(wins)) {
    out[name] = { ...out[name], ...said };
  }
  return out;
}

/** `order_lines.net_amount`, of a dataset that was taken over. */
function placeIn(
  sql: string,
  homes: ReadonlyMap<string, Home>,
): { home: Home; column: string } | null {
  const [table, dot, name, ...more] = sqlParts(sql);
  if (dot !== '.' || more.length || name === undefined) return null;
  const home = homes.get(lower(nameIn(table) ?? table));
  const column = home && columnHere(home, nameIn(name) ?? name);
  return home && column ? { home, column } : null;
}

function planMetrics(
  input: ImportInput,
  homes: ReadonlyMap<string, Home>,
  semantics: ProductSemantics,
  items: ImportItem[],
): void {
  const { model, existing } = input;
  const all = [
    ...model.datasets.flatMap((dataset) =>
      (dataset.metrics ?? []).map((metric) => ({ dataset, metric })),
    ),
    ...(model.metrics ?? []).map((metric) => ({ dataset: null, metric })),
  ].map((entry) => ({
    ...entry,
    home: entry.dataset && homes.get(lower(entry.dataset.name)),
  }));
  type Entry = (typeof all)[number];

  // One name in the whole product: two tables may both have a "total" there.
  const wantedNames = new Map<string, number>();
  for (const { metric, home } of all) {
    if (home === undefined) continue;
    const name = metricNameFor(metric.name);
    wantedNames.set(name, (wantedNames.get(name) ?? 0) + 1);
  }
  const names = new Map<Entry, string>();
  const taken = new Set<string>();
  for (const entry of all) {
    if (entry.home === undefined) continue;
    const plain = metricNameFor(entry.metric.name);
    const base =
      entry.home && wantedNames.get(plain)! > 1
        ? metricNameFor(`${entry.home.port.portName}_${plain}`)
        : plain;
    let name = base;
    for (let n = 2; taken.has(name); n += 1) name = `${base}_${n}`;
    taken.add(name);
    names.set(entry, name);
  }
  const reference = (table: string | null, name: string) =>
    lower(table === null ? name : `${table}.${name}`);
  const byReference = new Map(
    all.map((entry) => [
      reference(entry.dataset?.name ?? null, entry.metric.name),
      entry,
    ]),
  );
  const currentByName = new Map(
    semantics.metrics.map((metric) => [metric.name, metric]),
  );

  for (const entry of all) {
    const { metric, dataset } = entry;
    const name = names.get(entry)!;
    const now = currentByName.get(name);
    // Other tools write every metric next to the tables, also one of one table.
    const home =
      entry.home === null && now?.table !== null
        ? onlyTableOf(metric.expression.sql, homes)
        : entry.home;
    const label = textOf(metric.display_name);
    const report = (
      action: ImportAction,
      notes: ImportItem['notes'] = [],
      name = label ?? spoken(metric.name),
    ) =>
      items.push({
        what: 'metric',
        name,
        table: home?.port.displayName ?? null,
        action,
        notes,
      });
    if (home === undefined) {
      report('left_out', [{ code: 'table_left_out', detail: dataset!.name }]);
      continue;
    }
    const written = writtenHere(metric.expression, home, homes, (at, name) => {
      const found = byReference.get(reference(at, name));
      return found?.home && names.has(found)
        ? `AGG(${ossieName(found.home.port.portName)}.${ossieName(names.get(found)!)})`
        : null;
    });
    if (written.problem?.code === 'table_left_out') {
      report('left_out', [written.problem]);
      continue;
    }
    if (written.problem?.code === 'metric_missing') {
      report('left_out', [written.problem]);
      continue;
    }
    const { own, kept } = split(metric.nonportable_extensions);
    const notes: ImportItem['notes'] = [
      ...(written.problem ? [written.problem] : []),
      ...(name === metric.name
        ? []
        : [{ code: 'renamed' as const, detail: name }]),
      ...notKept(metric, metric.extended_metadata),
    ];
    const termKey = textOf(own.term);
    const termId = termKey ? (input.terms.get(termKey) ?? null) : null;
    if (termKey && !termId) {
      notes.push({ code: 'term_unknown', detail: termKey });
    }
    const direction = metric.extended_metadata?.desired_direction;
    // An old file repeats the name where there is nothing to say.
    const spoke = textOf(metric.description);
    const said =
      spoke === (label ?? now?.label ?? spoken(metric.name)) ? null : spoke;
    const wanted: SemanticMetric = {
      // What a file does not say stays as it is.
      ...(now ?? {
        id: '',
        unit: null,
        format: 'number',
        decimals: 0,
        betterWhen: 'neither',
        termId: null,
      }),
      name,
      label: label ?? now?.label ?? spoken(metric.name),
      description: said ?? now?.description ?? '',
      table: home?.port.id ?? null,
      calculation: calculationFor(written.sql, home?.port ?? null, now),
      ...(written.foreign ? { foreignFormula: written.foreign } : {}),
      ...(textOf(own.unit) ? { unit: textOf(own.unit) } : {}),
      ...(own.format ? { format: own.format as SemanticMetric['format'] } : {}),
      ...(typeof own.decimals === 'number' ? { decimals: own.decimals } : {}),
      ...(direction
        ? {
            betterWhen:
              direction === 'higher_is_better'
                ? ('higher' as const)
                : direction === 'lower_is_better'
                  ? ('lower' as const)
                  : ('neither' as const),
          }
        : {}),
      ...(termId ? { termId } : {}),
      sql: null,
      uses: [],
      ...kept,
    };
    const plain = (one: SemanticMetric) => ({ ...one, sql: null, uses: [] });
    const action: ImportAction =
      now && same(plain(now), plain(wanted))
        ? 'equal'
        : now && existing === 'keep'
          ? 'kept'
          : written.sql === null
            ? 'rewrite'
            : now
              ? 'changed'
              : 'new';
    if (action !== 'equal' && action !== 'kept') {
      if (now) semantics.metrics[semantics.metrics.indexOf(now)] = wanted;
      else semantics.metrics.push(wanted);
    }
    report(action, notes, wanted.label);
  }
}

/** The one table a calculation names, if it names no other and no metric. */
function onlyTableOf(
  sql: string | undefined,
  homes: ReadonlyMap<string, Home>,
): Home | null {
  if (!sql || sql.search(AGG) >= 0) return null;
  const named = new Set<string | null>();
  mapNames(sql, (_, table) => {
    named.add(table === null ? null : lower(table));
    return null;
  });
  const [table] = named;
  return named.size === 1 && table ? (homes.get(table) ?? null) : null;
}

const READ_DIALECTS = new Set<string>([DUCKDB_DIALECT, OWN_DIALECT]);

interface Written {
  /** Null: nothing here can be calculated as it stands. */
  sql: string | null;
  /** What stands there instead, in the language of another tool. */
  foreign?: SemanticMetric['foreignFormula'];
  problem?: { code: ImportNote; detail: string };
}

/** The calculation with the names of this product. */
function writtenHere(
  expression: ReadExpression,
  home: Home | null | undefined,
  homes: ReadonlyMap<string, Home>,
  metricFor: (table: string | null, name: string) => string | null,
): Written {
  const dialects = expression.nonportable_dialects ?? [];
  // DuckDB's SQL is what calculates here: it is read whoever wrote it.
  const written =
    expression.sql ??
    dialects.find(({ dialect }) => READ_DIALECTS.has(dialect.toUpperCase()))
      ?.expression;
  if (!written) {
    // As it is, for somebody who can say it in our words.
    const [other] = dialects;
    return {
      sql: null,
      foreign: {
        dialect: other.dialect.slice(0, 60),
        expression: other.expression.slice(0, 4_000),
      },
      problem: {
        code: 'other_dialect',
        detail: `${other.dialect}: ${other.expression}`.slice(0, 2_000),
      },
    };
  }
  let problem: Written['problem'];
  const inner: string[] = [];
  const withoutMetrics = written
    .replaceAll('\u0001', '')
    .replace(AGG, (whole, table: string | undefined, name: string) => {
      const at = table ? (nameIn(table) ?? table) : null;
      const metric = nameIn(name) ?? name;
      const found =
        (at === null && home ? metricFor(home.dataset.name, metric) : null) ??
        metricFor(at, metric);
      if (!found) problem ??= { code: 'metric_missing', detail: whole };
      inner.push(found ?? whole);
      return `\u0001${inner.length - 1}\u0001`;
    });
  const sql = mapNames(withoutMetrics, (name, table) => {
    if (home) {
      if (table !== null && lower(table) === 'source') {
        return ossieName(columnOf(home.port, name)?.name ?? name);
      }
      if (table !== null && lower(table) !== lower(home.dataset.name)) {
        return null;
      }
      return (
        home.fields.get(lower(name))?.sql ??
        ossieName(columnOf(home.port, name)?.name ?? name)
      );
    }
    if (table === null) return null;
    const other = homes.get(lower(table));
    if (!other) {
      problem ??= { code: 'table_left_out', detail: table };
      return null;
    }
    const field = other.fields.get(lower(name));
    const at = ossieName(other.port.portName);
    return field && !field.column
      ? mapNames(field.sql, (one, of) =>
          of === null ? `${at}.${ossieName(one)}` : null,
        )
      : `${at}.${ossieName(columnHere(other, name) ?? name)}`;
  });
  return {
    // eslint-disable-next-line no-control-regex
    sql: sql.replace(/\u0001(\d+)\u0001/g, (_, i: string) => inner[Number(i)]),
    ...(problem ? { problem } : {}),
  };
}

/** Names and words in any case; a text in quotes as it is. */
const compact = (sql: string) =>
  sqlParts(sql)
    .map((part) => (part.startsWith("'") ? part : lower(part)))
    .join(' ');

function calculationFor(
  sql: string | null,
  port: SemanticPort | null,
  now: SemanticMetric | undefined,
): Calculation {
  if (sql === null) return { kind: 'formula', sql: '' };
  // The check writes a formula in its own way: still the same formula.
  const known = [
    now?.sql,
    now?.calculation.kind === 'formula' ? now.calculation.sql : null,
  ];
  if (now && known.some((one) => one && compact(one) === compact(sql))) {
    return now.calculation;
  }
  return (port && simpleCalculation(sql, port)) ?? { kind: 'formula', sql };
}
