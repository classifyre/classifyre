import {
  COLUMN_ACTIONS,
  isColumnAction,
  isMaskKind,
  MASK_KINDS,
  type ColumnAction,
  type MaskKind,
} from '../data-query/column-masks';
import type { RuleInput, Threshold } from './quality-rules';
import {
  DIMENSIONS,
  OPERATORS,
  RuleError,
  SEVERITIES,
  validSchedule,
} from './quality-rules';

/**
 * An asset as an Open Data Contract Standard v3.2 contract, and back
 * (docs/prd/GOV-governed-data-assets.md §5.5, R10). Pure: the service gathers
 * the asset's governance and applies what an imported contract asks for.
 */
export const ODCS_VERSION = 'v3.2.0';
const TERM_URN = 'term://glossary/';
const CLASSIFYRE_ENGINE = 'classifyre';

export interface ContractMember {
  username: string;
  name?: string;
  role: 'owner' | 'steward' | 'custodian';
  dateIn?: string;
  dateOut?: string;
  replacedByUsername?: string;
}

export interface ContractRule {
  key: string;
  name: string;
  description: string | null;
  columnName: string | null;
  dimension: string;
  type: string;
  metric: string;
  arguments: Record<string, unknown>;
  operator: string;
  threshold: Threshold;
  unit: string;
  severity: string;
  businessImpact: string | null;
  schedule: string | null;
  /** Off: what it holds the data to is not promised on the column. */
  enabled?: boolean;
}

export interface ContractInput {
  id: string;
  version: string;
  name: string;
  domain: string | null;
  status: string | null;
  description: string | null;
  usage: string | null;
  limitations: string | null;
  legalBasis: string | null;
  retention: string | null;
  terms: string[];
  members: ContractMember[];
  table: string;
  physicalName: string;
  /** `view` for a Data Product port that runs SQL on every read. */
  physicalType?: 'table' | 'view';
  columns: {
    name: string;
    type: string;
    businessName: string | null;
    description: string | null;
    classification: string | null;
    criticalDataElement: boolean;
    termKey: string | null;
    /** What people who do not read it in clear get (DQ §5.8). */
    access: ColumnAction;
    /** For `mask`. */
    maskKind: MaskKind | null;
    /** True when it follows the classification, not a steward's choice. */
    accessFromClassification: boolean;
  }[];
  rules: ContractRule[];
  qualityScore: number | null;
  url: string | null;
  /** Where its rows are read, for an Output Port of a Data Product. */
  server?: { host: string; port: number; database: string; schema: string };
}

/** How a contract, and everything that refers to it, names an asset. */
export function contractIdOf(asset: { id: string; urn: string | null }) {
  return asset.urn ?? `asset:${asset.id}`;
}

/** DuckDB and source types → ODCS logicalType. */
export function logicalType(type: string): string {
  const t = type.toLowerCase();
  if (
    /^(tinyint|smallint|int|integer|bigint|long|hugeint|short|byte|int\d+|uint\d+)/.test(
      t,
    )
  )
    return 'integer';
  if (/^(double|float|real|decimal|numeric|number)/.test(t)) return 'number';
  if (/^bool/.test(t)) return 'boolean';
  if (/^timestamp/.test(t) || t === 'datetime') return 'timestamp';
  if (t === 'date') return 'date';
  if (t === 'time') return 'time';
  if (/^(struct|map|object|record|json)/.test(t)) return 'object';
  if (/^(list|array)/.test(t) || t.endsWith('[]')) return 'array';
  return 'string';
}

/** The library metrics ODCS defines; ours beyond them are `custom`. */
const ODCS_METRICS = new Set([
  'nullValues',
  'missingValues',
  'invalidValues',
  'duplicateValues',
  'rowCount',
]);

/** The comparison as ODCS allows it: its ranges hold two different numbers. */
function comparison(rule: ContractRule): Record<string, unknown> {
  if (
    Array.isArray(rule.threshold) &&
    rule.threshold[0] === rule.threshold[1]
  ) {
    const operator =
      rule.operator === 'mustNotBeBetween' ? 'mustNotBe' : 'mustBe';
    return { [operator]: rule.threshold[0] };
  }
  return { [rule.operator]: rule.threshold };
}

