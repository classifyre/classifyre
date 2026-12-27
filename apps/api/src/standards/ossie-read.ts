import {
  CST,
  isAlias,
  isMap,
  isScalar,
  isSeq,
  Lexer,
  parseDocument,
  type ParsedNode,
} from 'yaml';
import {
  mapNames,
  nameIn,
  OSSIE_OLD_VERSION,
  OSSIE_VENDOR,
  OSSIE_VERSION,
  ossieMappingProblems,
  ossieModelProblems,
  ossieName,
  ossieOldModelProblems,
  ossieOntologyProblems,
  type OssieExtension,
  type OssieKind,
  sqlParts,
} from './ossie';

/**
 * Reading Apache Ossie files somebody uploads (docs/prd/semantic_layer/04 §4).
 * Nothing a file names is ever fetched or opened: an address stays text.
 */
export const OSSIE_MAX_BYTES = 5 * 1024 * 1024;
/** A model of 30,000 metrics has about a million: this one is not written by hand. */
const MAX_TOKENS = 1_500_000;
/** Ossie nests fewer than ten levels; extensions may add some. */
const MAX_DEPTH = 40;
/** More than any list a file may bring; checked before the schema looks. */
export const OSSIE_MAX_ENTRIES = 5_000;
const MAX_PROBLEMS = 8;

export const OSSIE_FILE_PROBLEMS = [
  'too_large',
  'not_yaml',
  'not_ossie',
  'old_version',
  'other_version',
  'invalid',
  'other_kind',
  'twice',
  'no_model',
] as const;
export type OssieFileProblem = (typeof OSSIE_FILE_PROBLEMS)[number];

/** Why a file is not read at all. The message is for people, in English. */
export class OssieFileError extends Error {
  constructor(
    readonly code: OssieFileProblem,
    message: string,
    /** What the parser or the schema said, line by line. */
    readonly details: string[] = [],
  ) {
    super(message);
  }

  /** What a request that sent the file gets back. */
  get body() {
    const { code, message, details } = this;
    return { code, message, details };
  }
}

// What a file may say that we never write ourselves.

export interface ReadExpression {
  sql?: string;
  nonportable_dialects?: { dialect: string; expression: string }[];
}

interface Described {
  name: string;
  description?: string;
  nonportable_extensions?: OssieExtension[];
}

export interface ReadField extends Described {
  expression: ReadExpression;
  dimension?: { is_time?: boolean };
  label?: string;
  display_name?: string;
  extended_metadata?: Record<string, unknown>;
}

export interface ReadMetric extends Described {
  expression: ReadExpression;
  display_name?: string;
  extended_metadata?: { desired_direction?: string };
}

export interface ReadDataset extends Described {
  source: string | { identifier: string[] };
  primary_key?: string[];
  unique_keys?: string[][];
  fields?: ReadField[];
  metrics?: ReadMetric[];
}

export interface ReadRelationship extends Described {
  from: string;
  to: string;
  from_columns: string[];
  to_columns: string[];
  /** Not said in 0.1.1, and not required since. */
  cardinality?: 'ManyToOne' | 'OneToOne' | 'OneToMany';
}

export interface ReadModel extends Described {
  datasets: ReadDataset[];
  relationships?: ReadRelationship[];
  metrics?: ReadMetric[];
}

export interface ReadRelation {
  name: string;
  description?: string;
  roles?: { concept: string; name?: string }[];
  multiplicity?: 'ManyToOne' | 'OneToOne';
  verbalizes: string[];
  derived_by?: string[];
  requires?: string[];
  iri?: string;
  annotations?: Record<string, unknown>;
}

export interface ReadConcept {
  name: string;
  type: 'EntityType' | 'ValueType';
  description?: string;
  extends?: string[];
  identify_by?: string[];
  relationships?: ReadRelation[];
  derived_by?: string[];
  requires?: string[];
  iri?: string;
  annotations?: Record<string, unknown>;
}

export interface ReadOntology {
  requires?: string[];
  name: string;
  description?: string;
  concepts: ReadConcept[];
  prefixes?: Record<string, string>;
}

