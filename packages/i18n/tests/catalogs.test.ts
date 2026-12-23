import { describe, expect, test } from "bun:test";

import { CATALOG_IDS, readLock, readRaw, readTree, serialize } from "../src/catalogs.ts";
import { checkCatalog, formatProblems } from "../src/checks.ts";
import { LIVE, LIVE_TARGETS } from "../src/languages.ts";

const HELP =
  "\n\nTranslate what is missing or outdated: `bun run i18n sync`, then `pack` and `apply` " +
  "(see packages/i18n/README.md). A translation that is still right: `bun run i18n confirm`.";

describe.each(CATALOG_IDS)("%s texts", (id) => {
  test.each([...LIVE])("%s.json is written the standard way, one text per line", (language) => {
    expect(readRaw(id, language)).toBe(serialize(readTree(id, language)));
  });

  test.each(LIVE_TARGETS)("%s.json is in step with en.json", (language) => {
    const problems = checkCatalog({
      source: readTree(id, "en"),
      target: readTree(id, language),
      lock: readLock(id, language),
      language,
    });
    if (problems.length > 0)
      throw new Error(formatProblems(`${id}/${language}.json`, problems) + HELP);
    // Thousands of texts: about a second, many times that on a busy machine.
  }, 60_000);
});
