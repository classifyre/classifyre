/** pg-boss queue that hands a workspace's new domain events to consumers. */
export const DOMAIN_EVENTS_DISPATCH_QUEUE = 'domain-events.dispatch';

/**
 * Coalescing window for dispatch requests. Every recorded event asks for a
 * dispatch; `singletonSeconds` folds a burst onto one job and
 * `singletonNextSlot` moves an ask that arrives while one is queued into the
 * next slot, so the last event of a burst is never left waiting for the sweep.
 */
export const DOMAIN_EVENTS_COALESCE_SECONDS = 2;

/** The sweep that catches events whose dispatch request was lost. */
export const DOMAIN_EVENTS_SWEEP_CRON = '*/5 * * * *';

/** Events handed to consumers per round. */
export const DOMAIN_EVENTS_BATCH = 200;

/** How long events are kept (DOMAIN_EVENT_RETENTION_DAYS, default 30). */
export function domainEventRetentionDays(
  raw = process.env.DOMAIN_EVENT_RETENTION_DAYS,
): number {
  const days = Number(raw);
  return Number.isFinite(days) && days >= 1 ? Math.floor(days) : 30;
}
