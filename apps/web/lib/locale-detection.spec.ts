import fs from "node:fs";
import path from "node:path";

import { localeSwitchHref } from "./app-path";

import {
  DEFAULT_LOCALE,
  LOCALES,
  autoRedirectTarget,
  isLocale,
  localeFromAcceptLanguage,
  languageToLocale,
  localeHtmlLang,
  localeOpenGraph,
  localePathPrefix,
  localeToLanguage,
  stripLocalePrefix,
  withLocalePrefix,
  resolveLocaleTag,
  detectBrowserLanguage,
  resolveLanguage,
  detectBrowserTimeFormat,
  resolveTimeFormat,
  detectBrowserTimezone,
  resolveTimezone,
  AUTOMATIC_TIMEZONE,
} from "./locale-detection";
import {
  getLanguageOverride,
  setLanguageOverride,
  clearLanguageOverride,
} from "./language-cookie";

// ─── resolveLocaleTag ───────────────────────────────────────────────

describe("resolveLocaleTag", () => {
  it.each([
    ["de", "GERMAN"],
    ["de-DE", "GERMAN"],
    ["de-CH", "GERMAN"],
    ["de-AT", "GERMAN"],
    ["DE", "GERMAN"],
    ["De-de", "GERMAN"],
  ] as const)("maps %s to %s", (tag, expected) => {
    expect(resolveLocaleTag(tag)).toBe(expected);
  });

  it.each([
    ["en", "ENGLISH"],
    ["en-US", "ENGLISH"],
    ["en-GB", "ENGLISH"],
    ["fr-FR", "FRENCH"],
    ["es", "SPANISH"],
    ["pl-PL", "POLISH"],
    ["ja-JP", "ENGLISH"],
    ["", "ENGLISH"],
  ] as const)("resolves %s to %s", (tag, expected) => {
    expect(resolveLocaleTag(tag)).toBe(expected);
  });
});

// ─── detectBrowserLanguage ──────────────────────────────────────────

describe("detectBrowserLanguage", () => {
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      writable: true,
      configurable: true,
    });
  });

  it("returns GERMAN when navigator.languages includes a de variant", () => {
    Object.defineProperty(globalThis, "navigator", {
      value: { languages: ["de-AT", "en-US"], language: "de-AT" },
      writable: true,
      configurable: true,
    });
    expect(detectBrowserLanguage()).toBe("GERMAN");
  });

  it("returns GERMAN from navigator.language when languages is empty", () => {
    Object.defineProperty(globalThis, "navigator", {
      value: { languages: [], language: "de" },
      writable: true,
      configurable: true,
    });
    expect(detectBrowserLanguage()).toBe("GERMAN");
  });

  it("returns ENGLISH when no supported language is found", () => {
    Object.defineProperty(globalThis, "navigator", {
      value: { languages: ["fi-FI", "nl-NL"], language: "fi-FI" },
      writable: true,
      configurable: true,
    });
    expect(detectBrowserLanguage()).toBe("ENGLISH");
  });

  it.each([
    [["fi-FI", "de-CH", "en-US"], "GERMAN"],
    [["sv-SE", "en-US"], "SWEDISH"],
    [["pl-PL", "de-DE"], "POLISH"],
    [["fr-CA", "es-MX"], "FRENCH"],
    // English counts like any other: who reads it first gets it.
    [["en-US", "es-ES"], "ENGLISH"],
    [["en-GB", "de"], "ENGLISH"],
  ])("takes the first language it speaks: %j", (languages, expected) => {
    Object.defineProperty(globalThis, "navigator", {
      value: { languages, language: languages[0] },
      writable: true,
      configurable: true,
    });
    expect(detectBrowserLanguage()).toBe(expected);
  });

  it("returns ENGLISH when navigator is undefined (SSR)", () => {
    Object.defineProperty(globalThis, "navigator", {
      value: undefined,
      writable: true,
      configurable: true,
    });
    expect(detectBrowserLanguage()).toBe("ENGLISH");
  });
});

// ─── localeFromAcceptLanguage ───────────────────────────────────────

