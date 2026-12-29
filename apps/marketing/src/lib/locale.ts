/**
 * Locale routing for the blog, mirroring `apps/web/lib/locale-detection.ts`.
 *
 * English is the default locale and is served **unprefixed** (`/sources`);
 * the others live under their code (`/de`). Slugs are not translated
 * (`/sources` ↔ `/de/sources`), except the topic pages, which answer one
 * search term each and may carry that language's term in the URL
 * (`/some-topic` ↔ `/de/ein-thema`); `topic-slugs.json` holds them. Keeping the default unprefixed means every
 * URL that shipped before locale routing keeps working.
 *
 * Server never redirects: one URL always renders one language, which keeps
 * the canonical/hreflang contract crawlers see deterministic. The client
 * redirect (`components/locale-redirect.tsx`) only ever touches unprefixed
 * URLs: a `/de/…` URL is an explicit language choice and must never switch.
 */

import topicSlugs from "./topic-slugs.json";

export const LOCALES = ["en", "de", "es", "it", "fr", "sv", "pl"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE = "en" satisfies Locale;

/** Cookie storing an explicit language choice. Named `NEXT_LOCALE` like the
 *  web app's own cookie, and kept so choices made before the move still count. */
export const LOCALE_COOKIE = "NEXT_LOCALE";
const COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" && (LOCALES as readonly string[]).includes(value)
  );
}

/**
 * Split a locale prefix off a pathname. `rest` always starts with "/" so it
 * can be concatenated with a prefix without special-casing the root.
 */
export function stripLocalePrefix(pathname: string): {
  locale: Locale;
  rest: string;
} {
  const segments = pathname.split("/").filter(Boolean);
  const first = segments[0];
  if (isLocale(first) && first !== DEFAULT_LOCALE) {
    return { locale: first, rest: `/${segments.slice(1).join("/")}` };
  }
  return { locale: DEFAULT_LOCALE, rest: `/${segments.join("/")}` };
}

/**
 * Prefix a blog path with a locale. Idempotent: a path that already carries
 * a locale prefix has it replaced, never doubled.
 */
export function withLocalePrefix(locale: Locale, path: string): string {
  if (!path.startsWith("/")) return path;
  const { rest } = stripLocalePrefix(path);
  const translated = translateTopicSlug(rest, locale);
  const suffix = translated === "/" ? "" : translated;
  return locale === DEFAULT_LOCALE ? suffix || "/" : `/${locale}${suffix}`;
}

/**
 * A topic page's path in `target` locale, from the pairs in
 * `topic-slugs.json`. Any other path is returned unchanged.
 */
export function translateTopicSlug(rest: string, target: Locale): string {
  const segment = rest.replace(/^\/+|\/+$/g, "");
  if (!segment || segment.includes("/")) return rest;
  const slugs = topicSlugs.find((entry) =>
    LOCALES.some((locale) => entry[locale] === segment),
  );
  if (!slugs) return rest;
  const trailing = rest.endsWith("/") ? "/" : "";
  return `/${slugs[target]}${trailing}`;
}

/** What a language's addresses start with: nothing for English. */
export function localePrefix(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? "" : `/${locale}`;
}

/** A page's address in a language, ending in the slash the export uses. */
export function pagePath(locale: Locale, path: string): string {
  const [, pathname = "", tail = ""] = /^([^?#]*)(.*)$/.exec(path) ?? [];
  const localized = withLocalePrefix(locale, pathname);
  return `${localized.endsWith("/") ? localized : `${localized}/`}${tail}`;
}

/** One tag's posts. Each language has its own tags, so the page has no translation. */
const TAG_PAGE = /^(\/blog\/[^/]+)\/tags\/[^/]+.*$/;

export function isTranslated(rest: string): boolean {
  return !TAG_PAGE.test(rest);
}

/** Where the language menu leads: the same page, or a tag's blog if there is none. */
export function switchPath(target: Locale, rest: string): string {
  return pagePath(target, rest.replace(TAG_PAGE, "$1/"));
}

/** The language of the build that is running, from Docusaurus' own setting. */
export function siteLocale(currentLocale: string | undefined): Locale {
  return isLocale(currentLocale) ? currentLocale : DEFAULT_LOCALE;
}

type LocaleInfo = {
  /** In its own words, for the language switcher. */
  name: string;
  /** For `Intl`, feeds and structured data. */
  tag: string;
};

export const LOCALE_INFO: Record<Locale, LocaleInfo> = {
  en: { name: "English", tag: "en-US" },
  de: { name: "Deutsch", tag: "de-DE" },
  es: { name: "Español", tag: "es-ES" },
  it: { name: "Italiano", tag: "it-IT" },
  fr: { name: "Français", tag: "fr-FR" },
  sv: { name: "Svenska", tag: "sv-SE" },
  pl: { name: "Polski", tag: "pl-PL" },
};

/** The tag OpenGraph wants (`"de_DE"`). */
export function openGraphLocale(locale: Locale): string {
  return LOCALE_INFO[locale].tag.replace("-", "_");
}

/**
 * The first language this site has, in the reader's own order. English counts
 * like any other: who reads English first and German second gets English.
 */
export function pickLocale(tags: readonly string[]): Locale {
  for (const tag of tags) {
    const primary = (tag.split("-")[0] ?? "").toLowerCase();
    if (isLocale(primary)) return primary;
  }
  return DEFAULT_LOCALE;
}

export function detectBrowserLocale(): Locale {
  if (typeof navigator === "undefined") return DEFAULT_LOCALE;
  return pickLocale(
    navigator.languages?.length > 0
      ? navigator.languages
      : [navigator.language ?? ""],
  );
}

export function readLocaleCookie(): Locale | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${LOCALE_COOKIE}=`));
  const value = match?.slice(LOCALE_COOKIE.length + 1);
  return isLocale(value) ? value : null;
}

export function writeLocaleCookie(locale: Locale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; max-age=${COOKIE_MAX_AGE_SECONDS}; path=/; SameSite=Lax`;
}

/**
 * Where an automatic language redirect should go, if anywhere.
 *
 * Only the default locale is eligible: an unprefixed URL carries no explicit
 * language choice and may follow the stored cookie, then the browser. A URL
 * that already carries a language is an explicit request and never switches.
 *
 * Pure (no `navigator`, no router) so the rule is unit-testable; the client
 * component supplies the resolved language and performs the navigation.
 */
export function autoRedirectTarget(
  pathname: string,
  resolved: Locale,
): string | null {
  const { locale, rest } = stripLocalePrefix(pathname);
  if (locale !== DEFAULT_LOCALE) return null;
  if (resolved === DEFAULT_LOCALE) return null;
  return pagePath(resolved, rest);
}
