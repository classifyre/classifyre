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
 * Whether the person must sign in through their directory again. Never for an
 * account of the identity server itself, which is changed there directly.
 *
 * - **Which directories.** Recorded ones count next to current links (a link
 *   is recorded when it is first seen): people can unlink a directory
 *   themselves, and must not get out of the limit that way. Only an operator
 *   can delete a provider, which ends it for good.
 * - **Which of them decide.** The tenant's own, when the person uses one: one
 *   recent sign-in through any of those is enough. When none is known to be
 *   the tenant's, nothing says which one speaks for the company, so *every*
 *   one must have let them in recently. Otherwise another company's
 *   directory, or a social sign-in, could keep in someone who has left.
 */
export function directorySignInDue(input: {
  linked: Iterable<string>;
  /** Last sign-in by alias; a link that was only seen has a date long past. */
  signIns: ReadonlyMap<string, Date>;
  /** Alias → the organizations it belongs to; null when they cannot be read. */
  providers: ReadonlyMap<string, ReadonlySet<string>> | null;
  /** Null outside any tenant (the Platform page). */
  orgId: string | null;
  maxAgeMs: number;
}): boolean {
  const { signIns, providers, orgId } = input;
  const known = new Set([...input.linked, ...signIns.keys()]);
  known.delete(BEFORE_RECORDING);
  const directories = providers
    ? [...known].filter((alias) => providers.has(alias))
    : [...known];
  if (!directories.length) return false;

  const own = directories.filter(
    (alias) => orgId !== null && providers?.get(alias)?.has(orgId),
  );
  const baseline = signIns.get(BEFORE_RECORDING)?.getTime() ?? 0;
  const lastSignIn = (alias: string) =>
    Math.max(baseline, signIns.get(alias)?.getTime() ?? 0);
  const vouchedAt = own.length
    ? Math.max(...own.map(lastSignIn))
    : Math.min(...directories.map(lastSignIn));
  return Date.now() - vouchedAt > input.maxAgeMs;
}
