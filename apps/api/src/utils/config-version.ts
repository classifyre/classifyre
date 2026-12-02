import { stableJsonHash } from './stable-json';

/**
 * The optimistic-concurrency token for a source's configuration.
 *
 * Deliberately a hash of the configuration itself rather than the row's
 * `updatedAt`. `Source.updatedAt` is `@updatedAt`, so it moves on *any* write
 * to the row (such as scan status/lastRunAt updates after every run).
 * Hashing the config means only a real configuration change invalidates a
 * token, which is the property the guard was always meant to have: it exists to
 * stop an agent overwriting an operator's edit, not to stop it writing at all.
 *
 * Computed over the DECRYPTED config so a credential re-encryption (which
 * produces different ciphertext for identical plaintext) does not read as a
 * change either.
 */
export function configVersion(config: unknown): string {
  return stableJsonHash(config ?? {});
}
