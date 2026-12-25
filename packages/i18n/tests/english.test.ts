import { describe, expect, test } from "bun:test";

import { CATALOG_IDS, flatten, readTree } from "../src/catalogs.ts";
import { documentIds, readDocument } from "../src/documents.ts";
import { GLOSSARY, replacedIn } from "../src/glossary.ts";

/**
 * The English side of the vocabulary (`apps/web/ia/vocabulary.md`): one word per
 * thing in the app, the API messages, the website and its posts. The words of
 * the other languages are checked by the terms of `glossary.json`.
 */
describe("English texts use the agreed words", () => {
  test.each(CATALOG_IDS)("%s", (id) => {
    const found = [...flatten(readTree(id, "en"))].flatMap(([key, text]) =>
      replacedIn(key, text).map((hit) => `${key}: ${hit}`),
    );
    expect(found).toEqual([]);
  });

  test.each(documentIds())("%s", (id) => {
    expect(replacedIn(id, readDocument(id, "en")!)).toEqual([]);
  });
});

test("a replaced word is found in words, not in addresses and code", () => {
  expect(replacedIn("x", "Open the inquiry and set its severity")).toHaveLength(2);
  expect(
    replacedIn("x", "A [watch](/investigations/inquiry/), `severity` and /a/inquiry-watch.webp"),
  ).toEqual([]);
});

test("every exception still has its text", () => {
  const known = new Set([
    ...CATALOG_IDS.flatMap((id) => [...flatten(readTree(id, "en")).keys()]),
    ...documentIds(),
  ]);
  expect(Object.keys(GLOSSARY.replacedExceptions).filter((id) => !known.has(id))).toEqual([]);
});
