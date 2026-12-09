import type { DomainEventRecord } from '../../events/domain-event-consumer';
import { publicAppUrl } from './webhook-config';

/**
 * The body of every webhook request, version `v1` (docs: Webhooks -> Events).
 * Follows the Standard Webhooks recommended shape (`type`, `timestamp`,
 * `data`), with what every event has around it. `id` is the event's id: the
 * same for every try and every resend, and the `webhook-id` header.
 */
export interface WebhookEnvelopeV1 {
  id: string;
  type: string;
  /** When it happened (ISO 8601), not when it was sent. */
  timestamp: string;
  version: 'v1';
  workspace: { id: string; slug: string; name: string };
  actor: { kind: string; id: string | null };
  /** What it is about; `url` opens it in the app. */
  subject: {
    type: string | null;
    id: string | null;
    name: string | null;
    url: string | null;
  };
  data: Record<string, unknown>;
  /** Only on "Send test event": example data, nothing happened. */
  test?: true;
}

export function workspaceUrl(
  slug: string,
  path: string | null,
  base: string | null = publicAppUrl(),
): string | null {
  if (!path) return null;
  const relative = `/${encodeURIComponent(slug)}${path}`;
  return base ? `${base}${relative}` : relative;
}

export function buildEnvelope(
  event: DomainEventRecord,
  workspace: { id: string; slug: string; name: string },
  base: string | null = publicAppUrl(),
): WebhookEnvelopeV1 {
  return {
    id: event.id,
    type: event.type,
    timestamp: event.occurredAt.toISOString(),
    version: 'v1',
    workspace,
    actor: { kind: event.actorKind, id: event.actorRef },
    subject: {
      type: event.subjectType,
      id: event.subjectId,
      name: event.subjectName,
      url: workspaceUrl(workspace.slug, event.subjectPath, base),
    },
    data: event.data,
  };
}
