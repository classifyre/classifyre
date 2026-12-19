import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AgentScopeType, AgentStatus } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { PgBossService } from '../scheduler/pg-boss.service';
import {
  DomainEventConsumerRegistry,
  type DomainEventConsumer,
  type DomainEventRecord,
  type DomainEventWorkspace,
} from '../events/domain-event-consumer';
import { selectorsMatch } from '../events/domain-event-catalog';
import { parseActorRef } from '../identity/actor-ref';
import { AGENTS_EXECUTE_QUEUE } from './agents.constants';

export interface AgentExecuteJobPayload {
  agentId: string;
  event: {
    id: string;
    type: string;
    occurredAt: string;
    actorRef: string | null;
    actorKind: string;
    channel: string;
    subjectType: string | null;
    subjectId: string | null;
    subjectName: string | null;
    subjectPath: string | null;
    data: Record<string, unknown>;
  };
}

/** Extract source and asset IDs referenced by a domain event for scope matching. */
export function extractEventTargets(event: {
  subjectType: string | null;
  subjectId: string | null;
  data: Record<string, unknown>;
}): { sourceIds: string[]; assetIds: string[]; dataProductIds: string[] } {
  const sourceIds = new Set<string>();
  const assetIds = new Set<string>();
  const dataProductIds = new Set<string>();

  if (event.subjectType === 'data_product' && event.subjectId) {
    dataProductIds.add(event.subjectId);
  }
  if (
    typeof event.data.dataProductId === 'string' &&
    event.data.dataProductId
  ) {
    dataProductIds.add(event.data.dataProductId);
  }

  if (event.subjectType === 'source' && event.subjectId) {
    sourceIds.add(event.subjectId);
  }
  if (event.subjectType === 'asset' && event.subjectId) {
    assetIds.add(event.subjectId);
  }
  if (typeof event.data.sourceId === 'string' && event.data.sourceId) {
    sourceIds.add(event.data.sourceId);
  }
  if (typeof event.data.assetId === 'string' && event.data.assetId) {
    assetIds.add(event.data.assetId);
  }
  if (Array.isArray(event.data.resources)) {
    for (const res of event.data.resources) {
      if (typeof res !== 'string') continue;
      if (res.startsWith('source:')) sourceIds.add(res.slice('source:'.length));
      if (res.startsWith('asset:')) assetIds.add(res.slice('asset:'.length));
      if (res.startsWith('data_product:')) {
        dataProductIds.add(res.slice('data_product:'.length));
      }
    }
  }
  return {
    sourceIds: [...sourceIds],
    assetIds: [...assetIds],
    dataProductIds: [...dataProductIds],
  };
}

/**
 * Shared domain-event consumer for Automated Agents. Registers on the exact
 * same DomainEventConsumerRegistry used by Webhooks so agents react to any
 * workspace event without duplicating event infrastructure.
 */
@Injectable()
export class AgentTriggerConsumer implements DomainEventConsumer, OnModuleInit {
  readonly name = 'workspace-agents';
  private readonly logger = new Logger(AgentTriggerConsumer.name);

  constructor(
    private readonly registry: DomainEventConsumerRegistry,
    private readonly prisma: PrismaService,
    private readonly pgBoss: PgBossService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async consume(
    events: DomainEventRecord[],
    workspace: DomainEventWorkspace,
  ): Promise<void> {
    if (!events.length) return;

    const agents = await this.prisma.agent.findMany({
      where: { status: AgentStatus.ACTIVE, deletedAt: null },
      select: {
        id: true,
        eventTypes: true,
        scopeType: true,
        scopeSourceIds: true,
        scopeAssetIds: true,
        maxRunsPerHour: true,
      },
    });
    if (!agents.length) return;

    const boss = await this.pgBoss.getBossAsync();
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const hourlyCounts = new Map<string, number>();

    for (const event of events) {
      // Never let agent.* events trigger other agents (prevents cascades).
      if (event.type.startsWith('agent.')) continue;

      const parsedActor = event.actorRef ? parseActorRef(event.actorRef) : null;
      const targets = extractEventTargets(event);

      for (const agent of agents) {
        if (!agent.eventTypes.length) continue;
        if (!selectorsMatch(agent.eventTypes, event.type)) continue;

        // Loop prevention: an agent never triggers on an event it caused itself.
        if (
          parsedActor?.via?.kind === 'agent' &&
          parsedActor.via.id === agent.id
        ) {
          continue;
        }

        // Static scope filtering for SELECTED agents (GOVERNED is checked live
        // inside the owner's principal context by AgentExecutorService).
        if (agent.scopeType === AgentScopeType.SELECTED) {
          const matchesSource = targets.sourceIds.some((id) =>
            agent.scopeSourceIds.includes(id),
          );
          const matchesAsset = targets.assetIds.some((id) =>
            agent.scopeAssetIds.includes(id),
          );
          if (!matchesSource && !matchesAsset) continue;
        }

        // Per-agent hourly rate limit guard. Exclude RATE_LIMITED and BLOCKED
        // records so throttled or permission-blocked events never extend a lockout.
        let count = hourlyCounts.get(agent.id);
        if (count === undefined) {
          count = await this.prisma.agentUsageRecord.count({
            where: {
              agentId: agent.id,
              startedAt: { gte: oneHourAgo },
              status: { notIn: ['RATE_LIMITED', 'BLOCKED'] },
            },
          });
          hourlyCounts.set(agent.id, count);
        }
        if (count >= agent.maxRunsPerHour) {
          await this.prisma.agentUsageRecord
            .create({
              data: {
                agentId: agent.id,
                eventId: event.id,
                eventType: event.type,
                status: 'RATE_LIMITED',
                error: `Hourly run limit reached (${agent.maxRunsPerHour}/hour).`,
                finishedAt: new Date(),
              },
            })
            .catch(() => {});
          continue;
        }

        const payload: AgentExecuteJobPayload = {
          agentId: agent.id,
          event: {
            id: event.id,
            type: event.type,
            occurredAt: event.occurredAt.toISOString(),
            actorRef: event.actorRef,
            actorKind: event.actorKind,
            channel: event.channel,
            subjectType: event.subjectType,
            subjectId: event.subjectId,
            subjectName: event.subjectName,
            subjectPath: event.subjectPath,
            data: event.data,
          },
        };

        await boss.send(AGENTS_EXECUTE_QUEUE, payload, {
          singletonKey: `${agent.id}:${event.id}`,
          retryLimit: 0,
          expireInSeconds: 300,
        });
        hourlyCounts.set(agent.id, count + 1);
      }
    }

    this.logger.debug(
      `Evaluated ${events.length} domain event(s) against ${agents.length} active agent(s) in '${workspace.slug}'.`,
    );
  }
}
