/**
 * Pins the three defects that shipped in the first pass at page metadata:
 * a canonical pointing at classifyre.com from every self-hosted instance,
 * `index, follow` on a deployment whose robots.txt says `Disallow: /`, and a
 * raw UUID interpolated into `<title>`.
 */

import type { Metadata } from "next";

import {
  entityMetadata,
  sectionMetadata,
  siteMetadata,
  tabMetadata,
  workspaceMetadata,
} from "./seo-metadata";

// Deliberately not a *.classifyre.com host: the defect being pinned was a
// self-hosted instance declaring the marketing domain as its own canonical.
const BASE = "https://data.acme-internal.test";

const absoluteTitle = (meta: Metadata): string => {
  const title = meta.title;
  if (title && typeof title === "object" && "absolute" in title) {
    return title.absolute ?? "";
  }
  return typeof title === "string" ? title : "";
};

describe("seo metadata", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Set explicitly so the builders never reach for request headers, which
    // are unavailable outside a render.
    process.env.SITEMAP_BASE_URL = BASE;
    delete process.env.SITEMAP_ENABLED;
    delete process.env.SITEMAP_ENTITY_TYPES;
    delete process.env.SITEMAP_EXCLUDED_WORKSPACES;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe("canonical and alternates", () => {
    it("uses the configured origin, not a hardcoded one", async () => {
      const meta = await sectionMetadata("en", "seo.findings", {
        namespaceSlug: "acme",
        path: "/findings",
      });

      expect(meta.alternates?.canonical).toBe(`${BASE}/acme/findings/`);
      expect(String(meta.alternates?.canonical)).not.toContain(
        "classifyre.com",
      );
    });

    it("prefixes only the non-default locale", async () => {
      const en = await sectionMetadata("en", "seo.findings", {
        namespaceSlug: "acme",
        path: "/findings",
      });
      const de = await sectionMetadata("de", "seo.findings", {
        namespaceSlug: "acme",
        path: "/findings",
      });

      expect(en.alternates?.canonical).toBe(`${BASE}/acme/findings/`);
      expect(de.alternates?.canonical).toBe(`${BASE}/de/acme/findings/`);
    });

    it("advertises every locale and an x-default on every page", async () => {
      const meta = await sectionMetadata("de", "seo.findings", {
        namespaceSlug: "acme",
        path: "/findings",
      });

      expect(meta.alternates?.languages).toEqual({
        en: `${BASE}/acme/findings/`,
        de: `${BASE}/de/acme/findings/`,
        es: `${BASE}/es/acme/findings/`,
        it: `${BASE}/it/acme/findings/`,
        fr: `${BASE}/fr/acme/findings/`,
        sv: `${BASE}/sv/acme/findings/`,
        pl: `${BASE}/pl/acme/findings/`,
        "x-default": `${BASE}/acme/findings/`,
      });
    });

    it("omits absolute URLs entirely when the origin is unknown", async () => {
      delete process.env.SITEMAP_BASE_URL;
      delete process.env.PUBLIC_BASE_URL;
      const meta = await sectionMetadata("en", "seo.findings", {
        namespaceSlug: "acme",
        path: "/findings",
      });

      // Better no canonical than one on the wrong origin.
      expect(meta.alternates).toBeUndefined();
    });
  });

  describe("robots", () => {
    const robotsOf = (meta: Metadata) =>
      meta.robots as { index: boolean; follow: boolean };

    it("stays out of the index while the sitemap is disabled", async () => {
      // `frontend.sitemap.enabled` defaults to false because most instances
      // are private, and robots.txt then serves `Disallow: /`.
      expect(robotsOf(await siteMetadata("en")).index).toBe(false);
    });

    it("invites crawlers only once the deployment opts in", async () => {
      process.env.SITEMAP_ENABLED = "true";
      expect(robotsOf(await siteMetadata("en")).index).toBe(true);
    });
  });

  describe("pages the sitemap leaves out", () => {
    const asset = { namespaceSlug: "acme", path: "/assets/abc" };

    it("ask not to be indexed, with their links followed", async () => {
      process.env.SITEMAP_ENABLED = "true";
      for (const name of ["Invoices Q3", null]) {
        const meta = await entityMetadata("en", "seo.assetDetail", name, asset);
        expect(meta.robots).toEqual({ index: false, follow: true });
      }
    });

    it("cover every page of a workspace kept out of search", () => {
      process.env.SITEMAP_ENABLED = "true";
      process.env.SITEMAP_EXCLUDED_WORKSPACES = "lab";
      expect(workspaceMetadata("lab").robots).toEqual({
        index: false,
        follow: true,
      });
      expect(workspaceMetadata("acme")).toEqual({});
    });

    it("inherit the site-wide setting everywhere else", async () => {
      process.env.SITEMAP_ENABLED = "true";
      const list = await sectionMetadata("en", "seo.assets", {
        namespaceSlug: "acme",
        path: "/assets",
      });
      expect(list).not.toHaveProperty("robots");

      // A private instance says `noindex, nofollow` once, in the root layout.
      delete process.env.SITEMAP_ENABLED;
      const meta = await entityMetadata("en", "seo.assetDetail", "X", asset);
      expect(meta).not.toHaveProperty("robots");
    });
  });

  describe("entity titles", () => {
    // Detail pages sit one layout deeper than section pages, and that middle
    // layout's string title resets Next's stashed title template — so entity
    // titles carry the site suffix as `absolute` (template-immune) instead of
    // relying on the template.

    it("uses the real name when one is known", async () => {
      const meta = await entityMetadata(
        "en",
        "seo.assetDetail",
        "Invoices Q3",
        {
          namespaceSlug: "acme",
          path: "/assets/abc",
        },
      );

      expect(absoluteTitle(meta)).toContain("Invoices Q3");
      expect(meta.description).toContain("Invoices Q3");
      expect(meta.description).not.toContain("{{");
    });

    it("carries the site suffix exactly once, like section pages", async () => {
      const meta = await entityMetadata(
        "en",
        "seo.assetDetail",
        "Invoices Q3",
        {
          namespaceSlug: "acme",
          path: "/assets/abc",
        },
      );

      expect(absoluteTitle(meta)).toBe(
        "Invoices Q3 — Asset Details | Classifyre",
      );
      expect(absoluteTitle(meta).match(/\| Classifyre/g)).toHaveLength(1);
    });

    it("falls back to the generic section copy rather than showing an id", async () => {
      const generic = await sectionMetadata("en", "seo.assetDetail", {
        namespaceSlug: "acme",
        path: "/assets/abc",
      });
      const unresolved = await entityMetadata("en", "seo.assetDetail", null, {
        namespaceSlug: "acme",
        path: "/assets/abc",
      });

      expect(unresolved.title).toBe(generic.title);
      expect(unresolved.title).not.toContain("abc");
    });

    it("prefers the text the owner wrote for readers", async () => {
      const meta = await entityMetadata(
        "en",
        "seo.dataProductDetail",
        "Supplier Invoices",
        { namespaceSlug: "acme", path: "/data-products/supplier_invoices" },
        "One row per supplier invoice.",
      );

      expect(absoluteTitle(meta)).toBe(
        "Supplier Invoices — Data Product | Classifyre",
      );
      expect(meta.description).toBe("One row per supplier invoice.");
      // Its own address, not the list's: else no product is ever indexed.
      expect(meta.alternates?.canonical).toBe(
        `${BASE}/acme/data-products/supplier_invoices/`,
      );
    });

    it("translates the entity template", async () => {
      const en = await entityMetadata("en", "seo.sourceDetail", "Wiki", {});
      const de = await entityMetadata("de", "seo.sourceDetail", "Wiki", {});

      expect(absoluteTitle(de)).toContain("Wiki");
      expect(absoluteTitle(de)).not.toBe(absoluteTitle(en));
    });
  });

  describe("tabs", () => {
    it("gives each tab its own title, description and canonical", async () => {
      const entities = await tabMetadata(
        "en",
        "seo.glossary.tabs.entities",
        null,
        {
          namespaceSlug: "acme",
          path: "/glossary",
          query: "tab=entities",
        },
      );
      const schemes = await tabMetadata(
        "en",
        "seo.glossary.tabs.schemes",
        null,
        {
          namespaceSlug: "acme",
          path: "/glossary",
          query: "tab=schemes",
        },
      );

      expect(entities.alternates?.canonical).toBe(
        `${BASE}/acme/glossary/?tab=entities`,
      );
      expect(entities.alternates?.languages?.de).toBe(
        `${BASE}/de/acme/glossary/?tab=entities`,
      );
      expect(entities.title).not.toEqual(schemes.title);
      expect(entities.description).not.toEqual(schemes.description);
    });

    it("names the entity on an entity tab, with the site suffix once", async () => {
      const meta = await tabMetadata(
        "en",
        "seo.glossaryTerm.tabs.evidence",
        "Accommodation",
        {
          namespaceSlug: "acme",
          path: "/glossary/terms/accommodation",
          query: "tab=evidence",
        },
      );

      const title = absoluteTitle(meta);
      expect(title).toContain("Accommodation");
      expect(title.match(/\| Classifyre/g)).toHaveLength(1);
      expect(String(meta.description)).toContain("Accommodation");
    });
  });
});
