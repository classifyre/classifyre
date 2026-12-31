import { DomainEventConsumerRegistry } from '../../events/domain-event-consumer';
import type { DomainEventRecord } from '../../events/domain-event-consumer';
import type { ActorDirectoryService } from '../../identity/actor-directory.service';
import { WebhookFanoutConsumer } from './webhook-fanout.consumer';
import type {
  TenantWebhooksStore,
  WebhookEndpoint,
} from './tenant-webhooks.store';

const endpoint = (
  id: string,
  workspaceIds: string[] | null,
  eventTypes: string[],
): WebhookEndpoint =>
  ({ id, workspaceIds, eventTypes, status: 'active' }) as WebhookEndpoint;

const event = (id: string, type: string): DomainEventRecord => ({
  id,
  type,
  occurredAt: new Date('2026-12-09T10:00:00Z'),
  actorRef: 'user:abc',
  actorKind: 'person',
  channel: 'rest',
  subjectType: 'source',
  subjectId: 'src-1',
  subjectName: 'Finance share',
  subjectPath: '/sources/src-1',
  data: { fields: ['config'] },
});

describe('WebhookFanoutConsumer', () => {
  const store = {
    workspace: jest.fn(),
    receivingEndpoints: jest.fn(),
    addDeliveries: jest.fn(),
  };
  const registry = new DomainEventConsumerRegistry();
  const directory = { namesOf: jest.fn() };
  const consumer = new WebhookFanoutConsumer(
    store as unknown as TenantWebhooksStore,
    registry,
    directory as unknown as ActorDirectoryService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    directory.namesOf.mockResolvedValue(
      new Map([['user:abc', 'Maria Keller']]),
    );
    delete process.env.CLASSIFYRE_PUBLIC_URL;
    delete process.env.IAM_APP_URL;
    store.workspace.mockResolvedValue({
      tenantId: 't1',
      slug: 'finance',
      name: 'Finance',
    });
  });

  it('registers itself as a consumer', () => {
    consumer.onModuleInit();
    expect(registry.all()).toContain(consumer);
  });

  it('makes one delivery per event and matching endpoint', async () => {
    store.receivingEndpoints.mockResolvedValue([
      endpoint('all-sources', null, ['sources.*']),
      endpoint('only-ws', ['ws-1'], ['source.updated', 'scan.failed']),
      endpoint('other-ws', ['ws-2'], ['sources.*']),
      endpoint('cases', null, ['cases.*']),
    ]);
    await consumer.consume(
      [event('e1', 'source.updated'), event('e2', 'scan.completed')],
      { namespaceId: 'ws-1', slug: 'finance' },
    );
    const rows = store.addDeliveries.mock.calls[0][0];
    expect(
      rows.map((row: { endpointId: string; eventId: string }) => [
        row.endpointId,
        row.eventId,
      ]),
    ).toEqual([
      ['all-sources', 'e1'],
      ['only-ws', 'e1'],
    ]);
    expect(rows[0].payload).toEqual({
      id: 'e1',
      type: 'source.updated',
      timestamp: '2026-12-09T10:00:00.000Z',
      version: 'v1',
      workspace: { id: 'ws-1', slug: 'finance', name: 'Finance' },
      actor: { kind: 'person', id: 'user:abc', name: 'Maria Keller' },
      subject: {
        type: 'source',
        id: 'src-1',
        name: 'Finance share',
        url: '/finance/sources/src-1',
      },
      data: { fields: ['config'] },
    });
  });

  it('sends an event without the name when names cannot be read', async () => {
    directory.namesOf.mockRejectedValue(new Error('down'));
    store.receivingEndpoints.mockResolvedValue([
      endpoint('all', null, ['sources.*']),
    ]);
    await consumer.consume([event('e1', 'source.updated')], {
      namespaceId: 'ws-1',
      slug: 'finance',
    });
    expect(store.addDeliveries.mock.calls[0][0][0].payload.actor).toEqual({
      kind: 'person',
      id: 'user:abc',
      name: null,
    });
  });

  it('links absolutely when the public URL is known', async () => {
    process.env.CLASSIFYRE_PUBLIC_URL = 'https://classifyre.example.com/';
    store.receivingEndpoints.mockResolvedValue([
      endpoint('all', null, ['sources.*']),
    ]);
    await consumer.consume([event('e1', 'source.updated')], {
      namespaceId: 'ws-1',
      slug: 'finance',
    });
    expect(store.addDeliveries.mock.calls[0][0][0].payload.subject.url).toBe(
      'https://classifyre.example.com/finance/sources/src-1',
    );
  });

  it('does nothing without endpoints', async () => {
    store.receivingEndpoints.mockResolvedValue([]);
    await consumer.consume([event('e1', 'source.updated')], {
      namespaceId: 'ws-1',
      slug: 'finance',
    });
    expect(store.addDeliveries).not.toHaveBeenCalled();
  });
});
