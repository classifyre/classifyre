import { pagePath, siteLocale } from "@site/src/lib/locale";
import * as React from "react";
import posthog from "posthog-js";
import { PostHogProvider as PHProvider } from "posthog-js/react";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { CookieConsentBanner } from "@workspace/ui/components/cookie-consent-banner";
import { useAnalyticsConsent } from "@workspace/ui/hooks/use-analytics-consent";
import { subscribeToAnalyticsEvents } from "@workspace/ui/lib/analytics-events";
import { disableGoogleAnalytics } from "@workspace/ui/lib/cookie-consent";
import { translate } from "@site/src/i18n-data";
import { LocaleRedirect } from "@site/src/components/locale-redirect";

type AnalyticsFields = {
  posthogToken?: string;
  posthogHost?: string;
  posthogUiHost?: string;
  gaMeasurementId?: string;
};

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  [key: `ga-disable-${string}`]: boolean | undefined;
};

function useSyncDarkClass() {
  React.useEffect(() => {
    const html = document.documentElement;
    const sync = () => {
      const isDark = html.getAttribute("data-theme") === "dark";
      html.classList.toggle("dark", isDark);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);
}

function ConsentGatedGoogleAnalytics({
  measurementId,
}: {
  measurementId?: string;
}) {
  const allowed = useAnalyticsConsent();
  const loadedRef = React.useRef(false);

  React.useEffect(() => {
    if (!measurementId) return;

    const w = window as unknown as GtagWindow;

    if (!allowed) {
      if (loadedRef.current) {
        disableGoogleAnalytics(measurementId);
        loadedRef.current = false;
      }
      return;
    }

    if (loadedRef.current) return;
    loadedRef.current = true;

    w[`ga-disable-${measurementId}`] = false;
    w.dataLayer = w.dataLayer || [];
    if (!w.gtag) {
      w.gtag = function gtag() {
        // gtag.js requires the Arguments object; plain arrays are ignored.
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer?.push(arguments);
      };
    }

    const existing = document.getElementById("classifyre-ga-script");
    if (!existing) {
      w.gtag("js", new Date());
      const script = document.createElement("script");
      script.id = "classifyre-ga-script";
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
      document.head.appendChild(script);
    }

    w.gtag("config", measurementId);
  }, [allowed, measurementId]);

  return null;
}

function ConsentGatedPostHog({
  children,
  token,
  host,
  uiHost,
}: {
  children: React.ReactNode;
  token?: string;
  host?: string;
  uiHost?: string;
}) {
  const allowed = useAnalyticsConsent();
  const [initialised, setInitialised] = React.useState(false);

  React.useEffect(() => {
    if (!token) return;

    if (!allowed) {
      if (initialised) {
        posthog.opt_out_capturing();
        posthog.reset();
      }
      return;
    }

    if (!initialised) {
      posthog.init(token, {
        api_host: host ?? "https://eu.i.posthog.com",
        ui_host: uiHost ?? "https://eu.posthog.com",
        defaults: "2026-01-30",
        capture_pageview: "history_change",
        capture_pageleave: true,
        cross_subdomain_cookie: true,
        person_profiles: "identified_only",
        // No surveys are configured; skip loading the 50 KB surveys bundle.
        disable_surveys: true,
      });
      setInitialised(true);
      return;
    }

    posthog.opt_in_capturing();
  }, [allowed, initialised, token, host, uiHost]);

  React.useEffect(() => {
    if (!initialised || !allowed) return;

    const unsubscribe = subscribeToAnalyticsEvents(({ name, properties }) => {
      posthog.capture(name, properties);
    });

    const onDocumentClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.dataset.analyticsTracked === "true") return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }

      if (
        url.hostname === "github.com" &&
        url.pathname.toLowerCase().startsWith("/classifyre")
      ) {
        posthog.capture("github_clicked", {
          source_path: window.location.pathname,
          target_path: url.pathname,
        });
      } else if (url.hostname === "showcase.classifyre.com") {
        posthog.capture("showcase_launched", {
          source_path: window.location.pathname,
          target_path: url.pathname,
        });
      }
    };

    document.addEventListener("click", onDocumentClick, { capture: true });
    return () => {
      unsubscribe();
      document.removeEventListener("click", onDocumentClick, { capture: true });
    };
  }, [allowed, initialised]);

  if (!token || !initialised) {
    return <>{children}</>;
  }

  return <PHProvider client={posthog}>{children}</PHProvider>;
}

export default function Root({ children }: { children: React.ReactNode }) {
  useSyncDarkClass();
  const { siteConfig, i18n } = useDocusaurusContext();
  const locale = siteLocale(i18n.currentLocale);
  const fields = (siteConfig.customFields ?? {}) as AnalyticsFields;

  const cookieCopy = {
    eyebrow: translate(locale, "cookie.eyebrow"),
    message: translate(locale, "cookie.message"),
    accept: translate(locale, "cookie.accept"),
    decline: translate(locale, "cookie.decline"),
    policy: translate(locale, "cookie.policy"),
  };

  return (
    <ConsentGatedPostHog
      token={fields.posthogToken}
      host={fields.posthogHost}
      uiHost={fields.posthogUiHost}
    >
      <ConsentGatedGoogleAnalytics measurementId={fields.gaMeasurementId} />
      <LocaleRedirect />
      {children}
      <CookieConsentBanner
        policyHref={pagePath(locale, "/privacy/")}
        copy={cookieCopy}
      />
    </ConsentGatedPostHog>
  );
}
