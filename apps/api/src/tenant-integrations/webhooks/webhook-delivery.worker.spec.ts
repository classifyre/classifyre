import { Webhook } from 'standardwebhooks';
import type { TenancyService } from '../../identity/tenancy.service';
import type { MaskedConfigCryptoService } from '../../masked-config-crypto.service';
import type {
  TenantWebhooksStore,
  WebhookDelivery,
  WebhookEndpoint,
} from './tenant-webhooks.store';
import { WebhookDeliveryWorker } from './webhook-delivery.worker';
import type { WebhookHttpClient, WebhookHttpResult } from './webhook-http';
import { newSigningSecret } from './webhook-signer';

const SECRET = newSigningSecret();

const endpoint = (patch: Partial<WebhookEndpoint> = {}): WebhookEndpoint =>
  ({
    id: 'ep-1',
    tenantId: 't1',
    name: 'SOAR',
    url: 'https://hooks.example.com/x',
    status: 'active',
    secretEnc: `enc:${SECRET}`,
    previousSecretEnc: null,
    previousSecretExpiresAt: null,
    workspaceIds: null,
    eventTypes: ['scans.*'],
    ...patch,
  }) as WebhookEndpoint;

const delivery = (patch: Partial<WebhookDelivery> = {}): WebhookDelivery =>
  ({
    id: 'del-1',
    tenantId: 't1',
    endpointId: 'ep-1',
    namespaceId: 'ws-1',
    eventId: 'evt-1',
    eventType: 'scan.failed',
    payload: { id: 'evt-1', type: 'scan.failed', data: {} },
    status: 'sending',
    attempts: 1,
    manual: false,
    ...patch,
  }) as WebhookDelivery;

const response = (patch: Partial<WebhookHttpResult>): WebhookHttpResult => ({
  status: 200,
  headers: {},
  body: 'ok',
  durationMs: 12,
  error: null,
  blocked: false,
  ...patch,
});

describe('WebhookDeliveryWorker.deliver', () => {
  const store = {
    endpointById: jest.fn(),
    release: jest.fn(),
    addAttempt: jest.fn(),
    finishDelivery: jest.fn(),
    recordSuccess: jest.fn(),
    recordFailure: jest.fn(),
    setStatus: jest.fn(),
  };
  const http = { post: jest.fn() };
  const crypto = {
    decryptString: (value: string) => value.replace(/^enc:/, ''),
  };
  const tenancy = { recordTenantEvent: jest.fn().mockResolvedValue(undefined) };
  const worker = new WebhookDeliveryWorker(
    store as unknown as TenantWebhooksStore,
    http as unknown as WebhookHttpClient,
    crypto as unknown as MaskedConfigCryptoService,
    tenancy as unknown as TenancyService,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    store.endpointById.mockResolvedValue(endpoint());
    store.recordFailure.mockResolvedValue(new Date());
  });

  it('sends a signed body a receiver can verify, and logs the try', async () => {
    http.post.mockResolvedValue(response({ status: 204 }));
    await worker.deliver(delivery());
    const sent = http.post.mock.calls[0][0];
    expect(new Webhook(SECRET).verify(sent.body, sent.headers)).toEqual({
      id: 'evt-1',
      type: 'scan.failed',
      data: {},
    });
    expect(sent.headers['webhook-id']).toBe('evt-1');
    const attempt = store.addAttempt.mock.calls[0][0];
    expect(attempt.requestHeaders['webhook-signature']).toBeUndefined();
    expect(attempt.responseStatus).toBe(204);
    expect(store.finishDelivery).toHaveBeenCalledWith('del-1', {
      status: 'succeeded',
      lastStatus: 204,
      lastError: null,
    });
    expect(store.recordSuccess).toHaveBeenCalledWith('ep-1');
  });

  it('schedules a retry on 503', async () => {
    http.post.mockResolvedValue(response({ status: 503 }));
    await worker.deliver(delivery());
    const [, outcome] = store.finishDelivery.mock.calls[0];
    expect(outcome.status).toBe('pending');
    expect(outcome.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    expect(store.recordFailure).toHaveBeenCalledWith('ep-1');
  });

  it('gives up after the last try', async () => {
    http.post.mockResolvedValue(response({ status: null, error: 'timeout' }));
    await worker.deliver(delivery({ attempts: 8 }));
    expect(store.finishDelivery.mock.calls[0][1].status).toBe('gave_up');
  });

  it('does not retry a 400', async () => {
    http.post.mockResolvedValue(response({ status: 400 }));
    await worker.deliver(delivery());
    expect(store.finishDelivery.mock.calls[0][1]).toMatchObject({
      status: 'failed',
      lastError: 'HTTP 400',
    });
  });

  it('disables the endpoint on 410 Gone and records it', async () => {
    http.post.mockResolvedValue(response({ status: 410 }));
    await worker.deliver(delivery());
    expect(store.setStatus).toHaveBeenCalledWith(
      't1',
      'ep-1',
      'disabled',
      expect.objectContaining({ reason: expect.stringMatching(/410/) }),
    );
    expect(tenancy.recordTenantEvent).toHaveBeenCalledWith(
      't1',
      'system:webhooks',
      'webhook.disabled',
      expect.objectContaining({ webhookId: 'ep-1' }),
    );
  });

  it('disables an endpoint failing for more than five days', async () => {
    http.post.mockResolvedValue(response({ status: 500 }));
    store.recordFailure.mockResolvedValue(
      new Date(Date.now() - 6 * 24 * 3_600_000),
    );
    await worker.deliver(delivery());
    expect(store.setStatus).toHaveBeenCalledWith(
      't1',
      'ep-1',
      'disabled',
      expect.objectContaining({ reason: expect.stringMatching(/5 days/) }),
    );
  });

  it('tries a test once and keeps it out of the health count', async () => {
    http.post.mockResolvedValue(response({ status: 500 }));
    await worker.deliver(
      delivery({ manual: true, eventId: null, payload: { id: 'test_1' } }),
    );
    expect(http.post.mock.calls[0][0].headers['webhook-id']).toBe('test_1');
    expect(store.finishDelivery.mock.calls[0][1].status).toBe('failed');
    expect(store.recordFailure).not.toHaveBeenCalled();
  });

  it('gives a delivery back when its endpoint was paused meanwhile', async () => {
    store.endpointById.mockResolvedValue(endpoint({ status: 'paused' }));
    await worker.deliver(delivery());
    expect(store.release).toHaveBeenCalledWith('del-1');
    expect(http.post).not.toHaveBeenCalled();
  });

  it('signs with the old secret too during a rotation', async () => {
    const old = newSigningSecret();
    store.endpointById.mockResolvedValue(
      endpoint({
        previousSecretEnc: `enc:${old}`,
        previousSecretExpiresAt: new Date(Date.now() + 3_600_000),
      }),
    );
    http.post.mockResolvedValue(response({ status: 200 }));
    await worker.deliver(delivery());
    const sent = http.post.mock.calls[0][0];
    expect(() =>
      new Webhook(old).verify(sent.body, sent.headers),
    ).not.toThrow();
    expect(() =>
      new Webhook(SECRET).verify(sent.body, sent.headers),
    ).not.toThrow();
  });
});
