import fs from "node:fs";
import path from "node:path";

import { hashText, PACKAGE_DIR, REPO, serialize, type Lock } from "./catalogs.ts";
import { LANGUAGES, type LanguageCode, type TargetLanguage } from "./languages.ts";

/**
 * The long texts: blog posts and the pages written as TSX. Each language has
 * its own file, so the checks compare what must not differ between them.
 */
const SITE = path.join(REPO, "apps/marketing");
const POSTS = ["articles", "cases"] as const;
const VIEWS = ["privacy", "made-in-europe"] as const;

/** `articles/<slug>`, `cases/<slug>`, `views/<name>`. */
export function documentIds(): string[] {
  const posts = POSTS.flatMap((section) =>
    fs
      .readdirSync(path.join(SITE, "content/blog", section), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${section}/${entry.name}`),
  );
  return [...posts, ...VIEWS.map((name) => `views/${name}`)];
}

export function documentFile(id: string, language: LanguageCode): string {
  const [section, name] = id.split("/") as [string, string];
  if (section === "views") return path.join(SITE, "src/views", language, `${name}.tsx`);
  const dir =
    language === "en"
      ? path.join(SITE, "content/blog", section)
      : path.join(SITE, "i18n", language, `docusaurus-plugin-content-blog-${section}`);
  return path.join(dir, name, "index.mdx");
}

export function readDocument(id: string, language: LanguageCode): string | null {
  const file = documentFile(id, language);
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
}

/** Front matter whose value is words; every other field must be the same. */
const WORDS = new Set([
  "title",
  "description",
  "keywords",
  "tags",
  "imageAlt",
  "showcaseQuestion",
  "showcaseAudience",
  "showcaseAngle",
  // Inside `social`.
  "twitterTitle",
  "twitterDescription",
]);

/** `cover-de.webp` is the German picture of `cover-en.webp`; a video's `?hl=de` is no other video. */
const picture = (address: string) =>
  address.replace(/\?.*$/, "").replace(/-[a-z]{2}(\.(?:webp|png|svg|mp4|webm))/g, "-<lang>$1");


const LANGUAGE_PREFIX = new RegExp(`^/(?:${LANGUAGES.map((l) => l.code).join("|")})(?=/|$)`);

/** A link without its language. A topic page has another address in each. */
function neutral(link: string): string {
  if (!/^(https?:|mailto:|\/|#)/.test(link)) return "…"; // an expression in TSX
  const [, origin = "", rest = ""] = /^(https?:\/\/[^/]+)?(.*)$/.exec(link) ?? [];
  // Elsewhere the page in the reader's own language is the better link.
  if (origin && !/^https?:\/\/(?:[\w-]+\.)*classifyre\.com$/.test(origin)) return origin;
  if (!origin && !rest.startsWith("/")) return link.split(":")[0]!;
  const bare = rest.replace(LANGUAGE_PREFIX, "").replace(/^\/|\/$/g, "");
  return `${origin}/${topics().get(bare) ?? bare}`;
}

let topicIds: Map<string, string> | undefined;
function topics(): Map<string, string> {
  if (!topicIds) {
    const file = path.join(SITE, "src/lib/topic-slugs.json");
    const list = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string>[];
    topicIds = new Map(
      list.flatMap((topic) =>
        LANGUAGES.flatMap(({ code }): [string, string][] =>
          topic[code] ? [[topic[code], topic.id!]] : [],
        ),
      ),
    );
  }
  return topicIds;
}

/** Differences that are right. */
const EXCEPTIONS: Partial<Record<TargetLanguage, Record<string, (keyof Outline)[]>>> = {
  // About a German subject: the English one links to this edition.
  de: { "cases/dach-betriebsrat-dsgvo-bi": ["links"] },
};

export type Outline = Record<"front matter" | "headings" | "components" | "code" | "images" | "links", string[]>;

/** What a document consists of, in order, without its words. */
export function outline(text: string): Outline {
  const [, front = "", body = text] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text) ?? [];
  const code = [...body.matchAll(/^```(\w*).*\n([\s\S]*?)^```/gm)];
  const prose = body
    .replace(/^```[\s\S]*?^```/gm, "")
    .replace(/`[^`\n]*`/g, "``")
    .replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "");
  return {
    "front matter": front
      .split(/\n(?= *\w+:)/)
      .filter(Boolean)
      .map((field) => {
        const [name = "", ...value] = field.split(":");
        if (name === "showcaseSystems") return `${name}: ${field.split("\n").length - 1}`;
        return WORDS.has(name.trim()) ? name : `${name}:${picture(value.join(":"))}`;
      }),
    headings: [...prose.matchAll(/^(#{1,6}) /gm)].map((m) => m[1]!),
    components: [...prose.matchAll(/<([A-Z]\w*|table|tr|td|th|ul|ol|li|h[1-6])[\s/>]/g)].map((m) => m[1]!),
    // Comments and sample values are translated, the number of lines is not.
    code: code.map((m) => `${m[1]} ${m[2]!.split("\n").length - 1} lines`),
    images: [...prose.matchAll(/!\[[^\]]*\]\(([^)\s]+)|\bsrc=["{]+([^"}]+)/g)].map((m) => picture(m[1] ?? m[2]!)),
    links: [...prose.matchAll(/(?<!!)\[[^\]]*\]\(([^)\s]+)|\bhref=["{]+([^"}\n]+)/g)]
      .map((m) => neutral(m[1] ?? m[2]!))
      // Word order may put two links of a sentence the other way round.
      .sort(),
  };
}

/** What differs from the English document, in words. */
export function compareDocuments(
  source: string,
  target: string,
  except: readonly (keyof Outline)[] = [],
): string[] {
  const en = outline(source);
  const other = outline(target);
  const problems: string[] = [];
  for (const part of Object.keys(en) as (keyof Outline)[]) {
    if (except.includes(part)) continue;
    const a = en[part];
    const b = other[part];
    const at = a.findIndex((value, i) => value !== b[i]);
    if (at < 0 && a.length === b.length) continue;
    const where = at < 0 ? a.length : at;
    problems.push(
      `${part}: English has ${a.length}, this has ${b.length}; first difference at ` +
        `${where + 1}: ${JSON.stringify(a[where] ?? null)} / ${JSON.stringify(b[where] ?? null)}`,
    );
  }
  return problems;
}

const lockFile = (language: TargetLanguage) =>
  path.join(PACKAGE_DIR, "locks/documents", `${language}.json`);

export function readDocumentLock(language: TargetLanguage): Lock {
  const file = lockFile(language);
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Lock) : {};
}

/** Notes that these translations were made from the English as it is now. */
export function confirmDocuments(language: TargetLanguage, ids: readonly string[]): void {
  const lock = readDocumentLock(language);
  for (const id of ids) lock[id] = hashText(readDocument(id, "en") ?? "");
  const ordered = Object.fromEntries(
    documentIds()
      .filter((id) => lock[id] && readDocument(id, language) !== null)
      .map((id) => [id, lock[id]!]),
  );
  fs.mkdirSync(path.dirname(lockFile(language)), { recursive: true });
  fs.writeFileSync(lockFile(language), serialize(ordered));
}

export function checkDocument(id: string, language: TargetLanguage, lock: Lock): string[] {
  const source = readDocument(id, "en");
  const target = readDocument(id, language);
  if (source === null) return ["there is no English version"];
  if (target === null) return ["missing"];
  const problems = compareDocuments(source, target, EXCEPTIONS[language]?.[id]);
  if (lock[id] !== hashText(source))
    problems.push("outdated: the English changed after this was translated");
  return problems;
}
