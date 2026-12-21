import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AgentCategory, AgentScopeType, AgentStatus } from '@prisma/client';
import { CLS_TENANT_ID } from '../identity/iam-access-policy';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';
import { AgentsService } from './agents.service';

function makeService(opts: {
  callerSub: string;
  capabilities: string[];
  existingAgent?: Record<string, unknown>;
  allAgents?: Array<Record<string, unknown>>;
  ownerRolesIn?: { capabilities: Set<string> } | null;
}) {
  const cls = {
    isActive: () => true,
    get: (key: string) => {
      if (key === 'classifyre:person') {
        return { actorRef: `user:${opts.callerSub}`, groupIds: [] };
      }
      if (key === CLS_TENANT_ID) return 'tenant-1';
      if (key === CLS_NAMESPACE_ID) return 'ns-1';
      return undefined;
    },
  };
  const prisma = {
    agent: {
      findFirst: jest.fn().mockResolvedValue(opts.existingAgent ?? null),
      findMany: jest
        .fn()
        .mockResolvedValue(
          opts.allAgents ?? (opts.existingAgent ? [opts.existingAgent] : []),
        ),
      create: jest.fn().mockImplementation(({ data }) =>
        Promise.resolve({
          id: 'agent-new',
          ...data,
          lastTriggeredAt: null,
          lastRunStatus: null,
          lastRunSummary: null,
          lastError: null,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      ),
      update: jest
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ ...opts.existingAgent, ...data }),
        ),
    },
    aiProviderConfig: {
      findUnique: jest.fn().mockResolvedValue({ id: 'prov-1' }),
    },
  };
  const executor = {
    execute: jest.fn().mockResolvedValue({
      status: 'COMPLETED',
      summary: 'Dry run done.',
      error: null,
      toolCalls: [],
      inputTokens: 100,
      outputTokens: 20,
      costUsd: 0.0001,
      durationMs: 250,
    }),
  };
  const identity =
    opts.ownerRolesIn !== undefined
      ? { rolesIn: jest.fn().mockResolvedValue(opts.ownerRolesIn) }
      : undefined;
  const svc = new AgentsService(
    prisma as never,
    cls as never,
    {
      current: () => ({
        id: `user:${opts.callerSub}`,
        kind: 'person',
        via: 'oidc',
        displayName: opts.callerSub,
        ref: `user:${opts.callerSub}`,
      }),
    } as never,
    {
      resolve: jest
        .fn()
        .mockImplementation((refs: string[]) =>
          Promise.resolve(
            refs.map((ref) => ({ ref, kind: 'user', displayName: ref })),
          ),
        ),
    } as never,
    executor as never,
    {
      capabilities: jest.fn().mockResolvedValue(new Set(opts.capabilities)),
    } as never,
    identity as never,
  );
  return { svc, prisma, executor };
}

