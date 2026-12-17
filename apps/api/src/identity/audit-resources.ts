import { DATA_ROLE_KEYS } from './roles';

/**
 * What an audit event touched beyond its one entity, as plain strings the
 * trail can be filtered on (`audit_events.resources`, GIN-indexed):
 *
 * - `data`: anything about SQL over tables — a table read or export, a
 *   Data reader grant. The SQL page's Activity filters on it.
 * - `source:<id>`: reads of the source's tables, access given on the source
 *   or on one of its tables. The source's Data tab filters on it.
 * - `asset:<id>`: reads of that table, access given on it. The table's Data
 *   tab filters on it.
 * - `governance`: owners, stewards, descriptions and lifecycle of assets and
 *   sources (docs/prd/GOV-governed-data-assets.md R4). The Governance page
 *   filters on it.
 * - `connection:<id>`: a SQL connection — given, revealed, revoked, blocked,
 *   and every table read through it (docs/prd/DQ-data-query.md §5.7).
 * - `data_product:<product id>` & `output_port:<backing asset id>`: an input
 *   table read through a Data Product Output Port (RFC-DP-001).
 *
 * One vocabulary for both writers (the per-table reads in query-run.service
 * and the grant changes in audit.interceptor) and the one reader (the
 * `resource` filter of GET /audit-events).
 */
export const DATA_RESOURCE = 'data';
export const GOVERNANCE_RESOURCE = 'governance';

export function sourceResource(sourceId: string): string {
  return `source:${sourceId}`;
}

export function assetResource(assetId: string): string {
  return `asset:${assetId}`;
}

/** A Data Product (RFC-DP-001): set on reads of its inputs and product events. */
export function dataProductResource(dataProductId: string): string {
  return `data_product:${dataProductId}`;
}

/** An Output Port (RFC-DP-001): set on reads of its inputs made through it. */
export function outputPortResource(backingAssetId: string): string {
  return `output_port:${backingAssetId}`;
}

export function connectionResource(connectionId: string): string {
  return `connection:${connectionId}`;
}

/** A table read or export: the data area, the table, and its source. */
export function tableReadResources(table: {
  assetId: string;
  sourceId?: string | null;
  connectionId?: string | null;
}): string[] {
  return [
    DATA_RESOURCE,
    assetResource(table.assetId),
    ...(table.sourceId ? [sourceResource(table.sourceId)] : []),
    ...(table.connectionId ? [connectionResource(table.connectionId)] : []),
  ];
}

/**
 * A grant given or removed. Resource scopes carry `<workspaceId>/<id>`; a
 * table grant also names the table's source (`sourceId` on the grant view),
 * so the source's Activity shows access given on any of its tables.
 */
export function grantResources(grant: {
  roleKey?: unknown;
  scopeType?: unknown;
  scopeId?: unknown;
  sourceId?: unknown;
}): string[] {
  const out: string[] = [];
  if (
    typeof grant.roleKey === 'string' &&
    DATA_ROLE_KEYS.includes(grant.roleKey)
  )
    out.push(DATA_RESOURCE);
  const resourceId =
    typeof grant.scopeId === 'string'
      ? grant.scopeId.split('/').slice(1).join('/')
      : '';
  if (resourceId && grant.scopeType === 'source') {
    out.push(sourceResource(resourceId));
  }
  if (resourceId && grant.scopeType === 'asset') {
    out.push(assetResource(resourceId));
    if (typeof grant.sourceId === 'string' && grant.sourceId) {
      out.push(sourceResource(grant.sourceId));
    }
  }
  return out;
}

/** A governance change on an asset (with its source) or on a source. */
export function governanceResources(target: {
  assetId?: string | null;
  sourceId?: string | null;
}): string[] {
  return [
    GOVERNANCE_RESOURCE,
    ...(target.assetId ? [assetResource(target.assetId)] : []),
    ...(target.sourceId ? [sourceResource(target.sourceId)] : []),
  ];
}

const MAX_RESOURCES = 100;

/** The `resource` filter of GET /audit-events: one entry, or several by comma. */
export function resourceList(value: string | undefined): string[] {
  const entries = (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  return [...new Set(entries)].slice(0, MAX_RESOURCES);
}
