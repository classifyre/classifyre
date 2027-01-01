import { describe, expect, test } from "bun:test";

import { derivePostHogAssetsHost } from "@workspace/ui/lib/analytics-events";
import { consentCookieDomain } from "@workspace/ui/lib/cookie-consent";

describe("consentCookieDomain", () => {
  test("shares consent across classifyre.com and its subdomains", () => {
    expect(consentCookieDomain("classifyre.com")).toBe(".classifyre.com");
    expect(consentCookieDomain("www.classifyre.com")).toBe(".classifyre.com");
    expect(consentCookieDomain("docs.classifyre.com")).toBe(".classifyre.com");
    expect(consentCookieDomain("showcase.classifyre.com")).toBe(
      ".classifyre.com",
    );
    expect(consentCookieDomain("WWW.CLASSIFYRE.COM.")).toBe(".classifyre.com");
  });

  test("stays host-only on localhost, previews, and external domains", () => {
    expect(consentCookieDomain("localhost")).toBeNull();
    expect(consentCookieDomain("127.0.0.1")).toBeNull();
    expect(consentCookieDomain("classifyre.pages.dev")).toBeNull();
    expect(consentCookieDomain("classifyre-docs.pages.dev")).toBeNull();
    expect(consentCookieDomain("evilclassifyre.com")).toBeNull();
    expect(consentCookieDomain("classifyre.example.com")).toBeNull();
  });
});

describe("derivePostHogAssetsHost", () => {
  test("maps EU and US PostHog ingest hosts to their assets origins", () => {
    expect(derivePostHogAssetsHost("https://eu.i.posthog.com")).toBe(
      "https://eu-assets.i.posthog.com",
    );
    expect(derivePostHogAssetsHost("https://eu.i.posthog.com/")).toBe(
      "https://eu-assets.i.posthog.com",
    );
    expect(derivePostHogAssetsHost("https://us.i.posthog.com")).toBe(
      "https://us-assets.i.posthog.com",
    );
  });

  test("preserves custom proxy hosts", () => {
    expect(derivePostHogAssetsHost("https://e.example.com/")).toBe(
      "https://e.example.com",
    );
  });
});