describe('AgentsService ownership & RBAC', () => {
  const hannahAgent = {
    id: 'agent-1',
    name: 'Access Request Reviewer',
    description: null,
    category: AgentCategory.GOVERNANCE,
    templateId: 'access-request-reviewer',
    ownerSub: 'hannah',
    status: AgentStatus.ACTIVE,
    instructions: 'Check access requests carefully.',
    eventTypes: ['access_request.created'],
    scopeType: AgentScopeType.SELECTED,
    scopeSourceIds: [],
    scopeAssetIds: [],
    toolGroups: ['access_requests:write'],
    extraToolNames: [],
    aiProviderConfigId: null,
    maxRunsPerHour: 20,
    lastTriggeredAt: null,
    lastRunStatus: null,
    lastRunSummary: null,
    lastError: null,
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it('forbids a Workspace admin from editing another user’s agent', async () => {
    const { svc } = makeService({
      callerSub: 'admin',
      capabilities: [
        'workspace.view',
        'agent.view',
        'agent.automate',
        'agent.configure',
      ],
      existingAgent: hannahAgent,
    });

    await expect(svc.update('agent-1', { name: 'Hijacked' })).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows a Workspace admin to pause another user’s agent', async () => {
    const { svc, prisma } = makeService({
      callerSub: 'admin',
      capabilities: ['workspace.view', 'agent.view', 'agent.configure'],
      existingAgent: hannahAgent,
    });

    const updated = await svc.setStatus('agent-1', AgentStatus.PAUSED);
    expect(updated.status).toBe(AgentStatus.PAUSED);
    expect(prisma.agent.update).toHaveBeenCalled();
  });

  it('forbids subscribing to an event the caller cannot view', async () => {
    const { svc } = makeService({
      callerSub: 'hannah',
      capabilities: ['workspace.view', 'agent.automate'], // lacks source.view
    });

    await expect(
      svc.create({
        name: 'Scan Watcher',
        instructions: 'Watch failed scans and fix them automatically.',
        eventTypes: ['scan.failed'],
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows owner to attach and detach an asset via updateScope', async () => {
    const { svc } = makeService({
      callerSub: 'hannah',
      capabilities: ['workspace.view', 'agent.automate'],
      existingAgent: hannahAgent,
    });

    const attached = await svc.updateScope('agent-1', {
      assetId: 'asset-42',
      enabled: true,
    });
    expect(attached.scopeType).toBe(AgentScopeType.SELECTED);
    expect(attached.scopeAssetIds).toEqual(['asset-42']);
  });

  it('refuses admin resume when the agent owner no longer holds agent.automate', async () => {
    const { svc, prisma } = makeService({
      callerSub: 'admin',
      capabilities: ['workspace.view', 'agent.view', 'agent.configure'],
      existingAgent: { ...hannahAgent, status: AgentStatus.PAUSED },
      ownerRolesIn: { capabilities: new Set(['workspace.view']) },
    });

    await expect(svc.setStatus('agent-1', AgentStatus.ACTIVE)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.agent.update).not.toHaveBeenCalled();
  });

  it('allows admin resume when the owner still has workspace access and agent.automate', async () => {
    const { svc, prisma } = makeService({
      callerSub: 'admin',
      capabilities: ['workspace.view', 'agent.view', 'agent.configure'],
      existingAgent: { ...hannahAgent, status: AgentStatus.PAUSED },
      ownerRolesIn: {
        capabilities: new Set(['workspace.view', 'agent.automate']),
      },
    });

    const resumed = await svc.setStatus('agent-1', AgentStatus.ACTIVE);
    expect(resumed.status).toBe(AgentStatus.ACTIVE);
    expect(prisma.agent.update).toHaveBeenCalled();
  });

  it('forbids a Workspace admin from running test() on another user’s agent, while allowing the owner', async () => {
    const adminSvc = makeService({
      callerSub: 'admin',
      capabilities: ['workspace.view', 'agent.automate', 'agent.configure'],
      existingAgent: hannahAgent,
    });
    await expect(
      adminSvc.svc.test('agent-1', { dryRun: true }),
    ).rejects.toThrow(ForbiddenException);
    expect(adminSvc.executor.execute).not.toHaveBeenCalled();

    const ownerSvc = makeService({
      callerSub: 'hannah',
      capabilities: ['workspace.view', 'agent.automate'],
      existingAgent: hannahAgent,
    });
    const res = await ownerSvc.svc.test('agent-1', { dryRun: true });
    expect(res.status).toBe('COMPLETED');
    expect(ownerSvc.executor.execute).toHaveBeenCalledWith(
      'agent-1',
      expect.objectContaining({ actorRef: 'user:hannah' }),
      { dryRun: true, isTest: true },
    );
  });

  it('allows Workspace admin to delete another user’s agent, but forbids a regular viewer', async () => {
    const viewerSvc = makeService({
      callerSub: 'camille',
      capabilities: ['workspace.view', 'agent.view'],
      existingAgent: hannahAgent,
    });
    await expect(viewerSvc.svc.remove('agent-1')).rejects.toThrow(
      ForbiddenException,
    );

    const adminSvc = makeService({
      callerSub: 'admin',
      capabilities: ['workspace.view', 'agent.view', 'agent.configure'],
      existingAgent: hannahAgent,
    });
    await adminSvc.svc.remove('agent-1');
    expect(adminSvc.prisma.agent.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'agent-1' },
        data: expect.objectContaining({ status: AgentStatus.PAUSED }),
      }),
    );
  });

  it('allows any viewer to read all workspace agents with canEdit=false and canControl=false', async () => {
    const { svc } = makeService({
      callerSub: 'camille',
      capabilities: ['workspace.view', 'agent.view'],
      allAgents: [hannahAgent],
    });
    const list = await svc.list({});
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: 'agent-1',
      isMine: false,
      canEdit: false,
      canControl: false,
    });
  });
});
