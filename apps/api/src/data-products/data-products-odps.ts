import { parse } from 'yaml';
import { ODPS_VERSION, portableYaml, validateOdps } from '../standards/bitol';

const SEMVER = /^\d+\.\d+\.\d+$/;

/**
 * A Data Product as a Bitol Open Data Product Standard v1.1.0 document, and
 * back. The product document holds identity, ports, lineage and guidance; the
 * columns, servers, quality and access of each port live in its ODCS
 * contract, which `contractId` names.
 */

interface CustomProperty {
  property: string;
  value: unknown;
}

export interface OdpsContext {
  instructions?: string;
  verifiedStatements?: { question: string; answer?: string }[];
  constraints?: { constraint: string }[];
}

export interface OdpsManifest {
  apiVersion: typeof ODPS_VERSION;
  kind: 'DataProduct';
  id: string;
  name: string;
  status: string;
  domain: string;
  version: string;
  deprecated?: boolean;
  description: { purpose: string; limitations: string; usage?: string };
  tags?: string[];
  context?: OdpsContext;
  team: { members: { username: string; name?: string; role: string }[] };
  support?: { channel: string; url: string; tool: string }[];
  inputPorts: { id: string; name: string; contractId?: string }[];
  outputPorts: {
    id: string;
    name: string;
    description?: string;
    type: 'sql';
    version: string;
    contractId: string;
    inputContracts?: { id: string; version: string }[];
    context?: OdpsContext;
    customProperties: CustomProperty[];
  }[];
  managementPorts?: {
    name: string;
    content: 'discoverability' | 'observability' | 'control';
    type: 'rest';
    url: string;
    description: string;
  }[];
  customProperties: CustomProperty[];
}

/** Guidance for people and AI agents, as people write it in Classifyre. */
export interface DataProductGuidance {
  instructions?: string;
  constraints?: string[];
}

export function parseGuidance(value: unknown): DataProductGuidance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const instructions =
    typeof raw.instructions === 'string' ? raw.instructions.trim() : '';
  const constraints = Array.isArray(raw.constraints)
    ? raw.constraints.flatMap((c) =>
        typeof c === 'string' && c.trim() ? [c.trim()] : [],
      )
    : [];
  return {
    ...(instructions ? { instructions } : {}),
    ...(constraints.length ? { constraints } : {}),
  };
}

function contextOf(
  guidance: DataProductGuidance,
  samples: readonly { title: string; sql: string }[] = [],
): OdpsContext | null {
  const context: OdpsContext = {
    ...(guidance.instructions ? { instructions: guidance.instructions } : {}),
    ...(samples.length
      ? {
          verifiedStatements: samples.map((s) => ({
            question: s.title,
            answer: s.sql,
          })),
        }
      : {}),
    ...(guidance.constraints?.length
      ? {
          constraints: guidance.constraints.map((constraint) => ({
            constraint,
          })),
        }
      : {}),
  };
  return Object.keys(context).length ? context : null;
}

/** `support` needs an address; a channel without one stays a custom property. */
function supportUrl(channel: string): { url: string; tool: string } | null {
  if (/^https?:\/\/\S+$/i.test(channel)) {
    const host = URL.canParse(channel) ? new URL(channel).hostname : '';
    const on = (domain: string) =>
      host === domain || host.endsWith(`.${domain}`);
    return {
      url: channel,
      tool: on('slack.com')
        ? 'slack'
        : on('teams.microsoft.com')
          ? 'teams'
          : 'other',
    };
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(channel)) {
    return { url: `mailto:${channel}`, tool: 'email' };
  }
  return null;
}

