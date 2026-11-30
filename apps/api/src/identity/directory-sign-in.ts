/**
 * How long someone from a company directory keeps access after they last
 * signed in through it (docs/prd/IAM-access-management.md §9.4).
 *
 * The identity server only hears from a directory when the person signs in.
 * Someone removed, disabled or deleted there has no reason to do that again,
 * so their account and groups stay as they were. SQL connections and MCP
 * tokens need no sign-in and would go on working. This limit ends them, and
 * the app, unless the directory has let the person in recently.
 */

/**
 * Stands for any directory: when a person was last seen before sign-ins were
 * recorded, written once on upgrade so nobody is cut off by the upgrade.
 * Keycloak aliases cannot contain it.
 */
export const BEFORE_RECORDING = '*';

/**
 * The directories that may vouch for the person in a tenant; none for an
 * account of the identity server itself, which is changed there directly.
 *
 * Recorded sign-ins count next to current links: people can unlink a
 * directory themselves, and must not get out of the limit that way. Only an
 * operator can delete a provider, which ends it for good.
 *
 * The tenant's own directories come first: one company's directory, or a
 * social sign-in, must not keep someone in another company's tenant.
 */
export function vouchingDirectories(input: {
  linked: Iterable<string>;
  recorded: Iterable<string>;
  /** Alias → the organizations it belongs to; null when they cannot be read. */
  providers: ReadonlyMap<string, ReadonlySet<string>> | null;
  /** Null outside any tenant (the Platform page). */
  orgId: string | null;
}): string[] {
  const { providers, orgId } = input;
  const known = new Set([...input.linked, ...input.recorded]);
  known.delete(BEFORE_RECORDING);
  if (!providers) return [...known];
  const existing = [...known].filter((alias) => providers.has(alias));
  const ofTenant = orgId
    ? existing.filter((alias) => providers.get(alias)?.has(orgId))
    : [];
  return ofTenant.length ? ofTenant : existing;
}

/** Whether none of the directories has let the person in recently enough. */
export function directorySignInDue(
  directories: readonly string[],
  signIns: ReadonlyMap<string, Date>,
  maxAgeMs: number,
): boolean {
  if (!directories.length) return false;
  const latest = Math.max(
    0,
    ...[...directories, BEFORE_RECORDING].map(
      (alias) => signIns.get(alias)?.getTime() ?? 0,
    ),
  );
  return Date.now() - latest > maxAgeMs;
}
