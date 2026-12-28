import Ajv2020, {
  type ErrorObject,
  type ValidateFunction,
} from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { explainSchemaError, portableYaml } from './bitol';
import keywords from './ossie-keywords.json';
import { isPortableSql } from './ossie-sql';
import core011Schema from './ossie-core-0.1.1.schema.json';
import coreSchema from './ossie-core-0.3.0.dev0.schema.json';
import mappingSchema from './ossie-mapping-0.3.0.dev0.schema.json';
import ontologySchema from './ossie-ontology-0.3.0.dev0.schema.json';

/**
 * Apache Ossie documents (docs/prd/semantic_layer/04): their shapes, what the
 * official schemas have against one, and how one is written.
 */
export const OSSIE_VERSION = '0.3.0.dev0';
export const OSSIE_MEDIA_TYPE = 'application/vnd.ossie+json';
/** What dbt and Snowflake still read (checked in December 2026). */
export const OSSIE_OLD_VERSION = '0.1.1';
export const OSSIE_VENDOR = 'CLASSIFYRE';

export type OssieDatatype =
  | 'String'
  | 'Integer'
  | 'Decimal'
  | 'Float'
  | 'Boolean'
  | 'Date'
  | 'Time'
  | 'DateTime'
  | 'DateTimeTz'
  | 'Opaque';

export interface OssieAiContext {
  instructions?: string;
  synonyms?: string[];
}

export interface OssieExtension {
  vendor_name: string;
  data: Record<string, unknown>;
}

export interface OssieField {
  name: string;
  expression: { sql: string };
  datatype?: OssieDatatype;
  dimension?: { is_time: boolean };
  display_name?: string;
  description?: string;
  nonportable_extensions?: OssieExtension[];
}

/** In the portable SQL, or in the words of one tool. */
export type OssieExpression =
  | { sql: string; nonportable_dialects?: undefined }
  | {
      sql?: undefined;
      nonportable_dialects: { dialect: string; expression: string }[];
    };

export interface OssieMetric {
  name: string;
  display_name?: string;
  description?: string;
  expression: OssieExpression;
  datatype?: OssieDatatype;
  extended_metadata?: {
    desired_direction?: 'higher_is_better' | 'lower_is_better' | 'neutral';
  };
  nonportable_extensions?: OssieExtension[];
}

export type OssieSource = string | { kind: 'table'; identifier: string[] };

export interface OssieDataset {
  name: string;
  source: OssieSource;
  primary_key?: string[];
  description?: string;
  ai_context?: OssieAiContext;
  fields?: OssieField[];
  metrics?: OssieMetric[];
  nonportable_extensions?: OssieExtension[];
}

export interface OssieRelationship {
  name: string;
  from: string;
  to: string;
  from_columns: string[];
  to_columns: string[];
  cardinality: 'ManyToOne' | 'OneToOne';
  nonportable_extensions?: OssieExtension[];
}

export interface OssieModel {
  version: typeof OSSIE_VERSION;
  name: string;
  description?: string;
  ai_context?: OssieAiContext;
  datasets: OssieDataset[];
  relationships?: OssieRelationship[];
  metrics?: OssieMetric[];
  nonportable_extensions?: OssieExtension[];
}

export interface OssieConceptRelationship {
  name: string;
  description?: string;
  roles: { concept: string; name?: string }[];
  multiplicity?: 'ManyToOne' | 'OneToOne';
  verbalizes: string[];
  iri?: string;
  annotations?: Record<string, unknown>;
}

export interface OssieConcept {
  name: string;
  description?: string;
  type: 'EntityType' | 'ValueType';
  extends?: string[];
  identify_by?: string[];
  relationships?: OssieConceptRelationship[];
  iri?: string;
  annotations?: Record<string, unknown>;
}

export interface OssieOntology {
  version: typeof OSSIE_VERSION;
  name: string;
  description?: string;
  concepts: OssieConcept[];
}