export function buildOdpsManifest(input: {
  id: string;
  slug: string;
  name: string;
  /** Names, the main one first. ODPS holds one. */
  domains: string[];
  lifecycleStatus: string;
  badge: string;
  healthStatus: string;
  /** While deprecated: when it retires, and what to read instead. */
  sunset?: {
    at: Date;
    replacement: { id: string; slug: string } | null;
    note: string | null;
  } | null;
  /** While certified: active, suspended or recertify, and why. */
  certification?: { state: string; reason: string | null } | null;
  version: string;
  /** `live_sql` (default) or `external`. */
  buildKind?: string;
  description: string;
  intendedAudience?: string;
  supportChannel?: string | null;
  guidance?: DataProductGuidance;
  tags: string[];
  owner: { ref: string; name: string };
  stewards: { ref: string; name: string }[];
  /** Page of the product in the app; null when the app's address is unknown. */
  url: string | null;
  /** Where its Ossie semantic model lies in the ZIP, when it has one. */
  semanticModel?: string | null;
  inputPorts: { id: string; name: string; contractId?: string | null }[];
  outputPorts: {
    id: string;
    portName: string;
    displayName: string;
    description: string;
    revision: number;
    contractId: string;
    inputContracts: { id: string; version: string }[];
    guidance?: DataProductGuidance;
    sampleQueries: { title: string; sql: string }[];
    /** Null: it names a column whoever gets this file may not see. */
    sqlDefinition: string | null;
    /** An external port: the table it reads and where that is built. */
    external?: {
      targetTable: string | null;
      columns: string[];
      transformationUrl: string | null;
    } | null;
  }[];
}): OdpsManifest {
  const external =
    input.buildKind === 'external' || input.buildKind === 'workflow';
  const channel = input.supportChannel?.trim() || null;
  const support = channel ? supportUrl(channel) : null;
  const context = contextOf(input.guidance ?? {});
  return {
    apiVersion: ODPS_VERSION,
    kind: 'DataProduct',
    id: input.id,
    name: input.name,
    status: input.lifecycleStatus,
    domain: input.domains[0] ?? 'General',
    version: input.version,
    ...(input.lifecycleStatus === 'deprecated' ? { deprecated: true } : {}),
    description: {
      purpose: input.description || input.name,
      ...(input.intendedAudience ? { usage: input.intendedAudience } : {}),
      limitations: external
        ? `Read live from tables ${input.buildKind === 'workflow' ? 'a workflow builds' : 'built outside Classifyre'}, within the query limits of the workspace. Sensitive columns are masked.`
        : 'Read as a live query within the query limits of the workspace. Sensitive columns are masked.',
    },
    ...(input.tags.length ? { tags: input.tags } : {}),
    ...(context ? { context } : {}),
    team: {
      members: [
        { ...input.owner, role: 'owner' },
        ...input.stewards.map((s) => ({ ...s, role: 'steward' })),
      ].map(({ ref, name, role }) => ({ username: ref, name, role })),
    },
    ...(channel && support ? { support: [{ channel, ...support }] } : {}),
    inputPorts: input.inputPorts.map((ip) => ({
      id: ip.id,
      name: ip.name,
      ...(ip.contractId ? { contractId: ip.contractId } : {}),
    })),
    outputPorts: input.outputPorts.map((op) => {
      const portContext = contextOf(op.guidance ?? {}, op.sampleQueries);
      return {
        id: op.id,
        name: op.portName,
        ...(op.description ? { description: op.description } : {}),
        type: 'sql' as const,
        // The release that serves the port: products.<slug>.<port>_v<version>
        // is how readers pin it, and a breaking change makes it a new major.
        version: SEMVER.test(input.version)
          ? input.version
          : `1.${op.revision}.0`,
        contractId: op.contractId,
        ...(op.inputContracts.length
          ? { inputContracts: op.inputContracts }
          : {}),
        ...(portContext ? { context: portContext } : {}),
        ...(op.external?.transformationUrl
          ? {
              authoritativeDefinitions: [
                {
                  type: 'transformationImplementation',
                  url: op.external.transformationUrl,
                  description: 'Where the table this port reads is built.',
                },
              ],
            }
          : {}),
        customProperties: [
          { property: 'classifyre.displayName', value: op.displayName },
          ...(op.sqlDefinition === null
            ? []
            : [
                {
                  property: 'classifyre.sqlDefinition',
                  value: op.sqlDefinition,
                },
              ]),
          ...(op.external
            ? [
                ...(op.external.targetTable
                  ? [
                      {
                        property: 'classifyre.targetTable',
                        value: op.external.targetTable,
                      },
                    ]
                  : []),
                { property: 'classifyre.columns', value: op.external.columns },
              ]
            : []),
        ],
      };
    }),
    ...(input.url
      ? {
          managementPorts: [
            {
              name: 'catalog',
              content: 'discoverability' as const,
              type: 'rest' as const,
              url: input.url,
              description: 'The Data Product in Classifyre.',
            },
            {
              name: 'health',
              content: 'observability' as const,
              type: 'rest' as const,
              url: `${input.url}?tab=overview`,
              description: 'Health, quality and lineage.',
            },
            {
              name: 'access',
              content: 'control' as const,
              type: 'rest' as const,
              url: `${input.url}?tab=access`,
              description: 'Access requests and grants.',
            },
          ],
        }
      : {}),
    customProperties: [
      { property: 'classifyre.slug', value: input.slug },
      {
        property: 'classifyre.buildKind',
        value: input.buildKind ?? 'live_sql',
      },
      { property: 'classifyre.badge', value: input.badge },
      { property: 'classifyre.healthStatus', value: input.healthStatus },
      ...(input.certification
        ? [
            {
              property: 'classifyre.certificationState',
              value: input.certification.state,
            },
            ...(input.certification.reason
              ? [
                  {
                    property: 'classifyre.certificationReason',
                    value: input.certification.reason,
                  },
                ]
              : []),
          ]
        : []),
      ...(input.sunset
        ? [
            {
              property: 'classifyre.sunsetAt',
              value: input.sunset.at.toISOString(),
            },
            ...(input.sunset.replacement
              ? [
                  {
                    property: 'classifyre.replacedBy',
                    value: input.sunset.replacement.slug,
                  },
                ]
              : []),
            ...(input.sunset.note
              ? [
                  {
                    property: 'classifyre.deprecationNote',
                    value: input.sunset.note,
                  },
                ]
              : []),
          ]
        : []),
      // `authoritativeDefinitions` takes a full address only, and a file beside
      // this one has none.
      ...(input.semanticModel
        ? [{ property: 'classifyre.semanticModel', value: input.semanticModel }]
        : []),
      ...(input.domains.length > 1
        ? [{ property: 'classifyre.domains', value: input.domains }]
        : []),
      ...(channel && !support
        ? [{ property: 'classifyre.supportChannel', value: channel }]
        : []),
    ],
  };
}

