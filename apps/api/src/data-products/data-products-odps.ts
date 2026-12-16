import { parse, stringify } from 'yaml';

export interface OdpsTeamMember {
  username: string;
  role: 'owner' | 'steward';
}

export interface OdpsSupportEntry {
  channel: string;
  url?: string;
}

export interface OdpsInputPort {
  id: string;
  name: string;
  type: 'catalog_asset' | 'upstream_output_port' | 'declared_external';
  contractId?: string;
  externalRefUri?: string;
}

export interface OdpsOutputPort {
  id: string;
  name: string;
  displayName?: string;
  description?: string;
  type:
    'sql_dataset' | 'governed_table' | 'materialized_table' | 'external_share';
  version: string;
  contractId: string;
  server: {
    type: 'postgresql';
    environment: string;
    schema: string;
    table: string;
  };
  customProperties?: { property: string; value: unknown }[];
}

export interface OdpsManifest {
  apiVersion: 'v1.0.0';
  kind: 'DataProduct';
  id: string;
  name: string;
  status: string;
  domain: string;
  version: string;
  description: {
    purpose: string;
    limitations?: string;
    usage?: string;
  };
  tags?: string[];
  team?: OdpsTeamMember[];
  support?: OdpsSupportEntry[];
  inputPorts: OdpsInputPort[];
  outputPorts: OdpsOutputPort[];
  customProperties?: { property: string; value: unknown }[];
}

/**
 * Build a canonical Bitol ODPS v1.0 manifest for a Data Product (RFC-DP-001 §9),
 * linking each Output Port's `contractId` directly to its backing Asset ODCS UUID.
 */
export function buildOdpsManifest(input: {
  id: string;
  slug: string;
  name: string;
  domain: string;
  lifecycleStatus: string;
  badge: string;
  healthStatus: string;
  version: string;
  description: string;
  intendedAudience?: string;
  slaMetadata?: Record<string, unknown>;
  tags: string[];
  ownerName: string;
  stewardNames: string[];
  inputPorts: {
    id: string;
    name: string;
    inputKind: string;
    sourceAssetId?: string | null;
    externalRefUri?: string | null;
  }[];
  outputPorts: {
    id: string;
    portName: string;
    displayName: string;
    description: string;
    portType: string;
    revision: number;
    backingAssetId: string;
    sqlDefinition?: string | null;
    sourceAssetSqlName?: string | null;
    selectedColumns?: string[];
  }[];
}): OdpsManifest {
  const supportChannel =
    typeof input.slaMetadata?.supportChannel === 'string' &&
    input.slaMetadata.supportChannel.trim()
      ? input.slaMetadata.supportChannel.trim()
      : null;

  return {
    apiVersion: 'v1.0.0',
    kind: 'DataProduct',
    id: input.id,
    name: input.name,
    status: input.lifecycleStatus,
    domain: input.domain,
    version: input.version,
    description: {
      purpose: input.description || input.name,
      ...(input.intendedAudience ? { usage: input.intendedAudience } : {}),
      limitations:
        'Live SQL execution bounded by workspace query limits; PII columns deterministically masked under strict-floor inheritance.',
    },
    ...(input.tags.length ? { tags: input.tags } : {}),
    team: [
      { username: input.ownerName, role: 'owner' },
      ...input.stewardNames.map((username) => ({
        username,
        role: 'steward' as const,
      })),
    ],
    ...(supportChannel ? { support: [{ channel: supportChannel }] } : {}),
    inputPorts: input.inputPorts.map((ip, idx) => ({
      id: ip.id || `ip-${idx + 1}`,
      name: ip.name,
      type:
        ip.inputKind === 'upstream_output_port'
          ? 'upstream_output_port'
          : ip.inputKind === 'declared_external'
            ? 'declared_external'
            : 'catalog_asset',
      ...(ip.sourceAssetId ? { contractId: ip.sourceAssetId } : {}),
      ...(ip.externalRefUri ? { externalRefUri: ip.externalRefUri } : {}),
    })),
    outputPorts: input.outputPorts.map((op, idx) => ({
      id: op.id || `op-${idx + 1}`,
      name: op.portName,
      displayName: op.displayName,
      ...(op.description ? { description: op.description } : {}),
      type: op.portType === 'governed_table' ? 'governed_table' : 'sql_dataset',
      version: String(op.revision),
      contractId: op.backingAssetId,
      server: {
        type: 'postgresql',
        environment: 'prod',
        schema: `products.${input.slug}`,
        table: op.portName,
      },
      customProperties: [
        ...(op.sqlDefinition
          ? [{ property: 'classifyre.sqlDefinition', value: op.sqlDefinition }]
          : []),
        ...(op.sourceAssetSqlName
          ? [
              {
                property: 'classifyre.sourceAsset',
                value: op.sourceAssetSqlName,
              },
            ]
          : []),
        ...(op.selectedColumns?.length
          ? [
              {
                property: 'classifyre.selectedColumns',
                value: op.selectedColumns,
              },
            ]
          : []),
      ],
    })),
    customProperties: [
      { property: 'classifyre.slug', value: input.slug },
      { property: 'classifyre.badge', value: input.badge },
      { property: 'classifyre.healthStatus', value: input.healthStatus },
      { property: 'classifyre.strictFloorMasking', value: true },
    ],
  };
}

