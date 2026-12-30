import type { ScanFailureReason } from '../incidents/incident-rules';

export interface KnownScanError {
  reason: ScanFailureReason;
  /** What went wrong in our words; never what the source answered. */
  message: string;
}

const KNOWN: ReadonlyArray<KnownScanError & { signs: RegExp }> = [
  {
    // Before "access denied", which MySQL also says to a wrong password.
    reason: 'sign_in',
    signs:
      /\b401\b|unauthorized|invalid[_ ]token|authentication failed|invalid credentials|invalid_client|login failed|access denied for user|incorrect username or password|invalidaccesskeyid|signaturedoesnotmatch/,
    message: 'Authentication failed — check the source credentials.',
  },
  {
    reason: 'unreachable',
    signs:
      /econnrefused|enotfound|ehostunreach|enetunreach|connect etimedout|\bnetwork\b|connection refused|connection reset|no route to host|could not translate host name|name or service not known|nodename nor servname|name resolution|failed to resolve|failed to establish a new connection/,
    message: 'Could not reach the source — check network connectivity.',
  },
  {
    reason: 'access_denied',
    signs:
      /\b403\b|forbidden|permission denied|access ?denied|insufficient privilege|not authorized/,
    message: 'Access denied — the configured account lacks permission.',
  },
  {
    reason: 'rate_limited',
    signs: /\b429\b|rate limit|too many requests/,
    message:
      'Rate limited by the source API — will retry on next scheduled run.',
  },
  {
    reason: 'timeout',
    signs: /timeout|timed out|etimedout/,
    message: 'Scan timed out — the source may be slow or unresponsive.',
  },
  {
    reason: 'certificate',
    signs: /\bssl\b|ssl_?error|certificate/,
    message:
      'SSL/TLS error — check the source URL and certificate configuration.',
  },
];

/** What a scan's error means, when we know it; the first match wins. */
export function knownScanError(
  raw: string | null | undefined,
): KnownScanError | null {
  const lower = (raw ?? '').toLowerCase();
  const known = KNOWN.find(({ signs }) => signs.test(lower));
  return known ? { reason: known.reason, message: known.message } : null;
}
