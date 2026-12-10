import { Injectable, Logger, Optional } from '@nestjs/common';
import type { Job } from 'pg-boss';
import { NamespacePauseService } from '../namespace/namespace-pause.service';
import { PgBossService } from '../scheduler/pg-boss.service';
import { PrismaService } from '../prisma.service';
import {
  CORRELATION_QUEUE,
  VALUES_INDEX_QUEUE,
  valuesIndexJobOptions,
} from './correlation.constants';
import { CORRELATION_RELATION_TYPES } from './correlation.service';
import { DuplicatesFinderAgentService } from './duplicates-finder-agent.service';
import { CorrelationSwitchService } from './correlation-switch.service';
import {
  CorrelationJobScheduler,
  type CorrelationJobPayload,
} from './correlation-job-scheduler.service';
import { CorrelationService } from './correlation.service';
import { EntitySwitchService } from '../entities/entity-switch.service';
import { EntityResolutionService } from '../entities/entity-resolution.service';

/**
 * Consumes CORRELATION_QUEUE jobs (enqueued by the cli-runner when a scan
 * finishes). Runs deterministic duplicate detection and resolves entities
 * against the freshly indexed values. Also consumes VALUES_INDEX_QUEUE when
 * duplicate detection is off and entities are on.
 */
@Injectable()
export class CorrelationWorker {
  private readonly logger = new Logger(CorrelationWorker.name);

  constructor(
    private readonly pgBoss: PgBossService,
    private readonly prisma: PrismaService,
    private readonly duplicatesFinder: DuplicatesFinderAgentService,
    private readonly correlationService: CorrelationService,
    private readonly jobs: CorrelationJobScheduler,
    @Optional() private readonly pause?: NamespacePauseService,
    @Optional() private readonly featureSwitch?: CorrelationSwitchService,
    @Optional() private readonly entitySwitch?: EntitySwitchService,
    @Optional() private readonly entities?: EntityResolutionService,
  ) {}

  private async duplicatesEnabled(): Promise<boolean> {
    return this.featureSwitch ? this.featureSwitch.isEnabled() : true;
  }

  private async entitiesEnabled(): Promise<boolean> {
    return this.entitySwitch ? this.entitySwitch.isEnabled() : false;
  }

