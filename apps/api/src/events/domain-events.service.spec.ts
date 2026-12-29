import type { ClsService } from 'nestjs-cls';
import { CLS_NAMESPACE_ID, CLS_SCHEMA } from '../namespace/namespace.constants';
import type { PrismaService } from '../prisma.service';
import type { PgBossService } from '../scheduler/pg-boss.service';
import type { ActorContextService } from '../identity/actor-context.service';
import { DOMAIN_EVENTS_DISPATCH_QUEUE } from './domain-events.constants';
import { DomainEventsService, subjectPath } from './domain-events.service';

function setup(options: { inWorkspace?: boolean; actor?: unknown } = {}) {
  const store: Record<string, string | undefined> =
    options.inWorkspace === false
      ? {}
      : { [CLS_SCHEMA]: 'ns_a', [CLS_NAMESPACE_ID]: 'ws-a' };
  const cls = {
    isActive: () => true,
    get: (key: string) => store[key],
  } as unknown as ClsService;
  const create = jest.fn().mockResolvedValue({});
  const prisma = { domainEvent: { create } } as unknown as PrismaService;
  const send = jest.fn().mockResolvedValue('job');
  const pgBoss = {
    getBossAsync: jest.fn().mockResolvedValue({ send }),
  } as unknown as PgBossService;
  const actors = {
    current: () => options.actor,
  } as unknown as ActorContextService;
  const service = new DomainEventsService(prisma, cls, pgBoss, actors);
  return { service, create, send };
}

describe('DomainEventsService', () => {
  it('records nothing outside a workspace', async () => {
    const { service, create, send } = setup({ inWorkspace: false });
    await service.record({ type: 'source.created' });
    expect(create).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('ignores a type the catalogue does not know', async () => {
    const { service, create } = setup();
    await service.record({ type: 'nope.never' as never });
    expect(create).not.toHaveBeenCalled();
  });

  it('records the event with the request’s actor, its channel and a link', async () => {
    const { service, create, send } = setup({
      actor: { ref: 'user:1', kind: 'person', via: 'mcp-token' },
    });
    await service.record({
      type: 'source.updated',
      subject: { id: 'src 1', name: 'CRM' },
      data: { changed: ['name'] },
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        type: 'source.updated',
        actorRef: 'user:1',
        actorKind: 'person',
        channel: 'mcp',
        subjectType: 'source',
        subjectId: 'src 1',
        subjectName: 'CRM',
        subjectPath: '/sources/src%201',
        data: { changed: ['name'] },
      },
    });
    expect(send).toHaveBeenCalledWith(
      DOMAIN_EVENTS_DISPATCH_QUEUE,
      {},
      expect.objectContaining({ singletonKey: 'dispatch' }),
    );
  });

  it('marks work without a person as the system’s', async () => {
    const { service, create } = setup({ actor: undefined });
    await service.record({ type: 'scan.completed' });
    expect(create.mock.calls[0][0].data).toMatchObject({
      actorRef: null,
      actorKind: 'system',
      channel: 'system',
    });
  });

  it('keeps events small: oversized data becomes a note', async () => {
    const { service, create } = setup();
    await service.record({
      type: 'data.read',
      data: { blob: 'x'.repeat(20_000) },
    });
    expect(create.mock.calls[0][0].data.data).toEqual({
      note: 'data too large; read the subject over the API',
    });
  });

  it('writes with the caller’s transaction when given one', async () => {
    const { service, create } = setup();
    const tx = { domainEvent: { create: jest.fn().mockResolvedValue({}) } };
    await service.record({ type: 'case.created' }, tx as never);
    expect(tx.domainEvent.create).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
  });

  it('never fails the change it describes', async () => {
    const { service, create, send } = setup();
    create.mockRejectedValueOnce(new Error('db down'));
    await expect(
      service.record({ type: 'source.deleted' }),
    ).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });

  it('asks for dispatch at most once a second per workspace', async () => {
    const { service, send } = setup();
    await service.record({ type: 'source.created' });
    await service.record({ type: 'source.updated' });
    await service.record({ type: 'source.deleted' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('links subjects to their workspace pages', () => {
    expect(subjectPath('workspace', null)).toBe('/settings');
    expect(subjectPath('inquiry', 'i1')).toBe('/incidents/watches/i1');
    expect(subjectPath('case', 'c1')).toBe('/incidents/c1');
    expect(subjectPath('workflow', 'w1')).toBe('/workflows/w1');
    expect(subjectPath('unknown', 'x')).toBeNull();
    expect(subjectPath('source', null)).toBeNull();
  });
});
