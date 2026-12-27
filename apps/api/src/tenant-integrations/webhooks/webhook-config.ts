import type { TargetPolicy } from '../../utils/network-guard';

/**
 * Operator settings of tenant webhooks, from the environment (Helm values
 * `webhooks.*`, docs: Webhooks -> Security).
 */

/**
 * WEBHOOK_TARGET_POLICY: `public-only` (default) sends only to https URLs on
 * public addresses; `private-allowed` also to http and to the operator's own
 * network (a self-hosted n8n). Link-local and metadata addresses never.
 */
export function webhookTargetPolicy(
  raw = process.env.WEBHOOK_TARGET_POLICY,
): TargetPolicy {
  return raw?.trim().toLowerCase() === 'private-allowed'
    ? 'private-allowed'
    : 'public-only';
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
}

/** WEBHOOK_DELIVERY_CONCURRENCY: requests in flight per worker process. */
export function webhookConcurrency(
  raw = process.env.WEBHOOK_DELIVERY_CONCURRENCY,
): number {
  return Math.min(positiveInt(raw, 8), 64);
}

/** WEBHOOK_LOG_RETENTION_DAYS: how long deliveries and tries are kept. */
export function webhookLogRetentionDays(
  raw = process.env.WEBHOOK_LOG_RETENTION_DAYS,
): number {
  return positiveInt(raw, 30);
}

/** How long one request may take. */
export const WEBHOOK_TIMEOUT_MS = 10_000;

/** What of a response body is kept in the delivery log. */
export const WEBHOOK_RESPONSE_BODY_BYTES = 4_096;

/** An endpoint failing this long without one success is disabled. */
export const WEBHOOK_DISABLE_AFTER_MS = 5 * 24 * 60 * 60 * 1000;
