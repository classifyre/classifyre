import type { DataConnection, DataConnectionBlock } from '@prisma/client';
import type { ConnectionStatus } from './data-connection.dto';
import type { ConnectionScope, ScopeIds } from '../data-query/connection-scope';
import { trimBothOf } from '../utils/trim-ends';

export type ConnectionRow = DataConnection & { blocks: DataConnectionBlock[] };

/** Exposure or block rows, as stored: what a scope type and id point at. */
interface ScopedRow {
  scopeType: 'SOURCE' | 'ASSET';
  scopeId: string;
}

/** Exposure rows may explicitly close an asset (`open: false`) to override its source. */
export interface ExposureRow extends ScopedRow {
  open?: boolean;
}

/** `source:<id>` / `asset:<id>` / `data_product:<id>` items, deduplicated. */
export function parseScope(items: readonly string[] | undefined): ScopeIds {
  const sourceIds: string[] = [];
  const assetIds: string[] = [];
  const dataProductIds: string[] = [];
  for (const item of items ?? []) {
    if (typeof item !== 'string') continue;
    const [type, id] = item.split(':');
    if (!id) continue;
    if (type === 'source') sourceIds.push(id.toLowerCase());
    if (type === 'asset') assetIds.push(id.toLowerCase());
    if (type === 'data_product') dataProductIds.push(id.toLowerCase());
  }
  return {
    sourceIds: [...new Set(sourceIds)],
    assetIds: [...new Set(assetIds)],
    ...(dataProductIds.length
      ? { dataProductIds: [...new Set(dataProductIds)] }
      : {}),
  };
}

/** A scope that names nothing: everything its person may query (that is open). */
export function isEverything(scope: ScopeIds): boolean {
  return (
    scope.sourceIds.length === 0 &&
    scope.assetIds.length === 0 &&
    (scope.dataProductIds?.length ?? 0) === 0
  );
}

/** Rows of one kind, split into source ids and table ids. */
export function splitScoped(rows: readonly ScopedRow[]): ScopeIds {
  return {
    sourceIds: rows
      .filter((r) => r.scopeType === 'SOURCE')
      .map((r) => r.scopeId),
    assetIds: rows.filter((r) => r.scopeType === 'ASSET').map((r) => r.scopeId),
  };
}

/** Exposure rows split into open sources, open tables, and explicitly closed table overrides. */
export function splitExposures(rows: readonly ExposureRow[]): {
  openSourceIds: string[];
  openAssetIds: string[];
  closedAssetIds: string[];
} {
  return {
    openSourceIds: rows
      .filter((r) => r.scopeType === 'SOURCE' && r.open !== false)
      .map((r) => r.scopeId),
    openAssetIds: rows
      .filter((r) => r.scopeType === 'ASSET' && r.open !== false)
      .map((r) => r.scopeId),
    closedAssetIds: rows
      .filter((r) => r.scopeType === 'ASSET' && r.open === false)
      .map((r) => r.scopeId),
  };
}

/** A connection's whole scope: what it names, its blocks, and what is open. */
export function connectionScopeOf(
  row: Pick<ConnectionRow, 'scopeSourceIds' | 'scopeAssetIds' | 'blocks'>,
  exposures: readonly ExposureRow[],
): ConnectionScope {
  const blocked = splitScoped(row.blocks);
  const { openSourceIds, openAssetIds, closedAssetIds } =
    splitExposures(exposures);
  return {
    sourceIds: row.scopeSourceIds,
    assetIds: row.scopeAssetIds,
    blockedSourceIds: blocked.sourceIds,
    blockedAssetIds: blocked.assetIds,
    openSourceIds,
    openAssetIds,
    closedAssetIds,
  };
}

export function connectionStatus(
  row: Pick<DataConnection, 'revokedAt' | 'expiresAt' | 'scramStoredKey'>,
  now = new Date(),
): ConnectionStatus {
  if (row.revokedAt) return 'revoked';
  if (row.expiresAt <= now) return 'expired';
  if (!row.scramStoredKey) return 'pending';
  return 'active';
}

/** Lower-case letters, digits and `_`: a name every tool takes unquoted. */
export function usernamePart(text: string): string {
  const name = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
  return trimBothOf(name, /_/).slice(0, 24);
}
