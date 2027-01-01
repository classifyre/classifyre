/**
 * Lightweight browser event bus for product & marketing analytics.
 *
 * Shared UI components in `@workspace/ui` and site views emit typed events
 * through {@link emitAnalyticsEvent} without importing `posthog-js`. Each app's
 * consent-gated PostHog provider subscribes and forwards events only when
 * analytics is initialized and permitted.
 */

export const ANALYTICS_EVENT = "classifyre:analytics";

export type AnalyticsEventProperties = Record<
  string,
  string | number | boolean | null | undefined
>;

export interface AnalyticsEventDetail {
  name: string;
  properties?: AnalyticsEventProperties;
}

/**
 * Emits a consent-safe analytics event. No-op during SSR or when no analytics
 * provider is mounted; never throws or blocks the caller.
 */
export function emitAnalyticsEvent(
  name: string,
  properties?: AnalyticsEventProperties,
): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent<AnalyticsEventDetail>(ANALYTICS_EVENT, {
        detail: { name, properties },
      }),
    );
  } catch {
    // Analytics must never interrupt user interactions.
  }
}

/** Subscribes to custom analytics events emitted in this window. */
export function subscribeToAnalyticsEvents(
  listener: (detail: AnalyticsEventDetail) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<AnalyticsEventDetail>).detail;
    if (detail?.name) {
      listener(detail);
    }
  };
  window.addEventListener(ANALYTICS_EVENT, handler);
  return () => window.removeEventListener(ANALYTICS_EVENT, handler);
}

/**
 * Derives PostHog's static assets origin (`eu-assets.i.posthog.com` /
 * `us-assets.i.posthog.com`) from a PostHog Cloud ingest host. Custom proxy
 * hosts are returned unchanged.
 */
export function derivePostHogAssetsHost(ingestHost: string): string {
  const trimmed = ingestHost.replace(/\/+$/, "");
  try {
    const url = new URL(trimmed);
    if (url.hostname === "eu.i.posthog.com") {
      url.hostname = "eu-assets.i.posthog.com";
      return url.origin;
    }
    if (url.hostname === "us.i.posthog.com") {
      url.hostname = "us-assets.i.posthog.com";
      return url.origin;
    }
  } catch {
    // Fall through to trimmed input if non-URL.
  }
  return trimmed;
}
