import { flatten, hashText, type Json, type Lock, type Texts } from "./catalogs.ts";
import {
  bannedIn,
  GLOSSARY,
  neverIn,
  isAllowedIdentical,
  requiredMissing,
  type Glossary,
} from "./glossary.ts";
import type { TargetLanguage } from "./languages.ts";

export type Problem = { key: string; rule: Rule; detail: string };
export type Rule =
  | "missing"
  | "extra"
  | "line"
  | "placeholder"
  | "tag"
  | "whitespace"
  | "outdated"
  | "term"
  | "banned"
  | "style"
  | "untranslated"
  | "empty";

const PLACEHOLDER = /\{\{\w+\}\}/g;
/** Markup only: `<address>` in a sample path is a word and gets translated. */
const TAG = /<\/?(?:a|b|br|code|em|i|kbd|link|small|span|strong|u)\s*\/?>/g;

/** Different placeholders, not how often each is used: word order may repeat one. */
function kinds(text: string, pattern: RegExp): string {
  return [...new Set(text.match(pattern) ?? [])].sort().join(" ");
}

/** The rules a single translation must meet, whatever file it is in. */
export function checkText(
  key: string,
  source: string,
  target: string,
  language: TargetLanguage,
  glossary: Glossary = GLOSSARY,
): Problem[] {
  const problems: Problem[] = [];
  const add = (rule: Rule, detail: string) => problems.push({ key, rule, detail });

  if (source.trim() !== "" && target.trim() === "") add("empty", "no text");
  const wanted = kinds(source, PLACEHOLDER);
  const got = kinds(target, PLACEHOLDER);
  if (wanted !== got) add("placeholder", `English has [${wanted}], this has [${got}]`);
  if (/(?<!\{)\{\w+\}(?!\})/.test(target) && !/(?<!\{)\{\w+\}(?!\})/.test(source))
    add("placeholder", "single braces are never filled in; use {{name}}");
  if (kinds(source, TAG) !== kinds(target, TAG)) add("tag", "tags differ from English");
  // French puts a space before ";" and ":", also where the text starts with one.
  const start = language === "fr" ? target.replace(/^\s(?=[;:!?»])/, "") : target;
  if (/^\s/.test(source) !== /^\s/.test(start) || /\s$/.test(source) !== /\s$/.test(target))
    add("whitespace", "space at the start or end differs from English");
  if (source.split("\n").length !== target.split("\n").length)
    add("whitespace", "number of lines differs from English");

  if (source === target) {
    if (!isAllowedIdentical(source, language, glossary))
      add("untranslated", `still English: "${source}"`);
    return problems;
  }
  for (const hit of bannedIn(key, source, target, language, glossary))
    add("banned", hit);
  for (const hit of neverIn(key, target, language, glossary)) add("style", hit);
  for (const miss of requiredMissing(key, source, target, language, glossary))
    add("term", miss);
  return problems;
}

/** Line of every text in a JSON file as `serialize` writes it. */
export function linesOf(tree: Json): Map<string, number> {
  const lines = new Map<string, number>();
  let line = 1;
  const walk = (node: Json, prefix: string) => {
    if (typeof node === "string") {
      lines.set(prefix, line);
      return;
    }
    const entries = Array.isArray(node)
      ? node.map((value, i) => [String(i), value] as const)
      : Object.entries(node);
    for (const [key, value] of entries) {
      line += 1;
      walk(value, prefix ? `${prefix}.${key}` : key);
    }
    if (entries.length > 0) line += 1;
  };
  walk(tree, "");
  return lines;
}

/** Every rule for one language file against the English one. */
export function checkCatalog(input: {
  source: Json;
  target: Json;
  lock: Lock;
  language: TargetLanguage;
  glossary?: Glossary;
}): Problem[] {
  const { source, target, lock, language, glossary = GLOSSARY } = input;
  const english: Texts = flatten(source);
  const texts: Texts = flatten(target);
  const problems: Problem[] = [];

  for (const key of texts.keys())
    if (!english.has(key))
      problems.push({ key, rule: "extra", detail: "not in the English file" });

  const wantedLines = linesOf(source);
  const lines = linesOf(target);
  let moved = false;
  for (const [key, text] of english) {
    const translated = texts.get(key);
    if (translated === undefined) {
      problems.push({ key, rule: "missing", detail: `no translation of "${text}"` });
      continue;
    }
    // Only the first: everything after it is off by the same amount.
    if (!moved && lines.get(key) !== wantedLines.get(key)) {
      moved = true;
      problems.push({
        key,
        rule: "line",
        detail: `on line ${lines.get(key)}, in English on line ${wantedLines.get(key)}`,
      });
    }
    if (lock[key] !== hashText(text))
      problems.push({
        key,
        rule: "outdated",
        detail: `the English text changed after this was translated: "${text}"`,
      });
    problems.push(...checkText(key, text, translated, language, glossary));
  }
  return problems;
}

export function formatProblems(where: string, problems: Problem[], limit = 60): string {
  const shown = problems
    .slice(0, limit)
    .map((p) => `  ${p.rule.padEnd(12)} ${p.key}: ${p.detail}`);
  if (problems.length > limit) shown.push(`  … and ${problems.length - limit} more`);
  return `${where}: ${problems.length} problem(s)\n${shown.join("\n")}`;
}