export interface OssieObjectMapping {
  concept?: string;
  expression?: string;
  referent_mappings?: { relationship: string; expression: string }[];
}

export interface OssieConceptMapping {
  concept: string;
  object_mappings: OssieObjectMapping[];
  link_mappings?: {
    object_mapping: OssieObjectMapping;
    children: { relationship: string; object_mapping: OssieObjectMapping }[];
  }[];
}

export interface OssieMapping {
  version: typeof OSSIE_VERSION;
  name: string;
  ontology_ref: { name: string; iri?: string };
  semantic_model_ref: { name: string; iri?: string };
  concept_mappings: OssieConceptMapping[];
}

// ── names in SQL ─────────────────────────────────────────────────────────

const KEYWORDS = new Set(keywords);

/**
 * A name as Ossie SQL writes it: quoted unless it is a plain, free word. The
 * words are those of the compiler in `apps/cli`, whose tests compare the list.
 */
export const ossieName = (name: string): string =>
  /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !KEYWORDS.has(name.toLowerCase())
    ? name
    : `"${name.replace(/"/g, '""')}"`;

/**
 * A table by its address. The specification allows a string and a list of
 * parts, but the official converters for Snowflake, Databricks and dbt stop at
 * the list. Only a part with a dot or a quote in it, which readers of the
 * string would take apart, still needs the list.
 */
export const ossieSource = (parts: readonly string[]): OssieSource =>
  parts.some((part) => /[."]/.test(part))
    ? { kind: 'table', identifier: [...parts] }
    : parts.map(ossieName).join('.');

const SQL_PARTS =
  /'(?:[^']|'')*'|"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{N}_$]*|\s+|./gsu;

export const nameIn = (part: string): string | null =>
  part.startsWith('"')
    ? part.slice(1, -1).replace(/""/g, '"')
    : /^[\p{L}_]/u.test(part) && !KEYWORDS.has(part.toLowerCase())
      ? part
      : null;

/**
 * How an expression names a field or table this document declares. Ossie reads
 * a declared name that could stand unquoted after a dot, such as `date`, as
 * `DATE`: quoted, it has to be written that way. Any other is kept as it is.
 */
export function ossieReference(name: string): string {
  const regular =
    /^[\p{L}_][\p{L}\p{N}_$]*$/u.test(name) &&
    // The two words that cannot stand after a dot either.
    !['not', 'select'].includes(name.toLowerCase());
  if (!regular) return `"${name.replace(/"/g, '""')}"`;
  return KEYWORDS.has(name.toLowerCase()) ? `"${name.toUpperCase()}"` : name;
}

/**
 * Writes the names of columns in a calculation anew. `map` gets the name as it
 * is, and its table when it has one (`orders.net`); null leaves both alone.
 */
export function mapNames(
  sql: string,
  map: (name: string, table: string | null) => string | null,
): string {
  const parts: string[] = sql.match(SQL_PARTS) ?? [];
  const out = [...parts];
  const next = (at: number, step: 1 | -1) => {
    let i = at + step;
    while (parts[i] !== undefined && !parts[i].trim()) i += step;
    return i;
  };
  parts.forEach((part, at) => {
    const name = nameIn(part);
    const after = parts[next(at, 1)] ?? '';
    if (name === null || after === '(' || after === '.') return;
    const dot = next(at, -1);
    const before = parts[dot] ?? '';
    // EXTRACT(year FROM …) names a part of a date, not a column.
    if (before === '(' && after.toUpperCase() === 'FROM') return;
    const start = before === '.' ? next(dot, -1) : at;
    const table = before === '.' ? nameIn(parts[start] ?? '') : null;
    if (before === '.' && table === null) return;
    const written = map(name, table);
    if (written === null) return;
    out.fill('', start, at);
    out[at] = written;
  });
  return out.join('');
}

