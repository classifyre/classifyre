# PRD G3 · Things leave the app: domain events, webhooks, push notifications, case export

| | |
|---|---|
| **Status** | Partly built (2026-12-09): domain events (F1) and tenant webhooks. Push channels and case export are still proposed |
| **Size** | S–M |
| **Milestone** | M1 · Extensibility ([integration](00-integration-architecture.md#4-build-order-and-milestones)) |
| **Depends on** | [S1](S1-enterprise-extension-seams.md) for the actor and content presenter. Without S1, use today's behaviour and adopt S1 when it lands |
| **Provides** | Foundation **F1**: the domain event outbox. [G4](G4-extracted-values-and-watch-conditions.md), [G5](G5-entities.md), [G6](G6-triage-queue.md), [G7](G7-outcome-metrics.md) and the enterprise audit all write to or read from it |

## 0. As built (2026-12-09)

The domain event log and webhooks shipped, with these changes to the design below. Push channels (§5 *Push notification channels*) are built in part, as chat destinations of webhooks (below): Slack, Teams and Telegram (N1), and Discord, with messages in EN or DE (N2, N3). Email (N1, N4) and hourly or daily digests (N2) are not built, nor is case export (§5 *Case export*).

- **Webhooks belong to the tenant, not the workspace.** One endpoint covers chosen workspaces or all of them (`workspace_ids` NULL, later workspaces included), and chooses event types or whole categories (`cases.*`). Endpoints, deliveries and attempts live in the control database (`public.iam_webhook_endpoints`, `iam_webhook_deliveries`, `iam_webhook_attempts`), not per tenant schema. Code: `apps/api/src/tenant-integrations/webhooks/`.
- **Who may create them** is a right of its own: `webhook.view` and `webhook.manage` per workspace, `tenant.webhooks.manage` for all workspaces ([IAM §6.1](IAM-access-management.md#61-capabilities)). Every chosen event type must be visible to the creator (its `viewCapability`) in every chosen workspace, so a webhook cannot leak what its creator could not read. No MCP tools: an agent cannot open an outbound route.
- **Signing is [Standard Webhooks](https://www.standardwebhooks.com/)** (`webhook-id`, `webhook-timestamp`, `webhook-signature: v1,…`), not the bespoke `X-Classifyre-Signature` of W2, so receivers use its libraries. Secrets are `whsec_…`, encrypted with the masked-config key; rotation signs with both secrets for a grace period (W3).
- **Chat destinations.** A webhook has a `kind`, fixed at creation: `custom` (signed JSON to a URL), or `slack`, `slack_bot`, `teams` (Workflows; O365 connectors were retired in 2026), `telegram`, `discord`. Each kind is a `WebhookDestination` (`webhooks/destinations/`): it parses its fields, renders one provider-neutral `ChatMessage` (built from the v1 envelope) into Block Kit, an Adaptive Card, Telegram HTML or a Discord embed, pins its provider's hosts, and reads the provider's answer (Slack `ok:false`, Telegram `retry_after`, Discord 404 → disabled). Non-secret settings are `settings` (jsonb); tokens and token-bearing URLs are `credentials_enc`, encrypted with the masked-config key, write-only (previews `…last4`, an empty value on update keeps the stored one), and never in `url`, the activity or the delivery log (`logUrl`/`logHeaders`, `redactSecrets`). Each chat kind has a `language` setting (`en`, `de`; default `en`, not the instance language, since a tenant webhook spans workspaces): event names, labels and fixed phrases come from `webhookChat` in `apps/api/src/i18n/{en,de}.json`; names and an event's own sentences stay as recorded. `describe` is a URL without the token, so lists show its origin to who cannot manage the webhook. Redaction removes whole secrets and their token-like parts (URL path segments, query values, the secret half of `id:secret`), plain and URL-encoded, from errors, answers and answer headers. Chat kinds are unsigned and reach the public internet only (`ownUrl` false; only custom endpoints follow `WEBHOOK_TARGET_POLICY`). This builds the Slack, Teams and Telegram part of push channels (§5) on the webhook model, its subscriptions and retries, rather than a separate channel model.
- **Domain events (F1)** are `ns_<id>.domain_events`. They are recorded by three bridges rather than at every call site: the audit trail (REST and MCP mutations, service operations; `AUDIT_EVENT_RULES`), the notification service (`NOTIFICATION_EVENT_TYPES`), and explicit producers (`scan.started`, `scan.completed`, `data.read`, `autopilot.run_*`). They are written right after the change, not in its transaction (E1 relaxed); the dispatcher's sweep makes delivery to consumers at-least-once. The catalogue (`apps/api/src/events/domain-event-catalog.ts`) is the single list: validation, the options API, the docs (`webhook-events.json`) and `packages/schemas/src/schemas/webhook_event.json` follow it, and specs fail when they drift.
- **Consumers.** `DomainEventConsumer` (`events/domain-event-consumer.ts`) is the seam: the webhook fan-out is the first consumer; a future AI-harness agent that reacts to events registers the same way. `dispatched_at` is set once every consumer has taken a batch, so consumers must be idempotent.
- **Delivery.** pg-boss queue per workspace for dispatch (coalesced, plus a 5-minute sweep); a tenant-wide delivery worker on `LISTEN`/poll with leases, one in flight per endpoint. 2xx only is success; 408/429/5xx/timeouts retry 8 times over about 28 hours with ±20 % jitter and `Retry-After`; 410 disables; five days without a success disables. SSRF guard (`utils/network-guard.ts`) at save and at connect time (DNS rebinding), policy `WEBHOOK_TARGET_POLICY`.
- **Target URLs.** `http` and `https` under either policy: the policy guards addresses, not schemes, and internal receivers often speak plain http. A host that does not resolve at save time is accepted (it may exist only on the worker's network); every delivery resolves it through the guarded lookup. Internal targets still need `private-allowed`.
- **Reading.** `webhook.view` in any covered workspace shows the webhook, an all-workspaces one included. Its delivery log and delivery detail are scoped per reader to `(workspace, event type)` pairs where they see webhooks and the event's `viewCapability`; workspace ids they cannot see are left out, and URLs (endpoint and per try) show as their origin to people who cannot change the webhook.
- **Changes are re-checked.** Every PATCH re-runs the subscription check against the editor's current rights, a URL-only change too.
- **Replay** copies, once per `event_id`, the events whose latest delivery failed or gave up; tests (no `event_id`) are not replayed, a second replay queues nothing new, the endpoint must be active, and one replay queues at most 5,000. Disabling a webhook gives up its waiting deliveries; pruning drops every delivery past retention except one being sent.
- **The secret can be shown again** (`POST …/secret/reveal`, recorded in the tenant activity) to people who may change the webhook, unlike MCP tokens, which are hashed. Signing needs the secret in recoverable form anyway, so hiding it after creation would only push people to rotate (and break receivers) when they lose it; the people who can see it can already redirect the webhook.
- **Left out of v1, deliberately**: per-endpoint `minSeverity`, `subjectFilter` and `includeContent` (§4). Payloads stay thin; types, categories and workspaces are the only filters.
- **UI.** Create and edit are pages (`/tenant/webhooks/new`, `/tenant/webhooks/<id>/edit`) with the vertical stepper of the source editor: endpoint, workspaces (empty = all, tenant right only), events. Back on every webhook page follows `?from=`, so a webhook opened from a workspace's settings returns there.
- **Every change is logged**: webhook changes in the tenant activity (URL origin only), every try in `iam_webhook_attempts` with the answer.
- Docs: `apps/docs/app/webhooks/`.

## 1. Summary

Three outbound capabilities on one backbone:

- **Domain events (F1).** An append-only table of meaningful things that happened in a workspace, written in the same transaction as the change.
- **Webhooks.** Signed, retried HTTP deliveries of chosen events to any endpoint (n8n, Zapier, Jira automation, SOAR, a custom service).
- **Push notifications.** Chosen events delivered to Slack, Telegram, email and Microsoft Teams. The Telegram/Slack chat-bot connectors this once planned to reuse were removed on 2026-11-13, so these channels are built here from scratch.

Plus **case export**: a whole investigation as Markdown or JSON, with evidence, lineage, chronology, hypotheses and provenance.

## 2. Why

- **Decisions never leave Classifyre.** There is no webhook, no email and no push. Notifications are in-app only (`Notification` model, `notification-events.gateway.ts`). The research behind the [gap analysis](../../palantir-use-case-gap-analysis.md) is clear on adoption: successful deployments put the decision where people already work, rather than adding another dashboard.
- **A case can't leave either.** An investigation's result must reach a regulator, a board, a court or a data-protection officer. Phase 8 of `docs/architecture/INVESTIGATION_ROADMAP.md` lists "export a case … as a report", and it was never built.
- **Open-source adopters expect webhooks.** They are the cheapest integration: instead of building N write-back connectors (Jira, ServiceNow, TheHive, …), the customer's own automation acts on a signed event.
- **Without a shared event backbone, every feature grows its own notifier.** Today 13 call sites create notifications with an `event` string (`types/notification.types.ts`), triage, entities and metrics are coming, and the enterprise edition needs an audit trail. One outbox serves all of them.

## 3. Goals

- Any meaningful workspace change produces exactly one domain event, committed only if the change commits.
- An operator can subscribe an endpoint or a channel to event types, filtered by severity and subject.
- Deliveries are signed, retried with backoff, observable (delivery log) and re-sendable.
- Nothing sensitive leaves by default: payloads carry ids, titles, counts and links, not matched content, unless explicitly enabled.
- A case can be exported in one click as a self-contained, provenance-stamped document.

## 4. Non-goals

- Two-way integrations (closing a Jira ticket closes the case). They can come later, using the same event ids.
- Writing back to source systems (redacting a file in SharePoint). That is out of scope for the product; see §8 of the gap analysis.
- A notification rule engine beyond type, severity and subject filters. Richer finding conditions belong to watches ([G4](G4-extracted-values-and-watch-conditions.md)), which then emit events.

## 5. Requirements

### Domain events (F1)

| # | Requirement | Priority |
|---|---|---|
| E1 | New per-tenant table `domain_events` (§6.1). `DomainEventsService.record(tx, event)` writes inside the caller's Prisma transaction | MUST |
| E2 | Events are **aggregate-level**: one per run, per watch landing, per case change, per lead refresh. There are never per-finding events at scan volume (a run can create 100k findings) | MUST |
| E3 | v1 event catalogue: see the [integration doc](00-integration-architecture.md#f1-domain-events). Every type has a JSON schema in `packages/schemas/src/schemas/domain_events.json` | MUST |
| E4 | `NotificationsService.create` records the matching domain event for its `NotificationEvent`, so the 13 existing notification sites become event sources with one change | MUST |
| E5 | Recording enqueues a coalesced `events.dispatch` pg-boss job (singleton per namespace). A one-minute sweep catches anything missed. The dispatcher fans each undispatched event out to matching webhook endpoints and channels, then sets `dispatchedAt` | MUST |
| E6 | Retention: 30 days by default (`DOMAIN_EVENT_RETENTION_DAYS`), pruned by the maintenance worker. Enterprise audit extensions ([S1](S1-enterprise-extension-seams.md) R13) may copy events before pruning | MUST |

### Webhooks

| # | Requirement | Priority |
|---|---|---|
| W1 | CRUD for webhook endpoints: name, URL, event types, minimum severity, subject filter (source, inquiry and case ids), `includeContent` (default **false**), enabled | MUST |
| W2 | Signature header `X-Classifyre-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, t + "." + body)>`, plus `X-Classifyre-Event`, `X-Classifyre-Delivery` and `X-Classifyre-Namespace`. Secrets are encrypted at rest (`MaskedConfigCryptoService.encryptString`) and shown once at creation. Rotation keeps two secrets and signs with both during overlap | MUST |
| W3 | Delivery: POST JSON, 10 s timeout, redirects not followed, response body stored truncated to 2 KB. Retries at 1 min, 5 min, 30 min, 2 h, 6 h, 12 h, then `GAVE_UP` | MUST |
| W4 | An endpoint is auto-disabled after 50 consecutive failures, with a notification. The failure count is **persisted in the database**: per-namespace in-memory state is wiped whenever namespace workers are torn down (`clearForSchema`), so an in-memory breaker would reset every few minutes | MUST |
| W5 | Delivery log per endpoint (status, attempts, response code, duration), "Redeliver" per delivery, and "Send test event" | MUST |
| W6 | **Network guard.** Extract `isPrivateAddress` from `custom-detector-tests.service.ts` into `utils/network-guard.ts`. Always block link-local and cloud metadata addresses. `WEBHOOK_TARGET_POLICY=any` (default: internal targets are legitimate for self-hosted installs) or `public-only`. Resolve DNS at delivery time and connect to the resolved, checked IP, to prevent DNS rebinding | MUST |
| W7 | Payload envelope `classifyre.event/v1` (§6.2). Absolute links need `CLASSIFYRE_PUBLIC_URL` (new instance setting, also used by email and exports). Without it, links are relative and the settings page warns | MUST |

### Push notification channels

| # | Requirement | Priority |
|---|---|---|
| N1 | Channel kinds: **Slack** (an encrypted bot token plus a channel id; needs `chat:write`), **Telegram** (an encrypted bot token plus a chat id), **Email** (SMTP), **Microsoft Teams** (an incoming-webhook URL, encrypted) | MUST (Teams SHOULD) |
| N2 | Same subscription model as webhooks (W1), plus `language` (EN/DE, default: instance language) and `mode` = `immediate` \| `hourly digest` \| `daily digest` | MUST (digests SHOULD) |
| N3 | Message templates per event type in EN and DE: one line of what happened, severity, and an absolute link into the namespaced UI (`/<namespace>/…`, per the namespace URL contract) | MUST |
| N4 | SMTP settings in instance settings (host, port, TLS, user, password encrypted, from), with a "send test email" button. Uses `nodemailer` | MUST |
| N5 | The ESCALATION agent's `NOTIFY_OPERATOR` already creates a `case.escalated` notification. Through E4 it reaches channels with no autopilot change | MUST |

### Case export

| # | Requirement | Priority |
|---|---|---|
| X1 | `GET /cases/:id/export?format=markdown\|json&redact=true\|false&include=activity,leads,notes` streams a file. `redact` defaults to **true**. Finding values go through the content presenter (S1) with `purpose='export'` | MUST |
| X2 | Contents (§6.4): metadata, conclusion, hypotheses with confidence history and supporting or contradicting items, evidence assets with source, link, URN and a lineage summary, attached findings with location, chronology, linked watches with their matchers and conditions, optional notes, leads summary and activity log, and a provenance footer | MUST |
| X3 | JSON follows `classifyre.case-export/v1` (schema in `packages/schemas`), so exports can be diffed, archived and re-imported later | MUST |
| X4 | Large cases: stream generation; cap at 10,000 findings with an explicit truncation note | MUST |
| X5 | Records `case.exported` (format, redact flag, actor) | MUST |
| X6 | Web: an "Export" action on the case page, with an options dialog and a warning when `redact=false`. MCP: `export_case` returns the document inline up to 1 MB, otherwise a summary | MUST |
| X7 | PDF export | Enterprise edition, or v2 |

### Platform

| # | Requirement | Priority |
|---|---|---|
| P1 | New MCP capability group `integrations` (`mcp-catalog.ts`) with `list/create/update/delete_webhook`, `list_webhook_deliveries`, `redeliver_webhook`, `send_test_event`, `list/create/update/delete_notification_channel`. `export_case` goes in `cases` | MUST |
| P2 | Demo mode blocks creating and editing endpoints and channels. Export stays allowed (read-only) | MUST |
| P3 | Data transfer: endpoints, channels, deliveries and domain events are **excluded**, with reasons added to the comment block in `transfer-scopes.ts`. Targets and secrets are instance-specific, and an event log is meaningless once detached from its instance | MUST |
| P4 | Web: Settings gets a new **Integrations** tab (existing tabs: general, workers, cleanup, data, mcp, chat) with public URL, SMTP, webhooks, channels and delivery logs. i18n EN/DE | MUST |

## 6. Design

### 6.1 Tables (per tenant schema)

```prisma
model DomainEvent {
  id           String    @id @default(uuid())
  type         String    @db.VarChar(80)          // "case.status_changed"
  occurredAt   DateTime  @default(now()) @map("occurred_at")
  actorKind    String?   @map("actor_kind")       // person | agent | integration | system (S1)
  actorName    String?   @map("actor_name")
  subjectType  String?   @map("subject_type")     // case | inquiry | source | runner | detector | entity | triage_item
  subjectId    String?   @map("subject_id")
  severity     Severity?
  payload      Json      @db.JsonB
  dispatchedAt DateTime? @map("dispatched_at")
  @@index([dispatchedAt, occurredAt])
  @@index([type, occurredAt])
  @@index([subjectType, subjectId, occurredAt])
  @@map("domain_events")
}

model WebhookEndpoint {
  id                  String    @id @default(uuid())
  name                String
  url                 String
  secretEnc           String    @map("secret_enc")
  previousSecretEnc   String?   @map("previous_secret_enc")
  eventTypes          String[]  @map("event_types")
  minSeverity         Severity? @map("min_severity")
  subjectFilter       Json?     @map("subject_filter")   // { sourceIds?, inquiryIds?, caseIds? }
  includeContent      Boolean   @default(false) @map("include_content")
  enabled             Boolean   @default(true)
  consecutiveFailures Int       @default(0) @map("consecutive_failures")
  disabledReason      String?   @map("disabled_reason")
  lastSuccessAt       DateTime? @map("last_success_at")
  lastFailureAt       DateTime? @map("last_failure_at")
  createdBy           String?   @map("created_by")
  createdAt           DateTime  @default(now()) @map("created_at")
  updatedAt           DateTime  @updatedAt @map("updated_at")
  deliveries          WebhookDelivery[]
  @@map("webhook_endpoints")
}

model WebhookDelivery {
  id              String   @id @default(uuid())
  endpointId      String   @map("endpoint_id")
  eventId         String   @map("event_id")
  status          String   // PENDING | SUCCEEDED | FAILED | GAVE_UP
  attempt         Int      @default(0)
  nextAttemptAt   DateTime? @map("next_attempt_at")
  responseStatus  Int?     @map("response_status")
  responseSnippet String?  @map("response_snippet")
  errorMessage    String?  @map("error_message")
  durationMs      Int?     @map("duration_ms")
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")
  endpoint        WebhookEndpoint @relation(fields: [endpointId], references: [id], onDelete: Cascade)
  @@unique([endpointId, eventId])
  @@index([status, nextAttemptAt])
  @@map("webhook_deliveries")
}
```

`NotificationChannel` mirrors `WebhookEndpoint`, with `kind`, `targetEnc`, `language`, `mode`. Its deliveries share the delivery table shape (`channel_deliveries`).

**Why a `dispatchedAt` column instead of a sequence cursor.** Sequence values commit out of order, so "everything after seq N" can skip an event committed late. Marking rows dispatched is robust, and `@@unique([endpointId, eventId])` makes fan-out idempotent.

### 6.2 Payload envelope

```jsonc
{
  "schema": "classifyre.event/v1",
  "id": "5f0c…",                       // DomainEvent.id, stable across redeliveries
  "type": "inquiry.new_matches",
  "occurredAt": "2026-10-02T08:15:03Z",
  "namespace": { "id": "…", "slug": "de-fruehwarnung" },
  "actor": { "kind": "system", "name": "scheduler" },
  "subject": { "type": "inquiry", "id": "…", "title": "Insolvenzsprünge", "url": "https://…/de-fruehwarnung/investigations/inquiries/…" },
  "severity": "HIGH",
  "data": { "newCount": 12, "goneCount": 1, "sampleFindingIds": ["…"], "runnerId": "…" }
}
```

With `includeContent=true`, the `data` of finding-bearing events gains `findings: [{ id, type, severity, value }]` (at most 20), where `value` comes from the content presenter (S1).

### 6.3 Workers and modules

- Module `apps/api/src/integrations/`, following the existing `*.constants.ts`, `*.scheduler.ts`, `*.worker.ts` pattern (compare `stats/finding-stats.*`, `cases/case-leads.*`).
- Queues:
  - `events.dispatch`: coalesced singleton per namespace. pg-boss completed jobs still hold their singleton slot, so use a short retention for this queue or `singletonSeconds`.
  - `webhooks.deliver` and `channels.deliver`: one job per delivery, backoff from W3.
- Queues are registered per namespace through the existing worker-queue registry, so workspace pause and holds apply.
- The HTTP client uses `undici`, with the W6 guard as a custom `connect` that checks the resolved address.

### 6.4 Case export assembly

- `CaseExportService` reads through the existing services: `CasesService`, `CaseThreadsService` (hypotheses and support), `CaseEventsService` (chronology), `CaseLeadsService`, `CaseActivityService` (timeline, paged with `activity-page.ts`), and `GraphService` / `graph-trace.ts` for a bounded lineage summary per evidence asset (hub fan-out capped as in field report P13).
- Markdown renderer: headings per section, tables for evidence and findings, footnotes for sources. Provenance footer: instance version, namespace, exported by (actor), exported at, `sha256` of the JSON form.
- JSON renderer: the same data model, validated against `classifyre.case-export/v1`.

## 7. How it connects

| With | What flows |
|---|---|
| **F1** consumers | [G4](G4-extracted-values-and-watch-conditions.md) emits `inquiry.threshold_crossed`, [G5](G5-entities.md) emits `entity.*`, [G6](G6-triage-queue.md) emits `triage.*`, [G2](G2-eu-detection-coverage.md) emits `detector.imported/exported`. [G7](G7-outcome-metrics.md) may read events for time-to-notify metrics |
| [S1](S1-enterprise-extension-seams.md) | Actor on every event; the content presenter for `includeContent` and exports; enterprise audit subscribes to all events |
| Autopilot | Escalation notifications reach channels (N5). Agents cannot manage endpoints or channels: the tools are not in any agent toolset |
| Case board | The export's board section (v2) renders the stored `BoardSketch` shapes as SVG, which the board already keeps as JSON |

## 8. Rollout

- Ship F1 plus webhooks first. That delivers the integration story and the backbone.
- Channels next, then case export.
- Document the payload schema, signature verification snippets (Node, Python) and the retry policy in `apps/docs/app/integrations/`.

## 9. Testing and acceptance

- **Transactionality:** a case status change that rolls back produces no event. One that commits produces exactly one.
- **Fan-out idempotency:** the dispatcher crashing mid-fan-out and re-running creates no duplicate deliveries (the unique key holds).
- **Signature:** a reference verifier in the docs validates a real delivery. A tampered body fails.
- **Retry:** a 500 endpoint moves through the schedule to `GAVE_UP`. Fifty failures disable the endpoint, and the count survives a worker restart and namespace teardown.
- **Network guard:** `169.254.169.254`, `localhost` and a DNS name rebinding to a private address are refused per policy.
- **Channels:** Slack and Telegram messages arrive in both languages. The email test succeeds against a local SMTP catcher in CI.
- **Export:** a golden-file test for Markdown and JSON on a fixture case. `redact=true` never contains raw matched values. A 12,000-finding case truncates with a note.

## 10. Success measures

- Median event-to-delivery latency under 30 s.
- At least 99 % of deliveries succeed on the first or second attempt for healthy endpoints.
- Case exports are used in at least 30 % of closed cases on instances with G7 metrics enabled (tracked through `case.exported`).

## 11. Open questions

- Should the in-app notification inbox itself become a consumer of F1, with one path instead of two? It would be cleaner, but it is a refactor of 13 call sites and the WebSocket gateway. The recommendation is to keep both in v1 (E4 bridges them) and revisit.
