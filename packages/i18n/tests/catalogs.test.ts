import { describe, expect, test } from "bun:test";

import { CATALOG_IDS, readLock, readRaw, readTree, serialize, type Json } from "../src/catalogs.ts";
import { checkCatalog, formatProblems } from "../src/checks.ts";
import { LIVE, LIVE_TARGETS } from "../src/languages.ts";

const HELP =
  "\n\nTranslate what is missing or outdated: `bun run i18n sync`, then `pack` and `apply` " +
  "(see packages/i18n/README.md). A translation that is still right: `bun run i18n confirm`.";

describe.each(CATALOG_IDS)("%s texts", (id) => {
  test.each([...LIVE])("%s is written the standard way, one text per line", (language) => {
    for (const raw of readRaw(id, language).values())
      expect(raw).toBe(serialize(JSON.parse(raw) as Json));
  });

  test.each(LIVE_TARGETS)("%s is in step with English", (language) => {
    const problems = checkCatalog({
      source: readTree(id, "en"),
      target: readTree(id, language),
      lock: readLock(id, language),
      language,
    });
    if (problems.length > 0)
      throw new Error(formatProblems(`${id}/${language}`, problems) + HELP);
    // Thousands of texts: about a second, many times that on a busy machine.
  }, 60_000);
});
