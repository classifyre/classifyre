import { lookup } from 'node:dns/promises';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Capability } from '../../identity/capabilities';
import type {
  IdentityService,
  Principal,
} from '../../identity/identity.service';
import type { TenancyService } from '../../identity/tenancy.service';
import type { MaskedConfigCryptoService } from '../../masked-config-crypto.service';
import { TenantWebhooksService } from './tenant-webhooks.service';
import type {
  TenantWebhooksStore,
  WebhookEndpoint,
} from './tenant-webhooks.store';

jest.mock('node:dns/promises', () => ({
  ...jest.requireActual('node:dns/promises'),
  lookup: jest.fn(),
}));
const mockedLookup = lookup as unknown as jest.Mock;

const caps = (...ids: Capability[]) => new Set<Capability>(ids);
const WS_A = 'ws-a';
const WS_B = 'ws-b';

/** Workspace admin of ws-a (can see everything there but reads). */
const ADMIN_A = new Map([
  [
    WS_A,
    caps(
      'workspace.view',
      'webhook.view',
      'webhook.manage',
      'source.view',
      'finding.view',
    ),
  ],
  [WS_B, caps('workspace.view', 'source.view')],
]);
/** Auditor of ws-a: sees webhooks, changes nothing. */
const AUDITOR_A = new Map([
  [WS_A, caps('workspace.view', 'webhook.view', 'source.view')],
]);

function endpointRow(change: Partial<WebhookEndpoint> = {}): WebhookEndpoint {
  return {
    id: 'ep-1',
    tenantId: 't1',
    name: 'Ops',
    description: null,
    url: 'https://hooks.example.com/T0KEN/path',
    workspaceIds: [WS_A],
    eventTypes: ['scans.*'],
    payloadVersion: 'v1',
    secretEnc: 'enc:whsec_abc',
    previousSecretEnc: null,
    previousSecretExpiresAt: null,
    status: 'active',
    disabledReason: null,
    consecutiveFailures: 0,
    failingSince: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    createdBy: 'user:1',
    updatedBy: 'user:1',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...change,
  };
}

function setup(
  workspaces: Map<string, Set<Capability>>,
  tenant: Set<Capability> = caps(),
  endpoint: WebhookEndpoint = endpointRow(),
) {
  const store = {
    workspaces: jest.fn().mockResolvedValue(
      new Map([
        [WS_A, { slug: 'alpha', name: 'Alpha' }],
        [WS_B, { slug: 'beta', name: 'Beta' }],
      ]),
    ),
    getEndpoint: jest.fn().mockResolvedValue(endpoint),
    listEndpoints: jest.fn().mockResolvedValue([endpoint]),
    health: jest.fn().mockResolvedValue(new Map()),
    updateEndpoint: jest.fn((_t: string, _id: string, change: object) =>
      Promise.resolve({ ...endpoint, ...change }),
    ),
    createEndpoint: jest.fn((input: object) =>
      Promise.resolve({ ...endpointRow(), ...input }),
    ),
    listDeliveries: jest
      .fn()
      .mockResolvedValue({ deliveries: [], nextCursor: null }),
    getDelivery: jest.fn().mockResolvedValue({
      delivery: {
        id: 'd1',
        tenantId: 't1',
        endpointId: 'ep-1',
        namespaceId: WS_A,
        eventId: 'e1',
        eventType: 'scan.completed',
        payload: {},
        status: 'failed',
        attempts: 1,
        nextAttemptAt: new Date(),
        manual: false,
        requestedBy: null,
        lastStatus: 500,
        lastError: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        finishedAt: new Date(),
      },
      attempts: [
        {
          id: 'a1',
          deliveryId: 'd1',
          attempt: 1,
          startedAt: new Date(),
          durationMs: 5,
          url: endpoint.url,
          requestHeaders: {},
          responseStatus: 500,
          responseHeaders: {},
          responseBody: 'oops',
          error: null,
        },
      ],
    }),
    replay: jest.fn().mockResolvedValue(0),
  };
  const tenancy = {
    recordTenantEvent: jest.fn().mockResolvedValue(undefined),
    principalNames: jest.fn().mockResolvedValue(new Map()),
  };
  const crypto = {
    encryptString: (value: string) => `enc:${value}`,
    decryptString: (value: string) => value.replace(/^enc:/, ''),
  };
  const identity = {
    visibleWorkspaces: jest.fn().mockResolvedValue(workspaces),
    tenantCapabilities: jest.fn().mockReturnValue(tenant),
  };
  const service = new TenantWebhooksService(
    store as unknown as TenantWebhooksStore,
    tenancy as unknown as TenancyService,
    crypto as unknown as MaskedConfigCryptoService,
    identity as unknown as IdentityService,
  );
  const principal = {
    tenant: { id: 't1' },
    actor: { ref: 'user:1' },
  } as unknown as Principal;
  return { service, store, tenancy, ctx: () => service.context(principal) };
}

