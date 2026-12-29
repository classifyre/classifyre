/**
 * Tenant webhooks (docs/prd/G3), in the control database next to the other
 * tenant tables (identity/tenancy.sql.ts). Idempotent DDL, run at boot right
 * after IAM_TABLES_DDL under the same migration lock.
 *
 * An endpoint belongs to the tenant and covers the workspaces chosen for it
 * (NULL: all of them, later ones too). Events are recorded in each
 * workspace's `domain_events`; the dispatcher fans each one out here as one
 * delivery per matching endpoint, and the delivery worker sends them. Every
 * try is kept in `iam_webhook_attempts`, the delivery log.
 */
export const WEBHOOK_TABLES_DDL = `
CREATE TABLE IF NOT EXISTS public.iam_webhook_endpoints (
  id                         uuid PRIMARY KEY,
  tenant_id                  uuid NOT NULL REFERENCES public.iam_tenants (id) ON DELETE CASCADE,
  name                       text NOT NULL,
  description                text,
  -- custom: the URL events are POSTed to. A chat kind: where it sends,
  -- without its token (destinations/*.ts describe()).
  url                        text NOT NULL,
  -- custom | slack | slack_bot | teams | telegram | discord (destinations/).
  kind                       text NOT NULL DEFAULT 'custom',
  -- A chat kind's settings that are not secret: chat id, channel, thread.
  settings                   jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- A chat kind's secrets (bot token, webhook URL with its token) as one
  -- AES-GCM encrypted JSON object (MaskedConfigCryptoService): needed in
  -- clear to send, so encrypted rather than hashed; never returned by the API.
  credentials_enc            text,
  -- NULL: every workspace of the tenant, later ones included.
  workspace_ids              uuid[],
  -- Event types (source.updated) or whole categories (incidents.*).
  event_types                text[] NOT NULL,
  payload_version            text NOT NULL DEFAULT 'v1',
  -- AES-GCM (MaskedConfigCryptoService): needed in clear to sign. Empty for
  -- chat kinds, which are not signed.
  secret_enc                 text NOT NULL,
  -- The secret before the last rotation, still signed with until it expires.
  previous_secret_enc        text,
  previous_secret_expires_at timestamptz,
  -- active | paused | disabled. Paused keeps its deliveries for later;
  -- disabled (by a 410 or days of failures) gets none until re-enabled.
  status                     text NOT NULL DEFAULT 'active'
                             CHECK (status IN ('active', 'paused', 'disabled')),
  disabled_reason            text,
  consecutive_failures       integer NOT NULL DEFAULT 0,
  -- First failure since the last success: the auto-disable clock.
  failing_since              timestamptz,
  last_success_at            timestamptz,
  last_failure_at            timestamptz,
  created_by                 text,
  updated_by                 text,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now(),
  -- Deleted: gone from every list and never sent to again; the row stays so
  -- the activity it left still names it.
  deleted_at                 timestamptz
);
-- Databases made before chat destinations.
ALTER TABLE public.iam_webhook_endpoints
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'custom',
  ADD COLUMN IF NOT EXISTS settings jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS credentials_enc text;
CREATE INDEX IF NOT EXISTS iam_webhook_endpoints_tenant_idx
  ON public.iam_webhook_endpoints (tenant_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.iam_webhook_deliveries (
  id              uuid PRIMARY KEY,
  tenant_id       uuid NOT NULL REFERENCES public.iam_tenants (id) ON DELETE CASCADE,
  endpoint_id     uuid NOT NULL REFERENCES public.iam_webhook_endpoints (id) ON DELETE CASCADE,
  namespace_id    uuid,
  -- The domain event's id, also the webhook-id header: the same for every
  -- try and every resend, so receivers can drop duplicates. NULL for tests.
  event_id        text,
  event_type      text NOT NULL,
  -- The body as first built, so a resend sends exactly what was meant.
  payload         jsonb NOT NULL,
  -- pending | sending | succeeded | failed | gave_up
  status          text NOT NULL DEFAULT 'pending',
  attempts        integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  -- Lease of the worker sending it; a crashed worker's lease runs out.
  locked_until    timestamptz,
  -- A test or a resend someone asked for (not the event's own delivery).
  manual          boolean NOT NULL DEFAULT false,
  requested_by    text,
  last_status     integer,
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  finished_at     timestamptz
);
-- One delivery per event and endpoint: fanning out twice adds nothing.
CREATE UNIQUE INDEX IF NOT EXISTS iam_webhook_deliveries_event_key
  ON public.iam_webhook_deliveries (endpoint_id, event_id)
  WHERE manual = false AND event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS iam_webhook_deliveries_due_idx
  ON public.iam_webhook_deliveries (next_attempt_at)
  WHERE status IN ('pending', 'sending');
CREATE INDEX IF NOT EXISTS iam_webhook_deliveries_endpoint_idx
  ON public.iam_webhook_deliveries (endpoint_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.iam_webhook_attempts (
  id               uuid PRIMARY KEY,
  delivery_id      uuid NOT NULL REFERENCES public.iam_webhook_deliveries (id) ON DELETE CASCADE,
  attempt          integer NOT NULL,
  started_at       timestamptz NOT NULL DEFAULT now(),
  duration_ms      integer,
  url              text NOT NULL,
  -- What was sent, without the signature.
  request_headers  jsonb NOT NULL DEFAULT '{}'::jsonb,
  response_status  integer,
  response_headers jsonb,
  -- The first 4 KB of what came back.
  response_body    text,
  error            text
);
CREATE INDEX IF NOT EXISTS iam_webhook_attempts_delivery_idx
  ON public.iam_webhook_attempts (delivery_id, attempt);
`;

/** Wakes the delivery workers when deliveries are added. */
export const WEBHOOK_NOTIFY_CHANNEL = 'classifyre_webhooks';
