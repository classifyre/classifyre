/**
 * Who a browser session belongs to, for keeping per-person state (the
 * workspaces someone opened last, their open workspace tabs) apart in browser
 * storage.
 *
 * Server-only. It reads the identity claims out of the session cookies the
 * sign-in flow set. Nothing is verified here: the answer only names a storage
 * bucket, and the API checks the same token on every request it is used for.
 */

interface Claims {
  sub?: unknown;
  organization?: unknown;
}

function claimsOf(token: string | undefined): Claims | null {
  if (!token) return null;
  try {
    const payload: unknown = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
    return payload && typeof payload === "object" ? (payload as Claims) : null;
  } catch {
    return null;
  }
}

/** The single organization (tenant) a token was issued for, as the API reads it. */
function tenantOf(claim: unknown): string | null {
  const aliases = Array.isArray(claim)
    ? claim.filter((value): value is string => typeof value === "string")
    : claim && typeof claim === "object"
      ? Object.keys(claim)
      : [];
  return aliases.length === 1 ? (aliases[0] ?? null) : null;
}

/**
 * `<subject>` or `<subject>@<tenant>` from the first token that carries a
 * subject (the tenant from the first that names exactly one), or null when
 * nobody is signed in. A person in several organizations keeps one list per
 * organization: their workspaces are different ones.
 */
export function userScopeFromTokens(
  tokens: ReadonlyArray<string | undefined>,
): string | null {
  const claims = tokens.map(claimsOf);
  const sub = claims
    .map((c) => c?.sub)
    .find((value): value is string => typeof value === "string" && value !== "");
  if (!sub) return null;
  const tenant = claims.map((c) => tenantOf(c?.organization)).find(Boolean);
  return tenant ? `${sub}@${tenant}` : sub;
}