describe("localeFromAcceptLanguage", () => {
  it.each([
    ["it-IT,it;q=0.9,en;q=0.8", "it"],
    ["en-US,en;q=0.9,de;q=0.8", "en"],
    ["en;q=0.5, fr;q=0.9", "fr"],
    ["fi,sv;q=0.4", "sv"],
    ["es;q=0,de;q=0.1", "de"],
    ["pl", "pl"],
    ["fi", "en"],
    ["", "en"],
    [null, "en"],
  ])("%j is %s", (header, expected) => {
    expect(localeFromAcceptLanguage(header)).toBe(expected);
  });
});

// ─── resolveLanguage ────────────────────────────────────────────────

describe("resolveLanguage", () => {
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      writable: true,
      configurable: true,
    });
  });

  it("passes through ENGLISH unchanged", () => {
    expect(resolveLanguage("ENGLISH")).toBe("ENGLISH");
  });

  it("passes through GERMAN unchanged", () => {
    expect(resolveLanguage("GERMAN")).toBe("GERMAN");
  });

  it("resolves AUTOMATIC using browser detection", () => {
    Object.defineProperty(globalThis, "navigator", {
      value: { languages: ["de-DE"], language: "de-DE" },
      writable: true,
      configurable: true,
    });
    expect(resolveLanguage("AUTOMATIC")).toBe("GERMAN");
  });

  it("resolves AUTOMATIC to ENGLISH when browser is English", () => {
    Object.defineProperty(globalThis, "navigator", {
      value: { languages: ["en-US"], language: "en-US" },
      writable: true,
      configurable: true,
    });
    expect(resolveLanguage("AUTOMATIC")).toBe("ENGLISH");
  });
});

// ─── autoRedirectTarget ────────────────────────────────────────────

describe("autoRedirectTarget", () => {
  it("redirects an unprefixed workspace URL to German when resolved so", () => {
    expect(autoRedirectTarget("/acme/discovery/", "GERMAN")).toBe(
      "/de/acme/discovery/",
    );
  });

  it("redirects the directory root to the German directory", () => {
    expect(autoRedirectTarget("/", "GERMAN")).toBe("/de/");
  });

  it("stays put when the resolved language is the default one", () => {
    expect(autoRedirectTarget("/acme/discovery/", "ENGLISH")).toBeNull();
    expect(autoRedirectTarget("/", "ENGLISH")).toBeNull();
  });

  it.each([
    "/de/acme/discovery/",
    "/de/",
    "/de/acme/findings/abc",
    "/de/namespaces/categories",
  ])("never switches away from an explicit %s, even to GERMAN", (pathname) => {
    expect(autoRedirectTarget(pathname, "GERMAN")).toBeNull();
  });

  it("never switches an explicit German URL even when English wins", () => {
    expect(autoRedirectTarget("/de/acme/discovery/", "ENGLISH")).toBeNull();
  });
});

// ─── detectBrowserTimeFormat ────────────────────────────────────────

describe("detectBrowserTimeFormat", () => {
  it("returns a valid time format", () => {
    const result = detectBrowserTimeFormat();
    expect(["TWELVE_HOUR", "TWENTY_FOUR_HOUR"]).toContain(result);
  });
});

// ─── resolveTimeFormat ──────────────────────────────────────────────

describe("resolveTimeFormat", () => {
  it("passes through TWELVE_HOUR unchanged", () => {
    expect(resolveTimeFormat("TWELVE_HOUR")).toBe("TWELVE_HOUR");
  });

  it("passes through TWENTY_FOUR_HOUR unchanged", () => {
    expect(resolveTimeFormat("TWENTY_FOUR_HOUR")).toBe("TWENTY_FOUR_HOUR");
  });

  it("resolves AUTOMATIC to a valid time format", () => {
    const result = resolveTimeFormat("AUTOMATIC");
    expect(["TWELVE_HOUR", "TWENTY_FOUR_HOUR"]).toContain(result);
  });
});

// ─── detectBrowserTimezone ──────────────────────────────────────────

