import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { LanguageCode, TargetLanguage } from "./languages.ts";

export const PACKAGE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const REPO = path.resolve(PACKAGE_DIR, "../..");

type Catalog = {
  /** `<dir>/<lang>.json`, or a folder per language where there are `areas`. */
  dir: string;
  /** Where the code that uses the keys lives. */
  code: readonly string[];
  /**
   * The English is written in TypeScript, one module per area, together with
   * the structure of the page. The languages have `<dir>/<lang>/<area>.json`.
   */
  areas?: string;
};

/** The translation files. */
export const CATALOGS = {
  web: {
    dir: "apps/web/i18n",
    code: ["apps/web/app", "apps/web/components", "apps/web/hooks", "apps/web/lib"],
  },
  api: { dir: "apps/api/src/i18n", code: ["apps/api/src"] },
  marketing: { dir: "apps/marketing/src/i18n-data", code: ["apps/marketing/src"] },
  pages: {
    dir: "apps/marketing/src/content/texts",
    code: [],
    areas: "apps/marketing/src/content/areas.ts",
  },
} as const satisfies Record<string, Catalog>;

export type CatalogId = keyof typeof CATALOGS;
export const CATALOG_IDS = Object.keys(CATALOGS) as CatalogId[];

export type Json = string | Json[] | { [key: string]: Json };
/** Dotted path of a text → the text. List items use their index. */
export type Texts = Map<string, string>;

const catalog = (id: CatalogId): Catalog => CATALOGS[id];

function catalogFile(id: CatalogId, language: LanguageCode): string {
  return path.join(REPO, CATALOGS[id].dir, `${language}.json`);
}

function areaFile(id: CatalogId, language: LanguageCode, area: string): string {
  return path.join(REPO, CATALOGS[id].dir, language, `${area}.json`);
}

const load = createRequire(import.meta.url);
/** English texts of the areas, read from the modules they are written in. */
const english = new Map<CatalogId, { [area: string]: Json }>();
function areasOf(id: CatalogId): { [area: string]: Json } {
  let areas = english.get(id);
  if (!areas) {
    const file = path.join(REPO, catalog(id).areas ?? "");
    areas = (load(file) as { englishTexts(): { [area: string]: Json } }).englishTexts();
    english.set(id, areas);
  }
  return areas;
}

export function lockFile(id: CatalogId, language: TargetLanguage): string {
  return path.join(PACKAGE_DIR, "locks", id, `${language}.json`);
}

const readFile = (file: string): string | null =>
  fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;

/** The files of a language as they are on disk; none for English in TypeScript. */
export function readRaw(id: CatalogId, language: LanguageCode): Map<string, string> {
  const files = !catalog(id).areas
    ? [catalogFile(id, language)]
    : language === "en"
      ? []
      : Object.keys(areasOf(id)).map((area) => areaFile(id, language, area));
  return new Map(
    files.flatMap((file) => {
      const raw = readFile(file);
      return raw === null ? [] : [[path.relative(REPO, file), raw]];
    }),
  );
}

export function readTree(id: CatalogId, language: LanguageCode): Json {
  if (!catalog(id).areas)
    return JSON.parse(readFile(catalogFile(id, language)) ?? "{}") as Json;
  if (language === "en") return areasOf(id);
  const tree: { [area: string]: Json } = {};
  for (const area of Object.keys(areasOf(id))) {
    const texts = JSON.parse(readFile(areaFile(id, language, area)) ?? "{}") as Json;
    if (Object.keys(texts).length > 0) tree[area] = texts;
  }
  return tree;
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
  const tree = (rebuild(source, texts) ?? {}) as { [key: string]: Json };
  if (catalog(id).areas) {
    // A file for every area, also an empty one: the site imports all of them.
    for (const area of Object.keys(source)) {
      const file = areaFile(id, language, area);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, serialize(tree[area] ?? {}));
    }
  } else {
    fs.writeFileSync(catalogFile(id, language), serialize(tree));
  }
  const ordered: Lock = {};
  for (const key of flatten(source).keys()) {
    const hash = lock[key];
    if (hash && texts.has(key)) ordered[key] = hash;
  }
  const file = lockFile(id, language);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, serialize(ordered));
}
