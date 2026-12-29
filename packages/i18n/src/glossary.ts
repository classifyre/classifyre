import raw from "../glossary.json" with { type: "json" };
import type { TargetLanguage } from "./languages.ts";

export type Term = {
  /** What the term is called in English. */
  term: string;
  /** Regular expression that finds it in an English text (case ignored). */
  match: string;
  /** What it means here, for the translator. */
  note: string;
  /** The approved word per language, as shown to translators. */
  say: Partial<Record<TargetLanguage, string>>;
  /**
   * Regular expressions, one of which a short text must contain when the
   * English one has the term. Left out: the approved word itself.
   */
  accept?: Partial<Record<TargetLanguage, string[]>>;
  /** Only advice for translators: the word has too many uses to demand it in labels. */
  soft?: boolean;
  /** Words that must never stand for this term (regular expressions). */
  ban?: Partial<Record<TargetLanguage, string[]>>;
};

export type Glossary = {
  terms: Term[];
  /** Never translated, in any language. */
  keep: string[];
  /** Names of others, and of our agent templates, that contain one of the terms. */
  names: string[];
  /** Words (or whole texts) that are the same in that language as in English. */
  identical: Partial<Record<TargetLanguage, string[]>>;
  /** Wording that is wrong whatever the English says: the wrong form of address. */
  never: Partial<Record<TargetLanguage, { find: string; say: string }[]>>;
  /** Keys where a rule does not fit, with the reason. */
  exceptions: Partial<Record<TargetLanguage, Record<string, string>>>;
  /** English words `apps/web/ia/vocabulary.md` replaced; no English text may bring one back. */
  replaced: { find: string; say: string }[];
  /** English texts and posts (key or document id) where such a word is right, with the reason. */
  replacedExceptions: Record<string, string>;
};

export const GLOSSARY = raw as unknown as Glossary;

/**
 * Longer texts may say "it" or rephrase; there the term is only reported by
 * `status --terms`. A label has no room for that and must use the word.
 */
export const LABEL_WORDS = 6;

const cache = new Map<string, RegExp>();
/** `\b` that knows accented letters: "Enquêtes" does not contain the word "tes". */
const LETTER = "[\\p{L}\\p{N}_]";
const EDGE = `(?:(?<!${LETTER})(?=${LETTER})|(?<=${LETTER})(?!${LETTER}))`;

function regex(pattern: string, flags: string): RegExp {
  const id = `${flags}/${pattern}`;
  let found = cache.get(id);
  if (!found) {
    found = new RegExp(pattern.replaceAll("\\b", EDGE), flags);
    cache.set(id, found);
  }
  return found;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * What is code is not a word: the names inside {{…}}, `asset.findings`,
 * `Finding(…)`, `detect(asset, ctx)`, `"findings":` in an example, `^entity:` in a pattern.
 */
const words = (text: string, glossary: Glossary = GLOSSARY) =>
  glossary.names
    .reduce((left, name) => left.replaceAll(name, "…"), text)
    .replace(/\{\{\w+\}\}/g, "…")
    .replace(/`[^`]*`/g, "…")
    .replace(/\b[a-z]\w*(\.[a-z]\w*)+\b(\(\))?/g, "…")
    .replace(/\b[A-Z]\w*\((?:[^)]*(?:=|\.\.\.)[^)]*)?\)/g, "…")
    .replace(/\b[a-z]\w*\((?:\w+(?:, \w+)+)?\)/g, "…")
    .replace(/"\w+"(?=\s*:)/g, "…")
    .replace(/\^\w+:/g, "…");

/** Every language asks for the same English texts, so each is searched once. */
const found = new WeakMap<Glossary, Map<string, Term[]>>();

export function termsIn(source: string, glossary: Glossary = GLOSSARY): Term[] {
  let known = found.get(glossary);
  if (!known) found.set(glossary, (known = new Map()));
  let terms = known.get(source);
  if (!terms) {
    const text = words(source);
    terms = glossary.terms.filter((term) => regex(term.match, "iu").test(text));
    known.set(source, terms);
  }
  return terms;
}

export function neverIn(
  key: string,
  target: string,
  language: TargetLanguage,
  glossary: Glossary = GLOSSARY,
): string[] {
  if (excepted(key, language, glossary)) return [];
  return (glossary.never[language] ?? []).flatMap(({ find, say }) => {
    const found = words(target).match(regex(find, "u"));
    return found ? [`"${found[0]}"; ${say}`] : [];
  });
}

/** Words in an English text that the vocabulary has replaced. */
export function replacedIn(id: string, text: string, glossary: Glossary = GLOSSARY): string[] {
  if (glossary.replacedExceptions[id]) return [];
  // An address keeps the old word: `/investigations/inquiry/`, `inquiry-watch.webp`.
  // So does a component's attribute: `section="cases"`.
  const prose = text
    .replace(/\bsection="[^"]*"/g, "…")
    .replace(/`[^`]*`/g, "…")
    .replace(/\]\([^)]*\)|https?:\/\/\S+|\/[\w./-]+/g, "…");
  return glossary.replaced.flatMap(({ find, say }) =>
    [...prose.matchAll(regex(find, "gu"))].map((hit) => `"${hit[0]}"; say "${say}"`),
  );
}

