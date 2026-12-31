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
import {
  SLACK_BOT_TOKEN,
  TELEGRAM_BOT_TOKEN,
} from './destinations/destination.fixtures';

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
    kind: 'custom',
    settings: {},
    credentialsEnc: null,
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
    // Like the store: what a change leaves undefined stays as it was.
    updateEndpoint: jest.fn((_t: string, _id: string, change: object) =>
      Promise.resolve({
        ...endpoint,
        ...Object.fromEntries(
          Object.entries(change).filter(([, value]) => value !== undefined),
        ),
      }),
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

  describe('chat destinations', () => {
    const MANAGER = caps(
      'tenant.webhooks.manage',
      'webhook.manage',
      'source.view',
    );
    const telegramRow = () =>
      endpointRow({
        kind: 'telegram',
        url: 'https://api.telegram.org/bot123456789:…/sendMessage?chat_id=-1001',
        settings: { chatId: '-1001' },
        credentialsEnc: `enc:${JSON.stringify({ botToken: TELEGRAM_BOT_TOKEN })}`,
        secretEnc: '',
      });

    it('creates one with its secrets encrypted and no signing secret', async () => {
      const { service, ctx, store, tenancy } = setup(new Map(), MANAGER);
      const created = await service.create(await ctx(), {
        name: 'Alerts',
        kind: 'telegram',
        settings: { chatId: '-1001', silent: true },
        credentials: { botToken: TELEGRAM_BOT_TOKEN },
        workspaceIds: [WS_A],
        eventTypes: ['scans.*'],
      });
      const input = store.createEndpoint.mock
        .calls[0][0] as Partial<WebhookEndpoint>;
      expect(input).toMatchObject({
        kind: 'telegram',
        url: 'https://api.telegram.org/bot123456789:…/sendMessage?chat_id=-1001',
        settings: { chatId: '-1001', silent: true },
        secretEnc: '',
      });
      expect(input.credentialsEnc).toBe(
        `enc:${JSON.stringify({ botToken: TELEGRAM_BOT_TOKEN })}`,
      );
      // No lookup: the host is the app's own.
      expect(mockedLookup).not.toHaveBeenCalled();
      expect(created.secret).toBeNull();
      expect(created.provider).toBe('telegram');
      expect(created.secretPreview).toBeNull();
      expect(created.credentials).toEqual([
        { key: 'botToken', preview: '…saw0' },
      ]);
      expect(JSON.stringify(created)).not.toContain(TELEGRAM_BOT_TOKEN);
      const activity = tenancy.recordTenantEvent.mock.calls[0][3];
      expect(activity.kind).toBe('telegram');
      expect(JSON.stringify(activity)).not.toContain(TELEGRAM_BOT_TOKEN);
    });

    it('answers 400 for a configuration that is wrong, or a URL', async () => {
      const { service, ctx } = setup(new Map(), MANAGER);
      const base = { name: 'A', workspaceIds: [WS_A], eventTypes: ['scans.*'] };
      await expect(
        service.create(await ctx(), {
          ...base,
          kind: 'slack_bot',
          settings: { channel: '#a' },
          credentials: { botToken: 'xoxp-user-token' },
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.create(await ctx(), {
          ...base,
          kind: 'discord',
          url: 'https://discord.com/api/webhooks/1/x',
        }),
      ).rejects.toThrow(/settings and credentials, not a URL/);
      await expect(
        service.create(await ctx(), {
          ...base,
          url: 'https://hooks.example.com/in',
          settings: { chatId: '-1001' },
        }),
      ).rejects.toThrow(/no settings or credentials/);
      await expect(
        service.create(await ctx(), {
          ...base,
          kind: 'pager' as never,
        }),
      ).rejects.toThrow(/kind must be one of/);
    });

    it('keeps a stored secret an edit leaves out, and takes a new one', async () => {
      const { service, ctx, store } = setup(new Map(), MANAGER, telegramRow());
      await service.update(await ctx(), 'ep-1', {
        settings: { chatId: '@data_alerts' },
      });
      expect(store.updateEndpoint.mock.calls[0][2]).toMatchObject({
        url: 'https://api.telegram.org/bot123456789:…/sendMessage?chat_id=@data_alerts',
        settings: { chatId: '@data_alerts' },
        credentialsEnc: `enc:${JSON.stringify({ botToken: TELEGRAM_BOT_TOKEN })}`,
      });
      const replacement = '987654321:BBHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw9';
      await service.update(await ctx(), 'ep-1', {
        credentials: { botToken: replacement },
      });
      expect(
        (store.updateEndpoint.mock.calls[1][2] as Partial<WebhookEndpoint>)
          .credentialsEnc,
      ).toBe(`enc:${JSON.stringify({ botToken: replacement })}`);
    });

    it('leaves the target alone when an edit does not touch it', async () => {
      const { service, ctx, store } = setup(new Map(), MANAGER, telegramRow());
      await service.update(await ctx(), 'ep-1', { name: 'Renamed' });
      const change = store.updateEndpoint.mock
        .calls[0][2] as Partial<WebhookEndpoint>;
      expect(change.url).toBeUndefined();
      expect(change.credentialsEnc).toBeUndefined();
    });

    it('refuses a URL for a chat webhook and settings for a custom one', async () => {
      const chat = setup(new Map(), MANAGER, telegramRow());
      await expect(
        chat.service.update(await chat.ctx(), 'ep-1', {
          url: 'https://example.com',
        }),
      ).rejects.toThrow(BadRequestException);
      const custom = setup(new Map(), MANAGER);
      await expect(
        custom.service.update(await custom.ctx(), 'ep-1', {
          credentials: { botToken: SLACK_BOT_TOKEN },
        }),
      ).rejects.toThrow(/no settings or credentials/);
    });

    it('has no signing secret to reveal or rotate', async () => {
      const { service, ctx } = setup(new Map(), MANAGER, telegramRow());
      await expect(service.revealSecret(await ctx(), 'ep-1')).rejects.toThrow(
        /not signed/,
      );
      await expect(
        service.rotateSecret(await ctx(), 'ep-1', undefined),
      ).rejects.toThrow(/not signed/);
    });

    it('shows settings and secret previews to managers only', async () => {
      const auditor = setup(AUDITOR_A, caps(), telegramRow());
      const [seen] = await auditor.service.list(await auditor.ctx(), {});
      expect(seen.kind).toBe('telegram');
      // Only where it sends: the app's address, with no chat or bot in it.
      expect(seen.url).toBe('https://api.telegram.org/…');
      expect(seen.settings).toEqual({});
      expect(seen.credentials).toEqual([]);
      const manager = setup(new Map(), MANAGER, telegramRow());
      const [managed] = await manager.service.list(await manager.ctx(), {});
      expect(managed.settings).toEqual({ chatId: '-1001' });
      expect(managed.credentials).toEqual([
        { key: 'botToken', preview: '…saw0' },
      ]);
    });

    it('offers every destination with its fields', async () => {
      const { service, ctx } = setup(new Map(), MANAGER);
      const options = service.options(await ctx());
      expect(options.destinations.map((d) => d.kind)).toEqual([
        'custom',
        'slack',
        'slack_bot',
        'teams',
        'telegram',
        'discord',
      ]);
      expect(
        options.destinations.find((d) => d.kind === 'telegram')?.fields,
      ).toContainEqual(
        expect.objectContaining({
          key: 'botToken',
          secret: true,
          required: true,
        }),
      );
    });
  });

  it('can still be renamed when one of its event types no longer exists', async () => {
    const { service, store, ctx } = setup(
      ADMIN_A,
      caps(),
      endpointRow({ eventTypes: ['dataset.published', 'scan.failed'] }),
    );
    await service.update(await ctx(), 'ep-1', { name: 'New name' });
    expect(store.updateEndpoint).toHaveBeenCalled();
    await expect(
      service.update(await ctx(), 'ep-1', {
        eventTypes: ['dataset.published'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
