/**
 * Page copy in every language, from one English source.
 *
 * The English object in a content file holds the structure too: the order, the
 * ids, the links. A language only has a file of texts (`texts/<lang>/<area>.json`)
 * that is laid over it, so a page cannot have a section more or less in one
 * language than in another. `packages/i18n` checks those files: every text,
 * on the line where it belongs, made from the current English.
 */
import { DEFAULT_LOCALE, withLocalePrefix, type Locale } from "../lib/locale";

export type TextTree = { [key: string]: string | TextTree };
type TranslatedLocale = Exclude<Locale, typeof DEFAULT_LOCALE>;

type Forms = string | { one: string; other: string };
type Phrase = ((...args: never[]) => string) & {
  names: readonly string[];
  forms: Forms;
};

/**
 * A text with something filled in: `phrase(["n"], "All {{n}} sources")` is
 * called with the values in that order. Give `one` and `other` where the
 * wording depends on the first value being 1.
 */
export function phrase<A extends (string | number)[]>(
  names: { [K in keyof A]: string },
  forms: Forms,
): (...args: A) => string {
  const call = (...args: A) => {
    const text =
      typeof forms === "string"
        ? forms
        : args[0] === 1
          ? forms.one
          : forms.other;
    return text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => {
      const index = (names as readonly string[]).indexOf(name);
      return index < 0 ? whole : String(args[index]);
    });
  };
  return Object.assign(call, { names, forms });
}

const isPhrase = (value: unknown): value is Phrase =>
  typeof value === "function" && "forms" in value;

/** Keys that hold a setting, not words. */
const SETTINGS = new Set([
  "codeLang",
  "demo",
  "demoMode",
  "event",
  "figure",
  "icon",
  "id",
  "image",
  "kind",
  "lang",
  "level",
  "logo",
  "mascot",
  "media",
  "num",
  "pose",
  "src",
  "type",
  "video",
  "youtubeId",
]);
/** Keys that hold an id or a file name, or else text of several words. */
const CAPTIONS = new Set(["code", "file", "mark"]);
/** Keys that hold an id in one place and words in another. An id is lower case. */
const IDS = new Set(["marks", "match", "related", "show", "tags", "to"]);
const LINK = /^(https?:|mailto:|\/|#)\S*$/;

/** Whether a string is something to translate rather than a link, id or number. */
export function isText(key: string, value: string): boolean {
  if (SETTINGS.has(key) || LINK.test(value)) return false;
  if (CAPTIONS.has(key)) return value.includes(" ");
  if (IDS.has(key)) return /[ \p{Lu}]/u.test(value);
  // Either names of cities, or "all" for no filter.
  if (key === "cities") return value !== "all";
  if (key === "score") return /\p{L}/u.test(value);
  // Prices, decimals and phone numbers are written differently per country.
  return /\p{L}{2,}|\d[.,]\d|[€$£]|^\+\d/u.test(value);
}

/** Only the texts of a copy object, in its order. Lists become `"0"`, `"1"`, … */
export function textsOf(copy: unknown, name = ""): TextTree {
  const tree: TextTree = {};
  for (const [key, value] of Object.entries(copy as object)) {
    // What a list holds is told by the name of the list.
    const field = Array.isArray(copy) ? name : key;
    if (typeof value === "string") {
      if (isText(field, value)) tree[key] = value;
    } else if (isPhrase(value)) {
      tree[key] =
        typeof value.forms === "string" ? value.forms : { ...value.forms };
    } else if (value && typeof value === "object") {
      const inner = textsOf(value, field);
      if (Object.keys(inner).length > 0) tree[key] = inner;
    }
  }
  return tree;
}

/** A link to a page of this site, in the reader's language. Files are shared. */
function localHref(href: string, locale: Locale): string {
  const [, path = "", tail = ""] = /^([^?#]*)(.*)$/.exec(href) ?? [];
  if (!path.startsWith("/") || /\.\w+$/.test(path)) return href;
  return withLocalePrefix(locale, path) + tail;
}

function overlay(value: unknown, texts: unknown, locale: Locale): unknown {
  if (typeof value === "string") {
    if (typeof texts === "string") return texts;
    // The diagrams have words in them, so there is one per language.
    if (value.startsWith("/marketing/diagrams/"))
      return value.replace(/\.svg$/, `-${locale}.svg`);
    return localHref(value, locale);
  }
  if (isPhrase(value))
    return texts === undefined
      ? value
      : phrase(value.names as string[], texts as Forms);
  if (!value || typeof value !== "object") return value;
  const under = (key: string | number) =>
    texts && typeof texts === "object"
      ? (texts as TextTree)[String(key)]
      : undefined;
  if (Array.isArray(value))
    return value.map((item, index) => overlay(item, under(index), locale));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      overlay(item, under(key), locale),
    ]),
  );
}

/**
 * The getter for one area of copy. Every language has to be passed, so a
 * language added to `LOCALES` is a type error until it has its file. The build
 * of one language replaces the files of the others with an empty one
 * (`plugins/one-language-plugin.ts`).
 */
export function localized<T extends object>(
  english: T,
  languages: Record<TranslatedLocale, unknown>,
): (locale: Locale) => T {
  const ready = new Map<Locale, T>([[DEFAULT_LOCALE, english]]);
  return (locale) => {
    let copy = ready.get(locale);
    if (!copy) {
      copy = overlay(
        english,
        languages[locale as TranslatedLocale],
        locale,
      ) as T;
      ready.set(locale, copy);
    }
    return copy;
  };
}
