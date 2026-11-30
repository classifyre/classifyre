import { createPublicKey, verify, webcrypto, type KeyObject } from 'crypto';

type JsonWebKey = webcrypto.JsonWebKey;

export interface VerifiedClaims {
  sub: string;
  iss: string;
  exp: number;
  /** Organization aliases the token is for (`organization` scope). */
  organization?: string[] | Record<string, unknown>;
  name?: string;
  preferred_username?: string;
  email?: string;
  /** The session the token belongs to. */
  sid?: string;
  /**
   * The identity provider (company directory) the session was signed in
   * through. It stays when the person signs in again in the same session
   * with a local password, and `auth_time` then moves: see
   * `IdentityService.rememberDirectorySignIn`.
   */
  identity_provider?: string;
  [claim: string]: unknown;
}

export class InvalidTokenError extends Error {}

const ALGORITHMS: Record<string, { hash: string; ec?: boolean }> = {
  RS256: { hash: 'sha256' },
  RS384: { hash: 'sha384' },
  RS512: { hash: 'sha512' },
  PS256: { hash: 'sha256' },
  ES256: { hash: 'sha256', ec: true },
  ES384: { hash: 'sha384', ec: true },
};

/** Keys are fetched again at most this often when an unknown key id shows up. */
const REFETCH_INTERVAL_MS = 30_000;
const CLOCK_SKEW_S = 30;

function decodeSegment<T>(segment: string): T {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as T;
}

/**
 * Verifies the identity server's access tokens against its published keys
 * (JWKS), with Node's own crypto: no dependency to keep in step. Keys are
 * cached by key id and refetched when a token names one we have not seen,
 * which is how key rotation shows up.
 */
export class JwtVerifier {
  private keys = new Map<string, { key: KeyObject; alg?: string }>();
  private lastFetch = 0;

  constructor(
    private readonly options: {
      jwksUrl: string;
      issuer: string;
      /**
       * Development only (`iam.dynamicHostname`): accept the realm under any
       * host, since tokens carry whichever address the browser used. The
       * signature is still checked against the realm's keys.
       */
      anyIssuerHost?: boolean;
      audience: string;
      fetchImpl?: typeof fetch;
    },
  ) {}

  private issuerMatches(iss: unknown): boolean {
    if (iss === this.options.issuer) return true;
    if (!this.options.anyIssuerHost || typeof iss !== 'string') return false;
    try {
      const expected = new URL(this.options.issuer);
      const actual = new URL(iss);
      return (
        actual.protocol === expected.protocol &&
        actual.pathname === expected.pathname
      );
    } catch {
      return false;
    }
  }

  async verify(token: string): Promise<VerifiedClaims> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new InvalidTokenError('Malformed token');
    const [headerPart, payloadPart, signaturePart] = parts;
    let header: { alg?: string; kid?: string; typ?: string };
    let claims: VerifiedClaims;
    try {
      header = decodeSegment(headerPart);
      claims = decodeSegment(payloadPart);
    } catch {
      throw new InvalidTokenError('Malformed token');
    }

    const algorithm = header.alg ? ALGORITHMS[header.alg] : undefined;
    if (!algorithm)
      throw new InvalidTokenError(`Unsupported algorithm ${header.alg}`);
    const key = await this.keyFor(header.kid, header.alg!);
    const signed = verify(
      algorithm.hash,
      Buffer.from(`${headerPart}.${payloadPart}`),
      algorithm.ec
        ? { key, dsaEncoding: 'ieee-p1363' }
        : header.alg?.startsWith('PS')
          ? { key, padding: 6 /* RSA_PKCS1_PSS_PADDING */ }
          : key,
      Buffer.from(signaturePart, 'base64url'),
    );
    if (!signed) throw new InvalidTokenError('Bad signature');

    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_S < now) {
      throw new InvalidTokenError('Token expired');
    }
    if (typeof claims.nbf === 'number' && claims.nbf - CLOCK_SKEW_S > now) {
      throw new InvalidTokenError('Token not yet valid');
    }
    if (!this.issuerMatches(claims.iss)) {
      throw new InvalidTokenError('Token from another issuer');
    }
    const audience = claims.aud;
    const audiences = Array.isArray(audience) ? audience : [audience];
    if (!audiences.includes(this.options.audience)) {
      throw new InvalidTokenError('Token meant for another audience');
    }
    if (typeof claims.sub !== 'string' || claims.sub.length === 0) {
      throw new InvalidTokenError('Token has no subject');
    }
    return claims;
  }

  private async keyFor(
    kid: string | undefined,
    alg: string,
  ): Promise<KeyObject> {
    if (!kid) throw new InvalidTokenError('Token names no key');
    let entry = this.keys.get(kid);
    if (!entry && Date.now() - this.lastFetch > REFETCH_INTERVAL_MS) {
      await this.refresh();
      entry = this.keys.get(kid);
    }
    if (!entry) throw new InvalidTokenError('Unknown signing key');
    // A key published for one algorithm never verifies another.
    if (entry.alg && entry.alg !== alg) {
      throw new InvalidTokenError(`Key ${kid} is not for ${alg}`);
    }
    return entry.key;
  }

  /**
   * Fetches the published keys. Only a successful fetch starts the refetch
   * interval: when the identity server is still starting (the all-in-one
   * image restarts the API first) or briefly down, the next request tries
   * again instead of refusing every token as "Unknown signing key" for half a
   * minute. A server that does not answer is unavailability (503, try again),
   * not a bad token (401).
   */
  private async refresh(): Promise<void> {
    const response = await (this.options.fetchImpl ?? fetch)(
      this.options.jwksUrl,
      { signal: AbortSignal.timeout(3_000) },
    );
    if (!response.ok) {
      throw new Error(`Signing keys unavailable (${response.status})`);
    }
    const body = (await response.json()) as {
      keys?: (JsonWebKey & { kid?: string; use?: string; alg?: string })[];
    };
    const keys = new Map<string, { key: KeyObject; alg?: string }>();
    for (const jwk of body.keys ?? []) {
      if (!jwk.kid || (jwk.use && jwk.use !== 'sig')) continue;
      try {
        keys.set(jwk.kid, {
          key: createPublicKey({ key: jwk, format: 'jwk' }),
          alg: jwk.alg,
        });
      } catch {
        // A key type this verifier cannot use (e.g. encryption keys): skip it.
      }
    }
    this.keys = keys;
    this.lastFetch = Date.now();
  }
}
