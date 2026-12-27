import { describe, expect, test } from "bun:test";

import {
  checkDocument,
  compareDocuments,
  documentIds,
  readDocumentLock,
} from "../src/documents.ts";
import { LIVE_TARGETS } from "../src/languages.ts";

describe.each(LIVE_TARGETS)("%s posts and long pages", (language) => {
  const lock = readDocumentLock(language);
  test.each(documentIds())("%s has the structure of the current English", (id) => {
    const problems = checkDocument(id, language, lock);
    if (problems.length > 0)
      throw new Error(
        `${id} (${language})\n  ${problems.join("\n  ")}\n\nCarry the change over, then: ` +
          `bun run i18n documents confirm ${id} --lang ${language}`,
      );
  });
});

const post = `---
title: Who reads what
image: /covers/a-en.webp
social:
  description: "Words"
---

## First

See [products](/data-products/) and [access](/data-access-governance/).

![A screen](/a.webp)

\`\`\`sql
SELECT 1;
\`\`\`

<Callout title="One" />
`;
const german = post
  .replace("Who reads what", "Wer was liest")
  .replace("a-en.webp", "a-de.webp")
  .replace('"Words"', '"Wörter"')
  .replace("/data-products/", "/de/data-products/")
  .replace("/data-access-governance/", "/de/berechtigungskonzept-umsetzen/");

describe("a translated post", () => {
  test("may differ in words, language prefixes and pictures", () => {
    expect(compareDocuments(post, german)).toEqual([]);
  });

  test.each([
    ["headings", "## First", "### Erstens"],
    ["images", "![A screen](/a.webp)", ""],
    ["code", "SELECT 1;\n", "SELECT 1;\n-- mehr\n"],
    ["components", "<Callout", "<Card"],
    ["links", "[products](/de/data-products/)", "Produkte"],
    ["front matter", "image:", "cover:"],
  ])("may not differ in its %s", (part, from, to) => {
    const problems = compareDocuments(post, german.replace(from, to));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toStartWith(part);
  });
});