function quality(rule: ContractRule): Record<string, unknown> {
  const check = comparison(rule);
  const base: Record<string, unknown> = {
    id: rule.key,
    name: rule.name,
    ...(rule.description ? { description: rule.description } : {}),
    dimension: rule.dimension,
    severity: rule.severity.toLowerCase(),
    ...(rule.businessImpact ? { businessImpact: rule.businessImpact } : {}),
    ...(rule.schedule ? { schedule: rule.schedule, scheduler: 'cron' } : {}),
  };
  if (rule.type === 'library' && ODCS_METRICS.has(rule.metric)) {
    const { query: _query, ...args } = rule.arguments;
    void _query;
    return {
      ...base,
      ...check,
      type: 'library',
      metric: rule.metric,
      unit: rule.unit,
      ...(Object.keys(args).length ? { arguments: args } : {}),
    };
  }
  if (rule.type === 'sql') {
    return { ...base, ...check, type: 'sql', query: rule.arguments.query };
  }
  // Detector and metadata rules and data freshness are Classifyre's own: ODCS `custom`, where
  // the comparison belongs to the engine and not to the standard's fields.
  return {
    ...base,
    type: 'custom',
    engine: CLASSIFYRE_ENGINE,
    unit: rule.unit,
    implementation: JSON.stringify({
      type: rule.type,
      metric: rule.metric,
      arguments: rule.arguments,
      ...check,
    }),
  };
}

const dropEmpty = (value: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(value).filter(
      ([, v]) =>
        v !== null &&
        v !== undefined &&
        !(Array.isArray(v) && v.length === 0) &&
        !(
          typeof v === 'object' &&
          !Array.isArray(v) &&
          Object.keys(v).length === 0
        ),
    ),
  );

/**
 * A column's access as ODCS custom properties (the standard has no field for
 * it): `access` (clear, mask, hide), `maskKind` for a mask, and `accessFrom`
 * saying whether a steward chose it or it follows the classification, so an
 * import keeps a derived policy derived.
 */
function accessProperties(
  column: ContractInput['columns'][number],
): { property: string; value: string }[] {
  return [
    { property: 'access', value: column.access },
    ...(column.access === 'mask' && column.maskKind
      ? [{ property: 'maskKind', value: column.maskKind }]
      : []),
    {
      property: 'accessFrom',
      value: column.accessFromClassification ? 'classification' : 'steward',
    },
  ];
}

/**
 * What a column's rules hold it to, in the standard's own words, for readers
 * that know no quality rules. Only what an enabled rule checks strictly.
 */
function columnPromises(rules: readonly ContractRule[]) {
  const strict = rules.filter(
    (r) =>
      r.enabled !== false &&
      r.type === 'library' &&
      r.operator === 'mustBe' &&
      r.threshold === 0,
  );
  const allowed = strict.find(
    (r) =>
      r.metric === 'invalidValues' &&
      Array.isArray(r.arguments.validValues) &&
      !r.arguments.pattern,
  )?.arguments.validValues as unknown[] | undefined;
  return {
    required: strict.some((r) => r.metric === 'nullValues') || null,
    unique: strict.some((r) => r.metric === 'duplicateValues') || null,
    enum: [...new Set(allowed ?? [])].map((value) => ({ value })),
  };
}

