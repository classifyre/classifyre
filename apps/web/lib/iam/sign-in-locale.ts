import {
  isLocale,
  LANGUAGES,
  languageToLocale,
  type Locale,
} from "@/lib/locale-detection";

/**
 * The language the sign-in pages should open in: the one of the page the
 * person came from (its `/de/…` prefix), else the one they chose in the app
 * (the `classifyre-language` cookie). Null leaves it to the identity server,
 * which follows the browser's languages.
 */
export function signInLocale(
  returnTo: string,
  languageCookie?: string,
): Locale | null {
  const first = returnTo.split(/[/?#]/).filter(Boolean)[0];
  if (isLocale(first)) return first;
  const chosen = LANGUAGES.find((language) => language === languageCookie);
  return chosen ? languageToLocale(chosen) : null;
}
