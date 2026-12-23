/**
 * Translation tool. Run from the repository root: `bun run i18n <command>`.
 *
 *   status  [--lang es] [--catalog web] [--terms]
 *           what is missing, outdated or against a rule
 *   sync    drop texts English no longer has, restore the English order,
 *           and list what needs translating
 *   pack    --lang es [--catalog web] [--only nav,common] [--words 700]
 *           [--all | --rule banned,term | --keys file.json] --out dir
 *           write work files for a translator (NNN.json → answer in NNN.out.json)
 *   check   dir            try the answers without writing anything
 *   apply   dir            put the answers into the language files
 *           --partial      answers may leave ids out (a review sends only changes)
 *   confirm --lang es [--catalog web] (--all | key …)
 *           the English text changed, the translation is still right
 *   documents [--lang de] [id …]
 *           posts and long pages: missing, different structure or outdated
 *   documents confirm --lang de (--all | id …)
 *           the translation was brought in line with the current English
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import {
  CATALOG_IDS,
  flatten,
  hashText,
  readLock,
  readTree,
  writeCatalog,
  type CatalogId,
} from "./catalogs.ts";
import { checkDocument, confirmDocuments, documentIds, readDocumentLock } from "./documents.ts";
import { checkCatalog, checkText, formatProblems, type Rule } from "./checks.ts";
import { requiredMissing, termsIn } from "./glossary.ts";
import { isTarget, TARGETS, type TargetLanguage } from "./languages.ts";
import { usageIndex } from "./usage.ts";

type Item = {
  id: number;
  keys: string[];
  en: string;
  de?: string;
  now?: string;
  why?: string;
  others?: string[];
  at?: string[];
  terms?: Record<string, string>;
};
type Pack = { language: TargetLanguage; catalog: CatalogId; items: Item[] };

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    lang: { type: "string" },
    catalog: { type: "string" },
    only: { type: "string" },
    words: { type: "string", default: "700" },
    out: { type: "string" },
    rule: { type: "string" },
    keys: { type: "string" },
    all: { type: "boolean", default: false },
    terms: { type: "boolean", default: false },
    partial: { type: "boolean", default: false },
  },
});
const [command, ...rest] = positionals;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function languages(): TargetLanguage[] {
  if (!values.lang) return [...TARGETS];
  return values.lang.split(",").map((l) => (isTarget(l) ? l : fail(`Unknown language ${l}`)));
}

function catalogs(): CatalogId[] {
  if (!values.catalog) return CATALOG_IDS;
  return values.catalog.split(",").map((c) => {
    const id = CATALOG_IDS.find((known) => known === c);
    return id ?? fail(`Unknown catalog ${c}; there are ${CATALOG_IDS.join(", ")}`);
  });
}

function load(catalog: CatalogId, language: TargetLanguage) {
  const source = readTree(catalog, "en");
  const target = readTree(catalog, language);
  const lock = readLock(catalog, language);
  return {
    source,
    english: flatten(source),
    texts: flatten(target),
    lock,
    problems: checkCatalog({ source, target, lock, language }),
  };
}

function status(): void {
  for (const catalog of catalogs()) {
    for (const language of languages()) {
      const { english, texts, problems } = load(catalog, language);
      const count = new Map<Rule, number>();
      for (const p of problems) count.set(p.rule, (count.get(p.rule) ?? 0) + 1);
      const summary = [...count].map(([rule, n]) => `${rule} ${n}`).join(", ") || "all good";
      console.log(`${catalog}/${language}: ${texts.size} of ${english.size} texts; ${summary}`);
      if (values.lang) {
        const told = problems.filter((p) => p.rule !== "missing");
        if (told.length > 0) console.log(formatProblems("  details", told, Infinity));
      }
      if (values.terms) {
        for (const [key, text] of english) {
          const target = texts.get(key);
          if (!target) continue;
          for (const miss of requiredMissing(key, text, target, language, undefined, Infinity))
            console.log(`  ${key}: ${miss}\n    ${text}\n    ${target}`);
        }
      }
    }
  }
}

function sync(): void {
  for (const catalog of catalogs()) {
    for (const language of languages()) {
      const { english, texts, lock } = load(catalog, language);
      if (texts.size === 0) continue;
      const dropped = [...texts.keys()].filter((key) => !english.has(key));
      dropped.forEach((key) => texts.delete(key));
      writeCatalog(catalog, language, texts, lock);
      const todo = [...english].filter(
        ([key, text]) => !texts.has(key) || lock[key] !== hashText(text),
      );
      console.log(
        `${catalog}/${language}: ${dropped.length} dropped, ${todo.length} to translate` +
          (todo.length > 0 ? `\n${todo.slice(0, 20).map(([k]) => `  ${k}`).join("\n")}` : ""),
      );
    }
  }
}

function pack(): void {
  const out = values.out ?? fail("pack needs --out <dir>");
  const only = values.only?.split(",");
  const rules = values.rule?.split(",");
  const picked = values.keys
    ? new Set(JSON.parse(fs.readFileSync(values.keys, "utf8")) as string[])
    : null;
  const limit = Number(values.words);
  for (const catalog of catalogs()) {
    const usage = usageIndex(catalog);
    const german = flatten(readTree(catalog, "de"));
    for (const language of languages()) {
      const { english, texts, lock, problems } = load(catalog, language);
      const why = new Map<string, string>();
      for (const p of problems)
        if (p.rule !== "missing" && (!rules || rules.includes(p.rule)))
          why.set(p.key, [why.get(p.key), p.detail].filter(Boolean).join("; "));

      // Every wording already in use for the same English text.
      const wordings = new Map<string, Set<string>>();
      for (const [key, en] of english) {
        const text = texts.get(key);
        if (text) wordings.set(en, (wordings.get(en) ?? new Set()).add(text));
      }

      // A sentence used twice is translated once. Short texts are not merged:
      // "Open" can be a button here and a state there.
      const items: Item[] = [];
      const seen = new Map<string, Item>();
      for (const [key, en] of english) {
        if (only && !only.some((o) => key === o || key.startsWith(`${o}.`))) continue;
        if (picked && !picked.has(key)) continue;
        if (rules && !why.has(key)) continue;
        const done = texts.has(key) && lock[key] === hashText(en);
        if (!values.all && !picked && !rules && done) continue;
        const twin = en.split(/\s+/).length >= 5 ? seen.get(en) : undefined;
        if (twin) {
          twin.keys.push(key);
          continue;
        }
        const terms = Object.fromEntries(
          termsIn(en)
            .filter((t) => t.say[language])
            .map((t) => [t.term, t.say[language]!]),
        );
        const item: Item = { id: items.length + 1, keys: [key], en };
        if (language !== "de" && german.has(key)) item.de = german.get(key)!;
        // The English text that stands in until it is translated tells nothing.
        const standIn = texts.get(key) === en && lock[key] !== hashText(en);
        if (texts.has(key) && !standIn) item.now = texts.get(key)!;
        if (why.has(key) && !standIn) item.why = why.get(key)!;
        const others = [...(wordings.get(en) ?? [])].filter((text) => text !== item.now && text !== en);
        if (others.length > 0) item.others = others;
        const at = usage(key);
        if (at.length > 0) item.at = at;
        if (Object.keys(terms).length > 0) item.terms = terms;
        items.push(item);
        seen.set(en, item);
      }

      const dir = path.join(out, language, catalog);
      fs.mkdirSync(dir, { recursive: true });
      let batch: Item[] = [];
      let words = 0;
      let number = 0;
      const flush = () => {
        if (batch.length === 0) return;
        number += 1;
        const file = path.join(dir, `${String(number).padStart(3, "0")}.json`);
        // One text per line, to be readable and cheap to read.
        const lines = batch.map((item) => JSON.stringify(item)).join(",\n");
        fs.writeFileSync(
          file,
          `{"language":"${language}","catalog":"${catalog}","items":[\n${lines}\n]}\n`,
        );
        batch = [];
        words = 0;
      };
      for (const item of items) {
        batch.push(item);
        words += item.en.split(/\s+/).length;
        if (words >= limit || batch.length >= 160) flush();
      }
      flush();
      console.log(`${catalog}/${language}: ${items.length} texts in ${number} file(s), ${dir}`);
    }
  }
}

/** Posts and the long pages: what is missing, differs in structure or is outdated. */
function documents(): void {
  const wanted = rest[0] === "confirm" ? rest.slice(1) : rest;
  const ids = documentIds().filter((id) => wanted.length === 0 || wanted.includes(id));
  if (ids.length === 0) fail(`No such document; there are ${documentIds().join(", ")}`);
  if (rest[0] === "confirm" && wanted.length === 0 && !values.all)
    fail("Name the documents, or --all");
  for (const language of languages()) {
    if (rest[0] === "confirm") confirmDocuments(language, ids);
    const lock = readDocumentLock(language);
    const problems = ids.flatMap((id) =>
      checkDocument(id, language, lock).map((problem) => `  ${id}: ${problem}`),
    );
    console.log(`documents/${language}: ${ids.length} checked, ${problems.length} problem(s)`);
    if (values.lang && problems.length > 0) console.log(problems.join("\n"));
  }
}