describe("detectBrowserTimezone", () => {
  it("returns a non-empty IANA timezone string", () => {
    const tz = detectBrowserTimezone();
    expect(typeof tz).toBe("string");
    expect(tz.length).toBeGreaterThan(0);
  });
});

// ─── resolveTimezone ────────────────────────────────────────────────

describe("resolveTimezone", () => {
  it("passes through a specific timezone unchanged", () => {
    expect(resolveTimezone("Europe/Berlin")).toBe("Europe/Berlin");
  });

  it("passes through UTC unchanged", () => {
    expect(resolveTimezone("UTC")).toBe("UTC");
  });

  it("resolves AUTOMATIC to an IANA timezone", () => {
    const tz = resolveTimezone(AUTOMATIC_TIMEZONE);
    expect(typeof tz).toBe("string");
    expect(tz).not.toBe("AUTOMATIC");
    expect(tz.length).toBeGreaterThan(0);
  });
});

// ─── language cookie ────────────────────────────────────────────────

describe("language cookie", () => {
  let cookieStore: string;

  beforeEach(() => {
    cookieStore = "";
    Object.defineProperty(globalThis, "document", {
      value: {
        get cookie() {
          return cookieStore;
        },
        set cookie(v: string) {
          const [pair] = v.split(";");
          const [name, val] = (pair ?? "").split("=");
          if (!name) return;
          const isDelete = v.includes("max-age=0");
          const entries = cookieStore
            .split("; ")
            .filter((e) => e && !e.startsWith(`${name}=`));
          if (!isDelete && val) entries.push(`${name}=${val}`);
          cookieStore = entries.join("; ");
        },
      },
      writable: true,
      configurable: true,
    });
  });

  it("returns null when no cookie is set", () => {
    expect(getLanguageOverride()).toBeNull();
  });

  it("persists and reads AUTOMATIC", () => {
    setLanguageOverride("AUTOMATIC");
    expect(getLanguageOverride()).toBe("AUTOMATIC");
  });

  it("persists and reads ENGLISH", () => {
    setLanguageOverride("ENGLISH");
    expect(getLanguageOverride()).toBe("ENGLISH");
  });

  it("persists and reads GERMAN", () => {
    setLanguageOverride("GERMAN");
    expect(getLanguageOverride()).toBe("GERMAN");
  });

  it("ignores invalid cookie values", () => {
    document.cookie = "classifyre-language=KLINGON; path=/";
    expect(getLanguageOverride()).toBeNull();
  });

  it("clearLanguageOverride removes the cookie", () => {
    setLanguageOverride("GERMAN");
    expect(getLanguageOverride()).toBe("GERMAN");
    clearLanguageOverride();
    expect(getLanguageOverride()).toBeNull();
  });
});

// ─── URL locale prefixes ────────────────────────────────────────────

