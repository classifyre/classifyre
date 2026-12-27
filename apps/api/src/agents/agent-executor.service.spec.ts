import { AgentRunOutcome, AgentScopeType, AgentStatus } from '@prisma/client';
import type { Capability } from '../identity/capabilities';
import {
  CLS_NAMESPACE_ID,
  CLS_SCHEMA,
  CLS_SLUG,
} from '../namespace/namespace.constants';
import { AgentExecutorService } from './agent-executor.service';
import type { AgentExecuteJobPayload } from './agent-trigger.consumer';

const baseEvent: AgentExecuteJobPayload['event'] = {
  id: 'evt-1',
  type: 'access_request.created',
  occurredAt: '2026-12-10T10:00:00.000Z',
  actorRef: 'user:camille',
  actorKind: 'person',
  channel: 'rest',
  subjectType: 'data-access-request',
  subjectId: 'req-1',
  subjectName: 'commerce.orders',
  subjectPath: '/assets/asset-1',
  data: { resources: ['asset:asset-1', 'source:src-1'] },
};

const baseAgent = {
  id: 'agent-1',
  name: 'Access Request Reviewer',
  ownerSub: 'hannah',
  status: AgentStatus.ACTIVE,
  instructions: 'Review access requests carefully.',
  eventTypes: ['access_request.created'],
  scopeType: AgentScopeType.WORKSPACE,
  scopeSourceIds: [],
  scopeAssetIds: [],
  toolGroups: ['access_requests:read'],
  extraToolNames: [],
  aiProviderConfigId: 'prov-1',
  maxRunsPerHour: 20,
  deletedAt: null,
};

function makeCls() {
  const store = new Map<string, unknown>([
    [CLS_SCHEMA, 'ns_test'],
    [CLS_NAMESPACE_ID, 'ns-1'],
    [CLS_SLUG, 'demo'],
  ]);
  return {
    isActive: () => true,
    get: (k: string) => store.get(k),
    set: (k: string, v: unknown) => store.set(k, v),
    run: <T>(fn: () => T) => fn(),
  };
}