/** The contract object, ready for YAML or JSON. */
export function toContract(input: ContractInput): Record<string, unknown> {
  const objectRules = input.rules.filter((r) => !r.columnName);
  const sla = [
    // The age of the data. When it was last scanned is no promise about it.
    ...input.rules
      .filter(
        (r) =>
          r.enabled !== false &&
          r.metric === 'dataFreshness' &&
          r.operator === 'mustBeLessOrEqualTo' &&
          typeof r.threshold === 'number',
      )
      .map((r) => ({
        property: 'latency',
        value: r.threshold,
        unit: 'h',
        element: r.columnName,
        driver: 'operational',
        description: r.name,
      })),
    ...(input.retention
      ? [
          {
            property: 'retention',
            value: input.retention,
            driver: 'regulatory',
          },
        ]
      : []),
  ];
  return dropEmpty({
    apiVersion: ODCS_VERSION,
    kind: 'DataContract',
    id: input.id,
    version: input.version,
    name: input.name,
    domain: input.domain,
    status: input.status ?? 'proposed',
    description: dropEmpty({
      purpose: input.description,
      usage: input.usage,
      limitations: input.limitations,
    }),
    authoritativeDefinitions: input.terms.map((key) => ({
      type: 'businessDefinition',
      url: `${TERM_URN}${key}`,
    })),
    team: input.members.length
      ? {
          name: `${input.name} team`,
          // The standard wants plain dates, the roles keep the moment.
          members: input.members.map((m) =>
            dropEmpty({
              ...m,
              dateIn: m.dateIn?.slice(0, 10),
              dateOut: m.dateOut?.slice(0, 10),
            }),
          ),
        }
      : null,
    schema: [
      dropEmpty({
        name: input.table,
        physicalName: input.physicalName,
        physicalType: input.physicalType ?? 'table',
        logicalType: 'object',
        quality: objectRules.map(quality),
        properties: input.columns.map((column) =>
          dropEmpty({
            name: column.name,
            physicalType: column.type || null,
            logicalType: logicalType(column.type || 'string'),
            businessName: column.businessName,
            description: column.description,
            classification: column.classification,
            criticalDataElement: column.criticalDataElement || null,
            ...columnPromises(
              input.rules.filter((r) => r.columnName === column.name),
            ),
            authoritativeDefinitions: column.termKey
              ? [
                  {
                    type: 'businessDefinition',
                    url: `${TERM_URN}${column.termKey}`,
                  },
                ]
              : [],
            quality: input.rules
              .filter((r) => r.columnName === column.name)
              .map(quality),
            customProperties: accessProperties(column),
          }),
        ),
      }),
    ],
    servers: input.server
      ? [
          {
            server: 'classifyre',
            type: 'postgresql',
            environment: 'prod',
            ...input.server,
          },
        ]
      : [],
    slaProperties: sla,
    customProperties: [
      ...(input.legalBasis
        ? [{ property: 'legalBasis', value: input.legalBasis }]
        : []),
      ...(input.qualityScore !== null
        ? [{ property: 'qualityScore', value: input.qualityScore }]
        : []),
      ...(input.url ? [{ property: 'classifyreAsset', value: input.url }] : []),
    ],
  });
}

// ── Import ────────────────────────────────────────────────────────────────────

export type PlannedRule = RuleInput & {
  key: string;
  /** It follows from the column or an SLA, not from a `quality` entry. */
  derived?: true;
};

export interface ContractPlan {
  status: string | null;
  description: string | null | undefined;
  usage: string | null | undefined;
  limitations: string | null | undefined;
  retention: string | null | undefined;
  legalBasis: string | null | undefined;
  members: { username: string; role: 'OWNER' | 'STEWARD' | 'CUSTODIAN' }[];
  columns: {
    name: string;
    businessName?: string | null;
    description?: string | null;
    classification?: string | null;
    criticalDataElement?: boolean;
    termKey?: string | null;
    /** Null: follow the classification. */
    access?: ColumnAction | null;
    maskKind?: MaskKind | null;
  }[];
  rules: PlannedRule[];
  skipped: { path: string; reason: string }[];
}

const asText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

const ROLE: Record<string, 'OWNER' | 'STEWARD' | 'CUSTODIAN'> = {
  owner: 'OWNER',
  'data owner': 'OWNER',
  steward: 'STEWARD',
  'data steward': 'STEWARD',
  custodian: 'CUSTODIAN',
  'data custodian': 'CUSTODIAN',
};

function termKey(definitions: unknown): string | null {
  if (!Array.isArray(definitions)) return null;
  for (const d of definitions) {
    const url = (d as { url?: unknown })?.url;
    if (typeof url === 'string' && url.startsWith(TERM_URN)) {
      return url.slice(TERM_URN.length);
    }
  }
  return null;
}

