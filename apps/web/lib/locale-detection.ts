// ─── Language ────────────────────────────────────────────────────────

export type ResolvedLanguage =
  | "ENGLISH"
  | "GERMAN"
  | "SPANISH"
  | "ITALIAN"
  | "FRENCH"
  | "SWEDISH"
  | "POLISH";
export type LanguageSetting = "AUTOMATIC" | ResolvedLanguage;

/**
 * The locales the app is addressable in. These are URL path segments, so they
 * are also reserved namespace slugs — see `RESERVED_WEB_PREFIXES` in
 * `apps/api/src/namespace/namespace.constants.ts` and
 * `LOCALE_PREFIXES` in `packages/api-client/src/client.ts`.
 * `packages/i18n` checks that every such list names the same languages.
 */
export const LOCALES = ["en", "de", "es", "it", "fr", "sv", "pl"] as const;
export type Locale = (typeof LOCALES)[number];

/**
 * The locale served without a path prefix: `/acme/findings` is English,
 * `/de/acme/findings` is German. Keeping the default unprefixed avoids a
 * redirect on every entry URL that shipped before locale routing existed.
 */
export const DEFAULT_LOCALE: Locale = "en";

/**
 * The single locale ↔ language table. Everything else in this file derives
 * from it, so the URL segment and the render language can never drift.
 */
const LOCALE_LANGUAGE: Record<Locale, ResolvedLanguage> = {
  en: "ENGLISH",
  de: "GERMAN",
  es: "SPANISH",
  it: "ITALIAN",
  fr: "FRENCH",
  sv: "SWEDISH",
  pl: "POLISH",
};

const LANGUAGE_LOCALE = Object.fromEntries(
  Object.entries(LOCALE_LANGUAGE).map(([locale, language]) => [
    language,
    locale as Locale,
  ]),
) as Record<ResolvedLanguage, Locale>;

/**
 * Each language in its own words, for the switcher: someone looking for
 * Swedish looks for "Svenska", whatever language the app is in.
 */
export const LANGUAGE_NAMES: Record<ResolvedLanguage, string> = {
  ENGLISH: "English",
  GERMAN: "Deutsch",
  SPANISH: "Español",
  ITALIAN: "Italiano",
  FRENCH: "Français",
  SWEDISH: "Svenska",
  POLISH: "Polski",
};

/** Languages in the order the switchers list them. */
export const LANGUAGES = LOCALES.map((locale) => LOCALE_LANGUAGE[locale]);

const LOCALE_OPEN_GRAPH: Record<Locale, string> = {
  en: "en_US",
  de: "de_DE",
  es: "es_ES",
  it: "it_IT",
  fr: "fr_FR",
  sv: "sv_SE",
  pl: "pl_PL",
};

export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" && (LOCALES as readonly string[]).includes(value)
  );
}

export function localeToLanguage(locale: Locale): ResolvedLanguage {
  return LOCALE_LANGUAGE[locale];
}

export function languageToLocale(language: ResolvedLanguage): Locale {
  return LANGUAGE_LOCALE[language];
}

export function localeHtmlLang(locale: Locale): string {
  return locale;
}

/** The tag `Intl` formats dates and numbers with (`"de-DE"`). */
export function languageIntlTag(language: ResolvedLanguage): string {
  const locale = LANGUAGE_LOCALE[language] ?? DEFAULT_LOCALE;
  return (LOCALE_OPEN_GRAPH[locale] ?? LOCALE_OPEN_GRAPH[DEFAULT_LOCALE]).replace(
    "_",
    "-",
  );
}

export function localeOpenGraph(locale: Locale): string {
  return LOCALE_OPEN_GRAPH[locale];
}

/**
 * The path prefix a locale contributes — empty for {@link DEFAULT_LOCALE}.
 * This is the one definition of "the default locale is unprefixed"; every
 * URL builder in the app goes through it.
 */
export function localePathPrefix(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? "" : `/${locale}`;
}

/**
 * Split a locale prefix off an app pathname. `rest` always starts with "/"
 * so it can be concatenated with a prefix without special-casing the root.
 *
 * A pathname with no prefix resolves to {@link DEFAULT_LOCALE}, which is what
 * makes `/acme/findings` English rather than ambiguous.
 */
export function stripLocalePrefix(pathname: string): {
  locale: Locale;
  rest: string;
} {
  const segments = pathname.split("/").filter(Boolean);
  const first = segments[0];
  if (isLocale(first)) {
    return { locale: first, rest: `/${segments.slice(1).join("/")}` };
  }
  return { locale: DEFAULT_LOCALE, rest: `/${segments.join("/")}` };
}

/**
 * Put a locale in front of a path that has none. The default locale stays
 * unprefixed, except before a workspace made when its name was not yet a
 * language: `/it/assets` would open the Italian directory, `/en/it/assets`
 * opens the workspace.
 */
