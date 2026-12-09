import type { DestinationCredentials } from './destination';

/**
 * Keeps a destination's secrets out of the delivery log. A chat app may echo
 * a whole token, or only part of it: the path of a webhook URL, its `sig=`
 * query, the secret half of a Telegram `id:secret` token, URL-encoded or not.
 * Every such piece is replaced, in errors, answers and answer headers.
 */

const ELLIPSIS = '…';
/** Shorter values are too common to replace (and too short to be a token). */
const MIN_SECRET = 8;
/** A piece of a credential that looks like a token: long, no separators. */
const TOKEN_LIKE = /^[A-Za-z0-9_\-.~+=%]{16,}$/;

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * The strings to remove for a set of credentials: each whole value, its
 * token-like parts, and their URL-encoded forms; longest first, so a whole
 * value goes before its parts. Ids that are only digits (a Discord webhook
 * id) are not secret and stay.
 */
export function secretFragments(credentials: DestinationCredentials): string[] {
  const found = new Set<string>();
  const add = (value: string) => {
    if (value.length < MIN_SECRET) return;
    found.add(value);
    found.add(encodeURIComponent(value));
  };
  const addToken = (value: string) => {
    if (TOKEN_LIKE.test(value) && !/^\d+$/.test(value)) add(value);
  };
  for (const value of Object.values(credentials)) {
    if (typeof value !== 'string') continue;
    add(value);
    let url: URL | null = null;
    try {
      url = /^https?:\/\//i.test(value) ? new URL(value) : null;
    } catch {
      url = null;
    }
    if (url) {
      for (const segment of url.pathname.split('/')) addToken(decoded(segment));
      for (const [, param] of url.searchParams) addToken(param);
      continue;
    }
    const colon = value.lastIndexOf(':');
    if (colon > 0) addToken(value.slice(colon + 1));
  }
  return [...found].sort((a, b) => b.length - a.length);
}

/** Replaces every fragment found in a text by an ellipsis. */
export function redactSecrets(
  text: string | null,
  fragments: readonly string[],
): string | null {
  if (text === null) return null;
  let out = text;
  for (const fragment of fragments) {
    if (fragment.length >= MIN_SECRET) out = out.replaceAll(fragment, ELLIPSIS);
  }
  return out;
}

/** The same for each header value (a `location` that points back at the URL). */
export function redactHeaders(
  headers: Record<string, string>,
  fragments: readonly string[],
): Record<string, string> {
  if (!fragments.length) return headers;
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      redactSecrets(value, fragments) ?? value,
    ]),
  );
}