/** A property's `access`/`maskKind`/`accessFrom` custom properties, as a change. */
function accessOf(
  prop: Record<string, unknown>,
  path: string,
  skipped: ContractPlan['skipped'],
): { access?: ColumnAction | null; maskKind?: MaskKind | null } {
  const custom = Array.isArray(prop.customProperties)
    ? (prop.customProperties as { property?: unknown; value?: unknown }[])
    : [];
  const value = (name: string) => {
    const entry = custom.find((p) => p?.property === name);
    return entry ? (asText(entry.value)?.toLowerCase() ?? null) : undefined;
  };
  const access = value('access');
  const maskKind = value('maskKind');
  if (value('accessFrom') === 'classification') {
    return { access: null, maskKind: null };
  }
  if (access === undefined) return {};
  if (!isColumnAction(access)) {
    skipped.push({
      path: `${path}.customProperties.access`,
      reason: `${String(access)} is not one of ${COLUMN_ACTIONS.join(', ')}.`,
    });
    return {};
  }
  if (access !== 'mask') return { access, maskKind: null };
  if (maskKind === undefined || maskKind === null) {
    return { access, maskKind: null };
  }
  if (!isMaskKind(maskKind)) {
    skipped.push({
      path: `${path}.customProperties.maskKind`,
      reason: `${maskKind} is not one of ${MASK_KINDS.join(', ')}.`,
    });
    return {};
  }
  return { access, maskKind };
}

/** What Classifyre wrote for one of its own checks; null for anything else. */
function ownImplementation(
  raw: Record<string, unknown>,
): Record<string, unknown> | null {
  if (raw.type !== 'custom' || asText(raw.engine) !== CLASSIFYRE_ENGINE) {
    return null;
  }
  try {
    const value: unknown =
      typeof raw.implementation === 'string'
        ? JSON.parse(raw.implementation)
        : raw.implementation;
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** What each library metric is about, when a contract does not say. */
const DIMENSION_OF: Record<string, string> = {
  nullValues: 'completeness',
  missingValues: 'completeness',
  rowCount: 'completeness',
  invalidValues: 'conformity',
  duplicateValues: 'uniqueness',
  dataFreshness: 'timeliness',
};

/** The two-letter names ODCS gives its dimensions. */
const DIMENSION_SYNONYM: Record<string, string> = {
  ac: 'accuracy',
  cp: 'completeness',
  cf: 'conformity',
  cs: 'consistency',
  cv: 'coverage',
  tm: 'timeliness',
  uq: 'uniqueness',
};

/** ODCS leaves severities open; its examples are info, warning and error. */
const SEVERITY_SYNONYM: Record<string, string> = {
  ERROR: 'HIGH',
  WARNING: 'MEDIUM',
  WARN: 'MEDIUM',
};

const LIBRARY_ARGUMENTS = [
  'missingValues',
  'validValues',
  'pattern',
  'properties',
] as const;

const KEY_LENGTH = 64;

/** `text` as a rule key that leaves room for `suffix`. */
function keyOf(text: string, suffix = ''): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|-+$/g, '')
    .slice(0, KEY_LENGTH - suffix.length);
  return `${base || 'column'}${suffix}`;
}

/** `key`, or the first of `key-2`, `key-3`, … nobody took; takes it. */
function freeKey(key: string, taken: Set<string>): string {
  let free = key;
  for (let n = 2; taken.has(free); n += 1) {
    free = `${key.slice(0, KEY_LENGTH - `-${n}`.length)}-${n}`;
  }
  taken.add(free);
  return free;
}

