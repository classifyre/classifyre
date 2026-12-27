import { use } from "react";

import enTranslations from "./en";
import type { ResolvedLanguage } from "@/lib/locale-detection";

export type Translations = typeof enTranslations;

/**
 * English is built in; it is also the type and the fallback. Every other
 * language is a file of its own (about 500 KB) that the browser fetches only
 * when someone reads the app in it. Server code uses `./server` instead.
 */
const LOADERS: Record<
  Exclude<ResolvedLanguage, "ENGLISH">,
  () => Promise<{ default: Translations }>
> = {
  GERMAN: () => import("./de.json"),
  SPANISH: () => import("./es.json"),
  ITALIAN: () => import("./it.json"),
  FRENCH: () => import("./fr.json"),
  SWEDISH: () => import("./sv.json"),
  POLISH: () => import("./pl.json"),
};

const loaded = new Map<string, Translations>([["ENGLISH", enTranslations]]);
const loading = new Map<string, Promise<Translations>>();

/** Fetches a language once. A failed download falls back to English and is tried again next time. */
export function loadTranslations(
  language: ResolvedLanguage,
): Promise<Translations> {
  const running = loading.get(language);
  if (running) return running;
  const loader =
    language === "ENGLISH"
      ? undefined
      : (LOADERS as Partial<typeof LOADERS>)[language];
  const promise = !loader
    ? Promise.resolve(enTranslations)
    : loader()
        .then((file) => {
          loaded.set(language, file.default);
          return file.default;
        })
        .catch((error: unknown) => {
          console.error(`Could not load the ${language} texts`, error);
          loading.delete(language);
          return enTranslations;
        });
  loading.set(language, promise);
  return promise;
}

/**
 * The texts of a language, for client components. Suspends the first render
 * until they are there: on the server that means the HTML already has them, in
 * the browser that HTML stays on screen meanwhile.
 */
export function useTranslations(language: ResolvedLanguage): Translations {
  const cached = loaded.get(language);
  if (cached) return cached;
  if (!(language in LOADERS)) return enTranslations;
  return use(loadTranslations(language));
}

/** The texts if they are here already, else English. */
export function getTranslationsForLanguage(language: string): Translations {
  return loaded.get(language) ?? enTranslations;
}

type PathsOf<T, Prefix extends string = ""> = {
  [K in keyof T]: T[K] extends string
    ? Prefix extends ""
      ? `${K & string}`
      : `${Prefix}.${K & string}`
    : T[K] extends Record<string, unknown>
      ? PathsOf<
          T[K],
          Prefix extends "" ? `${K & string}` : `${Prefix}.${K & string}`
        >
      : never;
}[keyof T];

export type TranslationKey = PathsOf<Translations>;

export function translate(
  translations: Translations,
  key: string,
  params?: Record<string, string | number>,
): string {
  const parts = key.split(".");
  let value: unknown = translations;
  for (const part of parts) {
    if (typeof value === "object" && value !== null) {
      value = (value as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }

  if (typeof value !== "string") return key;

  if (!params) return value;

  return value.replace(/\{\{(\w+)\}\}/g, (_, paramKey: string) =>
    String(params[paramKey] ?? `{{${paramKey}}}`),
  );
}