const allParts = (sql: string): string[] => sql.match(SQL_PARTS) ?? [];

/** The parts of a calculation that carry meaning: no blanks. */
export const sqlParts = (sql: string): string[] =>
  allParts(sql).filter((part) => part.trim());

/** The SQL of a calculation, which names columns as they are, for a document. */
export const withReferences = (sql: string): string =>
  allParts(sql)
    .map((part) =>
      part.startsWith('"') ? ossieReference(nameIn(part)!) : part,
    )
    .join('');

/** A calculation only DuckDB reads, and one that names metrics of ours too. */
export const DUCKDB_DIALECT = 'DUCKDB';
export const OWN_DIALECT = 'CLASSIFYRE';

/** A calculation of ours for a document, under the name of its language. */
export function ossieExpression(sql: string): OssieExpression {
  if (isPortableSql(sql)) return { sql: withReferences(sql) };
  const dialect = sql.search(AGG) >= 0 ? OWN_DIALECT : DUCKDB_DIALECT;
  return { nonportable_dialects: [{ dialect, expression: sql }] };
}

// ── the official schemas ─────────────────────────────────────────────────

/** The schemas name each other by where they lie on GitHub, not by `$id`. */
const ON_GITHUB = 'https://raw.githubusercontent.com/apache/ossie/main';

const compiled = new Map<object, ValidateFunction>();

/** Nothing is loaded from the network: every address is registered here. */
function validator(schema: object): ValidateFunction {
  let validate = compiled.get(schema);
  if (!validate) {
    const ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(ajv);
    ajv.addFormat('iri', isAbsoluteIri);
    for (const [path, known] of [
      ['core-spec/ossie-schema.json', coreSchema],
      ['ontology/ontology.json', ontologySchema],
    ] as const) {
      if (known !== schema) ajv.addSchema(known, `${ON_GITHUB}/${path}`);
    }
    validate = ajv.compile(schema);
    compiled.set(schema, validate);
  }
  return validate;
}

