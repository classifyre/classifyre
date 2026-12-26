import { expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

import { REPO } from "../src/catalogs.ts";
import { LANGUAGES, LIVE } from "../src/languages.ts";

/**
 * The language list is written down once per program, because none of them can
 * import from another (Next's config, the API, the generated client, a shell
 * script). A language added to one and forgotten in another shows up here.
 */
const read = (file: string) => fs.readFileSync(path.join(REPO, file), "utf8");
const quoted = (text: string) => [...text.matchAll(/["'](\w+)["']/g)].map((m) => m[1]!);

function listIn(file: string, pattern: RegExp): string[] {
  const found = pattern.exec(read(file));
  if (!found) throw new Error(`No language list matching ${pattern} in ${file}`);
  return quoted(found[1]!);
}

const codes: string[] = LANGUAGES.map((l) => l.code);

test.each([
  ["apps/web/lib/locale-detection.ts", /export const LOCALES = \[([^\]]*)\]/],
  ["apps/web/next.config.mjs", /const LOCALES = \[([^\]]*)\]/],
  ["packages/api-client/src/client.ts", /const LOCALE_PREFIXES = new Set\(\[([^\]]*)\]/],
  ["apps/api/src/tenant-integrations/webhooks/destinations/chat-text.ts", /CHAT_LANGUAGES = \[([^\]]*)\]/],
  ["helm/classifyre/files/iam/setup-realm.sh", /supportedLocales=\[([^\]]*)\]/],
])("%s has every language", (file, pattern) => {
  expect(listIn(file, pattern)).toEqual(codes);
});

test("the public site offers the finished languages, and only those", () => {
  const live: string[] = [...LIVE];
  expect(
    listIn("apps/marketing/src/lib/locale.ts", /export const LOCALES = \[([^\]]*)\]/),
  ).toEqual(live);
});

test("no new workspace can take the name of a language", () => {
  const reserved = listIn(
    "apps/api/src/namespace/namespace.constants.ts",
    /RESERVED_WEB_PREFIXES = new Set<string>\(\[([\s\S]*?)\n\]\)/,
  );
  expect(reserved).toEqual(expect.arrayContaining(codes));
});

test("the instance setting offers every language", () => {
  const settings: string[] = LANGUAGES.map((l) => l.setting);
  expect(
    listIn(
      "apps/api/src/dto/instance-settings-response.dto.ts",
      /INSTANCE_LANGUAGE_VALUES = \[([^\]]*)\]/,
    ),
  ).toEqual(["AUTOMATIC", ...settings]);
  const inDatabase = /enum InstanceLanguage \{([^}]*)\}/.exec(
    read("apps/api/prisma/schema.prisma"),
  );
  expect(inDatabase?.[1]?.trim().split(/\s+/)).toEqual(["AUTOMATIC", ...settings]);
});
