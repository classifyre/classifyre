/**
 * robots.txt and llms.txt name every language's sitemap and llms.txt. The
 * addresses come from the list of languages, so a new language is announced
 * without anyone editing these files. `scripts/finish-build.ts` writes them.
 */
import { LOCALE_INFO, localePrefix, LOCALES, type Locale } from "./locale";

/** Where the links to the other languages go in `content/llms/<language>.md`. */
const LANGUAGES_SLOT = "{{languages}}";

const addressOf = (origin: string, locale: Locale, file: string) =>
  `${origin}${localePrefix(locale)}/${file}`;

/**
 * The crawler rules of `static/robots.txt`, then one sitemap per language.
 * Crawlers read robots.txt at the root of a host only, never `/de/robots.txt`,
 * so this one file has to name them all.
 */
export function robotsTxt(rules: string, origin: string): string {
  return [
    rules.trimEnd(),
    "",
    ...LOCALES.map(
      (locale) => `Sitemap: ${addressOf(origin, locale, "sitemap.xml")}`,
    ),
    "",
    "# Overviews for AI assistants",
    ...LOCALES.map(
      (locale) =>
        `# ${LOCALE_INFO[locale].name}: ${addressOf(origin, locale, "llms.txt")}`,
    ),
    "",
  ].join("\n");
}

/** A language's curated llms.txt with links to the llms.txt of the others. */
export function llmsTxt(
  curated: string,
  locale: Locale,
  origin: string,
): string {
  if (!curated.includes(LANGUAGES_SLOT))
    throw new Error(`content/llms/${locale}.md has no ${LANGUAGES_SLOT}`);
  const links = LOCALES.filter((other) => other !== locale).map(
    (other) =>
      `[${LOCALE_INFO[other].name}](${addressOf(origin, other, "llms.txt")})`,
  );
  return curated.replace(LANGUAGES_SLOT, links.join(", "));
}

/** The Markdown copy of a page: `/de/get/` is `/de/get.md`, `/de/` is `/de/index.md`. */
export function markdownPath(page: string): string {
  const isHome = LOCALES.some((locale) => page === `${localePrefix(locale)}/`);
  return isHome ? `${page}index.md` : `${page.replace(/\/$/, "")}.md`;
}