/** An absolute IRI (RFC 3987), such as a term's address in a vocabulary. */
export const isAbsoluteIri = (text: string): boolean =>
  /^[a-z][a-z0-9+.-]*:[^\s<>"{}|\\^`]+$/i.test(text);

const errorsOf = (schema: object, document: unknown): ErrorObject[] => {
  const validate = validator(schema);
  return validate(document) ? [] : (validate.errors ?? []);
};

const problemsOf = (schema: object, document: unknown): string[] => [
  ...new Set(errorsOf(schema, document).map(explainSchemaError)),
];

/** What the official schema has against a semantic model; [] when valid. */
export const ossieModelProblems = (document: unknown): string[] =>
  problemsOf(coreSchema, document);

/** The same with the place of each, for a program. */
export const ossieModelErrors = (document: unknown): ErrorObject[] =>
  errorsOf(coreSchema, document);

export const ossieOntologyProblems = (document: unknown): string[] =>
  problemsOf(ontologySchema, document);

export const ossieMappingProblems = (document: unknown): string[] =>
  problemsOf(mappingSchema, document);

export const ossieOldModelProblems = (document: unknown): string[] =>
  problemsOf(core011Schema, document);

// ── writing ──────────────────────────────────────────────────────────────

export type OssieKind = 'semantic_model' | 'ontology' | 'mapping';

const PROBLEMS: Record<OssieKind, (document: unknown) => string[]> = {
  semantic_model: (document) =>
    'semantic_model' in (document as object)
      ? ossieOldModelProblems(document)
      : ossieModelProblems(document),
  ontology: ossieOntologyProblems,
  mapping: ossieMappingProblems,
};

/** An invalid export is a bug of ours, never a file. */
export function serializeOssie(kind: OssieKind, document: object): string {
  const problems = PROBLEMS[kind](document);
  if (problems.length) {
    throw new Error(
      `The Ossie ${kind.replace('_', ' ')} is not valid: ${problems.slice(0, 5).join('; ')}`,
    );
  }
  return portableYaml(document, 0);
}

// ── 0.1.1, for tools that read nothing newer ─────────────────────────────

const ansi = (sql: string) => ({
  dialects: [{ dialect: 'ANSI_SQL', expression: sql }],
});

/** 0.1.1 knows no vendor of our name, and `data` is text there. */
const oldExtensions = (extensions?: OssieExtension[]) =>
  extensions?.length
    ? {
        custom_extensions: extensions.map(({ vendor_name, data }) => ({
          vendor_name: 'COMMON',
          data: JSON.stringify({ [vendor_name.toLowerCase()]: data }),
        })),
      }
    : {};

/** Says which table a metric belongs to: `COUNT(*)` alone does not. */
const withHome = (
  extensions: OssieExtension[] | undefined,
  dataset: string,
): OssieExtension[] => [
  {
    vendor_name: OSSIE_VENDOR,
    data: {
      ...extensions?.find(({ vendor_name }) => vendor_name === OSSIE_VENDOR)
        ?.data,
      dataset,
    },
  },
  ...(extensions ?? []).filter(
    ({ vendor_name }) => vendor_name !== OSSIE_VENDOR,
  ),
];

/** `SUM(net_amount)` → `SUM(order_lines.net_amount)`. */
function qualified(sql: string, dataset: OssieDataset): string {
  const fields = new Map(
    (dataset.fields ?? []).map(({ name }) => [name.toLowerCase(), name]),
  );
  // As the column is called: nothing reads "DATE" as `date` there.
  return mapNames(sql, (name, table) => {
    const field = table === null ? fields.get(name.toLowerCase()) : undefined;
    return field === undefined
      ? null
      : `${ossieName(dataset.name)}.${ossieName(field)}`;
  });
}

/** `AGG(table.metric)`: a metric built on another one. */
export const AGG =
  /\bAGG\(\s*(?:("(?:[^"]|"")*"|[\p{L}\p{N}_$]+)\s*\.\s*)?("(?:[^"]|"")*"|[\p{L}\p{N}_$]+)\s*\)/giu;

interface PlacedMetric {
  dataset: OssieDataset | null;
  metric: OssieMetric;
}

const metricsOf = (model: OssieModel): PlacedMetric[] => [
  ...model.datasets.flatMap((dataset) =>
    (dataset.metrics ?? []).map((metric) => ({ dataset, metric })),
  ),
  ...(model.metrics ?? []).map((metric) => ({ dataset: null, metric })),
];

const referencesOf = (all: readonly PlacedMetric[]) =>
  new Map(
    all.map((entry) => [
      entry.dataset
        ? `${entry.dataset.name}.${entry.metric.name}`.toLowerCase()
        : entry.metric.name.toLowerCase(),
      entry,
    ]),
  );

/** The metrics 0.1.1 has no words for. */
export function notIn011(model: OssieModel): ReadonlySet<OssieMetric> {
  const all = metricsOf(model);
  const byReference = referencesOf(all);
  const out = new Set<OssieMetric>();
  const known = new Map<OssieMetric, boolean>();
  const isPortable = ({ dataset, metric }: PlacedMetric): boolean => {
    const before = known.get(metric);
    if (before !== undefined) return before;
    // While it is looked at: one that is made of itself has its own error.
    known.set(metric, true);
    const { sql } = metric.expression;
    const is =
      sql !== undefined &&
      [...sql.matchAll(AGG)].every(([, table, name]) => {
        const home = table ? nameIn(table) : dataset?.name;
        const found = byReference.get(
          [home, nameIn(name)].filter(Boolean).join('.').toLowerCase(),
        );
        return !found || isPortable(found);
      });
    known.set(metric, is);
    return is;
  };
  for (const entry of all) if (!isPortable(entry)) out.add(entry.metric);
  return out;
}

/**
 * The semantic model in the older shape: a list of models, expressions with a
 * dialect, and every metric at the top with the calculations it builds on
 * written out, for 0.1.1 has neither metrics of a dataset nor `AGG`. Its list
 * of dialects is closed and DuckDB is not on it, so a metric that is not in
 * portable SQL, or builds on one, stays out ({@link notIn011}).
 */
export function toOssie011(model: OssieModel): Record<string, unknown> {
  const without = notIn011(model);
  const datasets = new Map(model.datasets.map((d) => [d.name, d]));
  const all = metricsOf(model).filter(({ metric }) => !without.has(metric));
  const byReference = referencesOf(all);
  const writtenOut = (
    { dataset, metric }: (typeof all)[number],
    inside: readonly OssieMetric[] = [],
  ): string => {
    if (inside.includes(metric)) {
      throw new Error(`${metric.name} is calculated from itself`);
    }
    const parts: string[] = [];
    const sql = (metric.expression.sql ?? '').replace(
      AGG,
      (_, table: string | undefined, name: string) => {
        const home = table ? nameIn(table) : dataset?.name;
        const found = byReference.get(
          [home, nameIn(name)].filter(Boolean).join('.').toLowerCase(),
        );
        if (!found) throw new Error(`There is no metric ${home}.${name}`);
        parts.push(`(${writtenOut(found, [...inside, metric])})`);
        // A number is no word, so `qualified` leaves it alone.
        return `\u0001${parts.length - 1}\u0001`;
      },
    );
    return (dataset ? qualified(sql, dataset) : sql).replace(
      // eslint-disable-next-line no-control-regex
      /\u0001(\d+)\u0001/g,
      (_, at: string) => parts[Number(at)],
    );
  };
  const count = new Map<string, number>();
  for (const { metric } of all) {
    count.set(metric.name, (count.get(metric.name) ?? 0) + 1);
  }
  const metrics = all.map((entry) => {
    const { dataset, metric } = entry;
    return {
      name:
        dataset && count.get(metric.name)! > 1
          ? `${dataset.name}_${metric.name}`
          : metric.name,
      expression: ansi(writtenOut(entry)),
      ...(metric.description || metric.display_name
        ? { description: metric.description ?? metric.display_name }
        : {}),
      ...oldExtensions(
        dataset
          ? withHome(metric.nonportable_extensions, dataset.name)
          : metric.nonportable_extensions,
      ),
    };
  });
  return {
    version: OSSIE_OLD_VERSION,
    semantic_model: [
      {
        name: model.name,
        ...(model.description ? { description: model.description } : {}),
        ...(model.ai_context ? { ai_context: model.ai_context } : {}),
        datasets: [...datasets.values()].map((dataset) => ({
          name: dataset.name,
          source:
            typeof dataset.source === 'string'
              ? dataset.source
              : dataset.source.identifier.join('.'),
          ...(dataset.primary_key ? { primary_key: dataset.primary_key } : {}),
          ...(dataset.description ? { description: dataset.description } : {}),
          ...(dataset.ai_context ? { ai_context: dataset.ai_context } : {}),
          fields: (dataset.fields ?? []).map((field) => ({
            name: field.name,
            expression: ansi(field.expression.sql),
            ...(field.dimension ? { dimension: field.dimension } : {}),
            ...(field.display_name ? { label: field.display_name } : {}),
            ...(field.description ? { description: field.description } : {}),
            ...oldExtensions(field.nonportable_extensions),
          })),
        })),
        ...(model.relationships?.length
          ? {
              relationships: model.relationships.map(
                ({ name, from, to, from_columns, to_columns }) => ({
                  name,
                  from,
                  to,
                  from_columns,
                  to_columns,
                }),
              ),
            }
          : {}),
        ...(metrics.length ? { metrics } : {}),
        ...oldExtensions(model.nonportable_extensions),
      },
    ],
  };
}
