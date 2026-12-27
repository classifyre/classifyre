import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import {
  AgentCategory,
  AgentReviewStatus,
  AgentScopeType,
  AgentStatus,
  type Agent,
  type AgentReviewItem,
  type AgentUsageRecord,
} from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { ACCESS_POLICY, type AccessPolicy } from '../identity/access-policy';
import { ActorContextService } from '../identity/actor-context.service';
import { ActorDirectoryService } from '../identity/actor-directory.service';
import { userRef } from '../identity/actor-ref';
import {
  CLS_PERSON,
  CLS_TENANT_ID,
  type ClsPerson,
} from '../identity/iam-access-policy';
import { IDENTITY } from '../identity/identity.tokens';
import type { IdentityService } from '../identity/identity.service';
import { CLS_NAMESPACE_ID } from '../namespace/namespace.constants';
import {
  DOMAIN_EVENTS,
  DOMAIN_EVENT_CATEGORIES,
  domainEvent,
  expandSelectors,
  isEventSelector,
} from '../events/domain-event-catalog';
import {
  AGENT_ACTION_GROUPS,
  AGENT_TEMPLATES,
  sanitizeToolGroups,
} from './agent-templates';
import {
  AGENT_HARD_BLOCKED_TOOLS,
  DEFAULT_MAX_RUNS_PER_HOUR,
} from './agents.constants';
import type {
  AgentDetailDto,
  AgentDto,
  AgentOwnerDto,
  AgentReviewItemDto,
  AgentTemplatesResponseDto,
  AgentUsageRecordDto,
  AgentUsageResponseDto,
  CreateAgentDto,
  TestAgentDto,
  TestAgentResultDto,
  UpdateAgentDto,
  UpdateAgentScopeDto,
} from './agent.dto';
import { agentReviewKey } from '../notifications/notification-catalog';
import { NotificationsService } from '../notifications/notifications.service';
import { AgentExecutorService } from './agent-executor.service';

