import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { LanguageCode, TargetLanguage } from "./languages.ts";

export const PACKAGE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const REPO = path.resolve(PACKAGE_DIR, "../..");

/** The JSON translation files, and where the code that uses their keys lives. */
export const CATALOGS = {
  web: {
    dir: "apps/web/i18n",
    code: ["apps/web/app", "apps/web/components", "apps/web/hooks", "apps/web/lib"],
  },
  api: { dir: "apps/api/src/i18n", code: ["apps/api/src"] },
  marketing: { dir: "apps/marketing/src/i18n-data", code: ["apps/marketing/src"] },
} as const;

export type CatalogId = keyof typeof CATALOGS;
export const CATALOG_IDS = Object.keys(CATALOGS) as CatalogId[];

export type Json = string | Json[] | { [key: string]: Json };
/** Dotted path of a text → the text. List items use their index. */
export type Texts = Map<string, string>;

export function catalogFile(id: CatalogId, language: LanguageCode): string {
  return path.join(REPO, CATALOGS[id].dir, `${language}.json`);
}

export function lockFile(id: CatalogId, language: TargetLanguage): string {
  return path.join(PACKAGE_DIR, "locks", id, `${language}.json`);
}

export function readRaw(id: CatalogId, language: LanguageCode): string | null {
  const file = catalogFile(id, language);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
}

export function readTree(id: CatalogId, language: LanguageCode): Json {
  return JSON.parse(readRaw(id, language) ?? "{}") as Json;
}

export function flatten(tree: Json, prefix = "", into: Texts = new Map()): Texts {
  if (typeof tree === "string") return into.set(prefix, tree);
  const entries = Array.isArray(tree)
    ? tree.map((value, index) => [String(index), value] as const)
    : Object.entries(tree);
  for (const [key, value] of entries) {
    flatten(value, prefix ? `${prefix}.${key}` : key, into);
  }
  return into;
}

/** The English tree with every text replaced; texts without one are left out. */
export function rebuild(source: Json, texts: Texts, prefix = ""): Json | undefined {
  if (typeof source === "string") return texts.get(prefix);
  const at = (key: string) => (prefix ? `${prefix}.${key}` : key);
  if (Array.isArray(source)) {
    const items = source.map((value, i) => rebuild(value, texts, at(String(i))));
    const complete = items.filter((item): item is Json => item !== undefined);
    return complete.length === source.length ? complete : undefined;
  }
  const result: { [key: string]: Json } = {};
  for (const [key, value] of Object.entries(source)) {
    const built = rebuild(value, texts, at(key));
    if (built !== undefined) result[key] = built;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function serialize(tree: Json): string {
  return `${JSON.stringify(tree, null, 2)}\n`;
}

export function hashText(text: string): string {
  return new Bun.CryptoHasher("sha256").update(text).digest("hex").slice(0, 10);
}

export type Lock = Record<string, string>;

export function readLock(id: CatalogId, language: TargetLanguage): Lock {
  const file = lockFile(id, language);
  return fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, "utf8")) as Lock)
    : {};
}

/** Writes a language file and its lock, both in the order of the English file. */
export function writeCatalog(
  id: CatalogId,
  language: TargetLanguage,
  texts: Texts,
  lock: Lock,
): void {
  const source = readTree(id, "en");
  fs.writeFileSync(
    catalogFile(id, language),
    serialize(rebuild(source, texts) ?? {}),
  );
  const ordered: Lock = {};
  for (const key of flatten(source).keys()) {
    const hash = lock[key];
    if (hash && texts.has(key)) ordered[key] = hash;
  }
  const file = lockFile(id, language);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serialize(ordered));
}
