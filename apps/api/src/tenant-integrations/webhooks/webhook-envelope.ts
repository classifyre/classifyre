import type { DomainEventRecord } from '../../events/domain-event-consumer';
import { publicAppUrl, workspaceUrl } from '../../public-url';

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
  /** `name` is the person's, the agent's or the token's; null for the platform. */
  actor: { kind: string; id: string | null; name: string | null };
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

/**
 * Data for consumers inside Classifyre only. Error output of a source, a
 * notebook or an AI provider may hold anything they read or were given: it
 * stays in the app, as in emails.
 */
const INTERNAL_DATA = new Set([
  'errorMessage',
  'errorDetails',
  'internalMessage',
]);

export function buildEnvelope(
  event: DomainEventRecord,
  workspace: { id: string; slug: string; name: string },
  actorName: string | null = null,
  base: string | null = publicAppUrl(),
): WebhookEnvelopeV1 {
  return {
    id: event.id,
    type: event.type,
    timestamp: event.occurredAt.toISOString(),
    version: 'v1',
    workspace,
    actor: {
      // An agent works with its owner's rights (`user:x@agent:y`), but what it
      // does is not something the owner did.
      kind: event.channel === 'agent' ? 'agent' : event.actorKind,
      id: event.actorRef,
      name: actorName,
    },
    subject: {
      type: event.subjectType,
      id: event.subjectId,
      name: event.subjectName,
      url: workspaceUrl(workspace.slug, event.subjectPath, base),
    },
    data: Object.fromEntries(
      Object.entries(event.data).filter(([key]) => !INTERNAL_DATA.has(key)),
    ),
  };
}
