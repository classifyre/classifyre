import type { DestinationConfig, DestinationCredentials } from './destination';

/**
 * A destination's configuration as stored on its endpoint: settings in clear,
 * secrets as one AES-GCM encrypted JSON object (`credentials_enc`). They are
 * sent to the chat app, so they are kept recoverable (encrypted, not hashed),
 * and decrypted only to send or to show the last characters to people who
 * manage the webhook.
 */

interface Cipher {
  encryptString(value: string): string;
  decryptString(value: string): string;
}

/** The secrets, sealed; null when there are none (custom endpoints). */
export function sealCredentials(
  credentials: DestinationCredentials,
  cipher: Pick<Cipher, 'encryptString'>,
): string | null {
  return Object.keys(credentials).length
    ? cipher.encryptString(JSON.stringify(credentials))
    : null;
}

export function openCredentials(
  sealed: string | null,
  cipher: Pick<Cipher, 'decryptString'>,
): DestinationCredentials {
  if (!sealed) return {};
  const parsed: unknown = JSON.parse(cipher.decryptString(sealed));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(parsed).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

export function storedConfig(
  endpoint: {
    settings: DestinationConfig['settings'];
    credentialsEnc: string | null;
  },
  cipher: Pick<Cipher, 'decryptString'>,
): DestinationConfig {
  return {
    settings: endpoint.settings ?? {},
    credentials: openCredentials(endpoint.credentialsEnc, cipher),
  };
}
