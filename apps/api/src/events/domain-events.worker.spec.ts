import type { ClsService } from 'nestjs-cls';
import { CLS_NAMESPACE_ID, CLS_SLUG } from '../namespace/namespace.constants';
import type { PrismaService } from '../prisma.service';
import type { PgBossService } from '../scheduler/pg-boss.service';
import {
  DomainEventConsumerRegistry,
  type DomainEventConsumer,
} from './domain-event-consumer';
import { DOMAIN_EVENTS_BATCH } from './domain-events.constants';
import { DomainEventsWorker } from './domain-events.worker';

function row(id: string) {
  return {
    id,
    type: 'scan.completed',
    occurred_at: new Date('2026-12-09T10:00:00Z'),
    actor_ref: null,
    actor_kind: 'system',
    channel: 'system',
    subject_type: 'source',
    subject_id: 's1',
    subject_name: 'CRM',
    subject_path: '/sources/s1',
    data: { findings: 3 },
  };
}

function setup(batches: ReturnType<typeof row>[][], inWorkspace = true) {
  const queue = [...batches];
  const marked: string[][] = [];
  const tx = {
    $queryRaw: jest.fn(() => Promise.resolve(queue.shift() ?? [])),
    $executeRaw: jest.fn((_strings: unknown, ids: string[]) => {
      marked.push(ids);
      return Promise.resolve(ids.length);
    }),
  };
  const transaction = jest.fn((fn: (t: typeof tx) => unknown) =>
    Promise.resolve(fn(tx)),
  );
  const prisma = {
    $transaction: transaction,
    $executeRaw: jest.fn(() => Promise.resolve(0)),
  } as unknown as PrismaService;
  const store: Record<string, string> = inWorkspace
    ? { [CLS_NAMESPACE_ID]: 'ws-a', [CLS_SLUG]: 'alpha' }
    : {};
  const cls = { get: (key: string) => store[key] } as unknown as ClsService;
  const registry = new DomainEventConsumerRegistry();
  const worker = new DomainEventsWorker(
    {} as PgBossService,
    prisma,
    cls,
    registry,
  );
  return { worker, registry, marked, transaction };
}

function consumer(
  consume: DomainEventConsumer['consume'],
): DomainEventConsumer {
  return { name: 'test', consume };
}

describe('DomainEventsWorker', () => {
  it('does nothing outside a workspace', async () => {
    const { worker, transaction } = setup([[row('e1')]], false);
    expect(await worker.dispatch()).toBe(0);
    expect(transaction).not.toHaveBeenCalled();
  });

  it('hands events to every consumer, then marks them dispatched', async () => {
    const { worker, registry, marked } = setup([[row('e1'), row('e2')]]);
    const seen: string[] = [];
    registry.register(
      consumer((events, workspace) => {
        expect(workspace).toEqual({ namespaceId: 'ws-a', slug: 'alpha' });
        seen.push(...events.map((event) => event.id));
        return Promise.resolve();
      }),
    );
    expect(await worker.dispatch()).toBe(2);
    expect(seen).toEqual(['e1', 'e2']);
    expect(marked).toEqual([['e1', 'e2']]);
  });

  it('marks nothing when a consumer fails, so the events come again', async () => {
    const { worker, registry, marked } = setup([[row('e1')]]);
    registry.register(
      consumer(() => {
        return Promise.reject(new Error('control db down'));
      }),
    );
    await expect(worker.dispatch()).rejects.toThrow('control db down');
    expect(marked).toEqual([]);
  });

  it('keeps going while full batches come back', async () => {
    const full = Array.from({ length: DOMAIN_EVENTS_BATCH }, (_, i) =>
      row(`a${i}`),
    );
    const { worker, registry, marked } = setup([full, [row('b0')]]);
    registry.register(consumer(() => Promise.resolve()));
    expect(await worker.dispatch()).toBe(DOMAIN_EVENTS_BATCH + 1);
    expect(marked).toHaveLength(2);
  });

  it('passes event fields through as consumers read them', async () => {
    const { worker, registry } = setup([[row('e1')]]);
    const consume = jest.fn(
      (..._args: Parameters<DomainEventConsumer['consume']>) =>
        Promise.resolve(),
    );
    registry.register(consumer(consume));
    await worker.dispatch();
    expect(consume.mock.calls[0]?.[0][0]).toMatchObject({
      id: 'e1',
      type: 'scan.completed',
      subjectPath: '/sources/s1',
      data: { findings: 3 },
    });
  });
});
