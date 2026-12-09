import { Injectable, Optional } from '@nestjs/common';
import {
  AgentDecisionAction,
  AgentDecisionOutcome,
  AgentKind,
  AgentRun,
  AgentRunStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma.service';
import { AgentLoggerService } from './agent-logger.service';
import { AUTOPILOT_MAX_ATTEMPTS } from '../autopilot.constants';
// Value import: the @Optional() injection resolves from emitted metadata.
import { DomainEventsService } from '../../events/domain-events.service';

export interface RecordDecisionInput {
  action: AgentDecisionAction;
  outcome: AgentDecisionOutcome;
  rationale: string;
  entityType?:
    | 'inquiry'
    | 'case'
    | 'asset'
    | 'cluster'
    | 'source'
    | 'detector'
    | 'glossary'
    | 'memory'
    | 'system';
  entityId?: string;
  /** Exact mutation input (or rejection detail) for auditability/replay. */
  payload?: Record<string, unknown>;
  /** Stable key so resumed runs never apply the same decision twice. */
  dedupeKey?: string;
}

/**
 * Audit trail for autopilot cycles. Every cycle is an AgentRun; every
 * (non-)action is an AgentDecision with a mandatory rationale.
 */
@Injectable()
export class AgentAuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly log: AgentLoggerService,
    @Optional() private readonly events?: DomainEventsService,
  ) {}

  /**
   * Find a resumable run for this cycle (RUNNING/FAILED with attempts left —
   * e.g. after a crash or provider failure) or create a fresh one. The cycle
   * is identified by cycleKey so distinct manual triggers never resume each
   * other's runs.
   */
  async openRun(
    agentKind: AgentKind,
    cycle: {
      sourceId: string | null;
      runnerId: string | null;
      cycleKey: string;
      trigger: string;
      instruction?: string | null;
      caseId?: string | null;
    },
  ): Promise<AgentRun> {
    const existing = await this.prisma.agentRun.findFirst({
      where: {
        agentKind,
        cycleKey: cycle.cycleKey,
        status: {
          in: [
            AgentRunStatus.PENDING,
            AgentRunStatus.RUNNING,
            AgentRunStatus.FAILED,
          ],
        },
        attempts: { lt: AUTOPILOT_MAX_ATTEMPTS },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      return this.prisma.agentRun.update({
        where: { id: existing.id },
        data: {
          status: AgentRunStatus.RUNNING,
          attempts: { increment: 1 },
          startedAt: existing.startedAt ?? new Date(),
          // Clear the previous attempt's end mark so a resumed run measures
          // its duration up to "now" again instead of freezing at the failure.
          finishedAt: null,
          error: null,
        },
      });
    }
    return this.prisma.agentRun.create({
      data: {
        agentKind,
        sourceId: cycle.sourceId,
        runnerId: cycle.runnerId,
        cycleKey: cycle.cycleKey,
        trigger: cycle.trigger,
        instruction: cycle.instruction ?? null,
        caseId: cycle.caseId ?? null,
        status: AgentRunStatus.RUNNING,
        attempts: 1,
        startedAt: new Date(),
      },
    });
  }

  async saveStep(
    runId: string,
    stepName: string,
    state: Record<string, unknown>,
  ): Promise<void> {
    await this.prisma.agentRun.update({
      where: { id: runId },
      data: {
        currentStep: stepName,
        stepState: state as Prisma.InputJsonValue,
      },
    });
  }

  /**
   * Persist the run's cumulative LLM token consumption (absolute totals, not
   * increments — the loop tracks them in its resumable progress, so a resumed
   * attempt never double-counts). Cost is estimated incrementally: only the
   * tokens ADDED since the last save are priced, at the Harness provider's
   * current per-MTok prices, so a mid-run price change never re-prices tokens
   * that were already recorded.
   *
   * `cachedInputTokens` is a SUBSET of `inputTokens` (tokens the provider
   * served from its prompt cache), not additional tokens — it is priced at
   * `cachedInputCostPerMTok` and the remainder of the input tokens at the
   * full `inputCostPerMTok`. Defaults to 0 for callers that don't track it
   * — an untracked run simply reports no cache use.
   */
  async saveUsage(
    runId: string,
    inputTokens: number,
    outputTokens: number,
    cachedInputTokens = 0,
  ): Promise<void> {
    const [settings, run] = await Promise.all([
      this.prisma.instanceSettings.findUnique({
        where: { id: 1 },
        select: {
          harnessAiProviderConfig: {
            select: {
              inputCostPerMTok: true,
              outputCostPerMTok: true,
              cachedInputCostPerMTok: true,
            },
          },
        },
      }),
      this.prisma.agentRun.findUnique({
        where: { id: runId },
        select: {
          inputTokens: true,
          outputTokens: true,
          cachedInputTokens: true,
          costUsd: true,
        },
      }),
    ]);
    if (!run) return; // run row gone (retention cleanup) — nothing to record

    const pricing = settings?.harnessAiProviderConfig;
    const priced =
      pricing != null &&
      (pricing.inputCostPerMTok != null || pricing.outputCostPerMTok != null);
    const addedInput = Math.max(0, inputTokens - run.inputTokens);
    const addedOutput = Math.max(0, outputTokens - run.outputTokens);
    // Cached tokens are a subset of addedInput — split it into cached and
    // uncached shares so each is priced at its own rate, falling back to the
    // full input rate for the cached share when no discounted price is set
    // (unpriced caching still costs the same as before this feature).
    const addedCached = Math.min(
      addedInput,
      Math.max(0, cachedInputTokens - (run.cachedInputTokens ?? 0)),
    );
    const addedUncached = addedInput - addedCached;
    const cachedRate =
      pricing?.cachedInputCostPerMTok != null
        ? Number(pricing.cachedInputCostPerMTok)
        : Number(pricing?.inputCostPerMTok ?? 0);
    const addedCost = priced
      ? (addedUncached / 1_000_000) * Number(pricing.inputCostPerMTok ?? 0) +
        (addedCached / 1_000_000) * cachedRate +
        (addedOutput / 1_000_000) * Number(pricing.outputCostPerMTok ?? 0)
      : null;
    const costUsd =
      addedCost != null
        ? Number(run.costUsd ?? 0) + addedCost
        : run.costUsd != null
          ? Number(run.costUsd)
          : null;

    await this.prisma.agentRun.update({
      where: { id: runId },
      data: {
        inputTokens,
        outputTokens,
        cachedInputTokens,
        costUsd: costUsd != null ? costUsd.toFixed(6) : null,
      },
    });
  }

  /**
   * Statuses a finished in-flight step may write over.
   *
   * CANCELLED is absent deliberately: an operator's stop is terminal. These
   * were unguarded updates, so a run cancelled mid-step was flipped back to
   * COMPLETED the moment the step returned — one observed run reported
   * CANCELLED, then finalized as COMPLETED with "Cancelled by the operator"
   * still in its error field.
   */
  private static readonly OVERWRITABLE = [
    AgentRunStatus.PENDING,
    AgentRunStatus.RUNNING,
  ];

  async complete(runId: string, summary: string): Promise<void> {
    const result = await this.prisma.agentRun.updateMany({
      where: { id: runId, status: { in: AgentAuditService.OVERWRITABLE } },
      data: {
        status: AgentRunStatus.COMPLETED,
        summary,
        finishedAt: new Date(),
        currentStep: null,
      },
    });
    if (result.count > 0) await this.recordRunEvent(runId, 'completed');
  }

  async skip(runId: string, summary: string): Promise<void> {
    await this.prisma.agentRun.updateMany({
      where: { id: runId, status: { in: AgentAuditService.OVERWRITABLE } },
      data: { status: AgentRunStatus.SKIPPED, summary, finishedAt: new Date() },
    });
  }

  async fail(runId: string, error: unknown): Promise<void> {
    const result = await this.prisma.agentRun.updateMany({
      where: { id: runId, status: { in: AgentAuditService.OVERWRITABLE } },
      data: {
        status: AgentRunStatus.FAILED,
        error: error instanceof Error ? error.message : String(error),
        finishedAt: new Date(),
      },
    });
    if (result.count > 0) await this.recordRunEvent(runId, 'failed');
  }

  /** A finished run, as a domain event (webhooks, other consumers). */
  private async recordRunEvent(
    runId: string,
    outcome: 'completed' | 'failed',
  ): Promise<void> {
    if (!this.events) return;
    try {
      const run = await this.prisma.agentRun.findUnique({
        where: { id: runId },
        select: {
          agentKind: true,
          status: true,
          trigger: true,
          sourceId: true,
          caseId: true,
          startedAt: true,
          finishedAt: true,
          error: true,
        },
      });
      if (!run) return;
      await this.events.record({
        type:
          outcome === 'completed'
            ? 'autopilot.run_completed'
            : 'autopilot.run_failed',
        actor: { ref: 'agent:autopilot', kind: 'agent' },
        channel: 'system',
        subject: { id: runId },
        data: {
          agent: run.agentKind,
          status: run.status,
          trigger: run.trigger,
          sourceId: run.sourceId,
          caseId: run.caseId,
          durationMs:
            run.startedAt && run.finishedAt
              ? run.finishedAt.getTime() - run.startedAt.getTime()
              : null,
          ...(outcome === 'failed' && run.error
            ? { error: run.error.slice(0, 500) }
            : {}),
        },
      });
    } catch {
      // The run is recorded; a lost event must not fail it.
    }
  }

  /** Operator stop request: flips a PENDING/RUNNING/FAILED run to CANCELLED. */
  async cancel(runId: string): Promise<boolean> {
    const result = await this.prisma.agentRun.updateMany({
      where: {
        id: runId,
        status: {
          in: [
            AgentRunStatus.PENDING,
            AgentRunStatus.RUNNING,
            AgentRunStatus.FAILED,
          ],
        },
      },
      data: {
        status: AgentRunStatus.CANCELLED,
        finishedAt: new Date(),
        error: 'Cancelled by the operator',
      },
    });
    return result.count > 0;
  }

  /** Polled by the pipeline between steps to honor stop requests. */
  async isCancelled(runId: string): Promise<boolean> {
    const run = await this.prisma.agentRun.findUnique({
      where: { id: runId },
      select: { status: true },
    });
    return run?.status === AgentRunStatus.CANCELLED;
  }

  /** Create a SKIPPED run directly (autopilot disabled, no provider, …). */
  async recordSkippedRun(
    agentKind: AgentKind,
    sourceId: string,
    runnerId: string | null,
    summary: string,
  ): Promise<void> {
    await this.prisma.agentRun.create({
      data: {
        agentKind,
        sourceId,
        runnerId,
        status: AgentRunStatus.SKIPPED,
        summary,
        startedAt: new Date(),
        finishedAt: new Date(),
      },
    });
  }

  /**
   * Record one decision. Idempotent per run when a dedupeKey is given:
   * a resumed run skips decisions it already recorded.
   * Returns false when the decision already existed.
   */
  async recordDecision(
    runId: string,
    input: RecordDecisionInput,
  ): Promise<boolean> {
    if (input.dedupeKey && (await this.hasDecision(runId, input.dedupeKey)))
      return false;
    await this.prisma.agentDecision.create({
      data: {
        runId,
        action: input.action,
        outcome: input.outcome,
        entityType: input.entityType,
        entityId: input.entityId,
        rationale: input.rationale,
        payload: {
          ...(input.payload ?? {}),
          ...(input.dedupeKey ? { _dedupeKey: input.dedupeKey } : {}),
        },
      },
    });
    // Mirror every decision into the business log so the narrative is complete.
    const target = input.entityType
      ? ` on ${input.entityType}${input.entityId ? ` ${input.entityId}` : ''}`
      : '';
    await this.log.business(
      runId,
      `[${input.outcome}] ${input.action}${target} — ${input.rationale}`,
      input.payload,
      input.outcome === 'FAILED' ? 'WARN' : 'INFO',
    );
    return true;
  }

  /**
   * Compare one agent kind's recent failure rate against its siblings. Returns
   * a divergence report when the kind fails materially more often than the
   * other kinds over the same recent window — the signal that a failure is
   * agent-specific (e.g. a model/routing problem scoped to one kind) rather
   * than a provider-wide outage. Null when there isn't enough evidence or no
   * meaningful divergence. Advisory only: it never changes run outcome.
   */
  async checkKindFailureDivergence(
    kind: AgentKind,
    windowSize = 20,
  ): Promise<{
    kind: AgentKind;
    kindFailureRate: number;
    siblingFailureRate: number;
    kindRuns: number;
    siblingRuns: number;
  } | null> {
    const terminal = [
      AgentRunStatus.COMPLETED,
      AgentRunStatus.FAILED,
      AgentRunStatus.SKIPPED,
      AgentRunStatus.CANCELLED,
    ];
    const [kindRuns, siblingRuns] = await Promise.all([
      this.prisma.agentRun.findMany({
        where: { agentKind: kind, status: { in: terminal } },
        orderBy: { createdAt: 'desc' },
        take: windowSize,
        select: { status: true },
      }),
      this.prisma.agentRun.findMany({
        where: { agentKind: { not: kind }, status: { in: terminal } },
        orderBy: { createdAt: 'desc' },
        take: windowSize,
        select: { status: true },
      }),
    ]);

    // Need a few of each to say anything; otherwise noise dominates.
    if (kindRuns.length < 3 || siblingRuns.length < 3) return null;

    const rate = (rows: { status: AgentRunStatus }[]): number =>
      rows.filter((r) => r.status === AgentRunStatus.FAILED).length /
      rows.length;
    const kindFailureRate = rate(kindRuns);
    const siblingFailureRate = rate(siblingRuns);

    // Diverges when this kind fails much more than its siblings AND siblings
    // are largely healthy (a provider-wide outage fails everyone, so it is not
    // a divergence and stays quiet).
    const diverges =
      kindFailureRate - siblingFailureRate >= 0.3 && siblingFailureRate <= 0.2;
    if (!diverges) return null;

    return {
      kind,
      kindFailureRate,
      siblingFailureRate,
      kindRuns: kindRuns.length,
      siblingRuns: siblingRuns.length,
    };
  }

  async hasDecision(runId: string, dedupeKey: string): Promise<boolean> {
    const found = await this.prisma.agentDecision.findFirst({
      where: { runId, payload: { path: ['_dedupeKey'], equals: dedupeKey } },
      select: { id: true },
    });
    return found !== null;
  }

  /**
   * How many times this exact tool call has already failed in this run.
   *
   * Backs the dispatcher's repeated-failure guard: an agent that gets "not
   * found" tends to try another plausible id rather than stop, and each attempt
   * costs an iteration of a bounded budget.
   */
  async countFailedCalls(
    runId: string,
    callFingerprint: string,
  ): Promise<number> {
    return this.prisma.agentDecision.count({
      where: {
        runId,
        outcome: AgentDecisionOutcome.FAILED,
        payload: { path: ['_callFingerprint'], equals: callFingerprint },
      },
    });
  }
}
