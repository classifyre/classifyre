/**
 * Lightweight browser event bus for product & marketing analytics.
 *
 * Shared UI components in `@workspace/ui` and site views emit typed events
 * through {@link emitAnalyticsEvent} without importing `posthog-js`. Each app's
 * consent-gated PostHog and Google Analytics providers subscribe and forward
 * events only when analytics is initialized and permitted.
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
 * How long an event waits for an analytics tool that is still starting. An
 * event a page emits as it mounts (`page_not_found`) comes before either tool
 * listens. Kept to the start of one page: nothing from before a visitor's
 * choice is sent after it.
 */
const REPLAY_WINDOW_MS = 5_000;

const recent: { at: number; detail: AnalyticsEventDetail }[] = [];
const delivered = new WeakMap<AnalyticsEventDetail, Set<string>>();

function deliver(
  sink: string,
  detail: AnalyticsEventDetail,
  listener: (detail: AnalyticsEventDetail) => void,
): void {
  const sinks = delivered.get(detail) ?? new Set<string>();
  if (sinks.has(sink)) return;
  delivered.set(detail, sinks.add(sink));
  listener(detail);
}

function dropExpired(): void {
  const oldest = Date.now() - REPLAY_WINDOW_MS;
  while (recent[0] && recent[0].at < oldest) recent.shift();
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
    const detail: AnalyticsEventDetail = { name, properties };
    dropExpired();
    recent.push({ at: Date.now(), detail });
    window.dispatchEvent(
      new CustomEvent<AnalyticsEventDetail>(ANALYTICS_EVENT, { detail }),
    );
  } catch {
    // Analytics must never interrupt user interactions.
  }
}

/**
 * Subscribes one analytics tool, named by `sink`, to events emitted in this
 * window. Events of the last few seconds it has not had yet come first.
 */
export function subscribeToAnalyticsEvents(
  sink: string,
  listener: (detail: AnalyticsEventDetail) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<AnalyticsEventDetail>).detail;
    if (detail?.name) deliver(sink, detail, listener);
  };
  dropExpired();
  for (const { detail } of [...recent]) deliver(sink, detail, listener);
  window.addEventListener(ANALYTICS_EVENT, handler);
  return () => window.removeEventListener(ANALYTICS_EVENT, handler);
}

/** The event a click on this link stands for, if it is one worth counting. */
export function outboundLinkEvent(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (
    url.hostname === "github.com" &&
    /^\/classifyre(\/|$)/i.test(url.pathname)
  ) {
    return "github_clicked";
  }
  return url.hostname === "showcase.classifyre.com"
    ? "showcase_launched"
    : null;
}

/**
 * Emits `github_clicked` and `showcase_launched` for clicks on links anywhere
 * in the page. A link that emits its own event says so with
 * `data-analytics-tracked="true"`.
 */
export function trackOutboundLinks(): () => void {
  if (typeof document === "undefined") return () => {};
  const onClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement | null;
    const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!anchor || anchor.dataset.analyticsTracked === "true") return;
    const name = outboundLinkEvent(anchor.href);
    if (!name) return;
    emitAnalyticsEvent(name, {
      source_path: window.location.pathname,
      target_path: new URL(anchor.href).pathname,
    });
  };
  document.addEventListener("click", onClick, { capture: true });
  return () =>
    document.removeEventListener("click", onClick, { capture: true });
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
