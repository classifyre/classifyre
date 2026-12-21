import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  AgentReviewUrgency,
  AgentRunOutcome,
  AgentScopeType,
  AgentStatus,
  Severity,
} from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { AiClientService } from '../ai';
import type { AiToolDefinition, AiToolMessage, AiUsage } from '../ai/types';
import { McpServerFactoryService } from '../mcp-server.factory';
import { IDENTITY } from '../identity/identity.tokens';
import type { IdentityService } from '../identity/identity.service';
import { applyPrincipalContext } from '../identity/principal-context';
import { CLS_PERSON, type ClsPerson } from '../identity/iam-access-policy';
import { AuditTrailService } from '../identity/audit-trail.service';
import { agentDelegationRef, userRef } from '../identity/actor-ref';
import { mcpToolCapability } from '../identity/mcp-tool-capabilities';
import {
  CLS_DATABASE_LANE,
  CLS_NAMESPACE_ID,
  CLS_SCHEMA,
  CLS_SLUG,
} from '../namespace/namespace.constants';
import { NamespacePauseService } from '../namespace/namespace-pause.service';
import { NotificationsService } from '../notifications.service';
import {
  NotificationEvent,
  NotificationType,
} from '../types/notification.types';
import { DomainEventsService } from '../events/domain-events.service';
import { domainEvent } from '../events/domain-event-catalog';
import { resolveAllowedToolNames } from './agent-templates';
import {
  AGENT_HARD_BLOCKED_TOOLS,
  AGENT_MAX_IDENTICAL_FAILURES,
  AGENT_MAX_TOOL_RESULT_CHARS,
  AGENT_MAX_TURNS,
  AGENT_RUN_TIMEOUT_MS,
  FLAG_FOR_REVIEW_TOOL,
} from './agents.constants';
import {
  extractEventTargets,
  type AgentExecuteJobPayload,
} from './agent-trigger.consumer';

export interface ExecutedToolTrace {
  tool: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  preview: string;
}

export interface AgentExecutionResult {
  status: AgentRunOutcome;
  summary: string | null;
  error: string | null;
  toolCalls: ExecutedToolTrace[];
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  costUsd: number | null;
  durationMs: number;
}

const FLAG_FOR_REVIEW_SCHEMA: AiToolDefinition = {
  name: FLAG_FOR_REVIEW_TOOL,
  description:
    'Flag this item for your human owner to review soon in their Dashboard ("Waiting on you") and notifications. Use whenever you are unsure, lack information, encounter a policy edge case, or want a person to make the final call instead of guessing.',
  parameters: {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: 'Short, plain-language headline (max 140 chars).',
      },
      summary: {
        type: 'string',
        description:
          'Concise plain-language explanation of what happened and what you found.',
      },
      recommendation: {
        type: 'string',
        description:
          'Optional concrete recommendation for what the human should do next.',
      },
      urgency: {
        type: 'string',
        enum: ['LOW', 'MEDIUM', 'HIGH'],
        description: 'How soon a person should act.',
      },
      actionUrl: {
        type: 'string',
        description:
          'Optional workspace-relative path (e.g. "/assets/<id>?tab=governance" or "/sources/<id>").',
      },
    },
    required: ['title', 'summary'],
  },
};

