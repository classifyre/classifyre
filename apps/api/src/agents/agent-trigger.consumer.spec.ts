import { AgentScopeType, AgentStatus } from '@prisma/client';
import { DomainEventConsumerRegistry } from '../events/domain-event-consumer';
import {
  AgentTriggerConsumer,
  extractEventTargets,
} from './agent-trigger.consumer';
import { AGENTS_EXECUTE_QUEUE } from './agents.constants';

function event(
  overrides: Partial<Parameters<AgentTriggerConsumer['consume']>[0][0]> = {},
) {
  return {
    id: 'evt-1',
    type: 'access_request.created',
    occurredAt: new Date('2026-12-10T10:00:00Z'),
    actorRef: 'user:camille',
    actorKind: 'person',
    channel: 'rest',
    subjectType: 'data-access-request',
    subjectId: 'req-1',
    subjectName: 'commerce.orders',
    subjectPath: '/assets/asset-1',
    data: { resources: ['data', 'asset:asset-1', 'source:src-1'] },
    ...overrides,
  };
}

describe('AgentTriggerConsumer', () => {
  const workspace = { namespaceId: 'ns-1', slug: 'demo' };

  function setup(agents: Array<Record<string, unknown>>, hourlyCount = 0) {
    const sent: Array<{ queue: string; data: unknown; opts: unknown }> = [];
    const createdUsage: unknown[] = [];
    const registry = new DomainEventConsumerRegistry();
    const prisma = {
      agent: { findMany: jest.fn().mockResolvedValue(agents) },
      agentUsageRecord: {
        count: jest.fn().mockResolvedValue(hourlyCount),
        create: jest.fn().mockImplementation(({ data }) => {
          createdUsage.push(data);
          return Promise.resolve(data);
        }),
      },
    };
    const pgBoss = {
      getBossAsync: jest.fn().mockResolvedValue({
        send: jest.fn().mockImplementation((queue, data, opts) => {
          sent.push({ queue, data, opts });
          return Promise.resolve('job-1');
        }),
      }),
    };
    const consumer = new AgentTriggerConsumer(
      registry,
      prisma as never,
      pgBoss as never,
    );
    consumer.onModuleInit();
    return { consumer, sent, createdUsage, registry, prisma };
  }

  it('extracts sourceIds and assetIds from subject and data.resources', () => {
    const targets = extractEventTargets({
      subjectType: 'data-access-request',
      subjectId: 'req-1',
      data: { resources: ['data', 'asset:a-1', 'source:s-1'] },
    });
    expect(targets).toEqual({
      sourceIds: ['s-1'],
      assetIds: ['a-1'],
      dataProductIds: [],
    });
  });

  it('extracts the Data Product an event is about', () => {
    const targets = extractEventTargets({
      subjectType: 'data_product',
      subjectId: 'dp-1',
      data: { dataProductId: 'dp-2', resources: ['data_product:dp-3'] },
    });
    expect(targets.dataProductIds.sort()).toEqual(['dp-1', 'dp-2', 'dp-3']);
  });

  it('enqueues a matching active agent and skips agent.* events', async () => {
    const { consumer, sent } = setup([
      {
        id: 'agent-1',
        status: AgentStatus.ACTIVE,
        eventTypes: ['access_request.created'],
        scopeType: AgentScopeType.WORKSPACE,
        scopeSourceIds: [],
        scopeAssetIds: [],
        maxRunsPerHour: 20,
      },
    ]);

    await consumer.consume(
      [event(), event({ id: 'evt-2', type: 'agent.run_completed' })],
      workspace,
    );

    expect(sent).toHaveLength(1);
    expect(sent[0].queue).toBe(AGENTS_EXECUTE_QUEUE);
    expect((sent[0].data as { agentId: string }).agentId).toBe('agent-1');
  });

  it('prevents an agent from triggering on events it caused itself', async () => {
    const { consumer, sent } = setup([
      {
        id: 'agent-1',
        status: AgentStatus.ACTIVE,
        eventTypes: ['source.updated'],
        scopeType: AgentScopeType.WORKSPACE,
        scopeSourceIds: [],
        scopeAssetIds: [],
        maxRunsPerHour: 20,
      },
    ]);

    await consumer.consume(
      [
        event({
          id: 'evt-self',
          type: 'source.updated',
          actorRef: 'user:tomasz@agent:agent-1',
        }),
      ],
      workspace,
    );

    expect(sent).toHaveLength(0);
  });

  it('filters SELECTED scope agents by sourceIds and assetIds', async () => {
    const { consumer, sent } = setup([
      {
        id: 'agent-match',
        status: AgentStatus.ACTIVE,
        eventTypes: ['access_request.created'],
        scopeType: AgentScopeType.SELECTED,
        scopeSourceIds: [],
        scopeAssetIds: ['asset-1'],
        maxRunsPerHour: 20,
      },
      {
        id: 'agent-other',
        status: AgentStatus.ACTIVE,
        eventTypes: ['access_request.created'],
        scopeType: AgentScopeType.SELECTED,
        scopeSourceIds: [],
        scopeAssetIds: ['asset-999'],
        maxRunsPerHour: 20,
      },
    ]);

    await consumer.consume([event()], workspace);

    expect(sent).toHaveLength(1);
    expect((sent[0].data as { agentId: string }).agentId).toBe('agent-match');
  });

  it('blocks execution and records RATE_LIMITED when hourly cap is reached, excluding RATE_LIMITED/BLOCKED from the count', async () => {
    const { consumer, sent, createdUsage, prisma } = setup(
      [
        {
          id: 'agent-1',
          status: AgentStatus.ACTIVE,
          eventTypes: ['access_request.created'],
          scopeType: AgentScopeType.WORKSPACE,
          scopeSourceIds: [],
          scopeAssetIds: [],
          maxRunsPerHour: 5,
        },
      ],
      5,
    );

    await consumer.consume([event()], workspace);

    expect(sent).toHaveLength(0);
    expect(createdUsage).toHaveLength(1);
    expect((createdUsage[0] as { status: string }).status).toBe('RATE_LIMITED');
    expect(prisma.agentUsageRecord.count).toHaveBeenCalledWith({
      where: expect.objectContaining({
        agentId: 'agent-1',
        status: { notIn: ['RATE_LIMITED', 'BLOCKED'] },
      }),
    });
  });
});
