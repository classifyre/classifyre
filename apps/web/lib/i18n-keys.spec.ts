/**
 * What only the web app knows about its texts: the placeholders its page
 * titles are filled with. Everything else a language file must meet (every
 * key, on the same line, up to date, the agreed words) is checked for all apps
 * at once in `packages/i18n`.
 */

import { TRANSLATIONS } from "@/i18n/server";

/**
 * Placeholders `entityMetadata()` supplies. A `*WithEntity` template that asks
 * for anything else renders the literal `{{method}}` on the page, because
 * `translate()` falls back to `` `{{${paramKey}}}` `` for a missing param.
 */
const ENTITY_TEMPLATE_PARAMS = new Set(["name"]);

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): Array<[string, string]> {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[prefix + key, value] as [string, string]]
      : leaves(value, `${prefix}${key}.`),
  );
}

describe.each(Object.entries(TRANSLATIONS))("page titles in %s", (_, texts) => {
  const templates = leaves(texts.seo as Tree).filter(([path]) =>
    path.endsWith("WithEntity"),
  );

  it("only ask for placeholders the code supplies", () => {
    const offenders = templates.flatMap(([path, value]) => {
      const unknown = [...value.matchAll(/\{\{(\w+)\}\}/g)]
        .map((m) => m[1]!)
        .filter((name) => !ENTITY_TEMPLATE_PARAMS.has(name));
      return unknown.length > 0 ? [`${path}: ${unknown.join(", ")}`] : [];
    });
    expect(offenders).toEqual([]);
  });

  it("name the thing the page is about", () => {
    const nameless = templates
      .filter(([, value]) => !value.includes("{{name}}"))
      .map(([path]) => path);
    expect(nameless).toEqual([]);
  });
});
