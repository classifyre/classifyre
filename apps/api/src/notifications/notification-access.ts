import type { ResourceGrants } from '../identity/access-policy';
import type { Capability } from '../identity/capabilities';

/** What one person may do in a workspace, as far as notifications care. */
export interface PersonAccess {
  capabilities: ReadonlySet<Capability>;
  /** Single tables and sources whose data they were given (`data.query`). */
  open: ResourceGrants;
}

/** What a notification or a bell is about; the source also of an asset. */
export interface SeenSubject {
  assetId?: string | null;
  sourceId?: string | null;
}

/**
 * Whether someone may hear about `subject`, one rule for the bell, the
 * preferences and the delivery: with the capability to see such things, or
 * because they may read its data, everywhere or in this very table or source.
 */
export function maySeeSubject(
  { capabilities, open }: PersonAccess,
  view: Capability | null,
  { assetId, sourceId }: SeenSubject,
): boolean {
  if (!view || capabilities.has(view)) return true;
  if (view !== 'asset.view' && view !== 'source.view') return false;
  if (capabilities.has('data.query')) return true;
  if (sourceId && open.sourceIds.includes(sourceId)) return true;
  return view === 'asset.view' && !!assetId && open.assetIds.includes(assetId);
}

/** Whether there is anything of the kind they may hear about. */
export function maySeeAny(
  access: PersonAccess,
  view: Capability | null,
): boolean {
  return maySeeSubject(access, view, {
    assetId: access.open.assetIds[0],
    sourceId: access.open.sourceIds[0],
  });
}
