import * as crypto from 'node:crypto';
import { Webhook } from 'standardwebhooks';

/**
 * Signing per the Standard Webhooks specification
 * (https://www.standardwebhooks.com): HMAC-SHA256 over
 * `<webhook-id>.<webhook-timestamp>.<body>`, sent as
 * `webhook-signature: v1,<base64>`. Receivers verify with the official
 * libraries for their language and the endpoint's `whsec_` secret.
 */

export const SECRET_PREFIX = 'whsec_';

/** A new signing secret: 32 random bytes, `whsec_<base64>`. */
export function newSigningSecret(): string {
  return `${SECRET_PREFIX}${crypto.randomBytes(32).toString('base64')}`;
}

/** What a secret looks like in lists: the prefix and its last characters. */
export function secretPreview(secret: string): string {
  return `${SECRET_PREFIX}…${secret.slice(-4)}`;
}

/**
 * The encrypted secrets that sign an endpoint's deliveries now: its secret,
 * and during a rotation's grace period the one before it.
 */
export function signingSecrets(
  endpoint: {
    secretEnc: string;
    previousSecretEnc: string | null;
    previousSecretExpiresAt: Date | null;
  },
  now: number = Date.now(),
): { current: string; previous: string | null } {
  const previousLive =
    endpoint.previousSecretEnc !== null &&
    endpoint.previousSecretExpiresAt !== null &&
    endpoint.previousSecretExpiresAt.getTime() > now;
  return {
    current: endpoint.secretEnc,
    previous: previousLive ? endpoint.previousSecretEnc : null,
  };
}

export interface SignedHeaders {
  'webhook-id': string;
  'webhook-timestamp': string;
  'webhook-signature': string;
}

/**
 * The three Standard Webhooks headers for one try. Every try is signed
 * afresh, with its own timestamp. During a rotation the old secret signs too:
 * the header then carries two signatures, and a receiver holding either
 * secret accepts it.
 */
export function signDelivery(input: {
  messageId: string;
  body: string;
  secrets: string[];
  at?: Date;
}): SignedHeaders {
  const at = input.at ?? new Date();
  const signatures = input.secrets.map((secret) =>
    new Webhook(secret).sign(input.messageId, at, input.body),
  );
  return {
    'webhook-id': input.messageId,
    'webhook-timestamp': String(Math.floor(at.getTime() / 1000)),
    'webhook-signature': signatures.join(' '),
  };
}
