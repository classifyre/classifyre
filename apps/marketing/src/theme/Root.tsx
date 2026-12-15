import * as React from "react";
import { useLocation } from "@docusaurus/router";
import posthog from "posthog-js";
import { PostHogProvider as PHProvider } from "posthog-js/react";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";

import { CookieConsentBanner } from "@workspace/ui/components/cookie-consent-banner";
import { useAnalyticsConsent } from "@workspace/ui/hooks/use-analytics-consent";
import { disableGoogleAnalytics } from "@workspace/ui/lib/cookie-consent";
import { translate } from "@site/src/i18n-data";
import { LocaleRedirect } from "@site/src/components/locale-redirect";

type AnalyticsFields = {
  posthogToken?: string;
  posthogHost?: string;
  posthogUiHost?: string;
  gaMeasurementId?: string;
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
  const { pathname, search, hash } = useLocation();
  const loadedRef = React.useRef(false);

  React.useEffect(() => {
    if (!measurementId) return;

    if (!allowed) {
      if (loadedRef.current) {
        disableGoogleAnalytics(measurementId);
        loadedRef.current = false;
      }
      return;
    }

    if (loadedRef.current) return;
    loadedRef.current = true;

    const existing = document.getElementById("classifyre-ga-script");
    if (!existing) {
      const script = document.createElement("script");
      script.id = "classifyre-ga-script";
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
      document.head.appendChild(script);
    }

    const w = window as unknown as {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
    };
    w.dataLayer = w.dataLayer || [];
    w.gtag = function gtag(...args: unknown[]) {
      w.dataLayer?.push(args);
    };
    w.gtag("js", new Date());
    w.gtag("config", measurementId, {
      page_path: `${pathname}${search}${hash}`,
    });
  }, [allowed, measurementId, pathname, search, hash]);

  React.useEffect(() => {
    if (!measurementId || !allowed || !loadedRef.current) return;
    const w = window as unknown as { gtag?: (...args: unknown[]) => void };
    w.gtag?.("config", measurementId, {
      page_path: `${pathname}${search}${hash}`,
    });
  }, [allowed, measurementId, pathname, search, hash]);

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
        api_host: host ?? "https://us.i.posthog.com",
        ui_host: uiHost ?? "https://us.posthog.com",
        defaults: "2026-01-30",
        capture_pageview: true,
        capture_pageleave: true,
        person_profiles: "identified_only",
        // No surveys are configured; skip loading the 50 KB surveys bundle.
        disable_surveys: true,
      });
      setInitialised(true);
      return;
    }

    posthog.opt_in_capturing();
  }, [allowed, initialised, token, host, uiHost]);

  if (!token || !initialised) {
    return <>{children}</>;
  }

  return <PHProvider client={posthog}>{children}</PHProvider>;
}

export default function Root({ children }: { children: React.ReactNode }) {
  useSyncDarkClass();
  const { siteConfig, i18n } = useDocusaurusContext();
  const locale = i18n.currentLocale === "de" ? "de" : "en";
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
        policyHref={locale === "de" ? "/de/privacy/" : "/privacy/"}
        copy={cookieCopy}
      />
    </ConsentGatedPostHog>
  );
}