export function joinLocale(locale: Locale, rest: string): string {
  const first = rest.split(/[/?#]/).filter(Boolean)[0];
  const prefix =
    locale === DEFAULT_LOCALE && isLocale(first) && first !== DEFAULT_LOCALE
      ? `/${DEFAULT_LOCALE}`
      : localePathPrefix(locale);
  return `${prefix}${rest === "/" ? "" : rest}` || "/";
}

/**
 * Prefix an app path with a locale. Idempotent: a path that already carries a
 * locale prefix has it replaced, never doubled.
 */
export function withLocalePrefix(locale: Locale, path: string): string {
  if (!path.startsWith("/")) return path;
  return joinLocale(locale, stripLocalePrefix(path).rest);
}

/** The app's locale for a BCP-47 tag (`"de-AT"` → `"de"`), if it has one. */
export function localeForTag(tag: string): Locale | null {
  const primary = (tag.split("-")[0] ?? "").trim().toLowerCase();
  return isLocale(primary) ? primary : null;
}

export function resolveLocaleTag(tag: string): ResolvedLanguage {
  return localeToLanguage(localeForTag(tag) ?? DEFAULT_LOCALE);
}

/**
 * The first language the app speaks, in the person's own order. English counts
 * like any other: someone who reads English first and Spanish second gets
 * English.
 */
export function pickLocale(tags: readonly string[]): Locale {
  for (const tag of tags) {
    const locale = localeForTag(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

/** {@link pickLocale} for an `Accept-Language` header, honouring its weights. */
export function localeFromAcceptLanguage(header: string | null): Locale {
  const tags = (header ?? "")
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().split(";");
      const weight = params.find((param) => param.trim().startsWith("q="));
      return { tag, q: weight ? Number(weight.trim().slice(2)) || 0 : 1 };
    })
    .filter(({ tag, q }) => tag !== "" && q > 0)
    .sort((a, b) => b.q - a.q)
    .map(({ tag }) => tag);
  return pickLocale(tags);
}

export function detectBrowserLanguage(): ResolvedLanguage {
  if (typeof navigator === "undefined") return "ENGLISH";
  const tags =
    navigator.languages?.length > 0
      ? navigator.languages
      : [navigator.language ?? ""];
  return localeToLanguage(pickLocale(tags));
}

export function resolveLanguage(setting: LanguageSetting): ResolvedLanguage {
  if (setting === "AUTOMATIC") return detectBrowserLanguage();
  return setting;
}

/**
 * Where an automatic language redirect should go, if anywhere.
 *
 * Only the default locale is eligible: it is served unprefixed, so an
 * unprefixed URL carries no explicit language choice and may follow the
 * browser (AUTOMATIC) or the stored preference. A URL that already carries a
 * non-default prefix (`/de/…`) is an explicit request for that language and
 * must never switch — not for a cookie, not for the instance setting, not for
 * the browser.
 *
 * Pure (no `navigator`, no router) so the rule is unit-testable; the client
 * component in `components/locale-auto-redirect.tsx` supplies the resolved
 * language and performs the navigation. The server never redirects: one URL
 * always renders one language, which is what keeps the canonical/hreflang
 * contract crawlers see deterministic.
 */
export function autoRedirectTarget(
  pathname: string,
  resolved: ResolvedLanguage,
): string | null {
  const { locale, rest } = stripLocalePrefix(pathname);
  if (locale !== DEFAULT_LOCALE) return null;
  if (resolved === localeToLanguage(DEFAULT_LOCALE)) return null;
  // `next.config.mjs` sets `trailingSlash: true`, so the slash-terminated
  // form is the one that does not redirect again — emit it directly instead
  // of bouncing through a second 308.
  const target = withLocalePrefix(languageToLocale(resolved), rest);
  return target.endsWith("/") ? target : `${target}/`;
}

// ─── Time Format ─────────────────────────────────────────────────────

export type ResolvedTimeFormat = "TWELVE_HOUR" | "TWENTY_FOUR_HOUR";
export type TimeFormatSetting = "AUTOMATIC" | ResolvedTimeFormat;

/**
 * Detect whether the browser locale uses 12-hour or 24-hour time.
 * Uses Intl.DateTimeFormat to format a reference time and checks for AM/PM markers.
 */
export function detectBrowserTimeFormat(): ResolvedTimeFormat {
  if (typeof Intl === "undefined") return "TWELVE_HOUR";

  try {
    const locale =
      typeof navigator !== "undefined"
        ? navigator.language || "en-US"
        : "en-US";

    const formatted = new Intl.DateTimeFormat(locale, {
      hour: "numeric",
    }).resolvedOptions();

    return formatted.hourCycle === "h23" || formatted.hourCycle === "h24"
      ? "TWENTY_FOUR_HOUR"
      : "TWELVE_HOUR";
  } catch {
    return "TWELVE_HOUR";
  }
}

export function resolveTimeFormat(
  setting: TimeFormatSetting,
): ResolvedTimeFormat {
  if (setting === "AUTOMATIC") return detectBrowserTimeFormat();
  return setting;
}

// ─── Timezone ────────────────────────────────────────────────────────

export const AUTOMATIC_TIMEZONE = "AUTOMATIC";

/**
 * Detect the browser's IANA timezone (e.g. "Europe/Berlin", "America/New_York").
 * Falls back to "UTC" on SSR or error.
 */
export function detectBrowserTimezone(): string {
  if (typeof Intl === "undefined") return "UTC";

  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  } catch {
    return "UTC";
  }
}

export function resolveTimezone(setting: string): string {
  if (setting === AUTOMATIC_TIMEZONE) return detectBrowserTimezone();
  return setting;
}
