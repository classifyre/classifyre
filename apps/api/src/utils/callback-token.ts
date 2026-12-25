import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * The token of one run (a query, a workflow), which its job answers with. The
 * job gets the token, the database keeps only its hash.
 */
export function newCallbackToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashCallbackToken(token) };
}

export function hashCallbackToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Whether `token` is the one `hash` was made from; never without a hash. */
export function isCallbackToken(
  hash: string | null | undefined,
  token: string | null | undefined,
): boolean {
  if (!hash || !token) return false;
  const expected = Buffer.from(hash);
  const given = Buffer.from(hashCallbackToken(token));
  return expected.length === given.length && timingSafeEqual(expected, given);
}
