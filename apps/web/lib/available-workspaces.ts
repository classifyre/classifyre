import type { Namespace } from "@workspace/api-client";

/** What the registry lists for the person asking: the workspaces they can see. */
export type AvailableWorkspace = Pick<Namespace, "id" | "slug">;

/**
 * Whether something remembered about a workspace — an entry of the "recently
 * opened" row, a tab of the workspace strip — still points at a workspace the
 * person can reach. One rule for both, so they cannot disagree.
 *
 * It matches by id, or by slug where the record has one: the slug covers
 * records written before they stored an id, the id covers a rename that
 * changed the slug after the record was made.
 */
export function isWorkspaceAvailable(
  item: { id: string; slug?: string },
  available: readonly AvailableWorkspace[],
): boolean {
  return available.some(
    (workspace) =>
      workspace.id === item.id ||
      (item.slug !== undefined && workspace.slug === item.slug),
  );
}

/** The remembered workspaces that are still available, in their order. */
export function filterAvailableWorkspaces<T extends { id: string; slug?: string }>(
  items: readonly T[],
  available: readonly AvailableWorkspace[],
): T[] {
  const ids = new Set(available.map((workspace) => workspace.id));
  const slugs = new Set(available.map((workspace) => workspace.slug));
  return items.filter(
    (item) =>
      ids.has(item.id) || (item.slug !== undefined && slugs.has(item.slug)),
  );
}
