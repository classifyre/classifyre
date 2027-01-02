import {
  DEFAULT_SITEMAP_CHUNK_SIZE,
  SITEMAP_ENTITY_TYPES,
  appUrl,
  childSitemapUrl,
  entitySitemapFile,
  entityAlternates,
  entityUrl,
  localeAlternates,
  indexedEntityTypes,
  isPageIndexed,
  isSitemapEnabled,
  isWorkspaceIndexed,
  parseChildSitemapPath,
  renderRobots,
  renderSitemapIndex,
  renderUrlSet,
  resolveBaseUrl,
  sitemapChunkSize,
} from "./sitemap-config";

const ENV_KEYS = [
  "SITEMAP_ENABLED",
  "SITEMAP_BASE_URL",
  "PUBLIC_BASE_URL",
  "SITEMAP_CHUNK_SIZE",
  "SITEMAP_ENTITY_TYPES",
  "SITEMAP_EXCLUDED_WORKSPACES",
] as const;

describe("sitemap-config", () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  describe("isSitemapEnabled", () => {
    it("is off unless explicitly enabled", () => {
      expect(isSitemapEnabled()).toBe(false);
      process.env.SITEMAP_ENABLED = "false";
      expect(isSitemapEnabled()).toBe(false);
      process.env.SITEMAP_ENABLED = "1";
      expect(isSitemapEnabled()).toBe(false);
      process.env.SITEMAP_ENABLED = "true";
      expect(isSitemapEnabled()).toBe(true);
    });
  });

  describe("what may be indexed", () => {
    it("leaves assets, findings and scans out by default", () => {
      const types = indexedEntityTypes();
      for (const type of ["asset", "finding", "scan"] as const) {
        expect(types).not.toContain(type);
      }
      expect(types).toContain("product");
    });

    it("takes the kinds the deployment names, and none for an empty value", () => {
      process.env.SITEMAP_ENTITY_TYPES = "product, asset,nonsense";
      expect(indexedEntityTypes()).toEqual(["asset", "product"]);
      process.env.SITEMAP_ENTITY_TYPES = "";
      expect(indexedEntityTypes()).toEqual([]);
    });

    it("keeps named workspaces out entirely", () => {
      process.env.SITEMAP_EXCLUDED_WORKSPACES = "all-sources-test, lab";
      expect(isWorkspaceIndexed("all-sources-test")).toBe(false);
      expect(isWorkspaceIndexed("lab")).toBe(false);
      expect(isWorkspaceIndexed("acme")).toBe(true);
      expect(isPageIndexed({ namespaceSlug: "lab", path: "/sources" })).toBe(
        false,
      );
    });

    it("decides a page by the kind of record its address shows", () => {
      const indexed = (path: string) =>
        isPageIndexed({ namespaceSlug: "acme", path });
      for (const path of [
        "/assets/a1",
        "/findings/f1",
        "/scans/r1",
        "/sources/s1/scans/r1",
      ]) {
        expect(indexed(path)).toBe(false);
      }
      for (const path of [
        "",
        "/assets",
        "/findings",
        "/sources/s1",
        "/incidents/c1",
        "/incidents/watches/i1",
        "/data-products/supplier_invoices",
      ]) {
        expect(indexed(path)).toBe(true);
      }
      expect(isPageIndexed({ path: "/" })).toBe(true);
    });

    it("knows the kind of every address the sitemap can emit", () => {
      process.env.SITEMAP_ENTITY_TYPES = "";
      for (const type of SITEMAP_ENTITY_TYPES) {
        const path = new URL(entityUrl("https://x.test", "acme", type, "x1"))
          .pathname;
        expect(
          isPageIndexed({
            namespaceSlug: "acme",
            path: path.replace("/acme", "").replace(/\/$/, ""),
          }),
        ).toBe(false);
      }
    });
  });

  describe("sitemapChunkSize", () => {
    it("defaults and clamps", () => {
      expect(sitemapChunkSize()).toBe(DEFAULT_SITEMAP_CHUNK_SIZE);
      process.env.SITEMAP_CHUNK_SIZE = "abc";
      expect(sitemapChunkSize()).toBe(DEFAULT_SITEMAP_CHUNK_SIZE);
      process.env.SITEMAP_CHUNK_SIZE = "5";
      expect(sitemapChunkSize()).toBe(100);
      process.env.SITEMAP_CHUNK_SIZE = "999999";
      expect(sitemapChunkSize()).toBe(50_000);
      process.env.SITEMAP_CHUNK_SIZE = "2500";
      expect(sitemapChunkSize()).toBe(2_500);
    });
  });

  describe("resolveBaseUrl", () => {
    it("prefers the forwarded host and protocol", () => {
      const headers = new Headers({
        host: "web.svc.cluster.local:3100",
        "x-forwarded-host": "showcase.classifyre.com",
        "x-forwarded-proto": "https,http",
      });
      expect(resolveBaseUrl(headers)).toBe("https://showcase.classifyre.com");
    });

    it("falls back to Host, assuming https off-localhost", () => {
      expect(resolveBaseUrl(new Headers({ host: "example.com" }))).toBe(
        "https://example.com",
      );
      expect(resolveBaseUrl(new Headers({ host: "localhost:3100" }))).toBe(
        "http://localhost:3100",
      );
    });

    it("honours the explicit override and strips its trailing slash", () => {
      process.env.SITEMAP_BASE_URL = "https://canonical.example.com/";
      expect(resolveBaseUrl(new Headers({ host: "internal" }))).toBe(
        "https://canonical.example.com",
      );
    });

    it("returns null when there is no host to build URLs from", () => {
      expect(resolveBaseUrl(new Headers())).toBeNull();
    });
  });

  describe("URL building", () => {
    const base = "https://showcase.classifyre.com";

    it("emits the trailing-slash form the app actually serves", () => {
      // next.config.mjs sets trailingSlash: true — the slash-less form 308s.
      expect(appUrl(base, null, "")).toBe(`${base}/`);
      expect(appUrl(base, null, "/docs")).toBe(`${base}/docs/`);
      expect(appUrl(base, "acme", "")).toBe(`${base}/acme/`);
      expect(appUrl(base, "acme", "/findings")).toBe(`${base}/acme/findings/`);
    });

    it("leaves the default locale unprefixed and prefixes the others", () => {
      expect(appUrl(base, "acme", "/findings", "en")).toBe(
        `${base}/acme/findings/`,
      );
      expect(appUrl(base, "acme", "/findings", "de")).toBe(
        `${base}/de/acme/findings/`,
      );
      expect(appUrl(base, null, "", "de")).toBe(`${base}/de/`);
      expect(entityUrl(base, "acme", "finding", "f1", "de")).toBe(
        `${base}/de/acme/findings/f1/`,
      );
    });

    it("advertises one alternate per locale plus x-default", () => {
      expect(localeAlternates(base, "acme", "/findings")).toEqual([
        { hreflang: "en", href: `${base}/acme/findings/` },
        { hreflang: "de", href: `${base}/de/acme/findings/` },
        { hreflang: "es", href: `${base}/es/acme/findings/` },
        { hreflang: "it", href: `${base}/it/acme/findings/` },
        { hreflang: "fr", href: `${base}/fr/acme/findings/` },
        { hreflang: "sv", href: `${base}/sv/acme/findings/` },
        { hreflang: "pl", href: `${base}/pl/acme/findings/` },
        { hreflang: "x-default", href: `${base}/acme/findings/` },
      ]);
      expect(entityAlternates(base, "acme", "case", "c1")).toEqual([
        { hreflang: "en", href: `${base}/acme/incidents/c1/` },
        { hreflang: "de", href: `${base}/de/acme/incidents/c1/` },
        { hreflang: "es", href: `${base}/es/acme/incidents/c1/` },
        { hreflang: "it", href: `${base}/it/acme/incidents/c1/` },
        { hreflang: "fr", href: `${base}/fr/acme/incidents/c1/` },
        { hreflang: "sv", href: `${base}/sv/acme/incidents/c1/` },
        { hreflang: "pl", href: `${base}/pl/acme/incidents/c1/` },
        { hreflang: "x-default", href: `${base}/acme/incidents/c1/` },
      ]);
    });

    it("routes every entity type to its namespaced detail page", () => {
      expect(entityUrl(base, "acme", "finding", "f1")).toBe(
        `${base}/acme/findings/f1/`,
      );
      expect(entityUrl(base, "acme", "case", "c1")).toBe(
        `${base}/acme/incidents/c1/`,
      );
      expect(entityUrl(base, "acme", "inquiry", "i1")).toBe(
        `${base}/acme/incidents/watches/i1/`,
      );
      expect(entityUrl(base, "acme", "term", "accommodation-and-food")).toBe(
        `${base}/acme/glossary/terms/accommodation-and-food/`,
      );
      expect(entityUrl(base, "acme", "product", "supplier_invoices")).toBe(
        `${base}/acme/data-products/supplier_invoices/`,
      );
      expect(appUrl(base, "acme", "/glossary?tab=entities")).toBe(
        `${base}/acme/glossary/?tab=entities`,
      );
      expect(entityUrl(base, "acme", "scan", "r1")).toBe(
        `${base}/acme/scans/r1/`,
      );
      expect(entityUrl(base, "acme", "detector", "d1")).toBe(
        `${base}/acme/detectors/d1/`,
      );
      expect(entityUrl(base, "acme", "source", "s1")).toBe(
        `${base}/acme/sources/s1/`,
      );
      expect(entityUrl(base, "acme", "asset", "a1")).toBe(
        `${base}/acme/assets/a1/`,
      );
    });

    it("round-trips every child sitemap URL it advertises", () => {
      for (const type of SITEMAP_ENTITY_TYPES) {
        const file = entitySitemapFile(type, 3);
        expect(childSitemapUrl(base, "acme", file)).toBe(
          `${base}/sitemap/acme/${file}`,
        );
        expect(parseChildSitemapPath(["acme", file])).toEqual({
          kind: "entity",
          namespaceSlug: "acme",
          type,
          chunk: 3,
        });
      }
      expect(parseChildSitemapPath(["pages.xml"])).toEqual({ kind: "global" });
      expect(parseChildSitemapPath(["acme", "pages.xml"])).toEqual({
        kind: "static",
        namespaceSlug: "acme",
      });
    });

    it("rejects unparseable child sitemap paths", () => {
      expect(parseChildSitemapPath([])).toBeNull();
      expect(parseChildSitemapPath(["acme"])).toBeNull();
      expect(parseChildSitemapPath(["acme", "widgets-0.xml"])).toBeNull();
      expect(parseChildSitemapPath(["acme", "finding-x.xml"])).toBeNull();
      expect(parseChildSitemapPath(["a/b", "finding-0.xml"])).toBeNull();
      expect(parseChildSitemapPath(["-bad-", "finding-0.xml"])).toBeNull();
      expect(
        parseChildSitemapPath(["acme", "extra", "finding-0.xml"]),
      ).toBeNull();
    });
  });

  describe("XML rendering", () => {
    it("omits lastmod when unknown and escapes URLs", () => {
      const xml = renderUrlSet([
        {
          url: "https://x.test/a&b/",
          lastModified: "2026-01-01T00:00:00.000Z",
          changeFrequency: "weekly",
          priority: 0.5,
        },
        { url: "https://x.test/c/", lastModified: null },
      ]);

      expect(xml).toContain("<loc>https://x.test/a&amp;b/</loc>");
      expect(xml).toContain("<lastmod>2026-01-01T00:00:00.000Z</lastmod>");
      expect(xml).toContain("<changefreq>weekly</changefreq>");
      expect(xml).toContain("<priority>0.5</priority>");
      expect(xml.match(/<lastmod>/g)).toHaveLength(1);
      expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(
        true,
      );
    });

    it("declares the xhtml namespace and emits hreflang alternates", () => {
      const xml = renderUrlSet([
        {
          url: "https://x.test/acme/findings/",
          alternates: [
            { hreflang: "en", href: "https://x.test/acme/findings/" },
            { hreflang: "de", href: "https://x.test/de/acme/findings/" },
            { hreflang: "x-default", href: "https://x.test/acme/findings/" },
          ],
        },
      ]);

      expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
      expect(xml).toContain(
        '<xhtml:link rel="alternate" hreflang="de" href="https://x.test/de/acme/findings/" />',
      );
      expect(xml.match(/<xhtml:link/g)).toHaveLength(3);
      // One <url> per page, not one per locale.
      expect(xml.match(/<url>/g)).toHaveLength(1);
    });

    it("normalises index lastmod to ISO-8601", () => {
      const xml = renderSitemapIndex([
        { url: "https://x.test/sitemap/pages.xml", lastModified: "2026-05-06" },
        {
          url: "https://x.test/sitemap/acme/finding-0.xml",
          lastModified: "nope",
        },
      ]);

      expect(xml).toContain("<lastmod>2026-05-06T00:00:00.000Z</lastmod>");
      expect(xml.match(/<lastmod>/g)).toHaveLength(1);
      expect(xml).toContain("<sitemapindex");
    });
  });

  describe("renderRobots", () => {
    it("blocks everything while the sitemap is disabled", () => {
      expect(renderRobots("https://x.test")).toBe(
        "User-agent: *\nDisallow: /\n",
      );
    });

    it("invites crawlers and advertises the index once enabled", () => {
      process.env.SITEMAP_ENABLED = "true";
      const body = renderRobots("https://showcase.classifyre.com");

      expect(body).toContain(
        "Content-Signal: search=yes, ai-input=yes, ai-train=yes",
      );
      expect(body).toContain("Allow: /");
      expect(body).toContain("User-agent: OAI-SearchBot");
      expect(body).toContain("User-agent: ClaudeBot");
      expect(body).toContain("User-agent: PerplexityBot");
      expect(body).toContain(
        "Sitemap: https://showcase.classifyre.com/sitemap.xml",
      );
      expect(body).toContain("Disallow: /api/");
      expect(body).toContain("Disallow: /*/settings/");
    });

    it("covers the locale-prefixed form of every namespace-scoped rule", () => {
      process.env.SITEMAP_ENABLED = "true";
      const body = renderRobots("https://showcase.classifyre.com");

      // `/*/settings/` wildcards one segment (the namespace slug) and so does
      // not reach `/de/<ns>/settings/`.
      for (const suffix of ["settings", "notifications", "new", "edit"]) {
        expect(body).toContain(`Disallow: /*/${suffix}/`);
        expect(body).toContain(`Disallow: /*/*/${suffix}/`);
      }
    });

    it("blocks everything when the hostname cannot be resolved", () => {
      process.env.SITEMAP_ENABLED = "true";
      expect(renderRobots(null)).toBe("User-agent: *\nDisallow: /\n");
    });
  });
});
