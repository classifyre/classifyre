import { selectorsMatch } from '../../events/domain-event-catalog';
import type { WebhookEndpoint } from './tenant-webhooks.store';

/** Whether an endpoint covers a workspace: all of them, or one chosen. */
export function coversWorkspace(
  endpoint: Pick<WebhookEndpoint, 'workspaceIds'>,
  namespaceId: string,
): boolean {
  return endpoint.workspaceIds === null
    ? true
    : endpoint.workspaceIds.includes(namespaceId);
}

/** Whether an endpoint wants an event of `type` from a workspace. */
export function endpointWants(
  endpoint: Pick<WebhookEndpoint, 'workspaceIds' | 'eventTypes'>,
  namespaceId: string,
  type: string,
): boolean {
  return (
    coversWorkspace(endpoint, namespaceId) &&
    selectorsMatch(endpoint.eventTypes, type)
  );
}
