/**
 * The API's 401 codes for people who are signed in but refused in a way that
 * renewing their session would not change. `/auth/no-tenant/` says why and
 * what to do; every other code renews the session or goes to sign-in.
 *
 * Used in the browser and on the server, so nothing server-only here.
 */
export const REFUSED_REASONS = [
  "NO_TENANT",
  "CHOOSE_TENANT",
  "TENANT_SUSPENDED",
  "TENANT_DELETED",
  "TENANT_REPLACED",
  "DIRECTORY_SIGN_IN_REQUIRED",
] as const;

export type RefusedReason = (typeof REFUSED_REASONS)[number];

export function isRefusedReason(code: unknown): code is RefusedReason {
  return (REFUSED_REASONS as readonly unknown[]).includes(code);
}
