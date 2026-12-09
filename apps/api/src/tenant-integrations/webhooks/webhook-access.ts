import type { Capability } from '../../identity/capabilities';
import {
  DOMAIN_EVENTS,
  expandSelectors,
  domainEvent,
  isEventSelector,
} from '../../events/domain-event-catalog';
import type { DeliveryScope, WebhookEndpoint } from './tenant-webhooks.store';

/**
 * Who may do what with tenant webhooks (docs: Webhooks -> Who can create
 * them). A webhook sends a workspace's events outside it, so:
 *
 * - Pointing one at a workspace needs `webhook.manage` there, and for each
 *   event type it takes, what that event needs to be seen
 *   (`viewCapability`): a webhook never carries what its creator could not
 *   read.
 * - A webhook for all workspaces (later ones too) needs
 *   `tenant.webhooks.manage`, which also manages every webhook.
 * - Changing, pausing, revealing the secret, resending or deleting one needs
 *   `webhook.manage` in every workspace it covers.
 * - Seeing one (never its secret) needs `webhook.view` or `webhook.manage` in
 *   one of its workspaces (for a webhook of all workspaces: in any).
 * - Its delivery log shows each reader only the deliveries from workspaces
 *   where they may see webhooks, and of event types they may see there
 *   (`deliveryScope`): a log never shows more than the events themselves.
 */
export interface WebhookCaller {
  /** Capabilities granted on the whole tenant. */
  tenant: ReadonlySet<Capability>;
  /** The workspaces the caller can see, with their capabilities there. */
  workspaces: ReadonlyMap<string, ReadonlySet<Capability>>;
}

export function canManageAll(caller: WebhookCaller): boolean {
  return caller.tenant.has('tenant.webhooks.manage');
}

/**
 * Covered workspaces that still exist (a deleted one decides nothing); for a
 * webhook of all workspaces, every live one.
 */
export function coveredLiveIds(
  endpoint: Pick<WebhookEndpoint, 'workspaceIds'>,
  live: ReadonlySet<string>,
): string[] {
  return endpoint.workspaceIds === null
    ? [...live]
    : endpoint.workspaceIds.filter((id) => live.has(id));
}

/** What the caller holds in a workspace: its grants there and the tenant's. */
function capsIn(caller: WebhookCaller, id: string): Set<Capability> {
  return new Set([...caller.tenant, ...(caller.workspaces.get(id) ?? [])]);
}

function seesWebhooksIn(caller: WebhookCaller, id: string): boolean {
  if (!caller.workspaces.has(id) && !caller.tenant.has('webhook.view')) {
    return false;
  }
  const caps = capsIn(caller, id);
  return caps.has('webhook.view') || caps.has('webhook.manage');
}

/** The covered workspaces whose webhooks the caller may see. */
export function visibleCoveredIds(
  caller: WebhookCaller,
  endpoint: Pick<WebhookEndpoint, 'workspaceIds'>,
  live: ReadonlySet<string>,
): string[] {
  const ids = coveredLiveIds(endpoint, live);
  return canManageAll(caller)
    ? ids
    : ids.filter((id) => seesWebhooksIn(caller, id));
}

export function canViewEndpoint(
  caller: WebhookCaller,
  endpoint: Pick<WebhookEndpoint, 'workspaceIds'>,
  live: ReadonlySet<string>,
): boolean {
  if (canManageAll(caller) || caller.tenant.has('webhook.view')) return true;
  return visibleCoveredIds(caller, endpoint, live).length > 0;
}

/**
 * What of a webhook's delivery log the caller may read: per covered
 * workspace where they see webhooks, the event types the webhook takes that
 * they may see there. Null: everything (they manage every webhook).
 */
export function deliveryScope(
  caller: WebhookCaller,
  endpoint: Pick<WebhookEndpoint, 'workspaceIds' | 'eventTypes'>,
  live: ReadonlySet<string>,
): DeliveryScope[] | null {
  if (canManageAll(caller)) return null;
  const taken = new Set(expandSelectors(endpoint.eventTypes));
  return visibleCoveredIds(caller, endpoint, live).map((workspaceId) => ({
    workspaceId,
    eventTypes: sendableEventTypes(capsIn(caller, workspaceId)).filter((type) =>
      taken.has(type),
    ),
  }));
}

export function canManageEndpoint(
  caller: WebhookCaller,
  endpoint: Pick<WebhookEndpoint, 'workspaceIds'>,
  live: ReadonlySet<string>,
): boolean {
  if (canManageAll(caller)) return true;
  if (endpoint.workspaceIds === null) return false;
  const ids = coveredLiveIds(endpoint, live);
  return (
    ids.length > 0 &&
    ids.every((id) => caller.workspaces.get(id)?.has('webhook.manage'))
  );
}

/** The event types someone holding `caps` may send from a workspace. */
export function sendableEventTypes(caps: ReadonlySet<Capability>): string[] {
  return DOMAIN_EVENTS.filter((event) => caps.has(event.viewCapability)).map(
    (event) => event.type,
  );
}

/** Whether the caller may create any webhook at all. */
export function canCreate(caller: WebhookCaller): boolean {
  if (canManageAll(caller)) return true;
  for (const caps of caller.workspaces.values()) {
    if (caps.has('webhook.manage')) return true;
  }
  return false;
}

/**
 * Why the caller may not subscribe these workspaces to these event types, or
 * null when they may. `workspaceIds` null means all workspaces.
 */
export function subscriptionRefusal(
  caller: WebhookCaller,
  workspaceIds: readonly string[] | null,
  selectors: readonly string[],
): string | null {
  const unknown = selectors.filter((selector) => !isEventSelector(selector));
  if (unknown.length) return `Unknown event type(s): ${unknown.join(', ')}.`;
  if (workspaceIds === null) {
    return canManageAll(caller)
      ? null
      : 'A webhook for all workspaces needs the right to manage every webhook of the tenant (tenant.webhooks.manage).';
  }
  if (!workspaceIds.length) return 'Choose at least one workspace.';
  const types = expandSelectors(selectors);
  for (const id of workspaceIds) {
    const caps = canManageAll(caller)
      ? caller.tenant
      : caller.workspaces.get(id);
    if (!caps) return `Unknown workspace id: ${id}.`;
    if (!canManageAll(caller) && !caps.has('webhook.manage')) {
      return `You may not send the events of workspace ${id} to a webhook (webhook.manage).`;
    }
    const hidden = types.filter((type) => {
      const needed = domainEvent(type)?.viewCapability;
      return needed !== undefined && !caps.has(needed);
    });
    if (hidden.length) {
      return `You cannot see ${hidden.join(', ')} in workspace ${id}, so a webhook of yours cannot send them.`;
    }
  }
  return null;
}