export function serializeOdpsYaml(manifest: OdpsManifest): string {
  return portableYaml(manifest);
}

export interface ParsedOdpsImport {
  name: string;
  slug?: string;
  /** Names, the main one first. */
  domains: string[];
  description: string;
  intendedAudience: string;
  guidance: DataProductGuidance;
  tags: string[];
  supportChannel?: string;
  /** `classifyre.buildKind`; live query when not said. */
  buildKind: 'live_sql' | 'external';
  outputPorts: {
    portName: string;
    displayName: string;
    description: string;
    guidance: DataProductGuidance;
    sampleQueries: { title: string; sql: string }[];
    sqlDefinition?: string;
    /** An external port: the table by SQL name, and its columns. */
    external?: {
      targetTable: string;
      columns: string[];
      transformationUrl: string | null;
    };
  }[];
  warnings: string[];
  /** What the official schema has against the document. */
  problems: string[];
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const mappings = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter(
        (v): v is Record<string, unknown> =>
          Boolean(v) && typeof v === 'object' && !Array.isArray(v),
      )
    : [];

const customProperty = (owner: Record<string, unknown>, name: string) =>
  mappings(owner.customProperties).find((p) => p.property === name)?.value;

function guidanceFrom(value: unknown): DataProductGuidance {
  const context = (value ?? {}) as Record<string, unknown>;
  return parseGuidance({
    instructions: context.instructions,
    constraints: mappings(context.constraints).map((c) => c.constraint),
  });
}

/** Our own export lists every domain; the standard's field names one. */
function domainsOf(doc: Record<string, unknown>): string[] {
  const listed = customProperty(doc, 'classifyre.domains');
  const names = [
    text(doc.domain),
    ...(Array.isArray(listed) ? listed.map(text) : []),
  ].filter(Boolean);
  return names.length ? [...new Set(names)] : ['General'];
}

export function parseOdpsYaml(rawYaml: string): ParsedOdpsImport {
  let doc: unknown;
  try {
    doc = parse(rawYaml);
  } catch (err) {
    throw new Error(
      `Invalid ODPS YAML syntax: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new Error('ODPS document must be a YAML mapping.');
  }
  const obj = doc as Record<string, unknown>;
  if (obj.kind && obj.kind !== 'DataProduct') {
    const kind =
      typeof obj.kind === 'string' ? obj.kind : JSON.stringify(obj.kind);
    throw new Error(`Expected kind: DataProduct, got "${kind}".`);
  }
  const name = text(obj.name);
  if (!name) throw new Error('ODPS manifest is missing a required "name".');

  const description = (
    obj.description && typeof obj.description === 'object'
      ? obj.description
      : {}
  ) as Record<string, unknown>;
  const slug = text(customProperty(obj, 'classifyre.slug'));
  const supportChannel =
    text(mappings(obj.support)[0]?.channel) ||
    text(customProperty(obj, 'classifyre.supportChannel'));

  const warnings: string[] = [];
  const outputPorts: ParsedOdpsImport['outputPorts'] = [];
  for (const raw of mappings(obj.outputPorts)) {
    const portName = text(raw.name);
    if (!portName) {
      warnings.push('Skipped an Output Port missing a name.');
      continue;
    }
    const sqlDefinition = text(customProperty(raw, 'classifyre.sqlDefinition'));
    const targetTable = text(customProperty(raw, 'classifyre.targetTable'));
    const listed = customProperty(raw, 'classifyre.columns');
    const columns = Array.isArray(listed)
      ? listed.map(text).filter(Boolean)
      : [];
    const transformationUrl =
      text(
        mappings(raw.authoritativeDefinitions).find(
          (d) => d.type === 'transformationImplementation',
        )?.url,
      ) || null;
    outputPorts.push({
      portName,
      displayName:
        text(customProperty(raw, 'classifyre.displayName')) || portName,
      description: text(raw.description),
      guidance: guidanceFrom(raw.context),
      sampleQueries: mappings(
        (raw.context as Record<string, unknown> | undefined)
          ?.verifiedStatements,
      ).flatMap((s) =>
        text(s.question) && text(s.answer)
          ? [{ title: text(s.question), sql: text(s.answer) }]
          : [],
      ),
      ...(sqlDefinition ? { sqlDefinition } : {}),
      ...(targetTable && columns.length
        ? { external: { targetTable, columns, transformationUrl } }
        : {}),
    });
  }

  return {
    name,
    ...(slug ? { slug } : {}),
    domains: domainsOf(obj),
    description: text(description.purpose),
    intendedAudience: text(description.usage),
    guidance: guidanceFrom(obj.context),
    tags: Array.isArray(obj.tags)
      ? obj.tags.flatMap((t) => (text(t) ? [text(t)] : []))
      : [],
    ...(supportChannel ? { supportChannel } : {}),
    buildKind:
      // A workflow is not part of the document: what arrives is its table.
      ['external', 'workflow'].includes(
        text(customProperty(obj, 'classifyre.buildKind')) ?? '',
      )
        ? 'external'
        : 'live_sql',
    outputPorts,
    warnings,
    problems: validateOdps(doc),
  };
}
