"use client";

import * as React from "react";
import type { PostHog } from "posthog-js";

import { useAnalyticsConsent } from "@workspace/ui/hooks/use-analytics-consent";
import { subscribeToAnalyticsEvents } from "@workspace/ui/lib/analytics-events";

import {
  readCookieConsentRuntimeConfig,
  readPostHogRuntimeConfig,
} from "@/lib/analytics-config";

type LoadedPostHog = {
  client: PostHog;
  Provider: React.ComponentType<{
    client: PostHog;
    children?: React.ReactNode;
  }>;
};

/**
 * PostHog, loaded dynamically ONLY when a project token is configured and
 * gated on cookie consent when the deployment asks for a banner.
 * Self-hosted/air-gapped instances without a token download zero bytes of posthog-js.
 */
export function PostHogProvider({ children }: { children: React.ReactNode }) {
  const consentAllowsAnalytics = useAnalyticsConsent();
  const [consentRequired, setConsentRequired] = React.useState<boolean | null>(
    null,
  );
  const [loaded, setLoaded] = React.useState<LoadedPostHog | null>(null);

  React.useEffect(() => {
    setConsentRequired(readCookieConsentRuntimeConfig().enabled);
  }, []);

  const allowed = consentRequired === false || consentAllowsAnalytics;

  React.useEffect(() => {
    if (consentRequired === null) return;

    const config = readPostHogRuntimeConfig();
    if (!config) return;

    if (!allowed) {
      if (loaded) {
        loaded.client.opt_out_capturing();
        loaded.client.reset();
      }
      return;
    }

    if (loaded) {
      // Only after an earlier "Decline": it would send an event on every page.
      if (loaded.client.has_opted_out_capturing()) {
        loaded.client.opt_in_capturing({ captureEventName: false });
      }
      return;
    }

    let cancelled = false;
    void Promise.all([import("posthog-js"), import("posthog-js/react")]).then(
      ([{ default: posthog }, { PostHogProvider: PHProvider }]) => {
        if (cancelled) return;
        posthog.init(config.token, {
          api_host: config.apiHost,
          ui_host: config.uiHost,
          defaults: "2026-01-30",
          capture_pageview: "history_change",
          capture_pageleave: true,
          cross_subdomain_cookie: true,
          person_profiles: "identified_only",
        });
        setLoaded({ client: posthog, Provider: PHProvider });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [allowed, consentRequired, loaded]);

  React.useEffect(() => {
    if (!loaded || !allowed) return;
    return subscribeToAnalyticsEvents("posthog", ({ name, properties }) => {
      loaded.client.capture(name, properties);
    });
  }, [allowed, loaded]);

  if (!loaded) {
    return <>{children}</>;
  }

  const PHProvider = loaded.Provider;
  return <PHProvider client={loaded.client}>{children}</PHProvider>;
}