@Injectable()
export class AgentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly actors: ActorContextService,
    private readonly directory: ActorDirectoryService,
    private readonly executor: AgentExecutorService,
    @Inject(ACCESS_POLICY) private readonly policy: AccessPolicy,
    @Optional() @Inject(IDENTITY) private readonly identity?: IdentityService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private callerSubOrThrow(): string {
    const person = this.cls.isActive()
      ? this.cls.get<ClsPerson | undefined>(CLS_PERSON)
      : undefined;
    if (!person?.actorRef.startsWith('user:')) {
      throw new ForbiddenException(
        'Sign in as a person to create or manage automated agents.',
      );
    }
    return person.actorRef.slice('user:'.length);
  }

  private callerSubOrNull(): string | null {
    const person = this.cls.isActive()
      ? this.cls.get<ClsPerson | undefined>(CLS_PERSON)
      : undefined;
    if (!person?.actorRef.startsWith('user:')) return null;
    return person.actorRef.slice('user:'.length);
  }

  private async callerCapabilities(): Promise<Set<string>> {
    const caps = await this.policy.capabilities(this.actors.current());
    return new Set(caps);
  }

  private validateEventTypes(
    eventTypes: readonly string[],
    callerCaps: Set<string>,
  ): string[] {
    const unique = [
      ...new Set(eventTypes.map((e) => e.trim()).filter(Boolean)),
    ];
    if (!unique.length) {
      throw new BadRequestException('Select at least one trigger event.');
    }
    for (const sel of unique) {
      if (sel === 'agents.*' || sel.startsWith('agent.')) {
        throw new BadRequestException(
          'Automated agents cannot subscribe to agent.* events (prevents trigger loops).',
        );
      }
      if (!isEventSelector(sel)) {
        throw new BadRequestException(`Unknown trigger event "${sel}".`);
      }
      for (const expanded of expandSelectors([sel])) {
        const def = domainEvent(expanded);
        if (def && !callerCaps.has(def.viewCapability)) {
          throw new ForbiddenException(
            `You need "${def.viewCapability}" to subscribe an agent to "${expanded}" events.`,
          );
        }
      }
    }
    return unique;
  }

  private sanitizeExtraTools(extraToolNames?: readonly string[]): string[] {
    if (!extraToolNames?.length) return [];
    return [
      ...new Set(
        extraToolNames
          .map((t) => t.trim())
          .filter((t) => t.length > 0 && !AGENT_HARD_BLOCKED_TOOLS.has(t)),
      ),
    ];
  }

  private async resolveOwners(
    ownerSubs: string[],
  ): Promise<Map<string, AgentOwnerDto>> {
    const unique = [...new Set(ownerSubs)];
    if (!unique.length) return new Map();

    const resolved = await this.directory.resolve(
      unique.map((sub) => userRef(sub)),
    );
    const nameMap = new Map(resolved.map((r) => [r.ref, r.displayName]));

    const tenantId = this.cls.isActive()
      ? this.cls.get<string | undefined>(CLS_TENANT_ID)
      : undefined;
    const namespaceId = this.cls.isActive()
      ? this.cls.get<string | undefined>(CLS_NAMESPACE_ID)
      : undefined;

    const map = new Map<string, AgentOwnerDto>();
    await Promise.all(
      unique.map(async (sub) => {
        const ref = userRef(sub);
        const displayName = nameMap.get(ref) ?? 'Former member';
        let active = true;
        let inactiveReason: string | null = null;
        if (this.identity && tenantId && namespaceId) {
          const access = await this.identity
            .rolesIn(sub, tenantId, namespaceId)
            .catch(() => null);
          if (!access) {
            active = false;
            inactiveReason = 'Owner no longer has access to this workspace.';
          } else if (!access.capabilities.has('agent.automate')) {
            active = false;
            inactiveReason =
              'Owner no longer holds the Agent author role in this workspace.';
          }
        }
        map.set(sub, { sub, ref, displayName, active, inactiveReason });
      }),
    );
    return map;
  }

  private toDto(
    row: Agent,
    owner: AgentOwnerDto,
    callerSub: string | null,
    callerCaps: Set<string>,
  ): AgentDto {
    const isMine = callerSub !== null && row.ownerSub === callerSub;
    const canEdit = isMine && callerCaps.has('agent.automate');
    const canControl = canEdit || callerCaps.has('agent.configure');
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category,
      templateId: row.templateId,
      owner,
      status: row.status,
      instructions: row.instructions,
      eventTypes: row.eventTypes,
      scopeType: row.scopeType,
      scopeSourceIds: row.scopeSourceIds,
      scopeAssetIds: row.scopeAssetIds,
      toolGroups: row.toolGroups,
      extraToolNames: row.extraToolNames,
      aiProviderConfigId: row.aiProviderConfigId,
      maxRunsPerHour: row.maxRunsPerHour,
      lastTriggeredAt: row.lastTriggeredAt,
      lastRunStatus: row.lastRunStatus,
      lastRunSummary: row.lastRunSummary,
      lastError: row.lastError,
      isMine,
      canEdit,
      canControl,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toUsageRecordDto(r: AgentUsageRecord): AgentUsageRecordDto {
    return {
      id: r.id,
      agentId: r.agentId,
      eventId: r.eventId,
      eventType: r.eventType,
      status: r.status,
      summary: r.summary,
      error: r.error,
      model: r.model,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      cachedInputTokens: r.cachedInputTokens,
      costUsd: r.costUsd != null ? Number(r.costUsd) : null,
      toolCalls: r.toolCalls,
      durationMs: r.durationMs,
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
    };
  }

  async templates(): Promise<AgentTemplatesResponseDto> {
    const callerCaps = await this.callerCapabilities();
    const categoryTitles = new Map<string, string>(
      DOMAIN_EVENT_CATEGORIES.map((c) => [c.id, c.title]),
    );

    return {
      templates: AGENT_TEMPLATES.map((t) => ({
        id: t.id,
        name: t.name,
        category: t.category,
        summary: t.summary,
        description: t.description,
        eventTypes: [...t.eventTypes],
        defaultScopeType: t.defaultScopeType,
        defaultToolGroups: [...t.defaultToolGroups],
        instructions: t.instructions,
      })),
      actionGroups: AGENT_ACTION_GROUPS.map((g) => ({
        id: g.id,
        title: g.title,
        description: g.description,
        canRead: callerCaps.has(g.readCapability),
        canWrite: g.writeTools.length > 0 && callerCaps.has(g.writeCapability),
        hasWriteTools: g.writeTools.length > 0,
        readTools: [...g.readTools],
        writeTools: [...g.writeTools],
      })),
      events: DOMAIN_EVENTS.filter((e) => e.category !== 'agents').map((e) => ({
        type: e.type,
        category: e.category,
        categoryTitle: categoryTitles.get(e.category) ?? e.category,
        description: e.description,
        allowed: callerCaps.has(e.viewCapability),
      })),
    };
  }

  async list(filter?: {
    mine?: boolean;
    sourceId?: string;
    assetId?: string;
  }): Promise<AgentDto[]> {
    const callerSub = this.callerSubOrNull();
    const callerCaps = await this.callerCapabilities();

    const rows = await this.prisma.agent.findMany({
      where: {
        deletedAt: null,
        ...(filter?.mine && callerSub ? { ownerSub: callerSub } : {}),
      },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });

    let filtered = rows;
    if (filter?.sourceId || filter?.assetId) {
      let assetSourceId: string | null = filter.sourceId ?? null;
      if (filter.assetId && !assetSourceId) {
        const asset = await this.prisma.asset.findUnique({
          where: { id: filter.assetId },
          select: { sourceId: true },
        });
        assetSourceId = asset?.sourceId ?? null;
      }

      // Look up owners/stewards of this asset/source so GOVERNED agents show accurately.
      const govRoles = await this.prisma.governanceRole.findMany({
        where: {
          dateOut: null,
          role: { in: ['OWNER', 'STEWARD'] },
          OR: [
            ...(filter.assetId
              ? [{ scopeType: 'ASSET' as const, scopeId: filter.assetId }]
              : []),
            ...(assetSourceId
              ? [{ scopeType: 'SOURCE' as const, scopeId: assetSourceId }]
              : []),
          ],
        },
        select: { principalRef: true },
      });
      const govUserSubs = new Set(
        govRoles
          .filter((r) => r.principalRef.startsWith('user:'))
          .map((r) => r.principalRef.slice('user:'.length)),
      );
      const govGroupIds = new Set(
        govRoles
          .filter((r) => r.principalRef.startsWith('group:'))
          .map((r) => r.principalRef.slice('group:'.length)),
      );

      const tenantId = this.cls.isActive()
        ? this.cls.get<string | undefined>(CLS_TENANT_ID)
        : undefined;

      filtered = [];
      for (const row of rows) {
        if (row.scopeType === AgentScopeType.WORKSPACE) {
          filtered.push(row);
          continue;
        }
        if (row.scopeType === AgentScopeType.SELECTED) {
          const hitsAsset = Boolean(
            filter.assetId && row.scopeAssetIds.includes(filter.assetId),
          );
          const hitsSource = Boolean(
            assetSourceId && row.scopeSourceIds.includes(assetSourceId),
          );
          if (hitsAsset || hitsSource) filtered.push(row);
          continue;
        }
        if (row.scopeType === AgentScopeType.GOVERNED) {
          if (govUserSubs.has(row.ownerSub)) {
            filtered.push(row);
            continue;
          }
          if (govGroupIds.size > 0 && this.identity && tenantId) {
            const namespaceId = this.cls.get<string | undefined>(
              CLS_NAMESPACE_ID,
            );
            if (namespaceId) {
              const p = await this.identity
                .principalFor(row.ownerSub, namespaceId, {
                  kind: 'agent',
                  id: row.id,
                })
                .catch(() => null);
              if (p && !('refused' in p)) {
                const lineage = await this.identity.groupLineage(p.principal);
                if (lineage.some((g) => govGroupIds.has(g))) {
                  filtered.push(row);
                }
              }
            }
          }
        }
      }
    }

    const owners = await this.resolveOwners(filtered.map((r) => r.ownerSub));
    return filtered.map((row) =>
      this.toDto(
        row,
        owners.get(row.ownerSub) ?? {
          sub: row.ownerSub,
          ref: userRef(row.ownerSub),
          displayName: 'Former member',
          active: false,
          inactiveReason: null,
        },
        callerSub,
        callerCaps,
      ),
    );
  }

  async get(id: string): Promise<AgentDetailDto> {
    const row = await this.prisma.agent.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row) throw new NotFoundException(`Agent "${id}" not found.`);
    const callerSub = this.callerSubOrNull();
    const callerCaps = await this.callerCapabilities();
    const [owners, recentRuns] = await Promise.all([
      this.resolveOwners([row.ownerSub]),
      this.prisma.agentUsageRecord.findMany({
        where: { agentId: id },
        orderBy: { startedAt: 'desc' },
        take: 25,
      }),
    ]);
    const owner = owners.get(row.ownerSub) ?? {
      sub: row.ownerSub,
      ref: `user:${row.ownerSub}`,
      displayName: 'Former member',
      active: false,
      inactiveReason: null,
    };
    return {
      ...this.toDto(row, owner, callerSub, callerCaps),
      recentRuns: recentRuns.map((r) => this.toUsageRecordDto(r)),
    };
  }

  private async findActiveOrThrow(id: string): Promise<Agent> {
    const existing = await this.prisma.agent.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) throw new NotFoundException(`Agent "${id}" not found.`);
    return existing;
  }

  private assertOwner(agent: Agent, callerSub: string, message: string): void {
    if (agent.ownerSub !== callerSub) {
      throw new ForbiddenException(message);
    }
  }

  private assertOwnerOrAdmin(
    agent: Agent,
    callerSub: string,
    callerCaps: Set<string>,
    message: string,
  ): void {
    const isOwner =
      agent.ownerSub === callerSub && callerCaps.has('agent.automate');
    const isAdmin = callerCaps.has('agent.configure');
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException(message);
    }
  }

  private async assertProviderExists(providerId: string | null): Promise<void> {
    if (!providerId) return;
    const exists = await this.prisma.aiProviderConfig.findUnique({
      where: { id: providerId },
      select: { id: true },
    });
    if (!exists) {
      throw new BadRequestException(
        `AI provider "${providerId}" does not exist.`,
      );
    }
  }

  private toReviewDto(
    row: AgentReviewItem & { agent: { name: string } },
  ): AgentReviewItemDto {
    return {
      id: row.id,
      agentId: row.agentId,
      agentName: row.agent.name,
      title: row.title,
      summary: row.summary,
      recommendation: row.recommendation,
      urgency: row.urgency,
      entityType: row.entityType,
      entityId: row.entityId,
      actionUrl: row.actionUrl,
      status: row.status,
      createdAt: row.createdAt,
      handledAt: row.handledAt,
    };
  }

  async create(dto: CreateAgentDto): Promise<AgentDto> {
    const ownerSub = this.callerSubOrThrow();
    const callerCaps = await this.callerCapabilities();
    const eventTypes = this.validateEventTypes(dto.eventTypes, callerCaps);

    const providerId = dto.aiProviderConfigId?.trim() || null;
    await this.assertProviderExists(providerId);

    const created = await this.prisma.agent.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        category: dto.category ?? AgentCategory.CUSTOM,
        templateId: dto.templateId?.trim() || null,
        ownerSub,
        status: AgentStatus.ACTIVE,
        instructions: dto.instructions.trim(),
        eventTypes,
        scopeType: dto.scopeType ?? AgentScopeType.WORKSPACE,
        scopeSourceIds: [...new Set(dto.scopeSourceIds ?? [])],
        scopeAssetIds: [...new Set(dto.scopeAssetIds ?? [])],
        toolGroups: sanitizeToolGroups(dto.toolGroups ?? []),
        extraToolNames: this.sanitizeExtraTools(dto.extraToolNames),
        aiProviderConfigId: providerId,
        maxRunsPerHour: dto.maxRunsPerHour ?? DEFAULT_MAX_RUNS_PER_HOUR,
      },
    });

    const owners = await this.resolveOwners([ownerSub]);
    return this.toDto(created, owners.get(ownerSub)!, ownerSub, callerCaps);
  }

  async update(id: string, dto: UpdateAgentDto): Promise<AgentDto> {
    const callerSub = this.callerSubOrThrow();
    const callerCaps = await this.callerCapabilities();
    const existing = await this.findActiveOrThrow(id);
    this.assertOwner(
      existing,
      callerSub,
      'Only the owner of an agent can edit it, because it acts on their behalf.',
    );

    const eventTypes =
      dto.eventTypes !== undefined
        ? this.validateEventTypes(dto.eventTypes, callerCaps)
        : undefined;

    let providerId: string | null | undefined;
    if (dto.aiProviderConfigId !== undefined) {
      providerId = dto.aiProviderConfigId?.trim() || null;
      await this.assertProviderExists(providerId);
    }

    const updated = await this.prisma.agent.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description?.trim() || null }
          : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.instructions !== undefined
          ? { instructions: dto.instructions.trim() }
          : {}),
        ...(eventTypes !== undefined ? { eventTypes } : {}),
        ...(dto.scopeType !== undefined ? { scopeType: dto.scopeType } : {}),
        ...(dto.scopeSourceIds !== undefined
          ? { scopeSourceIds: [...new Set(dto.scopeSourceIds)] }
          : {}),
        ...(dto.scopeAssetIds !== undefined
          ? { scopeAssetIds: [...new Set(dto.scopeAssetIds)] }
          : {}),
        ...(dto.toolGroups !== undefined
          ? { toolGroups: sanitizeToolGroups(dto.toolGroups) }
          : {}),
        ...(dto.extraToolNames !== undefined
          ? { extraToolNames: this.sanitizeExtraTools(dto.extraToolNames) }
          : {}),
        ...(providerId !== undefined ? { aiProviderConfigId: providerId } : {}),
        ...(dto.maxRunsPerHour !== undefined
          ? { maxRunsPerHour: dto.maxRunsPerHour }
          : {}),
      },
    });

    const owners = await this.resolveOwners([updated.ownerSub]);
    return this.toDto(
      updated,
      owners.get(updated.ownerSub)!,
      callerSub,
      callerCaps,
    );
  }

  /**
   * 1-click attach or detach a single source or asset from a Governance page.
   * Owner-only; switches scopeType to SELECTED if needed when attaching.
   */
  async updateScope(id: string, dto: UpdateAgentScopeDto): Promise<AgentDto> {
    const callerSub = this.callerSubOrThrow();
    const callerCaps = await this.callerCapabilities();
    const existing = await this.findActiveOrThrow(id);
    this.assertOwner(
      existing,
      callerSub,
      'Only the owner of an agent can change which assets or sources it covers.',
    );
    if (!dto.sourceId && !dto.assetId) {
      throw new BadRequestException('Provide either sourceId or assetId.');
    }

    const sources = new Set(existing.scopeSourceIds);
    const assets = new Set(existing.scopeAssetIds);
    if (dto.sourceId) {
      if (dto.enabled) sources.add(dto.sourceId);
      else sources.delete(dto.sourceId);
    }
    if (dto.assetId) {
      if (dto.enabled) assets.add(dto.assetId);
      else assets.delete(dto.assetId);
    }

    const updated = await this.prisma.agent.update({
      where: { id },
      data: {
        scopeType: AgentScopeType.SELECTED,
        scopeSourceIds: [...sources],
        scopeAssetIds: [...assets],
      },
    });

    const owners = await this.resolveOwners([updated.ownerSub]);
    return this.toDto(
      updated,
      owners.get(updated.ownerSub)!,
      callerSub,
      callerCaps,
    );
  }

  async setStatus(id: string, status: AgentStatus): Promise<AgentDto> {
    const callerSub = this.callerSubOrThrow();
    const callerCaps = await this.callerCapabilities();
    const existing = await this.findActiveOrThrow(id);
    this.assertOwnerOrAdmin(
      existing,
      callerSub,
      callerCaps,
      'You can only pause or resume your own agents (or any agent as a Workspace admin).',
    );

    const owners = await this.resolveOwners([existing.ownerSub]);
    const owner = owners.get(existing.ownerSub)!;
    if (status === AgentStatus.ACTIVE && !owner.active) {
      throw new BadRequestException(
        owner.inactiveReason ??
          'This agent cannot be resumed because its owner no longer has access.',
      );
    }

    const updated = await this.prisma.agent.update({
      where: { id },
      data: {
        status,
        ...(status === AgentStatus.ACTIVE ? { lastError: null } : {}),
      },
    });
    return this.toDto(updated, owner, callerSub, callerCaps);
  }

  async remove(id: string): Promise<void> {
    const callerSub = this.callerSubOrThrow();
    const callerCaps = await this.callerCapabilities();
    const existing = await this.findActiveOrThrow(id);
    this.assertOwnerOrAdmin(
      existing,
      callerSub,
      callerCaps,
      'You can only delete your own agents (or any agent as a Workspace admin).',
    );

    await this.prisma.agent.update({
      where: { id },
      data: { status: AgentStatus.PAUSED, deletedAt: new Date() },
    });
  }

  async test(id: string, dto: TestAgentDto): Promise<TestAgentResultDto> {
    const callerSub = this.callerSubOrThrow();
    const existing = await this.findActiveOrThrow(id);
    this.assertOwner(
      existing,
      callerSub,
      'Only the owner of an agent can run a test as themselves.',
    );

    const eventType =
      dto.eventType?.trim() || existing.eventTypes[0] || 'scan.failed';
    const expanded = isEventSelector(eventType)
      ? (expandSelectors([eventType])[0] ?? eventType)
      : eventType;
    const def = domainEvent(expanded);
    const dryRun = dto.dryRun !== false;

    const result = await this.executor.execute(
      existing.id,
      {
        id: `test-${Date.now()}`,
        type: expanded,
        occurredAt: new Date().toISOString(),
        actorRef: userRef(callerSub),
        actorKind: 'person',
        channel: 'rest',
        subjectType: def?.subjectType ?? null,
        subjectId: null,
        subjectName: 'Test event',
        subjectPath: null,
        data: dto.sampleData ?? def?.example ?? {},
      },
      { dryRun, isTest: true },
    );

    return {
      status: result.status,
      dryRun,
      summary: result.summary,
      error: result.error,
      toolCalls: result.toolCalls,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      costUsd: result.costUsd,
      durationMs: result.durationMs,
    };
  }

  async usage(days = 30): Promise<AgentUsageResponseDto> {
    const clampedDays = Math.min(Math.max(Math.trunc(days) || 30, 1), 365);
    const since = new Date(Date.now() - clampedDays * 86_400_000);

    const records = await this.prisma.agentUsageRecord.findMany({
      where: { startedAt: { gte: since } },
      include: { agent: { select: { id: true, name: true } } },
      orderBy: { startedAt: 'asc' },
    });

    const dayMap = new Map<
      string,
      {
        runs: number;
        inputTokens: number;
        outputTokens: number;
        costUsd: number;
      }
    >();
    const agentMap = new Map<
      string,
      {
        agentId: string;
        agentName: string;
        runs: number;
        failedRuns: number;
        blockedRuns: number;
        inputTokens: number;
        outputTokens: number;
        costUsd: number;
      }
    >();

    let totalRuns = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalCostUsd = 0;

    for (const r of records) {
      const cost = r.costUsd != null ? Number(r.costUsd) : 0;
      totalRuns += 1;
      totalInputTokens += r.inputTokens;
      totalOutputTokens += r.outputTokens;
      totalCostUsd += cost;

      const day = r.startedAt.toISOString().slice(0, 10);
      const d = dayMap.get(day) ?? {
        runs: 0,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
      };
      d.runs += 1;
      d.inputTokens += r.inputTokens;
      d.outputTokens += r.outputTokens;
      d.costUsd += cost;
      dayMap.set(day, d);

      const a = agentMap.get(r.agentId) ?? {
        agentId: r.agentId,
        agentName: r.agent.name,
        runs: 0,
        failedRuns: 0,
        blockedRuns: 0,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
      };
      a.runs += 1;
      if (r.status === 'FAILED') a.failedRuns += 1;
      if (r.status === 'BLOCKED') a.blockedRuns += 1;
      a.inputTokens += r.inputTokens;
      a.outputTokens += r.outputTokens;
      a.costUsd += cost;
      agentMap.set(r.agentId, a);
    }

    return {
      days: clampedDays,
      totalRuns,
      totalInputTokens,
      totalOutputTokens,
      totalCostUsd: Math.round(totalCostUsd * 1_000_000) / 1_000_000,
      byDay: [...dayMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, stats]) => ({
          date,
          ...stats,
          costUsd: Math.round(stats.costUsd * 1_000_000) / 1_000_000,
        })),
      byAgent: [...agentMap.values()]
        .sort((a, b) => b.costUsd - a.costUsd || b.runs - a.runs)
        .map((a) => ({
          ...a,
          costUsd: Math.round(a.costUsd * 1_000_000) / 1_000_000,
        })),
    };
  }

  async listReviews(status?: AgentReviewStatus): Promise<AgentReviewItemDto[]> {
    const ownerSub = this.callerSubOrNull();
    if (!ownerSub) return [];

    const rows = await this.prisma.agentReviewItem.findMany({
      where: {
        ownerSub,
        ...(status ? { status } : {}),
      },
      include: { agent: { select: { name: true } } },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    });

    return rows.map((r) => this.toReviewDto(r));
  }

  async settleReview(
    id: string,
    status: 'HANDLED' | 'DISMISSED',
  ): Promise<AgentReviewItemDto> {
    const ownerSub = this.callerSubOrThrow();
    const existing = await this.prisma.agentReviewItem.findUnique({
      where: { id },
      include: { agent: { select: { name: true } } },
    });
    if (!existing)
      throw new NotFoundException(`Review item "${id}" not found.`);
    if (existing.ownerSub !== ownerSub) {
      throw new ForbiddenException(
        'Only the owner can mark this agent review item handled or dismissed.',
      );
    }

    const updated = await this.prisma.agentReviewItem.update({
      where: { id },
      data: {
        status,
        handledBy: userRef(ownerSub),
        handledAt: new Date(),
      },
      include: { agent: { select: { name: true } } },
    });
    await this.notifications?.settle(agentReviewKey(id));

    return this.toReviewDto(updated);
  }
}
