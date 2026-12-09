/**
 * Text helpers for chat messages: cutting to a provider's limits and escaping
 * for each provider's markup, so a name someone typed into a workspace never
 * turns into a link, a mention or broken markup in a channel.
 */

const ELLIPSIS = '…';

/**
 * At most `max` characters (code points, so an emoji is never cut in half),
 * ending in an ellipsis when something was cut.
 */
export function clip(text: string, max: number): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  if (max <= 0) return '';
  return chars.slice(0, max - 1).join('') + ELLIPSIS;
}

/** Text inside Telegram HTML: only `&`, `<`, `>` and `"` are entities. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Text inside Slack mrkdwn: `&`, `<` and `>` are control characters (links,
 * mentions such as `<!channel>`), everything else is shown as typed.
 */
export function escapeSlack(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** A URL inside a Slack `<url|label>` link: no character may end it early. */
export function slackLinkUrl(url: string): string {
  return url
    .replaceAll('|', '%7C')
    .replaceAll('<', '%3C')
    .replaceAll('>', '%3E');
}

/** Discord markdown characters, each shown as itself. */
const DISCORD_MARKDOWN = /[\\*_~`|>#[\]()-]/g;

export function escapeDiscord(text: string): string {
  return text.replace(DISCORD_MARKDOWN, (char) => `\\${char}`);
}

/**
 * An identifier as words: `assetsCreated` and `assets_created` both become
 * `Assets created`.
 */
export function humanize(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_.\s-]+/g, ' ')
    .trim()
    .toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

/** A duration for people: `850 ms`, `41 s`, `3 min 4 s`, `2 h 5 min`. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return String(ms);
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds} s`;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
  return seconds ? `${minutes} min ${seconds} s` : `${minutes} min`;
}

/** `2026-12-09 14:03 UTC`: the same for every reader, wherever they are. */
export function formatUtc(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  return `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Replaces every secret value found in a text by an ellipsis. */
export function redactSecrets(
  text: string | null,
  secrets: readonly string[],
): string | null {
  if (text === null) return null;
  let out = text;
  for (const secret of secrets) {
    if (secret.length >= 8) out = out.replaceAll(secret, ELLIPSIS);
  }
  return out;
}