function excepted(key: string, language: TargetLanguage, glossary: Glossary): boolean {
  return Boolean(glossary.exceptions[language]?.[key]);
}

export function bannedIn(
  key: string,
  source: string,
  target: string,
  language: TargetLanguage,
  glossary: Glossary = GLOSSARY,
): string[] {
  if (excepted(key, language, glossary)) return [];
  const hits: string[] = [];
  for (const term of termsIn(source, glossary)) {
    for (const pattern of term.ban?.[language] ?? []) {
      const found = words(target).match(regex(pattern, "u"));
      if (found)
        hits.push(`"${found[0]}" for "${term.term}"; say "${term.say[language]}"`);
    }
  }
  return hits;
}

export function requiredMissing(
  key: string,
  source: string,
  target: string,
  language: TargetLanguage,
  glossary: Glossary = GLOSSARY,
  maxWords = LABEL_WORDS,
): string[] {
  if (excepted(key, language, glossary)) return [];
  if (source.split(/\s+/).length > maxWords) return [];
  return termsIn(source, glossary)
    .filter((term) => {
      if (term.soft) return false;
      const say = term.say[language];
      if (!say) return false;
      const accept = term.accept?.[language] ?? [escape(say)];
      return !accept.some((pattern) => regex(pattern, "iu").test(words(target)));
    })
    .map((term) => `"${term.term}" should be "${term.say[language]}"`);
}

/** Texts that are rightly the same as in English: names, code, shared words. */
export function isAllowedIdentical(
  text: string,
  language: TargetLanguage,
  glossary: Glossary = GLOSSARY,
): boolean {
  const same = glossary.identical[language] ?? [];
  if (same.includes(text)) return true;
  let rest = text
    .replace(/\{\{\w+\}\}/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    // Code people see in examples: an address, a path, a column, a setting.
    .replace(/\S+@\S+\.\w+/g, " ")
    .replace(/[\p{L}\p{N}_./-]+/gu, (word) =>
      /^[\w./-]+$/.test(word) && /[\w-][._/][\w-]/.test(word) ? " " : word,
    );
  if (/^\s*[{[]/.test(rest)) return true; // a JSON example
  if (/^[ -]*\w+:(?: [\w.-]+)?$/.test(text)) return true; // a line of YAML
  const names = [...glossary.keep, ...same].sort((a, b) => b.length - a.length);
  for (const name of names)
    rest = rest.replace(
      regex(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, "gu"),
      " ",
    );
  return !/\p{L}{2,}/u.test(rest);
}
