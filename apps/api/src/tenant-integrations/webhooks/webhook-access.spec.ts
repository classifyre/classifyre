import type { Capability } from '../../identity/capabilities';
import {
  canCreate,
  canManageEndpoint,
  canViewEndpoint,
  deliveryScope,
  sendableEventTypes,
  subscriptionRefusal,
  type WebhookCaller,
} from './webhook-access';

const caps = (...ids: Capability[]) => new Set<Capability>(ids);
const LIVE = new Set(['ws-a', 'ws-b']);

/** Workspace admin of ws-a, viewer of ws-b. */
const workspaceAdmin: WebhookCaller = {
  tenant: caps(),
  workspaces: new Map([
    [
      'ws-a',
      caps(
        'workspace.view',
        'webhook.view',
        'webhook.manage',
        'source.view',
        'case.view',
        'finding.view',
      ),
    ],
    ['ws-b', caps('workspace.view', 'source.view', 'case.view')],
  ]),
};

const tenantAdmin: WebhookCaller = {
  tenant: caps('tenant.webhooks.manage', 'webhook.manage', 'source.view'),
  workspaces: new Map(),
};

const viewer: WebhookCaller = {
  tenant: caps(),
  workspaces: new Map([['ws-a', caps('workspace.view', 'source.view')]]),
};

describe('webhook access', () => {
  it('lets a workspace admin send that workspace only', () => {
    expect(canCreate(workspaceAdmin)).toBe(true);
    expect(
      subscriptionRefusal(workspaceAdmin, ['ws-a'], ['scans.*']),
    ).toBeNull();
    expect(subscriptionRefusal(workspaceAdmin, ['ws-b'], ['scans.*'])).toMatch(
      /webhook\.manage/,
    );
    expect(subscriptionRefusal(workspaceAdmin, null, ['scans.*'])).toMatch(
      /tenant\.webhooks\.manage/,
    );
  });

  it('never sends an event its creator could not see', () => {
    // Data reads need activity.view, which this admin lacks in ws-a.
    expect(
      subscriptionRefusal(workspaceAdmin, ['ws-a'], ['data.read']),
    ).toMatch(/cannot see data\.read/);
    expect(subscriptionRefusal(workspaceAdmin, ['ws-a'], ['reads.*'])).toMatch(
      /cannot see/,
    );
    expect(
      sendableEventTypes(workspaceAdmin.workspaces.get('ws-a')!),
    ).toContain('scan.failed');
    expect(
      sendableEventTypes(workspaceAdmin.workspaces.get('ws-a')!),
    ).not.toContain('data.read');
  });

  it('refuses unknown types and empty workspace lists', () => {
    expect(subscriptionRefusal(workspaceAdmin, ['ws-a'], ['nope.*'])).toMatch(
      /Unknown event type/,
    );
    expect(subscriptionRefusal(workspaceAdmin, [], ['scans.*'])).toMatch(
      /at least one workspace/,
    );
    expect(subscriptionRefusal(workspaceAdmin, ['ws-x'], ['scans.*'])).toMatch(
      /Unknown workspace/,
    );
  });

  it('lets the tenant right cover all workspaces', () => {
    expect(subscriptionRefusal(tenantAdmin, null, ['scans.*'])).toBeNull();
    expect(canManageEndpoint(tenantAdmin, { workspaceIds: null }, LIVE)).toBe(
      true,
    );
  });

  it('needs webhook.manage in every covered workspace to change one', () => {
    expect(
      canManageEndpoint(workspaceAdmin, { workspaceIds: ['ws-a'] }, LIVE),
    ).toBe(true);
    expect(
      canManageEndpoint(
        workspaceAdmin,
        { workspaceIds: ['ws-a', 'ws-b'] },
        LIVE,
      ),
    ).toBe(false);
    expect(
      canManageEndpoint(workspaceAdmin, { workspaceIds: null }, LIVE),
    ).toBe(false);
    // A deleted workspace in the list decides nothing.
    expect(
      canManageEndpoint(
        workspaceAdmin,
        { workspaceIds: ['ws-a', 'ws-gone'] },
        LIVE,
      ),
    ).toBe(true);
  });

  it('shows a webhook to those who may see webhooks in one of its workspaces', () => {
    expect(
      canViewEndpoint(workspaceAdmin, { workspaceIds: ['ws-a', 'ws-b'] }, LIVE),
    ).toBe(true);
    expect(
      canViewEndpoint(workspaceAdmin, { workspaceIds: ['ws-b'] }, LIVE),
    ).toBe(false);
    expect(canViewEndpoint(viewer, { workspaceIds: ['ws-a'] }, LIVE)).toBe(
      false,
    );
    // A webhook of all workspaces covers theirs too.
    expect(canViewEndpoint(workspaceAdmin, { workspaceIds: null }, LIVE)).toBe(
      true,
    );
    expect(canViewEndpoint(viewer, { workspaceIds: null }, LIVE)).toBe(false);
    expect(
      canViewEndpoint(
        { tenant: caps('webhook.view'), workspaces: new Map() },
        { workspaceIds: null },
        LIVE,
      ),
    ).toBe(true);
    expect(canCreate(viewer)).toBe(false);
  });

  describe('what of a delivery log one may read', () => {
    it('is everything for who manages every webhook', () => {
      expect(
        deliveryScope(
          tenantAdmin,
          { workspaceIds: null, eventTypes: ['scans.*'] },
          LIVE,
        ),
      ).toBeNull();
    });

    it('is the workspaces where one sees webhooks, and the events one sees there', () => {
      const scope = deliveryScope(
        workspaceAdmin,
        { workspaceIds: null, eventTypes: ['scans.*', 'reads.*'] },
        LIVE,
      );
      // ws-b: no webhook.view there. data.read: no activity.view in ws-a.
      expect(scope).toHaveLength(1);
      expect(scope![0].workspaceId).toBe('ws-a');
      expect(scope![0].eventTypes).toContain('scan.completed');
      expect(scope![0].eventTypes).not.toContain('data.read');
    });

    it('is nothing for a workspace of the webhook one cannot see', () => {
      expect(
        deliveryScope(
          workspaceAdmin,
          { workspaceIds: ['ws-b'], eventTypes: ['scans.*'] },
          LIVE,
        ),
      ).toEqual([]);
    });
  });
});
