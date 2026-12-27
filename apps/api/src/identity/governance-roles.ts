/**
 * Who answers for a source or an asset (docs/prd/GOV-governed-data-assets.md
 * §4), free of the database. Here, not in `governance`: access requests and
 * notifications ask it too, and must not depend on that module.
 */
export type GovernanceRoleKind = 'OWNER' | 'STEWARD' | 'CUSTODIAN';
export type GovernanceScopeKind = 'SOURCE' | 'ASSET';

export const GOVERNANCE_ROLES: readonly GovernanceRoleKind[] = [
  'OWNER',
  'STEWARD',
  'CUSTODIAN',
];

export interface RoleRow {
  id: string;
  scopeType: GovernanceScopeKind;
  scopeId: string;
  role: GovernanceRoleKind;
  principalRef: string;
  dateIn: Date;
  dateOut: Date | null;
  replacedByRef: string | null;
  assignedBy: string | null;
  removedBy: string | null;
}

export interface EffectiveRole extends RoleRow {
  /** Set on the asset's source, not on the asset (R2). */
  inherited: boolean;
}

const isOpen = (row: RoleRow) => row.dateOut === null;

/**
 * The roles that apply to an asset (R2): per kind, the asset's own open rows,
 * or else its source's, marked inherited. An asset that names its own steward
 * no longer shows the source's stewards.
 */
export function effectiveRoles(
  assetRows: readonly RoleRow[],
  sourceRows: readonly RoleRow[],
): EffectiveRole[] {
  const out: EffectiveRole[] = [];
  for (const kind of GOVERNANCE_ROLES) {
    const own = assetRows.filter((row) => row.role === kind && isOpen(row));
    const rows = own.length
      ? own.map((row) => ({ ...row, inherited: false }))
      : sourceRows
          .filter((row) => row.role === kind && isOpen(row))
          .map((row) => ({ ...row, inherited: true }));
    out.push(...rows.sort((a, b) => a.dateIn.getTime() - b.dateIn.getTime()));
  }
  return out;
}