describe('AgentExecutorService', () => {
  it('blocks execution without calling the LLM when the owner lost agent.automate', async () => {
    const completeWithTools = jest.fn();
    const usageRecords: unknown[] = [];
    const prisma = {
      agent: {
        findFirst: jest.fn().mockResolvedValue(baseAgent),
        findUnique: jest.fn().mockResolvedValue(baseAgent),
        update: jest.fn().mockResolvedValue(baseAgent),
      },
      agentUsageRecord: {
        create: jest.fn().mockImplementation(({ data }) => {
          usageRecords.push(data);
          return Promise.resolve(data);
        }),
      },
    };
    const identity = {
      principalFor: jest.fn().mockResolvedValue({
        principal: {
          sub: 'hannah',
          orgId: 'org-1',
          tenant: { id: 't-1' },
          groupIds: new Set<string>(),
          grants: [],
          actor: {
            id: 'user:hannah',
            displayName: 'Hannah',
            kind: 'person',
            via: 'agent',
            ref: 'user:hannah@agent:agent-1',
          },
          via: 'bearer',
        },
        // Missing agent.automate!
        capabilities: new Set<Capability>(['workspace.view', 'asset.view']),
      }),
      groupLineage: jest.fn().mockResolvedValue([]),
    };

    const svc = new AgentExecutorService(
      prisma as never,
      makeCls() as never,
      { completeWithTools } as never,
      { createServer: jest.fn() } as never,
      { record: jest.fn() } as never,
      { createFor: jest.fn() } as never,
      { record: jest.fn() } as never,
      undefined,
      identity as never,
    );

    const res = await svc.execute('agent-1', baseEvent);

    expect(res.status).toBe(AgentRunOutcome.BLOCKED);
    expect(res.error).toContain('agent.automate');
    expect(completeWithTools).not.toHaveBeenCalled();
    expect(usageRecords).toHaveLength(1);
    expect((usageRecords[0] as { status: string }).status).toBe('BLOCKED');
  });

  it('blocks execution without calling the LLM when the owner lost workspace access', async () => {
    const completeWithTools = jest.fn();
    const prisma = {
      agent: {
        findFirst: jest.fn().mockResolvedValue(baseAgent),
        findUnique: jest.fn().mockResolvedValue(baseAgent),
        update: jest.fn().mockResolvedValue(baseAgent),
      },
      agentUsageRecord: { create: jest.fn().mockResolvedValue({}) },
    };
    const identity = {
      principalFor: jest.fn().mockResolvedValue({ refused: 'no-access' }),
    };

    const svc = new AgentExecutorService(
      prisma as never,
      makeCls() as never,
      { completeWithTools } as never,
      { createServer: jest.fn() } as never,
      { record: jest.fn() } as never,
      { createFor: jest.fn() } as never,
      { record: jest.fn() } as never,
      undefined,
      identity as never,
    );

    const res = await svc.execute('agent-1', baseEvent);

    expect(res.status).toBe(AgentRunOutcome.BLOCKED);
    expect(res.error).toContain('no longer has access');
    expect(completeWithTools).not.toHaveBeenCalled();
  });

  it('intersects allowed tools with owner capabilities and attributes flag_for_human_review to channel=agent', async () => {
    const { McpServer } =
      await import('@modelcontextprotocol/sdk/server/mcp.js');
    const { z } = await import('zod');

    const auditRecord = jest.fn().mockResolvedValue(undefined);
    const notify = jest.fn().mockResolvedValue(undefined);
    const domainRecord = jest.fn().mockResolvedValue(undefined);
    const reviewCreate = jest.fn().mockResolvedValue({ id: 'rev-1' });
    const usageCreate = jest.fn().mockResolvedValue({});

    const prisma = {
      agent: {
        findFirst: jest.fn().mockResolvedValue({
          ...baseAgent,
          toolGroups: ['access_requests:write', 'sources_scans:write'],
        }),
        findUnique: jest.fn().mockResolvedValue(baseAgent),
        update: jest.fn().mockResolvedValue(baseAgent),
      },
      instanceSettings: {
        findUnique: jest.fn().mockResolvedValue({
          aiProviderConfigId: 'prov-1',
          agentAiProviderConfigId: 'prov-1',
        }),
      },
      aiProviderConfig: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'prov-1',
          provider: 'OPENAI_COMPATIBLE',
          model: 'deepseek-test',
          apiKeyEncrypted: null,
          baseUrl: 'https://api.deepinfra.com/v1/openai',
          supportsVision: false,
          inputCostPerMTok: 0.14,
          outputCostPerMTok: 0.28,
        }),
      },
      agentReviewItem: { create: reviewCreate },
      agentUsageRecord: { create: usageCreate },
    };

    // Mock MCP factory exposing one tool Hannah can use and one tool requiring
    // source.manage (which Hannah lacks — must be filtered out before LLM!).
    const mcpFactory = {
      createServer: jest.fn().mockImplementation(() => {
        const srv = new McpServer({ name: 'test', version: '1.0.0' });
        srv.tool(
          'list_access_requests',
          'List requests',
          {},
          { readOnlyHint: true },
          () => ({
            content: [
              { type: 'text', text: JSON.stringify([{ id: 'req-1' }]) },
            ],
          }),
        );
        srv.tool(
          'update_source',
          'Update source',
          { id: z.string() },
          { readOnlyHint: false },
          () => ({
            content: [{ type: 'text', text: '{}' }],
          }),
        );
        return srv;
      }),
    };

    let seenToolNames: string[] = [];
    const completeWithTools = jest
      .fn()
      .mockImplementationOnce((_msgs, tools: Array<{ name: string }>) => {
        seenToolNames = tools.map((t) => t.name);
        return Promise.resolve({
          text: '',
          toolCalls: [
            {
              id: 'call-1',
              name: 'flag_for_human_review',
              arguments: {
                title: 'Unmasked PII request needs review',
                summary: 'Requester asked for unmasked rows.',
                urgency: 'HIGH',
              },
            },
          ],
          usage: { inputTokens: 500, outputTokens: 80 },
        });
      })
      .mockResolvedValueOnce({
        text: 'Flagged for Hannah to review.',
        toolCalls: [],
        usage: { inputTokens: 600, outputTokens: 40 },
      });

    const identity = {
      principalFor: jest.fn().mockResolvedValue({
        principal: {
          sub: 'hannah',
          orgId: 'org-1',
          tenant: { id: 't-1' },
          groupIds: new Set<string>(),
          grants: [],
          actor: {
            id: 'user:hannah',
            displayName: 'Hannah',
            kind: 'person',
            via: 'agent',
            ref: 'user:hannah@agent:agent-1',
          },
          via: 'bearer',
        },
        // Has workspace.view + access.view + agent.automate, but NOT source.manage!
        capabilities: new Set<Capability>([
          'workspace.view',
          'access.view',
          'agent.automate',
        ]),
      }),
      groupLineage: jest.fn().mockResolvedValue([]),
    };

    const svc = new AgentExecutorService(
      prisma as never,
      makeCls() as never,
      { completeWithTools } as never,
      mcpFactory as never,
      { record: auditRecord } as never,
      { notify } as never,
      { record: domainRecord } as never,
      undefined,
      identity as never,
    );

    const res = await svc.execute('agent-1', baseEvent);

    expect(res.status).toBe(AgentRunOutcome.COMPLETED);
    expect(seenToolNames).toContain('list_access_requests');
    expect(seenToolNames).toContain('flag_for_human_review');
    expect(seenToolNames).not.toContain('update_source');

    expect(reviewCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          agentId: 'agent-1',
          ownerSub: 'hannah',
          title: 'Unmasked PII request needs review',
          urgency: 'HIGH',
        }),
      }),
    );
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({
        actorRef: 'user:hannah@agent:agent-1',
        event: 'agent.review_requested',
        to: [{ ref: 'user:hannah', reason: 'owner' }],
        tellActor: true,
        // What an agent writes may quote what it read.
        emailMessage: expect.not.stringContaining('PII'),
      }),
    );
    expect(auditRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'agent',
        operation: 'flag_for_human_review',
        actor: expect.objectContaining({
          ref: 'user:hannah@agent:agent-1',
          via: 'agent',
        }),
      }),
    );
    expect(domainRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'agent.review_requested',
        channel: 'agent',
      }),
    );
  });
});
