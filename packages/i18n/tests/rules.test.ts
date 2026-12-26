import { describe, expect, test } from "bun:test";

import { hashText, linesOfFile, type Json, type Lock } from "./helpers.ts";
import { checkCatalog, checkText, linesOf } from "../src/checks.ts";
import type { Glossary } from "../src/glossary.ts";

const glossary: Glossary = {
  terms: [
    {
      term: "finding",
      match: "\\bfindings?\\b",
      note: "",
      say: { de: "Befund" },
      accept: { de: ["befund"] },
      ban: { de: ["\\bFund(e|en)?\\b"] },
    },
  ],
  keep: ["Classifyre"],
  identical: { de: ["Status"] },
  never: { de: [{ find: "\\b(du|dein)\\b", say: "address people as Sie" }] },
  exceptions: { de: { "a.excused": "a pun" } },
  names: [],
  replaced: [],
  replacedExceptions: {},
};

const source: Json = {
  nav: { findings: "Findings", status: "Status" },
  text: { hello: "Hello {{name}}", note: "Read <code>x</code>" },
};
const target: Json = {
  nav: { findings: "Befunde", status: "Status" },
  text: { hello: "Hallo {{name}}", note: "Lesen Sie <code>x</code>" },
};
const lock: Lock = {
  "nav.findings": hashText("Findings"),
  "nav.status": hashText("Status"),
  "text.hello": hashText("Hello {{name}}"),
  "text.note": hashText("Read <code>x</code>"),
};
const rules = (over: { source?: Json; target?: Json; lock?: Lock }) =>
  checkCatalog({ source, target, lock, language: "de", glossary, ...over }).map(
    (p) => `${p.rule} ${p.key}`,
  );

describe("a language file", () => {
  test("in step with English has no problems", () => {
    expect(rules({})).toEqual([]);
  });

  test("fails on a missing and on an extra text", () => {
    const changed = {
      nav: { findings: "Befunde", status: "Status" },
      text: { hello: "Hallo {{name}}", other: "Lesen Sie <code>x</code>" },
    };
    expect(rules({ target: changed })).toEqual(["extra text.other", "missing text.note"]);
  });

  test("fails when a text is on another line than in English", () => {
    const moved = {
      text: { hello: "Hallo {{name}}", note: "Lesen Sie <code>x</code>" },
      nav: { findings: "Befunde", status: "Status" },
    };
    expect(rules({ target: moved })).toEqual(["line nav.findings"]);
  });

  test("fails when the English text changed after the translation", () => {
    const edited = {
      nav: { findings: "Findings", status: "Status" },
      text: { hello: "Good morning {{name}}", note: "Read <code>x</code>" },
    };
    expect(rules({ source: edited })).toEqual(["outdated text.hello"]);
  });
});

describe("a translation", () => {
  const rulesFor = (en: string, de: string, key = "a.b") =>
    checkText(key, en, de, "de", glossary).map((p) => p.rule);

  test("keeps the placeholders", () => {
    expect(rulesFor("{{count}} rows", "Zeilen")).toEqual(["placeholder"]);
    expect(rulesFor("{{count}} rows", "{{anzahl}} Zeilen")).toEqual(["placeholder"]);
    expect(rulesFor("Rows", "Zeilen {count}")).toEqual(["placeholder"]);
    expect(rulesFor("{{a}} of {{b}}", "von {{b}} sind es {{a}}")).toEqual([]);
  });

  test("keeps tags, line breaks and outer spaces", () => {
    expect(rulesFor("Read <code>x</code>", "Lesen")).toEqual(["tag"]);
    expect(rulesFor("One\ntwo", "Eins zwei")).toEqual(["whitespace"]);
    expect(rulesFor("and ", "und")).toEqual(["whitespace"]);
  });

  test("uses the agreed word", () => {
    expect(rulesFor("Findings", "Funde")).toEqual(["banned", "term"]);
    expect(rulesFor("Findings", "Ergebnisse")).toEqual(["term"]);
    expect(rulesFor("Findings", "Funde", "a.excused")).toEqual([]);
    expect(rulesFor("Every finding is kept until you delete it", "Alles bleibt, bis Sie es löschen")).toEqual([]);
  });

  test("does not take a placeholder's name for a word", () => {
    expect(rulesFor("Of {{finding}}", "Von {{finding}}")).toEqual([]);
  });

  test("uses one form of address", () => {
    expect(rulesFor("Your file", "Das ist Ihr Ordner")).toEqual([]);
    expect(rulesFor("Your file", "Das ist dein Ordner")).toEqual(["style"]);
    // An accented letter does not end a word.
    expect(rulesFor("Your file", "Der Name ist Ändu")).toEqual([]);
    expect(rulesFor("Your file", "Der Name ist édu")).toEqual([]);
  });

  test("is not English, except names and shared words", () => {
    expect(rulesFor("Add evidence", "Add evidence")).toEqual(["untranslated"]);
    expect(rulesFor("Classifyre · {{name}}", "Classifyre · {{name}}")).toEqual([]);
    expect(rulesFor("Status", "Status")).toEqual([]);
  });
});

test("linesOf matches the lines of the written file", () => {
  const tree: Json = { a: "1", list: ["x", "y"], b: { c: { d: "2" } }, e: "3" };
  expect([...linesOf(tree)]).toEqual(linesOfFile(tree));
});