function truncate(text: string, limit = AGENT_MAX_TOOL_RESULT_CHARS): string {
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}\n...[truncated ${text.length - limit} chars]`;
}

function addUsage(
  acc: { inputTokens: number; outputTokens: number; cachedInputTokens: number },
  next: AiUsage | null,
): void {
  if (!next) return;
  acc.inputTokens += next.inputTokens;
  acc.outputTokens += next.outputTokens;
  acc.cachedInputTokens += next.cachedInputTokens ?? 0;
}

function computeCostUsd(
  usage: {
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens: number;
  },
  pricing: {
    inputCostPerMTok: unknown;
    outputCostPerMTok: unknown;
    cachedInputCostPerMTok: unknown;
  } | null,
): number | null {
  if (!pricing) return null;
  const inputRate =
    pricing.inputCostPerMTok != null ? Number(pricing.inputCostPerMTok) : null;
  const outputRate =
    pricing.outputCostPerMTok != null
      ? Number(pricing.outputCostPerMTok)
      : null;
  if (inputRate === null && outputRate === null) return null;
  const cachedRate =
    pricing.cachedInputCostPerMTok != null
      ? Number(pricing.cachedInputCostPerMTok)
      : (inputRate ?? 0);
  const uncachedInput = Math.max(
    0,
    usage.inputTokens - usage.cachedInputTokens,
  );
  const cost =
    (uncachedInput / 1_000_000) * (inputRate ?? 0) +
    (usage.cachedInputTokens / 1_000_000) * cachedRate +
    (usage.outputTokens / 1_000_000) * (outputRate ?? 0);
  return Math.round(cost * 1_000_000) / 1_000_000;
}

function urgencyToSeverity(urgency: AgentReviewUrgency): Severity {
  if (urgency === 'HIGH') return Severity.HIGH;
  if (urgency === 'LOW') return Severity.LOW;
  return Severity.MEDIUM;
}

/**
 * Executes a single Automated Agent run inside its owner's LIVE IAM principal
 * context. Re-verifies permissions on every run so revoked rights take effect
 * immediately with zero stale authority.
 */
@Injectable()
export class AgentExecutorService {
  private readonly logger = new Logger(AgentExecutorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly aiClient: AiClientService,
    private readonly mcpFactory: McpServerFactoryService,
    private readonly auditTrail: AuditTrailService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly domainEvents?: DomainEventsService,
    @Optional() private readonly pause?: NamespacePauseService,
    @Optional() @Inject(IDENTITY) private readonly identity?: IdentityService,
  ) {}

  private blockedOutcome(
    error: string,
  ): Omit<AgentExecutionResult, 'durationMs'> {
    return {
      status: AgentRunOutcome.BLOCKED,
      summary: null,
      error,
      toolCalls: [],
      inputTokens: 0,
      outputTokens: 0,
      cachedInputTokens: 0,
      costUsd: null,
    };
  }

  private blockedResult(error: string): AgentExecutionResult {
    return { ...this.blockedOutcome(error), durationMs: 0 };
  }

  async execute(
    agentId: string,
    event: AgentExecuteJobPayload['event'],
    options: { dryRun?: boolean; isTest?: boolean } = {},
  ): Promise<AgentExecutionResult> {
    const startedAt = new Date();
    const dryRun = Boolean(options.dryRun);
    const schemaName = this.cls.get<string>(CLS_SCHEMA);
    const namespaceId = this.cls.get<string>(CLS_NAMESPACE_ID);
    const slug = this.cls.get<string>(CLS_SLUG);

    if (!options.isTest && (await this.pause?.isPaused())) {
      return this.blockedResult('Workspace is paused.');
    }

    const agent = await this.prisma.agent.findFirst({
      where: { id: agentId, deletedAt: null },
    });
    if (!agent) {
      return this.blockedResult('Agent no longer exists.');
    }
    if (!options.isTest && agent.status !== AgentStatus.ACTIVE) {
      return this.blockedResult('Agent is paused.');
    }

    // 1. Live IAM principal evaluation — never cached across runs.
    if (!this.identity || !namespaceId) {
      return this.recordTerminal(
        agent.id,
        event,
        startedAt,
        this.blockedOutcome(
          'Identity service is unavailable for agent execution.',
        ),
      );
    }

    const resolved = await this.identity.principalFor(
      agent.ownerSub,
      namespaceId,
      { kind: 'agent', id: agent.id },
    );
    if ('refused' in resolved) {
      const reason =
        resolved.refused === 'directory-sign-in'
          ? 'Owner needs to sign in again before their automated agents can run.'
          : 'Owner no longer has access to this workspace.';
      return this.recordTerminal(
        agent.id,
        event,
        startedAt,
        this.blockedOutcome(reason),
      );
    }

    const { principal, capabilities } = resolved;
    if (!capabilities.has('agent.automate')) {
      return this.recordTerminal(
        agent.id,
        event,
        startedAt,
        this.blockedOutcome(
          'Owner no longer holds the Agent author role (agent.automate) in this workspace.',
        ),
      );
    }

    const eventDef = domainEvent(event.type);
    if (eventDef && !capabilities.has(eventDef.viewCapability)) {
      return this.recordTerminal(
        agent.id,
        event,
        startedAt,
        this.blockedOutcome(
          `Owner no longer has permission (${eventDef.viewCapability}) to see ${event.type} events.`,
        ),
      );
    }

    // 2. Run inside the owner's live CLS principal context.
    return this.cls.run(async () => {
      if (schemaName) this.cls.set(CLS_SCHEMA, schemaName);
      if (namespaceId) this.cls.set(CLS_NAMESPACE_ID, namespaceId);
      if (slug) this.cls.set(CLS_SLUG, slug);
      this.cls.set(CLS_DATABASE_LANE, 'interactive');
      await applyPrincipalContext(
        this.cls,
        this.identity!,
        principal,
        capabilities,
        namespaceId,
      );

      // 3. Live governance-scope check for GOVERNED agents (skip silently if
      //    the event targets a resource the owner does not currently govern).
      if (!options.isTest && agent.scopeType === AgentScopeType.GOVERNED) {
        const governs = await this.ownerGovernsEvent(event);
        if (!governs) {
          return {
            status: AgentRunOutcome.BLOCKED,
            summary: null,
            error:
              'Skipped: owner does not currently govern the target asset or source.',
            toolCalls: [],
            inputTokens: 0,
            outputTokens: 0,
            cachedInputTokens: 0,
            costUsd: null,
            durationMs: Date.now() - startedAt.getTime(),
          };
        }
      }

      // 4. Resolve AI provider (agent override -> workspace agent default -> assistant default).
      const settings = await this.prisma.instanceSettings.findUnique({
        where: { id: 1 },
        select: { aiProviderConfigId: true, agentAiProviderConfigId: true },
      });
      const providerConfigId =
        agent.aiProviderConfigId ??
        settings?.agentAiProviderConfigId ??
        settings?.aiProviderConfigId ??
        null;

      if (!providerConfigId) {
        return this.recordTerminal(agent.id, event, startedAt, {
          status: AgentRunOutcome.FAILED,
          summary: null,
          error:
            'No AI model is configured. Add one in Settings → AI and assign a default model.',
          toolCalls: [],
          inputTokens: 0,
          outputTokens: 0,
          cachedInputTokens: 0,
          costUsd: null,
        });
      }

      const pricing = await this.prisma.aiProviderConfig.findUnique({
        where: { id: providerConfigId },
        select: {
          model: true,
          inputCostPerMTok: true,
          outputCostPerMTok: true,
          cachedInputCostPerMTok: true,
        },
      });

      // 5. Connect an in-process MCP server scoped to the owner's live capabilities.
      const [clientTransport, serverTransport] =
        InMemoryTransport.createLinkedPair();
      const mcpServer = this.mcpFactory.createServer({ capabilities });
      const mcpClient = new Client({
        name: `classifyre-agent-${agent.id}`,
        version: '1.0.0',
      });

      const usage = {
        inputTokens: 0,
        outputTokens: 0,
        cachedInputTokens: 0,
      };
      const toolTraces: ExecutedToolTrace[] = [];
      let modelUsed = pricing?.model ?? null;

      try {
        await mcpServer.connect(serverTransport);
        await mcpClient.connect(clientTransport);

        const { tools: serverTools } = await mcpClient.listTools();
        const requested = resolveAllowedToolNames(
          agent.toolGroups,
          agent.extraToolNames,
        );

        const exposedTools: AiToolDefinition[] = [];
        const allowedRuntimeNames = new Set<string>([FLAG_FOR_REVIEW_TOOL]);

        for (const tool of serverTools) {
          if (AGENT_HARD_BLOCKED_TOOLS.has(tool.name)) continue;
          if (!requested.has(tool.name)) continue;
          const isReadOnly = Boolean(tool.annotations?.readOnlyHint);
          if (dryRun && !isReadOnly) continue;
          const requiredCap = mcpToolCapability(
            tool.name,
            tool.annotations?.readOnlyHint,
          );
          if (requiredCap && !capabilities.has(requiredCap)) continue;

          allowedRuntimeNames.add(tool.name);
          exposedTools.push({
            name: tool.name,
            description: tool.description ?? tool.title ?? tool.name,
            parameters: tool.inputSchema ?? {
              type: 'object',
              properties: {},
            },
          });
        }
        exposedTools.push(FLAG_FOR_REVIEW_SCHEMA);

        const messages: AiToolMessage[] = [
          {
            role: 'system',
            content: buildSystemPrompt(agent.name, dryRun),
          },
          {
            role: 'user',
            content: buildUserPrompt(agent.instructions, event),
          },
        ];

        const deadline = Date.now() + AGENT_RUN_TIMEOUT_MS;
        const failureCounts = new Map<string, number>();
        let finalSummary = '';

        for (let turn = 0; turn < AGENT_MAX_TURNS; turn++) {
          if (Date.now() > deadline) {
            throw new Error('Agent run timed out before finishing.');
          }
          const response = await this.aiClient.completeWithTools(
            messages,
            exposedTools,
            {
              configId: providerConfigId,
              temperature: 0.2,
              rateLimitRetries: 1,
            },
          );
          modelUsed = response.model;
          addUsage(usage, response.usage);

          if (!response.toolCalls.length) {
            finalSummary = response.text.trim();
            break;
          }

          messages.push({
            role: 'assistant',
            content: response.text,
            toolCalls: response.toolCalls,
          });

          for (const call of response.toolCalls) {
            let outputText = '';
            let ok = true;

            if (!allowedRuntimeNames.has(call.name)) {
              ok = false;
              outputText = JSON.stringify({
                error: `Tool "${call.name}" is not enabled for this agent or not permitted for the owner.`,
              });
            } else if (call.name === FLAG_FOR_REVIEW_TOOL) {
              try {
                const flagged = await this.handleFlagForReview(
                  agent,
                  event,
                  call.arguments,
                  dryRun,
                );
                outputText = JSON.stringify(flagged);
              } catch (err) {
                ok = false;
                outputText = JSON.stringify({
                  error: err instanceof Error ? err.message : String(err),
                });
              }
            } else {
              try {
                const res = await mcpClient.callTool({
                  name: call.name,
                  arguments: call.arguments,
                });
                const textParts = Array.isArray(res.content)
                  ? res.content
                      .map((part) =>
                        part &&
                        typeof part === 'object' &&
                        'text' in part &&
                        typeof part.text === 'string'
                          ? part.text
                          : JSON.stringify(part),
                      )
                      .join('\n')
                  : JSON.stringify(res);
                ok = !res.isError;
                outputText = truncate(textParts);
              } catch (err) {
                ok = false;
                outputText = JSON.stringify({
                  error: err instanceof Error ? err.message : String(err),
                });
              }
            }

            toolTraces.push({
              tool: call.name,
              arguments: call.arguments,
              ok,
              preview: outputText.slice(0, 300),
            });

            messages.push({
              role: 'tool',
              toolCallId: call.id,
              name: call.name,
              content: outputText,
            });

            if (!ok) {
              const sig = `${call.name}:${JSON.stringify(call.arguments)}`;
              const fails = (failureCounts.get(sig) ?? 0) + 1;
              failureCounts.set(sig, fails);
              if (fails >= AGENT_MAX_IDENTICAL_FAILURES) {
                throw new Error(
                  `Stopped after repeated failure calling ${call.name}: ${outputText.slice(0, 200)}`,
                );
              }
            }
          }
        }

        if (!finalSummary) {
          finalSummary = toolTraces.length
            ? `Completed ${toolTraces.length} step(s): ${toolTraces.map((t) => t.tool).join(', ')}.`
            : 'Reviewed event; no action needed.';
        }

        const costUsd = computeCostUsd(usage, pricing);
        return this.recordTerminal(
          agent.id,
          event,
          startedAt,
          {
            status: AgentRunOutcome.COMPLETED,
            summary: finalSummary.slice(0, 2000),
            error: null,
            toolCalls: toolTraces,
            ...usage,
            costUsd,
          },
          modelUsed,
          options.isTest,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.warn(
          `Agent "${agent.name}" (${agent.id}) failed on ${event.type}: ${message}`,
        );
        const costUsd = computeCostUsd(usage, pricing);
        return this.recordTerminal(
          agent.id,
          event,
          startedAt,
          {
            status: AgentRunOutcome.FAILED,
            summary: null,
            error: message.slice(0, 1500),
            toolCalls: toolTraces,
            ...usage,
            costUsd,
          },
          modelUsed,
          options.isTest,
        );
      } finally {
        await mcpClient.close().catch(() => {});
        await mcpServer.close().catch(() => {});
      }
    });
  }

  /**
   * Check whether the current CLS person (the agent's owner or one of their
   * groups) holds OWNER or STEWARD on any asset or source targeted by
   * `event`, or answers for a Data Product it is about (owner, steward, or a
   * member of its owning group).
   */
  private async ownerGovernsEvent(
    event: AgentExecuteJobPayload['event'],
  ): Promise<boolean> {
    const person = this.cls.get<ClsPerson | undefined>(CLS_PERSON);
    if (!person) return false;

    const { sourceIds, assetIds, dataProductIds } = extractEventTargets(event);
    if (dataProductIds.length) {
      const product = await this.prisma.dataProduct.findFirst({
        where: {
          id: { in: dataProductIds },
          OR: [
            { ownerUserRef: person.actorRef },
            { stewardUserRefs: { has: person.actorRef } },
            ...(person.groupIds.length
              ? [{ owningGroupId: { in: person.groupIds } }]
              : []),
          ],
        },
        select: { id: true },
      });
      if (product) return true;
    }
    const expandedSourceIds = new Set(sourceIds);

    if (assetIds.length > 0) {
      const assets = await this.prisma.asset.findMany({
        where: { id: { in: assetIds } },
        select: { sourceId: true },
      });
      for (const a of assets) expandedSourceIds.add(a.sourceId);
    }

    if (assetIds.length === 0 && expandedSourceIds.size === 0) {
      return false;
    }

    const refs = [
      person.actorRef,
      ...person.groupIds.map((gid) => `group:${gid}`),
    ];

    const match = await this.prisma.governanceRole.findFirst({
      where: {
        dateOut: null,
        role: { in: ['OWNER', 'STEWARD'] },
        principalRef: { in: refs },
        OR: [
          ...(assetIds.length
            ? [{ scopeType: 'ASSET' as const, scopeId: { in: assetIds } }]
            : []),
          ...(expandedSourceIds.size
            ? [
                {
                  scopeType: 'SOURCE' as const,
                  scopeId: { in: [...expandedSourceIds] },
                },
              ]
            : []),
        ],
      },
      select: { id: true },
    });

    return Boolean(match);
  }

  private async handleFlagForReview(
    agent: { id: string; name: string; ownerSub: string },
    event: AgentExecuteJobPayload['event'],
    args: Record<string, unknown>,
    dryRun: boolean,
  ): Promise<Record<string, unknown>> {
    const title = asText(args.title, '').trim().slice(0, 140);
    const summary = asText(args.summary, '').trim().slice(0, 2000);
    const recommendation =
      typeof args.recommendation === 'string' && args.recommendation.trim()
        ? args.recommendation.trim().slice(0, 1000)
        : null;
    const rawUrgency = asText(args.urgency, 'MEDIUM').toUpperCase();
    const urgency: AgentReviewUrgency =
      rawUrgency === 'HIGH' ? 'HIGH' : rawUrgency === 'LOW' ? 'LOW' : 'MEDIUM';
    const actionUrl =
      typeof args.actionUrl === 'string' && args.actionUrl.startsWith('/')
        ? args.actionUrl.slice(0, 300)
        : event.subjectPath;

    if (!title || !summary) {
      throw new Error('title and summary are required to flag for review.');
    }

    if (dryRun) {
      return {
        dryRun: true,
        wouldCreateReview: {
          title,
          summary,
          recommendation,
          urgency,
          actionUrl,
        },
      };
    }

    const item = await this.prisma.agentReviewItem.create({
      data: {
        agentId: agent.id,
        ownerSub: agent.ownerSub,
        title,
        summary,
        recommendation,
        urgency,
        entityType: event.subjectType,
        entityId: event.subjectId,
        actionUrl,
        status: 'OPEN',
      },
    });

    const ownerRef = userRef(agent.ownerSub);
    const delegatedRef = agentDelegationRef(agent.ownerSub, agent.id);

    await this.notifications.createFor(
      {
        type: NotificationType.GOVERNANCE,
        event: NotificationEvent.AGENT_REVIEW_REQUESTED,
        severity: urgencyToSeverity(urgency),
        title: `${agent.name}: ${title}`,
        message: recommendation
          ? `${summary}\n\nRecommendation: ${recommendation}`
          : summary,
        actionUrl: actionUrl ?? '/dashboard#waiting-on-you',
        isImportant: urgency === 'HIGH',
        triggeredBy: delegatedRef,
        metadata: {
          agentId: agent.id,
          agentName: agent.name,
          reviewItemId: item.id,
        },
      },
      { personRefs: [ownerRef] },
    );

    const actor = {
      id: ownerRef,
      displayName: null,
      kind: 'person' as const,
      via: 'agent' as const,
      ref: delegatedRef,
    };

    await this.auditTrail.record({
      actor,
      channel: 'agent',
      capability: 'agent.automate',
      operation: FLAG_FOR_REVIEW_TOOL,
      entityType: event.subjectType ?? 'agent',
      entityId: event.subjectId ?? agent.id,
      entityName: title,
      fields: ['title', 'summary', 'urgency'],
    });

    await this.domainEvents?.record({
      type: 'agent.review_requested',
      actor,
      channel: 'agent',
      subject: { type: 'agent', id: agent.id, name: agent.name },
      data: {
        agentId: agent.id,
        agentName: agent.name,
        reviewItemId: item.id,
        title,
        urgency,
      },
    });

    return {
      flagged: true,
      reviewItemId: item.id,
      message: 'Added to your Dashboard ("Waiting on you") and notifications.',
    };
  }

  private async recordTerminal(
    agentId: string,
    event: AgentExecuteJobPayload['event'],
    startedAt: Date,
    outcome: Omit<AgentExecutionResult, 'durationMs'>,
    model: string | null = null,
    isTest = false,
  ): Promise<AgentExecutionResult> {
    const finishedAt = new Date();
    const durationMs = Math.max(0, finishedAt.getTime() - startedAt.getTime());

    await this.prisma.agentUsageRecord
      .create({
        data: {
          agentId,
          eventId: isTest ? null : event.id,
          eventType: isTest ? `test:${event.type}` : event.type,
          status: outcome.status,
          summary: outcome.summary,
          error: outcome.error,
          model,
          inputTokens: outcome.inputTokens,
          outputTokens: outcome.outputTokens,
          cachedInputTokens: outcome.cachedInputTokens,
          costUsd: outcome.costUsd,
          toolCalls: outcome.toolCalls.length,
          durationMs,
          startedAt,
          finishedAt,
        },
      })
      .catch((e) =>
        this.logger.warn(`Failed to save agent usage record: ${String(e)}`),
      );

    if (!isTest) {
      await this.prisma.agent
        .update({
          where: { id: agentId },
          data: {
            lastTriggeredAt: finishedAt,
            lastRunStatus: outcome.status,
            lastRunSummary: outcome.summary,
            lastError: outcome.error,
          },
        })
        .catch(() => {});

      const agentRow = await this.prisma.agent
        .findUnique({
          where: { id: agentId },
          select: { name: true, ownerSub: true },
        })
        .catch(() => null);
      if (agentRow && this.domainEvents) {
        await this.domainEvents.record({
          type:
            outcome.status === AgentRunOutcome.COMPLETED
              ? 'agent.run_completed'
              : 'agent.run_failed',
          actor: {
            kind: 'person',
            via: 'agent',
            ref: agentDelegationRef(agentRow.ownerSub, agentId),
          },
          channel: 'agent',
          subject: { type: 'agent', id: agentId, name: agentRow.name },
          data: {
            agentId,
            agentName: agentRow.name,
            eventType: event.type,
            status: outcome.status,
            durationMs,
            ...(outcome.error ? { error: outcome.error } : {}),
          },
        });
      }
    }

    return { ...outcome, durationMs };
  }
}

function buildSystemPrompt(agentName: string, dryRun: boolean): string {
  return [
    `You are "${agentName}", an automated agent in Classifyre acting strictly on behalf of your owner.`,
    'You only have access to the tools currently permitted for your owner and enabled on this agent.',
    dryRun
      ? 'THIS IS A DRY-RUN TEST: mutating tools are disabled. Inspect the situation with read tools and explain clearly what you would do (or call flag_for_human_review to preview a review).'
      : 'Act carefully and conservatively. Gather facts with read tools before making any change.',
    'If a decision is ambiguous, risky, or outside the owner’s clear rules, DO NOT guess — call flag_for_human_review with a concise plain-language summary and recommendation so your owner can step in.',
    'When finished, respond with a short 1–3 sentence plain-language summary of what you observed and did.',
  ].join('\n');
}

function buildUserPrompt(
  instructions: string,
  event: AgentExecuteJobPayload['event'],
): string {
  return [
    '## Triggering event',
    `Type: ${event.type}`,
    `Occurred at: ${event.occurredAt}`,
    event.subjectType
      ? `Subject: ${event.subjectType} (${event.subjectName ?? event.subjectId ?? 'unknown'})`
      : null,
    event.subjectId ? `Subject ID: ${event.subjectId}` : null,
    event.subjectPath ? `Page path: ${event.subjectPath}` : null,
    `Event data: ${JSON.stringify(event.data ?? {})}`,
    '',
    '## Owner instructions',
    instructions,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

function asText(value: unknown, fallback: string): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}