interface ReadReferent {
  relationship: string;
  expression?: string;
  referent_mappings?: ReadReferent[];
}

export interface ReadObjectMapping {
  concept?: string;
  expression?: string;
  referent_mappings?: ReadReferent[];
}

interface ReadLinkMapping {
  relationship?: string;
  object_mapping: ReadObjectMapping;
  children?: ReadLinkMapping[];
}

export interface ReadMapping {
  name: string;
  concept_mappings: {
    concept: string;
    object_mappings?: ReadObjectMapping[];
    link_mappings?: ReadLinkMapping[];
  }[];
}

export type OssieFile =
  | { kind: 'semantic_model'; document: ReadModel }
  | { kind: 'ontology'; document: ReadOntology }
  | { kind: 'mapping'; document: ReadMapping };

const notYaml = (problem: string) =>
  new OssieFileError('not_yaml', `This file cannot be read: ${problem}`);
const tooLarge = (problem: string) => new OssieFileError('too_large', problem);

/**
 * Looks at the marks of a file before anything is built from it: no names for
 * other parts (a "YAML bomb" is made of them), no tags, no endless nesting.
 */
function assertPlain(text: string): void {
  let tokens = 0;
  let flow = 0;
  let inLine = 0;
  for (const source of new Lexer().lex(text)) {
    tokens += 1;
    if (tokens > MAX_TOKENS) {
      throw tooLarge('This file has too many entries.');
    }
    switch (CST.tokenType(source)) {
      case 'anchor':
      case 'alias':
        throw notYaml(
          'parts that refer to other parts of the file (& and *) are not supported.',
        );
      case 'tag':
        throw notYaml(`tags such as ${source.slice(0, 40)} are not supported.`);
      case 'flow-map-start':
      case 'flow-seq-start':
        flow += 1;
        break;
      case 'flow-map-end':
      case 'flow-seq-end':
        flow = Math.max(0, flow - 1);
        break;
      case 'newline':
        inLine = 0;
        break;
      case 'seq-item-ind':
      case 'explicit-key-ind':
        inLine += 1;
        break;
    }
    if (flow > MAX_DEPTH || inLine > MAX_DEPTH) {
      throw notYaml('it is nested too deeply.');
    }
  }
}

/** Plain values only; a key that is there twice is an error, not a choice. */
function plain(node: ParsedNode | null, depth = 0): unknown {
  if (depth > MAX_DEPTH) throw notYaml('it is nested too deeply.');
  if (node === null) return null;
  if (isScalar(node)) return node.value;
  if (isSeq(node)) {
    return node.items.map((item) => plain(item, depth + 1));
  }
  if (isMap(node)) {
    const out: Record<string, unknown> = {};
    for (const { key, value } of node.items) {
      const name = isScalar(key) ? String(key.value) : null;
      if (name === null) throw notYaml('a name in it is not plain text.');
      if (name === '__proto__' || Object.hasOwn(out, name)) {
        throw notYaml(`"${name.slice(0, 80)}" is there twice.`);
      }
      out[name] = plain(value, depth + 1);
    }
    return out;
  }
  throw notYaml(isAlias(node) ? 'it refers to itself.' : 'it is not plain.');
}