beforeEach(() => {
  mockedLookup.mockReset();
  mockedLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
});

describe('TenantWebhooksService', () => {
  describe('URLs', () => {
    it('takes http, and a host that does not resolve from here', async () => {
      mockedLookup.mockRejectedValue(
        Object.assign(new Error('getaddrinfo ENOTFOUND'), {
          code: 'ENOTFOUND',
        }),
      );
      const { service, ctx, store } = setup(ADMIN_A);
      await service.create(await ctx(), {
        name: 'n8n',
        url: 'http://n8n.corp.internal:5678/webhook/x',
        workspaceIds: [WS_A],
        eventTypes: ['scans.*'],
      });
      expect(store.createEndpoint).toHaveBeenCalledWith(
        expect.objectContaining({
          url: 'http://n8n.corp.internal:5678/webhook/x',
        }),
      );
    });

    it('refuses a host that resolves to a private address', async () => {
      mockedLookup.mockResolvedValue([{ address: '10.1.2.3', family: 4 }]);
      const { service, ctx } = setup(ADMIN_A);
      await expect(
        service.create(await ctx(), {
          name: 'x',
          url: 'https://hooks.example.com',
          workspaceIds: [WS_A],
          eventTypes: ['scans.*'],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('who may do what', () => {
    it('needs the tenant right for all workspaces (no workspaces chosen)', async () => {
      const { service, ctx } = setup(ADMIN_A);
      await expect(
        service.create(await ctx(), {
          name: 'x',
          url: 'https://hooks.example.com',
          workspaceIds: null,
          eventTypes: ['scans.*'],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('checks the subscription again on every change, a URL-only one too', async () => {
      // ws-a's admin lost source.view since the webhook was made.
      const weakened = new Map([
        [WS_A, caps('workspace.view', 'webhook.view', 'webhook.manage')],
      ]);
      const { service, ctx, store } = setup(weakened);
      await expect(
        service.update(await ctx(), 'ep-1', {
          url: 'https://hooks.example.com/new',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(store.updateEndpoint).not.toHaveBeenCalled();
    });

    it('hides a webhook from who sees no webhooks in its workspaces', async () => {
      const { service, ctx } = setup(
        new Map([[WS_A, caps('workspace.view', 'source.view')]]),
      );
      await expect(service.get(await ctx(), 'ep-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lets an auditor read but not change', async () => {
      const { service, ctx } = setup(AUDITOR_A);
      const dto = await service.get(await ctx(), 'ep-1');
      expect(dto.canManage).toBe(false);
      expect(dto.url).toBe('https://hooks.example.com/…');
      await expect(service.pause(await ctx(), 'ep-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('refuses a replay to a webhook that is not active', async () => {
      const { service, ctx, store } = setup(
        ADMIN_A,
        caps(),
        endpointRow({ status: 'paused' }),
      );
      await expect(
        service.replay(await ctx(), 'ep-1', { since: '2026-12-01T00:00:00Z' }),
      ).rejects.toThrow(BadRequestException);
      expect(store.replay).not.toHaveBeenCalled();
    });
  });

  describe('what a reader sees', () => {
    it('shows only the workspaces the reader can see', async () => {
      const { service, ctx } = setup(
        AUDITOR_A,
        caps(),
        endpointRow({ workspaceIds: [WS_A, WS_B] }),
      );
      const dto = await service.get(await ctx(), 'ep-1');
      expect(dto.workspaceIds).toEqual([WS_A]);
      expect(dto.workspaces.map((w) => w.slug)).toEqual(['alpha']);
    });

    it('scopes the delivery log, and shows a non-manager the origin only', async () => {
      const { service, ctx, store } = setup(AUDITOR_A);
      await service.deliveries(await ctx(), 'ep-1', {});
      expect(store.listDeliveries.mock.calls[0][2].scope).toEqual([
        {
          workspaceId: WS_A,
          eventTypes: expect.arrayContaining(['scan.completed']),
        },
      ]);
      const detail = await service.delivery(await ctx(), 'ep-1', 'd1');
      expect(store.getDelivery).toHaveBeenCalledWith(
        't1',
        'ep-1',
        'd1',
        expect.any(Array),
      );
      expect(detail.attemptLog[0].url).toBe('https://hooks.example.com/…');
    });

    it('shows a manager the full URL and everything they manage', async () => {
      const { service, ctx, store } = setup(
        new Map(),
        caps('tenant.webhooks.manage', 'webhook.manage', 'source.view'),
      );
      const detail = await service.delivery(await ctx(), 'ep-1', 'd1');
      expect(store.getDelivery).toHaveBeenCalledWith('t1', 'ep-1', 'd1', null);
      expect(detail.attemptLog[0].url).toBe(
        'https://hooks.example.com/T0KEN/path',
      );
    });
  });
});