function* answerFiles(target: string): Generator<string> {
  if (fs.statSync(target).isFile()) {
    yield target;
    return;
  }
  for (const entry of fs.readdirSync(target, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) yield* answerFiles(full);
    else if (entry.name.endsWith(".out.json")) yield full;
  }
}

function apply(write = true): void {
  let refused = 0;
  const work = new Map<string, { pack: Pack; answers: Record<string, string>; file: string }[]>();
  for (const target of rest.length > 0 ? rest : fail("needs a directory or file")) {
    for (const file of answerFiles(target)) {
      let answers: Record<string, string>;
      try {
        answers = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string>;
      } catch (error) {
        console.log(`${file}: not valid JSON (${(error as Error).message})`);
        refused += 1;
        continue;
      }
      const source = JSON.parse(
        fs.readFileSync(file.replace(/\.out\.json$/, ".json"), "utf8"),
      ) as Pack;
      const id = `${source.catalog}/${source.language}`;
      work.set(id, [...(work.get(id) ?? []), { pack: source, answers, file }]);
    }
  }
  for (const [id, entries] of work) {
    const { catalog, language } = entries[0]!.pack;
    const { english, texts, lock } = load(catalog, language);
    let written = 0;
    for (const { pack: source, answers, file } of entries) {
      const known = new Set(source.items.map((item) => String(item.id)));
      const strange = Object.keys(answers).filter((key) => !known.has(key));
      if (strange.length > 0) console.log(`${file}: unknown ids ${strange.join(", ")}`);
      for (const item of source.items) {
        const answer = answers[String(item.id)];
        if (answer === undefined && values.partial) continue;
        const problems =
          typeof answer !== "string"
            ? [{ rule: "missing", detail: "no answer" }]
            : item.keys.flatMap((key) =>
                english.get(key) === item.en
                  ? checkText(key, item.en, answer, language)
                  : [{ rule: "outdated", detail: "English changed since pack" }],
              );
        if (problems.length > 0 || typeof answer !== "string") {
          refused += 1;
          console.log(
            `${path.basename(path.dirname(file))}/${path.basename(file)} #${item.id} ${item.keys[0]}: ` +
              problems.map((p) => `${p.rule}: ${p.detail}`).join("; "),
          );
          continue;
        }
        for (const key of item.keys) {
          texts.set(key, answer);
          lock[key] = hashText(item.en);
          written += 1;
        }
      }
    }
    if (write) writeCatalog(catalog, language, texts, lock);
    console.log(`${id}: ${written} texts ${write ? "written" : "are fine"}`);
  }
  if (refused > 0) fail(`${refused} refused; correct them in the .out.json files and run it again`);
}

function confirm(): void {
  if (!values.lang) fail("confirm needs --lang");
  for (const catalog of catalogs()) {
    for (const language of languages()) {
      const { english, texts, lock } = load(catalog, language);
      const keys = values.all ? [...texts.keys()] : rest;
      let count = 0;
      for (const key of keys) {
        const en = english.get(key);
        if (en === undefined || !texts.has(key)) continue;
        lock[key] = hashText(en);
        count += 1;
      }
      if (count > 0) writeCatalog(catalog, language, texts, lock);
      console.log(`${catalog}/${language}: ${count} confirmed`);
    }
  }
}

const commands: Record<string, () => void> = {
  status,
  sync,
  pack,
  check: () => apply(false),
  apply: () => apply(),
  confirm,
  documents,
};
(commands[command ?? ""] ?? (() => fail(`Commands: ${Object.keys(commands).join(", ")}`)))();