/** Whether two rules measure the same and allow the same. */
export function sameCheck(a: RuleInput, b: RuleInput): boolean {
  const check = (r: RuleInput) => {
    const args = (r.arguments ?? {}) as Record<string, unknown>;
    return JSON.stringify([
      r.type,
      r.metric,
      r.columnName ?? null,
      r.operator,
      r.threshold,
      // Zero of the rows is zero percent of them.
      r.unit === 'percent' && r.threshold !== 0,
      Object.keys(args)
        .sort()
        .map((name) => [name, args[name]]),
    ]);
  };
  return check(a) === check(b);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

interface RuleReader {
  skipped: ContractPlan['skipped'];
  /** Keys the contract used so far. */
  taken: Set<string>;
}

/** A schedule we can keep, else null and a line saying so. */
function scheduleOf(
  raw: Record<string, unknown>,
  key: string,
  path: string,
  { skipped }: RuleReader,
): string | null {
  const schedule = asText(raw.schedule);
  if (!schedule) return null;
  const without = `${key}: checked after each scan instead`;
  const scheduler = asText(raw.scheduler)?.toLowerCase() ?? 'cron';
  if (scheduler !== 'cron') {
    skipped.push({
      path: `${path}.schedule`,
      reason: `${without}; the scheduler ${scheduler} is not used here.`,
    });
    return null;
  }
  try {
    return validSchedule(schedule);
  } catch (error) {
    if (!(error instanceof RuleError)) throw error;
    skipped.push({
      path: `${path}.schedule`,
      reason: `${without}; ${error.message}`,
    });
    return null;
  }
}

/** The library arguments of a rule, or the name of one that is not known. */
function libraryArguments(
  raw: Record<string, unknown>,
): { args: Record<string, unknown> } | { unknown: string } {
  const given = isObject(raw.arguments) ? raw.arguments : {};
  const unknown = Object.keys(given).find(
    (name) => !(LIBRARY_ARGUMENTS as readonly string[]).includes(name),
  );
  if (unknown) return { unknown };
  const args: Record<string, unknown> = {};
  for (const name of LIBRARY_ARGUMENTS) {
    // Older contracts, and an example of the standard, write them on the rule.
    const value = given[name] ?? raw[name];
    if (value !== undefined && value !== null) args[name] = value;
  }
  return { args };
}

/** A `quality` entry as rules, one per comparison it makes. */
function readRules(
  raw: Record<string, unknown>,
  column: string | null,
  path: string,
  reader: RuleReader,
): PlannedRule[] {
  const { skipped, taken } = reader;
  const own = ownImplementation(raw);
  let metric = asText(raw.metric) ?? asText(raw.rule);
  const type =
    asText(raw.type)?.toLowerCase() ??
    (!metric && raw.query
      ? 'sql'
      : !metric && raw.engine
        ? 'custom'
        : 'library');
  const label =
    asText(raw.id) ??
    asText(raw.name) ??
    `${column ?? 'table'}-${(type === 'library' && metric) || type}`;
  const skip = (reason: string) => {
    skipped.push({ path, reason: `${label}: ${reason}` });
    return [];
  };

  if (type === 'text')
    return skip('a text for people, not a check that can run.');
  let definition: Pick<RuleInput, 'type' | 'metric' | 'arguments' | 'unit'>;
  if (type === 'library') {
    if (!metric) return skip('it names no metric.');
    const read = libraryArguments(raw);
    if ('unknown' in read) {
      return skip(
        `the argument ${read.unknown} is not known here, and without it the rule would measure something else.`,
      );
    }
    const { args } = read;
    if (Array.isArray(args.missingValues)) {
      // A NULL always counts as missing; alone, it is all that does.
      const listed = args.missingValues.filter((v) => v !== null);
      if (listed.length) args.missingValues = listed;
      else {
        delete args.missingValues;
        if (metric === 'missingValues') metric = 'nullValues';
      }
    }
    definition = { type, metric, unit: raw.unit, arguments: args };
  } else if (type === 'sql') {
    definition = { type, metric: 'query', arguments: { query: raw.query } };
  } else if (type === 'custom' && asText(raw.engine) === CLASSIFYRE_ENGINE) {
    if (!own) return skip('its implementation is not JSON.');
    definition = {
      type: own.type,
      metric: own.metric,
      arguments: own.arguments ?? {},
    };
  } else {
    return skip(
      `${type === 'custom' ? `engine ${asText(raw.engine) ?? 'unknown'}` : `type ${type}`} is not evaluated here.`,
    );
  }

  const checks = own && OPERATORS.some((op) => op in own) ? own : raw;
  const operators = OPERATORS.filter((op) => op in checks);
  if (!operators.length) return skip('no mustBe… comparison.');
  const notNumeric = operators.find(
    (op) => !Array.isArray(checks[op]) && typeof checks[op] !== 'number',
  );
  if (notNumeric) {
    return skip(
      `${notNumeric} compares with ${JSON.stringify(checks[notNumeric])}, and only numbers are compared here.`,
    );
  }

  const severityText = (asText(raw.severity) ?? 'MEDIUM').toUpperCase();
  let severity = SEVERITY_SYNONYM[severityText] ?? severityText;
  if (!(SEVERITIES as readonly string[]).includes(severity)) {
    severity = 'MEDIUM';
    skipped.push({
      path: `${path}.severity`,
      reason: `${label}: severity ${asText(raw.severity)} is not known here; MEDIUM is used.`,
    });
  }
  const fallback = DIMENSION_OF[asText(definition.metric) ?? ''] ?? 'accuracy';
  const dimensionText = asText(raw.dimension)?.toLowerCase() ?? fallback;
  let dimension = DIMENSION_SYNONYM[dimensionText] ?? dimensionText;
  if (!(DIMENSIONS as readonly string[]).includes(dimension)) {
    dimension = fallback;
    skipped.push({
      path: `${path}.dimension`,
      reason: `${label}: ${dimensionText} is not a dimension of the standard; ${fallback} is used.`,
    });
  }
  const key = freeKey(keyOf(label), taken);
  const name = asText(raw.name) ?? label;
  const common = {
    ...definition,
    description: asText(raw.description),
    columnName: column,
    dimension,
    severity,
    businessImpact: asText(raw.businessImpact),
    schedule: scheduleOf(raw, label, path, reader),
  };
  return operators.map((operator, index) => {
    const words = operator.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`);
    return {
      ...common,
      key: index
        ? freeKey(keyOf(key, `-${words.replace(/ /g, '-')}`), taken)
        : key,
      name: index ? `${name.slice(0, 170)} (${words})` : name,
      operator,
      threshold: checks[operator],
    };
  });
}

/** Adds what follows from a column or an SLA, unless a rule says it already. */
function derive(
  rules: PlannedRule[],
  rule: Pick<RuleInput, 'name' | 'metric' | 'columnName'> & {
    key: string;
  } & Partial<RuleInput>,
  { taken }: RuleReader,
): void {
  const planned: PlannedRule = {
    type: 'library',
    arguments: {},
    operator: 'mustBe',
    threshold: 0,
    dimension: DIMENSION_OF[rule.metric as string],
    severity: 'MEDIUM',
    ...rule,
    derived: true,
  };
  if (rules.some((existing) => sameCheck(existing, planned))) return;
  rules.push({ ...planned, key: freeKey(rule.key, taken) });
}

/** What the standard's own column fields promise, as rules. */
function deriveFromColumns(
  properties: { prop: Record<string, unknown>; name: string; path: string }[],
  rules: PlannedRule[],
  reader: RuleReader,
): void {
  const { skipped } = reader;
  const position = (prop: Record<string, unknown>) =>
    typeof prop.primaryKeyPosition === 'number' && prop.primaryKeyPosition > 0
      ? prop.primaryKeyPosition
      : Number.MAX_SAFE_INTEGER;
  const primary = properties
    .filter(({ prop }) => prop.primaryKey === true)
    .sort((a, b) => position(a.prop) - position(b.prop))
    .map(({ name }) => name);

  for (const { prop, name, path } of properties) {
    const add = (
      suffix: string,
      says: string,
      metric: string,
      args: Record<string, unknown> = {},
    ) =>
      derive(
        rules,
        {
          key: keyOf(name, `-${suffix}`),
          name: `${name.slice(0, 170)} ${says}`,
          metric,
          columnName: name,
          arguments: args,
        },
        reader,
      );
    const isPrimary = primary.includes(name);
    if (prop.required === true || isPrimary) {
      add('required', 'is filled', 'nullValues');
    }
    if (prop.unique === true || (isPrimary && primary.length === 1)) {
      add('unique', 'is unique', 'duplicateValues');
    }
    const allowed = (Array.isArray(prop.enum) ? prop.enum : [])
      .map((entry: unknown) => (isObject(entry) ? entry.value : entry))
      .filter((value) => value !== null && value !== undefined)
      .map((value) =>
        typeof value === 'number' || typeof value === 'string'
          ? value
          : JSON.stringify(value),
      );
    if (allowed.length) {
      add('allowed-values', 'has allowed values', 'invalidValues', {
        validValues: allowed,
      });
    }
    const { pattern, ...options } = isObject(prop.logicalTypeOptions)
      ? prop.logicalTypeOptions
      : ({} as Record<string, unknown>);
    if (asText(pattern)) {
      add('pattern', 'has the agreed form', 'invalidValues', { pattern });
    }
    if (Object.keys(options).length) {
      skipped.push({
        path: `${path}.logicalTypeOptions`,
        reason: `${Object.keys(options).join(', ')}: not checked here.`,
      });
    }
    if (Array.isArray(prop.relationships) && prop.relationships.length) {
      skipped.push({ path: `${path}.relationships`, reason: NO_RELATIONSHIPS });
    }
    if (Array.isArray(prop.properties) || isObject(prop.items)) {
      skipped.push({
        path: `${path}.${Array.isArray(prop.properties) ? 'properties' : 'items'}`,
        reason: 'Fields inside a column are not governed or checked here.',
      });
    }
  }
  if (primary.length > 1) {
    derive(
      rules,
      {
        key: 'primary-key',
        name: 'The primary key is unique',
        metric: 'duplicateValues',
        columnName: null,
        arguments: { properties: primary },
      },
      reader,
    );
  }
}

const NO_RELATIONSHIPS = 'References between tables are not checked here.';

/** Hours in the units ODCS writes; `m` could be minutes or months. */
const HOURS_IN: Record<string, number> = {
  s: 1 / 3600,
  sec: 1 / 3600,
  second: 1 / 3600,
  seconds: 1 / 3600,
  min: 1 / 60,
  minute: 1 / 60,
  minutes: 1 / 60,
  h: 1,
  hr: 1,
  hour: 1,
  hours: 1,
  d: 24,
  day: 24,
  days: 24,
  w: 168,
  week: 168,
  weeks: 168,
};

/** `latency` becomes data freshness; of the rest only retention is kept. */
function deriveFromSla(
  entries: unknown[],
  tableNames: readonly string[],
  columnNames: ReadonlySet<string>,
  rules: PlannedRule[],
  reader: RuleReader,
): void {
  const { skipped } = reader;
  entries.forEach((entry, i) => {
    const sla = isObject(entry) ? entry : {};
    const path = `slaProperties[${i}]`;
    const property = asText(sla.property) ?? 'unnamed';
    if (property === 'retention') return;
    if (property !== 'latency') {
      skipped.push({ path, reason: `${property} is not checked here.` });
      return;
    }
    const skip = (why: string) =>
      skipped.push({ path, reason: `latency: ${why}` });
    const value =
      typeof sla.value === 'string' && sla.value.trim()
        ? Number(sla.value)
        : sla.value;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      skip(`${JSON.stringify(sla.value ?? null)} is not a number.`);
      return;
    }
    const unit = asText(sla.unit)?.toLowerCase() ?? '';
    const hours = HOURS_IN[unit];
    if (!hours) {
      skip(
        unit
          ? `the unit ${unit} is not known here; use h or d.`
          : 'it has no unit.',
      );
      return;
    }
    const elements = (asText(sla.element) ?? '')
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);
    if (!elements.length) {
      skip('it names no element, so there is no date column to read.');
      return;
    }
    const id = asText(sla.id);
    const schedule = scheduleOf(sla, id ?? property, path, reader);
    for (const element of elements) {
      // A column may have a dot in its own name (`address.city`).
      const own = columnNames.has(element);
      const table = own
        ? undefined
        : tableNames.find((name) => element.startsWith(`${name}.`));
      const column = table ? element.slice(table.length + 1) : element;
      if (!own && !table && element.includes('.')) {
        skip(`${element} is not a column of this table.`);
        continue;
      }
      derive(
        rules,
        {
          key: id ? keyOf(id) : keyOf(column, '-latency'),
          name: asText(sla.description) ?? `${column.slice(0, 170)} is recent`,
          metric: 'dataFreshness',
          columnName: column,
          operator: 'mustBeLessOrEqualTo',
          // 30 minutes are 0.5 hours, not 0.49999999999999994.
          threshold: Number((value * hours).toFixed(6)),
          schedule,
        },
        reader,
      );
    }
  });
}

/** What an imported contract asks to change; nothing is applied here. */
export function fromContract(doc: unknown): ContractPlan {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new Error('A contract is a YAML or JSON object.');
  }
  const c = doc as Record<string, unknown>;
  if (c.kind !== 'DataContract') {
    throw new Error('kind must be DataContract (an ODCS contract).');
  }
  const skipped: ContractPlan['skipped'] = [];
  const description = (c.description ?? {}) as Record<string, unknown>;
  const team = c.team as { members?: unknown } | unknown[] | undefined;
  const memberList = Array.isArray(team)
    ? team
    : Array.isArray((team as { members?: unknown })?.members)
      ? (team as { members: unknown[] }).members
      : [];
  const members: ContractPlan['members'] = [];
  memberList.forEach((m, i) => {
    const member = m as Record<string, unknown>;
    if (member.dateOut) return; // history, not a current role
    const username = asText(member.username);
    const role = ROLE[(asText(member.role) ?? '').toLowerCase()];
    if (!username || !role) {
      skipped.push({
        path: `team.members[${i}]`,
        reason: 'Needs a username and the role owner, steward or custodian.',
      });
      return;
    }
    members.push({ username, role });
  });

  const schema = Array.isArray(c.schema) ? c.schema : [];
  if (schema.length > 1) {
    skipped.push({
      path: 'schema',
      reason:
        'Only the first object applies: this contract describes one table.',
    });
  }
  const object = (schema[0] ?? {}) as Record<string, unknown>;
  const rules: PlannedRule[] = [];
  const reader: RuleReader = { skipped, taken: new Set() };
  const checks = (list: unknown, column: string | null, path: string) =>
    (Array.isArray(list) ? list : []).forEach((q, i) => {
      if (isObject(q)) {
        rules.push(...readRules(q, column, `${path}.quality[${i}]`, reader));
      } else {
        skipped.push({
          path: `${path}.quality[${i}]`,
          reason: 'A quality rule is an object.',
        });
      }
    });
  checks(object.quality, null, 'schema[0]');
  if (Array.isArray(object.relationships) && object.relationships.length) {
    skipped.push({
      path: 'schema[0].relationships',
      reason: NO_RELATIONSHIPS,
    });
  }
  const properties: Parameters<typeof deriveFromColumns>[0] = [];
  const columns: ContractPlan['columns'] = [];
  (Array.isArray(object.properties) ? object.properties : []).forEach(
    (p, i) => {
      const prop = p as Record<string, unknown>;
      const name = asText(prop.name);
      if (!name) {
        skipped.push({
          path: `schema[0].properties[${i}]`,
          reason: 'A property needs a name.',
        });
        return;
      }
      columns.push({
        name,
        ...('businessName' in prop
          ? { businessName: asText(prop.businessName) }
          : {}),
        ...('description' in prop
          ? { description: asText(prop.description) }
          : {}),
        ...('classification' in prop
          ? {
              classification:
                asText(prop.classification)?.toLowerCase() ?? null,
            }
          : {}),
        ...('criticalDataElement' in prop
          ? { criticalDataElement: prop.criticalDataElement === true }
          : {}),
        ...('authoritativeDefinitions' in prop
          ? { termKey: termKey(prop.authoritativeDefinitions) }
          : {}),
        ...accessOf(prop, `schema[0].properties[${i}]`, skipped),
      });
      checks(prop.quality, name, `schema[0].properties[${i}]`);
      properties.push({ prop, name, path: `schema[0].properties[${i}]` });
    },
  );

  const custom = Array.isArray(c.customProperties) ? c.customProperties : [];
  const legal = custom.find(
    (p) => (p as { property?: unknown })?.property === 'legalBasis',
  ) as { value?: unknown } | undefined;
  const sla = Array.isArray(c.slaProperties) ? c.slaProperties : [];
  // After the rules the contract writes out: those keep their keys, and what
  // they already check is not added again.
  deriveFromColumns(properties, rules, reader);
  deriveFromSla(
    sla,
    [asText(object.name), asText(object.physicalName)].filter(
      (n): n is string => n !== null,
    ),
    new Set(columns.map((column) => column.name)),
    rules,
    reader,
  );
  const retention = sla.find(
    (p) => (p as { property?: unknown })?.property === 'retention',
  ) as { value?: unknown; unit?: unknown } | undefined;

  return {
    status: asText(c.status)?.toLowerCase() ?? null,
    description:
      'purpose' in description ? asText(description.purpose) : undefined,
    usage: 'usage' in description ? asText(description.usage) : undefined,
    limitations:
      'limitations' in description
        ? asText(description.limitations)
        : undefined,
    retention: retention
      ? [retention.value, retention.unit].filter(Boolean).join(' ') || null
      : undefined,
    legalBasis: legal ? asText(legal.value) : undefined,
    members,
    columns,
    rules,
    skipped,
  };
}