/** YAML or JSON, read without anything that could cost more than its size. */
export function readPlainYaml(text: string): unknown {
  if (Buffer.byteLength(text, 'utf8') > OSSIE_MAX_BYTES) {
    throw tooLarge(
      `This file is larger than ${OSSIE_MAX_BYTES / 1024 / 1024} MB.`,
    );
  }
  assertPlain(text);
  const document = parseDocument(text, {
    // Compares every key with every other one; `plain` looks them up.
    uniqueKeys: false,
    // 'silent' would also hide that there are two documents.
    logLevel: 'error',
    prettyErrors: true,
  });
  const [problem] = document.errors;
  if (problem) throw notYaml(problem.message.split('\n')[0].slice(0, 300));
  return plain(document.contents);
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const size = (value: unknown): number =>
  Array.isArray(value) ? value.length : 0;

/** Counted before the schema looks at every entry. */
export function assertCountable(
  kind: OssieKind,
  document: Record<string, unknown>,
) {
  const datasets = Array.isArray(document.datasets) ? document.datasets : [];
  const concepts = Array.isArray(document.concepts) ? document.concepts : [];
  const most = Math.max(
    size(document.relationships),
    size(document.concept_mappings),
    datasets.length,
    concepts.length,
    size(document.metrics) +
      datasets.reduce<number>(
        (sum, d) => sum + (isObject(d) ? size(d.metrics) : 0),
        0,
      ),
    ...datasets.map((d) => (isObject(d) ? size(d.fields) : 0)),
    ...concepts.map((c) => (isObject(c) ? size(c.relationships) : 0)),
  );
  if (most > OSSIE_MAX_ENTRIES) {
    throw tooLarge(
      `This file has ${most.toLocaleString('en')} entries of one kind; at most ${OSSIE_MAX_ENTRIES.toLocaleString('en')} are read at once.`,
    );
  }
}

function assertValid(problems: string[]): void {
  if (!problems.length) return;
  throw new OssieFileError(
    'invalid',
    `This is not a valid Ossie ${OSSIE_VERSION} file.`,
    problems.slice(0, MAX_PROBLEMS).map((line) => line.slice(0, 300)),
  );
}

export function readOssieFile(text: string): OssieFile {
  const document = readPlainYaml(text.replace(/^\uFEFF/, ''));
  if (!isObject(document)) {
    throw new OssieFileError('not_ossie', 'This is not an Ossie file.');
  }
  // `version: 0.1` without quotes is a number.
  const version =
    typeof document.version === 'string' || typeof document.version === 'number'
      ? String(document.version)
      : null;
  if (Array.isArray(document.semantic_model)) {
    if (version === OSSIE_OLD_VERSION && isOurs(document.semantic_model)) {
      return {
        kind: 'semantic_model',
        document: fromOssie011(document),
      };
    }
    throw oldVersion(version);
  }
  const kind: OssieKind | null =
    'datasets' in document
      ? 'semantic_model'
      : 'concept_mappings' in document
        ? 'mapping'
        : 'concepts' in document
          ? 'ontology'
          : null;
  if (!kind || version === null) {
    throw new OssieFileError(
      'not_ossie',
      'This is not an Ossie file: it needs a version, and datasets, concepts or concept_mappings.',
    );
  }
  if (version !== OSSIE_VERSION) {
    if (/^0\.[12](\.|$)/.test(version)) throw oldVersion(version);
    throw new OssieFileError(
      'other_version',
      `This file is Ossie ${version.slice(0, 20)}. Classifyre reads ${OSSIE_VERSION}.`,
    );
  }
  assertCountable(kind, document);
  switch (kind) {
    case 'semantic_model':
      assertValid(ossieModelProblems(document));
      return { kind, document: document as unknown as ReadModel };
    case 'ontology':
      assertValid(ossieOntologyProblems(document));
      return { kind, document: document as unknown as ReadOntology };
    case 'mapping':
      assertValid(ossieMappingProblems(document));
      return { kind, document: document as unknown as ReadMapping };
  }
}

const oldVersion = (version: string | null) =>
  new OssieFileError(
    'old_version',
    `This file is Ossie ${version?.slice(0, 20) ?? '0.1'}. Classifyre reads ${OSSIE_VERSION}. How to bring it up to date is described under "Migrating earlier document shapes" in core-spec/spec.md of github.com/apache/ossie.`,
  );

// ── our own 0.1.1 files ──────────────────────────────────────────────────

interface OldExtension {
  vendor_name: string;
  data: string;
}

interface OldExpression {
  dialects: { dialect: string; expression: string }[];
}

interface OldModel {
  name: string;
  description?: string;
  datasets: {
    name: string;
    source: string;
    primary_key?: string[];
    description?: string;
    fields?: {
      name: string;
      expression: OldExpression;
      dimension?: { is_time?: boolean };
      label?: string;
      description?: string;
      custom_extensions?: OldExtension[];
    }[];
  }[];
  relationships?: {
    name: string;
    from: string;
    to: string;
    from_columns: string[];
    to_columns: string[];
  }[];
  metrics?: {
    name: string;
    expression: OldExpression;
    description?: string;
    custom_extensions?: OldExtension[];
  }[];
  custom_extensions?: OldExtension[];
}

/** `toOssie011` puts every vendor into one JSON text. */
function extensionsOf(old: unknown): OssieExtension[] {
  if (!Array.isArray(old)) return [];
  return old.flatMap((entry): OssieExtension[] => {
    if (!isObject(entry) || typeof entry.data !== 'string') return [];
    try {
      const data: unknown = JSON.parse(entry.data);
      return isObject(data)
        ? Object.entries(data).flatMap(([vendor, said]) =>
            isObject(said)
              ? [{ vendor_name: vendor.toUpperCase(), data: said }]
              : [],
          )
        : [];
    } catch {
      return [];
    }
  });
}

const isOurs = (models: unknown[]): boolean =>
  models.length === 1 &&
  isObject(models[0]) &&
  extensionsOf(models[0].custom_extensions).some(
    ({ vendor_name }) => vendor_name === OSSIE_VENDOR,
  );

const sqlOf = ({ dialects }: OldExpression): string =>
  (dialects.find(({ dialect }) => dialect === 'ANSI_SQL') ?? dialects[0])
    .expression;

/** What `toOssie011` wrote, as the document it came from. */
function fromOssie011(file: Record<string, unknown>): ReadModel {
  const [raw] = file.semantic_model as Record<string, unknown>[];
  assertCountable('semantic_model', raw);
  assertValid(ossieOldModelProblems(file));
  const old = raw as unknown as OldModel;
  const kept = (extensions?: OldExtension[]) => {
    const all = extensionsOf(extensions);
    return all.length ? { nonportable_extensions: all } : {};
  };
  const homes = new Map<string, ReadDataset>();
  const combined: ReadMetric[] = [];
  const datasets = old.datasets.map((dataset) => {
    const { name, source, primary_key, description, fields = [] } = dataset;
    const home: ReadDataset = {
      name,
      source,
      ...(primary_key ? { primary_key } : {}),
      ...(description ? { description } : {}),
      fields: fields.map((field) => ({
        name: field.name,
        expression: { sql: sqlOf(field.expression) },
        ...(field.dimension?.is_time ? { dimension: { is_time: true } } : {}),
        ...(field.label ? { display_name: field.label } : {}),
        ...(field.description ? { description: field.description } : {}),
        ...kept(field.custom_extensions),
      })),
    };
    homes.set(name, home);
    return home;
  });
  for (const metric of old.metrics ?? []) {
    const extensions = extensionsOf(metric.custom_extensions);
    const own = extensions.find((e) => e.vendor_name === OSSIE_VENDOR);
    const { dataset, ...data } = own?.data ?? {};
    const home = typeof dataset === 'string' ? homes.get(dataset) : undefined;
    const sql = sqlOf(metric.expression);
    const rest = [
      ...(own && Object.keys(data).length ? [{ ...own, data }] : []),
      ...extensions.filter((e) => e !== own),
    ];
    (home ? (home.metrics ??= []) : combined).push({
      name: metric.name,
      expression: {
        // Written out metrics of the same table are in there as well.
        sql: home
          ? mapNames(sql, (name, table) =>
              table?.toLowerCase() === home.name.toLowerCase()
                ? ossieName(name)
                : null,
            )
          : sql,
      },
      ...(metric.description ? { description: metric.description } : {}),
      ...(rest.length ? { nonportable_extensions: rest } : {}),
    });
  }
  return {
    name: old.name,
    ...(old.description ? { description: old.description } : {}),
    datasets,
    ...(old.relationships?.length ? { relationships: old.relationships } : {}),
    ...(combined.length ? { metrics: combined } : {}),
    ...kept(old.custom_extensions),
  };
}

/** One plain column, also as `source.column`; null for anything calculated. */
export function columnIn(sql: string): string | null {
  const parts = sqlParts(sql);
  if (parts.length === 1) return nameIn(parts[0]);
  const [source, dot, column] = parts;
  return parts.length === 3 && dot === '.' && source.toLowerCase() === 'source'
    ? nameIn(column)
    : null;
}
