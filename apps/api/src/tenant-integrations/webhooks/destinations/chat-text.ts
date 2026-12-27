import * as de from '../../../i18n/de.json';
import * as en from '../../../i18n/en.json';
import * as es from '../../../i18n/es.json';
import * as fr from '../../../i18n/fr.json';
import * as it from '../../../i18n/it.json';
import * as sv from '../../../i18n/sv.json';
import * as pl from '../../../i18n/pl.json';
import { humanize } from './message-text';

/**
 * The words of a chat message, in each language a chat webhook can send in
 * (kept with the API's other translations, `webhookChat` in src/i18n).
 * Names come from the workspace and stay as typed; so do the summary
 * sentences an event carries (a scan's error). Everything Classifyre itself
 * says (the event's name, the labels, the link) follows the webhook's
 * language.
 */
export const CHAT_LANGUAGES = [
  'en',
  'de',
  'es',
  'it',
  'fr',
  'sv',
  'pl',
] as const;
export type ChatLanguage = (typeof CHAT_LANGUAGES)[number];
export const DEFAULT_CHAT_LANGUAGE: ChatLanguage = 'en';

export function isChatLanguage(value: unknown): value is ChatLanguage {
  return (
    typeof value === 'string' &&
    (CHAT_LANGUAGES as readonly string[]).includes(value)
  );
}

export interface ChatText {
  /** For numbers: `1,204` or `1.204`. */
  locale: string;
  /** Every event type's name. */
  events: Readonly<Record<string, string>>;
  /** Data keys as labels; others are spelled out (in English). */
  facts: Readonly<Record<string, string>>;
  /** What an event is about: `source`, `case`. */
  subjects: Readonly<Record<string, string>>;
  severities: Readonly<Record<string, string>>;
  actors: Readonly<Record<string, string>>;
  workspace: string;
  severity: string;
  by: string;
  yes: string;
  no: string;
  items: (count: number) => string;
  test: string;
  testNote: string;
  open: string;
  /** Slack's date token: `{date_short_pretty} at {time}`. */
  at: string;
}

/** The `webhookChat` words of an API translation file (src/i18n). */
function chatText(words: typeof en.webhookChat): ChatText {
  return {
    ...words,
    items: (count) =>
      (count === 1 ? words.itemsOne : words.itemsOther).replace(
        '{{count}}',
        count.toLocaleString(words.locale),
      ),
  };
}

export const CHAT_TEXT: Readonly<Record<ChatLanguage, ChatText>> = {
  en: chatText(en.webhookChat),
  de: chatText(de.webhookChat),
  es: chatText(es.webhookChat),
  it: chatText(it.webhookChat),
  fr: chatText(fr.webhookChat),
  sv: chatText(sv.webhookChat),
  pl: chatText(pl.webhookChat),
};

/** `scan.failed` → `Scan failed` / `Scan fehlgeschlagen`. */
export function eventTitle(
  type: string,
  language: ChatLanguage = DEFAULT_CHAT_LANGUAGE,
): string {
  return CHAT_TEXT[language].events[type] ?? humanize(type);
}