  async registerForNamespace(): Promise<void> {
    const boss = await this.pgBoss.getBossAsync();
    await boss.createQueue(CORRELATION_QUEUE);
    await this.pgBoss.work(CORRELATION_QUEUE, { localConcurrency: 1 }, (jobs) =>
      this.handle(jobs as Job[]),
    );
    await boss.createQueue(VALUES_INDEX_QUEUE);
    await this.pgBoss.work(
      VALUES_INDEX_QUEUE,
      { localConcurrency: 1 },
      (jobs) => this.handleIndex(jobs as Job[]),
    );
    this.logger.log(
      `Registered workers for queues ${CORRELATION_QUEUE}, ${VALUES_INDEX_QUEUE}`,
    );

    try {
      if (!(await this.duplicatesEnabled())) {
        this.logger.log(
          `Duplicate detection is off; ${CORRELATION_QUEUE} stays held until it is turned back on.`,
        );
        return;
      }
      const [patterns, pairs] = await Promise.all([
        this.prisma.correlationPattern.count(),
        this.prisma.edge.count({
          where: {
            fromType: 'asset',
            toType: 'asset',
            relationType: { in: CORRELATION_RELATION_TYPES },
          },
        }),
      ]);
      if (patterns === 0 && pairs > 0) {
        this.logger.log(
          `Review index empty with ${pairs} correlation edge(s) — building it now.`,
        );
        await this.correlationService.refreshReviewIndexNow();
      }
    } catch (e) {
      this.logger.warn(
        `Review index warm-up skipped: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  private async handle(jobs: Job[]): Promise<void> {
    if (await this.pause?.isPaused()) {
      this.logger.debug('Workspace paused — skipping correlation job(s)');
      return;
    }
    const enabled = await this.duplicatesEnabled();
    for (const job of jobs) {
      const data = job.data as CorrelationJobPayload;
      if (!enabled) {
        await this.indexOnly(data);
        continue;
      }
      if (data?.recomputeAll) {
        await this.duplicatesFinder.runForConfigChange();
        await this.entities?.scheduleResolveAll('value index rebuilt');
        continue;
      }
      if (data?.assetIds?.length) {
        await this.correlationService.recomputeForAssets(data.assetIds);
        await this.entities?.afterAssetsIndexed(data.assetIds);
        continue;
      }
      if (!data?.sourceId || !data?.runnerId) continue;
      await this.process(data.sourceId, data.runnerId);
    }
  }

  private async handleIndex(jobs: Job[]): Promise<void> {
    if (await this.pause?.isPaused()) {
      this.logger.debug('Workspace paused — skipping value-index job(s)');
      return;
    }
    for (const job of jobs) {
      await this.indexOnly(job.data as CorrelationJobPayload);
    }
  }

  private async indexOnly(data: CorrelationJobPayload): Promise<void> {
    const wanted = await this.entitiesEnabled();
    if (!wanted) return;
    if (data?.recomputeAll) {
      const summary = await this.correlationService.indexAllValues();
      this.logger.log(
        `Value index rebuilt: ${summary.assetsProcessed} asset(s), ${summary.valuesIndexed} value(s).`,
      );
      await this.entities?.scheduleResolveAll('value index rebuilt');
      return;
    }
    if (data?.assetIds?.length) {
      await this.correlationService.indexValuesForAssets(data.assetIds);
      await this.entities?.afterAssetsIndexed(data.assetIds);
      return;
    }
    if (!data?.sourceId || !data?.runnerId) return;
    try {
      await this.correlationService.indexValuesForRunner(data.runnerId);
      await this.resolveEntities(data.sourceId, data.runnerId);
    } catch (error) {
      this.logger.warn(
        `Value indexing failed for run ${data.runnerId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async resolveEntities(
    sourceId: string,
    runnerId: string,
  ): Promise<void> {
    if (!this.entities) return;
    try {
      await this.entities.afterRunIndexed({ sourceId, runnerId });
    } catch (error) {
      this.logger.warn(
        `Entity resolution failed for run ${runnerId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  /**
   * Drain queued CORRELATION_QUEUE jobs when duplicate detection is turned off:
   * forward per-scan jobs to VALUES_INDEX_QUEUE when entities are enabled, or
   * drop them otherwise.
   */
  async drainToHandoff(): Promise<{ handedOff: number; dropped: number }> {
    const boss = await this.pgBoss.getBossAsync();
    const indexing = await this.entitiesEnabled();
    if (indexing) await boss.createQueue(VALUES_INDEX_QUEUE);
    let handedOff = 0;
    let dropped = 0;
    for (;;) {
      const batch = await boss.fetch<CorrelationJobPayload>(CORRELATION_QUEUE, {
        batchSize: 100,
      });
      if (!batch?.length) break;
      for (const job of batch) {
        const data = job.data;
        if (indexing && data?.sourceId && data?.runnerId) {
          await boss.send(
            VALUES_INDEX_QUEUE,
            { sourceId: data.sourceId, runnerId: data.runnerId },
            valuesIndexJobOptions(data.sourceId),
          );
          handedOff += 1;
        } else {
          dropped += 1;
        }
      }
      await boss.complete(
        CORRELATION_QUEUE,
        batch.map((job) => job.id),
      );
      if (batch.length < 100) break;
    }
    if (handedOff + dropped > 0) {
      this.logger.log(
        `Duplicate detection off: moved ${handedOff} scan job(s) to ${VALUES_INDEX_QUEUE}, dropped ${dropped} job(s).`,
      );
    }
    return { handedOff, dropped };
  }

  private async process(sourceId: string, runnerId: string): Promise<void> {
    const cycleKey = `scan:${sourceId}:${runnerId}`;
    const sourceName = await this.sourceName(sourceId);

    await this.duplicatesFinder.runForScan({
      sourceId,
      runnerId,
      cycleKey,
      sourceName,
    });
    await this.resolveEntities(sourceId, runnerId);
  }

  private async sourceName(sourceId: string): Promise<string> {
    const src = await this.prisma.source.findUnique({
      where: { id: sourceId },
      select: { name: true },
    });
    return src?.name ?? sourceId;
  }
}