describe("locale ↔ language", () => {
  it("round-trips every locale", () => {
    for (const locale of LOCALES) {
      expect(languageToLocale(localeToLanguage(locale))).toBe(locale);
    }
  });

  it("recognises exactly the supported locales", () => {
    expect(LOCALES.every(isLocale)).toBe(true);
    expect(isLocale("fi")).toBe(false);
    expect(isLocale("EN")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it("carries a tag for every locale", () => {
    for (const locale of LOCALES) {
      expect(localeHtmlLang(locale)).toBeTruthy();
      expect(localeOpenGraph(locale)).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
    }
  });
});

describe("localePathPrefix", () => {
  it("leaves the default locale unprefixed", () => {
    expect(localePathPrefix(DEFAULT_LOCALE)).toBe("");
    expect(localePathPrefix("de")).toBe("/de");
  });
});

describe("stripLocalePrefix / withLocalePrefix", () => {
  it("treats an unprefixed path as the default locale", () => {
    expect(stripLocalePrefix("/acme/findings")).toEqual({
      locale: DEFAULT_LOCALE,
      rest: "/acme/findings",
    });
    expect(stripLocalePrefix("/")).toEqual({
      locale: DEFAULT_LOCALE,
      rest: "/",
    });
  });

  it("splits a locale prefix off", () => {
    expect(stripLocalePrefix("/de/acme/findings")).toEqual({
      locale: "de",
      rest: "/acme/findings",
    });
    expect(stripLocalePrefix("/de")).toEqual({ locale: "de", rest: "/" });
  });

  it("keeps a workspace whose name has become a language apart from it", () => {
    expect(withLocalePrefix("en", "/en/it/findings")).toBe("/en/it/findings");
    expect(withLocalePrefix("sv", "/en/it/findings")).toBe("/sv/it/findings");
    expect(withLocalePrefix("en", "/de/it")).toBe("/en/it");
    expect(withLocalePrefix("en", "/it/findings")).toBe("/findings");
  });

  it("does not mistake a namespace that merely starts with a locale", () => {
    // `en` and `de` are reserved slugs, but `england` and `dev` are not.
    expect(stripLocalePrefix("/england/findings")).toEqual({
      locale: DEFAULT_LOCALE,
      rest: "/england/findings",
    });
    expect(stripLocalePrefix("/dev/findings")).toEqual({
      locale: DEFAULT_LOCALE,
      rest: "/dev/findings",
    });
  });

  it("replaces an existing prefix rather than doubling it", () => {
    expect(withLocalePrefix("de", "/de/acme")).toBe("/de/acme");
    expect(withLocalePrefix("en", "/de/acme")).toBe("/acme");
    expect(withLocalePrefix("de", "/acme")).toBe("/de/acme");
    expect(withLocalePrefix("de", "/")).toBe("/de");
    expect(withLocalePrefix("en", "/")).toBe("/");
  });

  it("round-trips every locale through both directions", () => {
    for (const locale of LOCALES) {
      const prefixed = withLocalePrefix(locale, "/acme/findings");
      expect(stripLocalePrefix(prefixed)).toEqual({
        locale,
        rest: "/acme/findings",
      });
    }
  });
});

describe("next.config.mjs locale table", () => {
  // The Next CLI loads next.config.mjs before any TypeScript path alias
  // exists, so it re-declares the locale list. Pin the copies together.
  const config = fs.readFileSync(
    path.join(__dirname, "..", "next.config.mjs"),
    "utf8",
  );

  it("lists the same locales as this module", () => {
    const match = /const LOCALES = \[([^\]]*)\];/.exec(config);
    expect(match).not.toBeNull();
    const configured = (match?.[1] ?? "")
      .split(",")
      .map((value) => value.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
    expect(configured).toEqual([...LOCALES]);
  });

  it("uses the same default locale", () => {
    expect(config).toContain(`const DEFAULT_LOCALE = "${DEFAULT_LOCALE}";`);
  });

  describe("the beforeFiles locale rewrite", () => {
    // The rewrite's negative lookahead decides which paths get `/en` glued on
    // and which are already locale-prefixed or not a page at all. Exercised
    // here as a plain RegExp against the literal in the config, because
    // getting the alternation precedence wrong is silent: `en|de(?:/|$)`
    // parses as `en` OR `de(?:/|$)`, and every workspace whose slug starts
    // with "en" 404s.
    const source = /source: `\/:path\((.*?)\)`,/s
      .exec(config)?.[1]
      // The config builds the pattern in a template literal, so undo both
      // levels of escaping the file carries.
      ?.replace("${LOCALE_ALTERNATION}", LOCALES.join("|"))
      .replace(/\\\\/g, "\\");
    const pattern = new RegExp(`^${source}$`);

    it("was found in the config", () => {
      expect(source).toBeTruthy();
    });

    it("prefixes ordinary workspace paths", () => {
      for (const path of [
        "acme",
        "acme/findings",
        "acme/findings/abc-123",
        "namespaces/x/settings",
        "docs",
      ]) {
        expect(pattern.test(path)).toBe(true);
      }
    });

    it("does not swallow a slug that merely starts with a locale", () => {
      for (const path of ["england", "england/findings", "denmark", "dev", "italy", "it-team", "essen", "sverige/assets"]) {
        expect(pattern.test(path)).toBe(true);
      }
    });

    it("leaves already-prefixed paths alone", () => {
      for (const path of ["en", "de", "en/acme", "de/acme/findings", "it", "sv/acme", "en/it/findings"]) {
        expect(pattern.test(path)).toBe(false);
      }
    });

    it("leaves route handlers and file metadata alone", () => {
      for (const path of [
        "api/health",
        "iam/realms/classifyre",
        "_next/static/x.js",
        "sitemap/acme/pages.xml",
        "sitemap.xml",
        "robots.txt",
        "manifest.json",
        "classifyre-cfg",
        "classifyre-usr/e",
        "favicon.ico",
        // The bundled docs site, but not its landing page (above).
        "docs/how-it-works",
      ]) {
        expect(pattern.test(path)).toBe(false);
      }
    });

    it("leaves top-level public/ assets alone", () => {
      // Regression: these weren't individually enumerated, so they were
      // rewritten to /en/<file> and 404'd -- including the sidebar/topbar logo.
      for (const path of [
        "clasifyre_icon.png",
        "web-app-manifest-192x192.png",
        "web-app-manifest-512x512.png",
      ]) {
        expect(pattern.test(path)).toBe(false);
      }
    });

    it("leaves MCP paths alone", () => {
      // `/mcp/` is API traffic (see the MCP rewrite below): if the locale
      // rule grabbed it, it would land in `/en/…` where no `mcp` route
      // exists and 404.
      for (const path of ["mcp/", "mcp/extra"]) {
        expect(pattern.test(path)).toBe(false);
      }
    });
  });

  describe("the beforeFiles MCP rewrite", () => {
    // The tenant MCP endpoint must reach the `/api/[...path]` proxy (which
    // forwards to the API verbatim), not the locale tree — so the rules sit
    // ahead of the locale rewrite, exactly like `api/`.
    it("rewrites the tenant /mcp onto the /api proxy", () => {
      expect(config).toContain('{ source: "/mcp", destination: "/api/mcp" },');
      expect(config).toContain(
        '{ source: "/mcp/:path*", destination: "/api/mcp/:path*" },',
      );
    });

    it("still sends the old /<namespace>/mcp to the API, which points to /mcp", () => {
      expect(config).toContain('source: "/:namespace/mcp",');
      expect(config).toContain('destination: "/api/:namespace/mcp",');
      // Only for MCP clients: /account/mcp is a page, not a workspace.
      expect(config).toContain('has: [{ type: "header", key: "authorization" }],');
    });

    it("is placed ahead of the locale rewrite", () => {
      const localeRule = config.indexOf("source: `/:path(");
      expect(localeRule).toBeGreaterThan(-1);
      for (const rule of ['source: "/mcp",', 'source: "/:namespace/mcp",']) {
        const mcpRule = config.indexOf(rule);
        expect(mcpRule).toBeGreaterThan(-1);
        expect(mcpRule).toBeLessThan(localeRule);
      }
    });
  });
});

// ─── Language switcher target ───────────────────────────────────────

describe("localeSwitchHref", () => {
  it("swaps the prefix on the page the user is looking at", () => {
    expect(localeSwitchHref("/acme/findings", "GERMAN")).toBe(
      "/de/acme/findings",
    );
    expect(localeSwitchHref("/de/acme/findings", "ENGLISH")).toBe(
      "/acme/findings",
    );
  });

  it("is idempotent for the language already in the URL", () => {
    expect(localeSwitchHref("/de/acme", "GERMAN")).toBe("/de/acme");
    expect(localeSwitchHref("/acme", "ENGLISH")).toBe("/acme");
  });

  it("keeps the query string and hash", () => {
    expect(
      localeSwitchHref("/acme/findings", "GERMAN", "?severity=high#f-1"),
    ).toBe("/de/acme/findings?severity=high#f-1");
  });

  it("handles the workspace directory at the root", () => {
    expect(localeSwitchHref("/", "GERMAN")).toBe("/de");
    expect(localeSwitchHref("/de", "ENGLISH")).toBe("/");
  });
});
