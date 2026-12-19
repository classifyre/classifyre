/**
 * What a SQL connection narrows its person's access to (docs/prd/DQ §5.7),
 * set in CLS by the SQL gateway for the session's requests. A connection is
 * a channel, not a right: it never widens what the person may read.
 */
export const CLS_CONNECTION_SCOPE = 'classifyre:connectionScope';

/** Sources, tables, and Data Products, by id: what a scope, block list or opening names. */
export interface ScopeIds {
  sourceIds: string[];
  assetIds: string[];
  dataProductIds?: string[];
}

export interface ConnectionScope {
  /** Empty both = everything the person may read (that is open). */
  sourceIds: string[];
  assetIds: string[];
  /** An owner's or steward's blocks on their source or table. */
  blockedSourceIds: string[];
  blockedAssetIds: string[];
  /**
   * What the workspace opened to SQL connections (opt-in): a table is
   * reachable when it or its source is open, unless the table itself has an
   * explicit closed override (`closedAssetIds`).
   */
  openSourceIds: string[];
  openAssetIds: string[];
  /** Tables explicitly closed to SQL connections, overriding an open source. */
  closedAssetIds?: string[];
}

/** Whether a table is open to SQL connections at all (respecting per-table overrides). */
export function isOpenToConnections(
  open: {
    openSourceIds: readonly string[];
    openAssetIds: readonly string[];
    closedAssetIds?: readonly string[];
  },
  table: { assetId: string; sourceId: string },
): boolean {
  if (open.closedAssetIds?.includes(table.assetId)) return false;
  return (
    open.openAssetIds.includes(table.assetId) ||
    open.openSourceIds.includes(table.sourceId)
  );
}

/**
 * Whether a table is open to SQL connections and not blocked for this one,
 * whatever the connection names: what a Data Product Output Port's Input Port
 * must be to be read over a connection (RFC-DP-001), since the reader names
 * the Output Port, not its Input Ports.
 */
export function openAndUnblocked(
  scope: ConnectionScope,
  table: { assetId: string; sourceId: string },
): boolean {
  return (
    isOpenToConnections(scope, table) &&
    !scope.blockedAssetIds.includes(table.assetId) &&
    !scope.blockedSourceIds.includes(table.sourceId)
  );
}

/** Whether a table the person may read is also reachable through the connection. */
export function connectionAllows(
  scope: ConnectionScope | undefined | null,
  table: { assetId: string; sourceId: string },
): boolean {
  if (!scope) return true;
  if (!openAndUnblocked(scope, table)) return false;
  if (!scope.sourceIds.length && !scope.assetIds.length) return true;
  return (
    scope.sourceIds.includes(table.sourceId) ||
    scope.assetIds.includes(table.assetId)
  );
}
