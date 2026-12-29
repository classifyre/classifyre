/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import fs from "node:fs";
import path from "node:path";

import { getHome } from "../src/content/home";
import { localized, phrase, textsOf } from "../src/content/localized";
import { llmsTxt, markdownPath, robotsTxt } from "../src/lib/crawler-files";
import {
  autoRedirectTarget,
  isTranslated,
  LOCALES,
  pagePath,
  pickLocale,
  stripLocalePrefix,
  switchPath,
  type Locale,
} from "../src/lib/locale";
import { prePaintRedirectScript } from "../src/lib/pre-paint-redirect";
import topicSlugs from "../src/lib/topic-slugs.json";

/** Runs the script from the page's head and says where it sends the reader. */
function prePaint(
  pathname: string,
  languages: string[],
  cookie = "",
): string | null {
  let target: string | null = null;
  const location = {
    pathname,
    search: "",
    hash: "",
    replace: (to: string) => (target = to),
  };
  new Function("location", "document", "navigator", prePaintRedirectScript())(
    location,
    { cookie },
    { languages },
  );
  return target;
}

const readers: [string[], Locale][] = [
  [["de-AT", "en"], "de"],
  [["en-GB", "de"], "en"],
  [["pl", "de-CH"], "pl"],
  [["nl", "sv-FI"], "sv"],
  [["nl", "ja"], "en"],
  [[], "en"],
];

describe("the language a reader gets", () => {
  test.each(readers)(
    "%j → %s, before the first paint and after",
    (languages, expected) => {
      expect(pickLocale(languages)).toBe(expected);
      for (const page of [
        "/",
        "/get/",
        ...topicSlugs.map((topic) => `/${topic.en}/`),
      ])
        expect(prePaint(page, languages)).toBe(
          autoRedirectTarget(page, expected),
        );
    },
  );

  test("is the one they chose before, also English", () => {
    expect(prePaint("/get/", ["de"], "a=1; NEXT_LOCALE=en")).toBeNull();
    expect(prePaint("/get/", ["en"], "NEXT_LOCALE=de")).toBe("/de/get/");
    expect(prePaint("/get/", ["de"], "NEXT_LOCALE=xx")).toBe("/de/get/");
  });

  test("never changes on an address that names one", () => {
    expect(prePaint("/de/get/", ["en"])).toBeNull();
    expect(autoRedirectTarget("/de/get/", "de")).toBeNull();
  });
});

describe("addresses", () => {
  test("every topic page is found again from every language", () => {
    for (const topic of topicSlugs)
      for (const from of LOCALES)
        for (const to of LOCALES)
          expect(pagePath(to, pagePath(from, `/${topic.en}/`))).toBe(
            to === "en" ? `/${topic.en}/` : `/${to}/${topic[to]}/`,
          );
  });

  test("no two topic pages of a language share one", () => {
    for (const locale of LOCALES)
      expect(new Set(topicSlugs.map((topic) => topic[locale])).size).toBe(
        topicSlugs.length,
      );
  });

  test("the language menu leads from a tag to its blog, as tags differ", () => {
    expect(switchPath("de", "/blog/cases/tags/agents/")).toBe(
      "/de/blog/cases/",
    );
    expect(isTranslated("/blog/cases/tags/agents/")).toBe(false);
    for (const page of ["/", "/get/", "/blog/cases/", "/blog/cases/tags/"]) {
      expect(isTranslated(page)).toBe(true);
      expect(switchPath("de", page)).toBe(pagePath("de", page));
    }
  });

  test("keep what follows the path", () => {
    expect(pagePath("de", "/get/?a=1#docker")).toBe("/de/get/?a=1#docker");
  });
});

describe("page copy", () => {
  const english = {
    title: "Hello",
    link: "/sources",
    file: "values.yaml",
    list: [
      { id: "one", text: "First" },
      { id: "two", text: "Second" },
    ],
    rows: phrase<[n: number]>(["n"], { one: "1 row", other: "{{n}} rows" }),
  };
  const copy = localized(english, {
    de: {
      title: "Hallo",
      list: { 0: { text: "Erstens" } },
      rows: { one: "1 Zeile", other: "{{n}} Zeilen" },
    },
    es: {},
    it: {},
    fr: {},
    sv: {},
    pl: {},
  })("de");

  test("takes the words from the language and all else from English", () => {
    expect(copy.title).toBe("Hallo");
    expect(copy.link).toBe("/de/sources");
    expect(copy.file).toBe("values.yaml");
    expect(copy.list).toEqual([
      { id: "one", text: "Erstens" },
      { id: "two", text: "Second" },
    ]);
    expect([copy.rows(1), copy.rows(3)]).toEqual(["1 Zeile", "3 Zeilen"]);
  });

  test("hands a translator the words only", () => {
    expect(textsOf(english)).toEqual({
      title: "Hello",
      list: { 0: { text: "First" }, 1: { text: "Second" } },
      rows: { one: "1 row", other: "{{n}} rows" },
    });
  });

  test("links stay inside the reader's language", () => {
    const hrefs = JSON.stringify(getHome("de")).match(/"href":"\/[^"]*/g) ?? [];
    expect(hrefs.length).toBeGreaterThan(5);
    for (const href of hrefs)
      expect(stripLocalePrefix(href.slice(8)).locale).toBe("de");
  });

  test("every language has its own words on the start page", () => {
    const pages = LOCALES.map((locale) =>
      JSON.stringify(textsOf(getHome(locale))),
    );
    expect(new Set(pages).size).toBe(LOCALES.length);
  });
});

describe("what crawlers and assistants find", () => {
  const origin = "https://www.classifyre.com";
  const read = (file: string) =>
    fs.readFileSync(path.join(__dirname, "..", file), "utf8");
  const under = (locale: Locale) =>
    locale === "en" ? origin : `${origin}/${locale}`;

  test("robots.txt names the sitemap and the llms.txt of every language", () => {
    const lines = robotsTxt(read("static/robots.txt"), origin).split("\n");
    expect(lines.filter((line) => line.startsWith("Sitemap:"))).toEqual(
      LOCALES.map((locale) => `Sitemap: ${under(locale)}/sitemap.xml`),
    );
    for (const locale of LOCALES)
      expect(
        lines.filter((line) => line.endsWith(` ${under(locale)}/llms.txt`)),
      ).toHaveLength(1);
  });

  test("every llms.txt leads to all the others", () => {
    for (const locale of LOCALES) {
      const text = llmsTxt(read(`content/llms/${locale}.md`), locale, origin);
      const linked = LOCALES.filter((other) =>
        text.includes(`](${under(other)}/llms.txt)`),
      );
      expect(linked).toEqual(LOCALES.filter((other) => other !== locale));
      expect(text).not.toContain("{{");
    }
  });

  test("a page's Markdown sits next to it", () => {
    expect(markdownPath("/")).toBe("/index.md");
    expect(markdownPath("/de/")).toBe("/de/index.md");
    expect(markdownPath("/de/get/")).toBe("/de/get.md");
  });
});
