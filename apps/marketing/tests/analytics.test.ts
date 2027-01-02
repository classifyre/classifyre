import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test";

import {
  derivePostHogAssetsHost,
  emitAnalyticsEvent,
  outboundLinkEvent,
  subscribeToAnalyticsEvents,
} from "@workspace/ui/lib/analytics-events";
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

describe("analytics events", () => {
  const scope = globalThis as { window?: unknown };
  const original = scope.window;

  beforeEach(() => {
    scope.window = new EventTarget();
  });
  afterEach(() => {
    scope.window = original;
    setSystemTime();
  });

  const listen = (sink: string) => {
    const names: string[] = [];
    const stop = subscribeToAnalyticsEvents(sink, ({ name }) =>
      names.push(name),
    );
    return { names, stop };
  };

  test("reach every tool once, also one that starts after the event", () => {
    const early = listen("early");
    emitAnalyticsEvent("page_not_found");
    const late = listen("late");
    emitAnalyticsEvent("github_clicked");

    expect(early.names).toEqual(["page_not_found", "github_clicked"]);
    expect(late.names).toEqual(["page_not_found", "github_clicked"]);

    // React subscribes again when consent or the page changes.
    late.stop();
    expect(listen("late").names).toEqual([]);
  });

  test("are not kept for a visitor who decides later", () => {
    // Later than the events of the test before, whatever today is.
    const clicked = Date.now() + 60_000;
    setSystemTime(new Date(clicked));
    emitAnalyticsEvent("install_command_copied");
    setSystemTime(new Date(clicked + 10_000));
    expect(listen("after-consent").names).toEqual([]);
  });
});

describe("outboundLinkEvent", () => {
  test("names clicks to the repository and the showcase only", () => {
    expect(outboundLinkEvent("https://github.com/classifyre/classifyre")).toBe(
      "github_clicked",
    );
    expect(outboundLinkEvent("https://showcase.classifyre.com/acme/")).toBe(
      "showcase_launched",
    );
    expect(outboundLinkEvent("https://github.com/classifyre-fan/x")).toBeNull();
    expect(outboundLinkEvent("https://docs.classifyre.com/")).toBeNull();
    expect(outboundLinkEvent("not a url")).toBeNull();
  });
});
