import de from "./de.json";
import en from "./en.json";
import es from "./es.json";
import fr from "./fr.json";
import it from "./it.json";
import pl from "./pl.json";
import sv from "./sv.json";
import { translate, type Translations } from "./index";
import type { Locale } from "@/lib/locale-detection";

/**
 * Every language at once, for code that only runs on the server (page
 * metadata, the pages under `/auth`). Never import this from a client
 * component: it would put all languages into the browser's download.
 */
export const TRANSLATIONS: Record<Locale, Translations> = {
  en,
  de,
  es,
  it,
  fr,
  sv,
  pl,
};

/**
 * Translate a key in a route locale. This is what server components (every
 * `generateMetadata`) use, so no metadata file has to reach for `@/i18n/en`
 * and hardwire English.
 */
export function translateFor(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>,
): string {
  return translate(TRANSLATIONS[locale], key, params);
}