export function serializeOdpsYaml(manifest: OdpsManifest): string {
  return stringify(manifest, { lineWidth: 120 });
}

export interface ParsedOdpsImport {
  name: string;
  slug?: string;
  domain: string;
  description: string;
  intendedAudience: string;
  tags: string[];
  supportChannel?: string;
  outputPorts: {
    portName: string;
    displayName: string;
    description: string;
    portType: 'live_sql' | 'governed_table';
    sqlDefinition?: string;
    sourceAssetSqlName?: string;
    selectedColumns?: string[];
  }[];
  warnings: string[];
}

export function parseOdpsYaml(rawYaml: string): ParsedOdpsImport {
  let doc: unknown;
  try {
    doc = parse(rawYaml);
  } catch (err) {
    throw new Error(
      `Invalid ODPS YAML syntax: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (!doc || typeof doc !== 'object') {
    throw new Error('ODPS document must be a YAML mapping.');
  }
  const obj = doc as Record<string, unknown>;
  if (obj.kind && obj.kind !== 'DataProduct') {
    const kindStr =
      typeof obj.kind === 'string' ? obj.kind : JSON.stringify(obj.kind);
    throw new Error(`Expected kind: DataProduct, got "${kindStr}".`);
  }
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) throw new Error('ODPS manifest is missing a required "name".');
  const domain =
    typeof obj.domain === 'string' && obj.domain.trim()
      ? obj.domain.trim()
      : 'general';

  const descObj =
    obj.description && typeof obj.description === 'object'
      ? (obj.description as Record<string, unknown>)
      : null;
  const description =
    typeof obj.description === 'string'
      ? obj.description.trim()
      : typeof descObj?.purpose === 'string'
        ? descObj.purpose.trim()
        : '';
  const intendedAudience =
    typeof descObj?.usage === 'string' ? descObj.usage.trim() : '';

  const tags = Array.isArray(obj.tags)
    ? obj.tags.filter(
        (t): t is string => typeof t === 'string' && Boolean(t.trim()),
      )
    : [];

  const customProps = Array.isArray(obj.customProperties)
    ? (obj.customProperties as Record<string, unknown>[])
    : [];
  const slugProp = customProps.find((p) => p?.property === 'classifyre.slug');
  const slug =
    typeof slugProp?.value === 'string' && slugProp.value.trim()
      ? slugProp.value.trim()
      : undefined;

  const supportArr = Array.isArray(obj.support)
    ? (obj.support as Record<string, unknown>[])
    : [];
  const supportChannel =
    typeof supportArr[0]?.channel === 'string'
      ? supportArr[0].channel.trim()
      : undefined;

  const warnings: string[] = [];
  const rawPorts = Array.isArray(obj.outputPorts)
    ? (obj.outputPorts as Record<string, unknown>[])
    : [];
  const outputPorts: ParsedOdpsImport['outputPorts'] = [];

  for (const raw of rawPorts) {
    if (!raw || typeof raw !== 'object') continue;
    const portName = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!portName) {
      warnings.push('Skipped an Output Port missing a name.');
      continue;
    }
    const portProps = Array.isArray(raw.customProperties)
      ? (raw.customProperties as Record<string, unknown>[])
      : [];
    const propOf = (key: string) =>
      portProps.find((p) => p?.property === key)?.value;
    const sqlDefinition =
      typeof propOf('classifyre.sqlDefinition') === 'string'
        ? (propOf('classifyre.sqlDefinition') as string)
        : undefined;
    const sourceAssetSqlName =
      typeof propOf('classifyre.sourceAsset') === 'string'
        ? (propOf('classifyre.sourceAsset') as string)
        : undefined;
    const selectedColumns = Array.isArray(propOf('classifyre.selectedColumns'))
      ? (propOf('classifyre.selectedColumns') as unknown[]).filter(
          (c): c is string => typeof c === 'string',
        )
      : undefined;
    const portType: 'live_sql' | 'governed_table' =
      raw.type === 'governed_table' || (!sqlDefinition && sourceAssetSqlName)
        ? 'governed_table'
        : 'live_sql';
    outputPorts.push({
      portName,
      displayName:
        typeof raw.displayName === 'string' && raw.displayName.trim()
          ? raw.displayName.trim()
          : portName,
      description:
        typeof raw.description === 'string' ? raw.description.trim() : '',
      portType,
      ...(sqlDefinition ? { sqlDefinition } : {}),
      ...(sourceAssetSqlName ? { sourceAssetSqlName } : {}),
      ...(selectedColumns?.length ? { selectedColumns } : {}),
    });
  }

  return {
    name,
    ...(slug ? { slug } : {}),
    domain,
    description,
    intendedAudience,
    tags,
    ...(supportChannel ? { supportChannel } : {}),
    outputPorts,
    warnings,
  };
}
