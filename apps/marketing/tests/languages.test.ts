/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { getHome } from "../src/content/home";
import { localized, phrase, textsOf } from "../src/content/localized";
import {
  autoRedirectTarget,
  LOCALES,
  pagePath,
  pickLocale,
  stripLocalePrefix,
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
