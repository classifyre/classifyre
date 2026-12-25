/**
 * The languages Classifyre speaks. Every other list in the repository (web,
 * API, API client, marketing, Keycloak) is compared with this one by
 * `tests/language-lists.test.ts`.
 *
 * `live: false` keeps a language that is still being translated out of the
 * strict checks and out of the products.
 */
export const LANGUAGES = [
  { code: "en", setting: "ENGLISH", name: "English", live: true },
  { code: "de", setting: "GERMAN", name: "Deutsch", live: true },
  { code: "es", setting: "SPANISH", name: "Español", live: false },
  { code: "it", setting: "ITALIAN", name: "Italiano", live: false },
  { code: "fr", setting: "FRENCH", name: "Français", live: false },
  { code: "sv", setting: "SWEDISH", name: "Svenska", live: false },
  { code: "pl", setting: "POLISH", name: "Polski", live: false },
] as const;

export type LanguageCode = (typeof LANGUAGES)[number]["code"];
export const SOURCE: LanguageCode = "en";
export type TargetLanguage = Exclude<LanguageCode, "en">;

export const TARGETS = LANGUAGES.map((l) => l.code).filter(
  (code): code is TargetLanguage => code !== SOURCE,
);
export const LIVE = LANGUAGES.filter((l) => l.live).map((l) => l.code);
export const LIVE_TARGETS = TARGETS.filter((code) =>
  (LIVE as readonly string[]).includes(code),
);

export function isTarget(value: string | undefined): value is TargetLanguage {
  return (TARGETS as readonly string[]).includes(value ?? "");
}
