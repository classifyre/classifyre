import type { ScanFailureReason } from '../incidents/incident-rules';

export interface KnownScanError {
  reason: ScanFailureReason;
  /** What went wrong in our words; never what the source answered. */
  message: string;
}

const KNOWN: ReadonlyArray<KnownScanError & { signs: readonly string[] }> = [
  {
    reason: 'unreachable',
    signs: ['econnrefused', 'enotfound', 'connect etimedout', 'network'],
    message: 'Could not reach the source — check network connectivity.',
  },
  {
    reason: 'sign_in',
    signs: [
      '401',
      'unauthorized',
      'invalid_token',
      'invalid token',
      'authentication failed',
      'invalid credentials',
    ],
    message: 'Authentication failed — check the source credentials.',
  },
  {
    reason: 'access_denied',
    signs: ['403', 'forbidden'],
    message: 'Access denied — the configured account lacks permission.',
  },
  {
    reason: 'rate_limited',
    signs: ['429', 'rate limit'],
    message:
      'Rate limited by the source API — will retry on next scheduled run.',
  },
  {
    reason: 'timeout',
    signs: ['timeout', 'etimedout'],
    message: 'Scan timed out — the source may be slow or unresponsive.',
  },
  {
    reason: 'certificate',
    signs: ['ssl', 'certificate'],
    message:
      'SSL/TLS error — check the source URL and certificate configuration.',
  },
];

/** What a scan's error means, when we know it; the first match wins. */
export function knownScanError(
  raw: string | null | undefined,
): KnownScanError | null {
  const lower = (raw ?? '').toLowerCase();
  const known = KNOWN.find(({ signs }) => signs.some((s) => lower.includes(s)));
  return known ? { reason: known.reason, message: known.message } : null;
}
