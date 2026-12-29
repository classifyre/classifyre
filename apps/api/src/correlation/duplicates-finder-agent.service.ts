import { Injectable, Logger, Optional } from '@nestjs/common';
import { Severity } from '@prisma/client';
import { CasesService } from '../cases.service';
import { NamespacePauseService } from '../namespace/namespace-pause.service';
import { CorrelationService } from './correlation.service';
import {
  CorrelationSwitchService,
  DuplicateDetectionOffException,
} from './correlation-switch.service';
import { isTransientDbError } from '../db/transient-db-error';

const TRANSIENT_RETRY_ATTEMPTS = 2;
const TRANSIENT_RETRY_DELAY_MS = 2000;

export interface CaseActionInput {
  assetIds: string[];
  caseId?: string | null;
  title?: string | null;
  description?: string | null;
  severity?: Severity | null;
  attachFindings?: boolean;
}

export interface CaseActionResult {
  caseId: string;
  caseTitle: string;
  created: boolean;
  assetsAdded: number;
  findingsAttached: number;
}

/**
 * Deterministic asset-correlation runner (no LLM). Recomputes evidence
 * fingerprints and clusters after scans or tuning changes, and turns selected
 * correlated assets into investigation cases.
 */
@Injectable()
export class DuplicatesFinderAgentService {
  private readonly logger = new Logger(DuplicatesFinderAgentService.name);

  constructor(
    private readonly correlation: CorrelationService,
    private readonly cases: CasesService,
    @Optional() private readonly pause?: NamespacePauseService,
    @Optional() private readonly featureSwitch?: CorrelationSwitchService,
  ) {}

  private async switchedOff(context: string): Promise<boolean> {
    if (!this.featureSwitch || (await this.featureSwitch.isEnabled())) {
      return false;
    }
    this.logger.debug(`Duplicate detection is off — ${context} skipped.`);
    return true;
  }

  async runForScan(input: {
    sourceId: string;
    runnerId: string;
    cycleKey: string;
    sourceName: string;
  }): Promise<void> {
    await this.pause?.assertNotPaused();
    if (await this.switchedOff(`scan ${input.runnerId}`)) return;

    try {
      const summary = await this.retryTransient(() =>
        this.correlation.recomputeForRunner(
          input.sourceId,
          input.runnerId,
          (msg) => {
            this.logger.debug(msg);
            return Promise.resolve();
          },
        ),
      );
      this.logger.log(
        `Duplicates recompute for ${input.sourceName} (${input.runnerId}): ${formatSummary(summary)}`,
      );
    } catch (error) {
      if (error instanceof DuplicateDetectionOffException) {
        this.logger.debug(
          `Duplicate detection turned off mid-scan for ${input.sourceName}; stopped.`,
        );
        return;
      }
      throw error;
    }
  }

  private async retryTransient<T>(work: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await work();
      } catch (error) {
        if (attempt > TRANSIENT_RETRY_ATTEMPTS || !isTransientDbError(error)) {
          throw error;
        }
        this.logger.warn(
          `Correlation pass hit a transient database condition; retrying (attempt ${attempt} of ${TRANSIENT_RETRY_ATTEMPTS}): ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        await new Promise((resolve) =>
          setTimeout(resolve, TRANSIENT_RETRY_DELAY_MS * attempt),
        );
      }
    }
  }

  async runForConfigChange(): Promise<void> {
    await this.pause?.assertNotPaused();
    if (await this.switchedOff('full recompute')) return;
    try {
      const summary = await this.correlation.recomputeAll((msg) => {
        this.logger.debug(msg);
        return Promise.resolve();
      });
      this.logger.log(
        `Correlation full recompute completed: ${formatSummary(summary)}`,
      );
    } catch (error) {
      if (error instanceof DuplicateDetectionOffException) {
        this.logger.debug(
          'Duplicate detection turned off during full recompute; stopped.',
        );
        return;
      }
      throw error;
    }
  }

  async runCaseAction(input: CaseActionInput): Promise<CaseActionResult> {
    const assetIds = [...new Set(input.assetIds)].filter(Boolean);
    if (assetIds.length === 0) throw new Error('No assets selected.');

    const known = await this.correlation.existingAssetIds(assetIds);
    if (known.length === 0) {
      throw new Error(
        `None of the ${assetIds.length} selected asset id(s) exist, so there is nothing to build an incident from.`,
      );
    }

    let caseId = input.caseId ?? null;
    let caseTitle: string;
    let created = false;
    if (caseId) {
      const existing = await this.cases.findOne(caseId);
      if (!existing) throw new Error(`Case ${caseId} not found.`);
      caseTitle = existing.title;
    } else {
      const newCase = await this.cases.create({
        title: input.title?.trim() || 'Correlated assets',
        description: input.description?.trim() || undefined,
        severity: input.severity ?? undefined,
      });
      caseId = newCase.id;
      caseTitle = newCase.title;
      created = true;
    }

    let assetsAdded = 0;
    for (const entityId of assetIds) {
      try {
        await this.cases.addEvidence(caseId, {
          entityType: 'asset',
          entityId,
        });
        assetsAdded++;
      } catch (err) {
        this.logger.debug(
          `addEvidence skipped for ${entityId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    let findingsAttached = 0;
    if (input.attachFindings) {
      const findingIds = await this.correlation.findingIdsForAssets(assetIds);
      if (findingIds.length > 0) {
        const res = await this.cases.attachFindings(caseId, { findingIds });
        findingsAttached = res.attached;
      }
    }

    return { caseId, caseTitle, created, assetsAdded, findingsAttached };
  }
}

function formatSummary(s: {
  assetsProcessed: number;
  valuesIndexed: number;
  relatedPairs: number;
  duplicatePairs: number;
  identicalGroups: number;
  identicalPairs: number;
  clustersTouched: number;
  topMatch: { weighted: number; reasons: string[] } | null;
}): string {
  const parts = [
    `fingerprinted ${s.assetsProcessed} asset(s) (${s.valuesIndexed} values)`,
    `${s.duplicatePairs} duplicate pair(s)`,
    `${s.relatedPairs} related pair(s)`,
  ];
  if (s.identicalGroups > 0) {
    parts.push(
      `${s.identicalGroups} byte-identical group(s) (${s.identicalPairs} link(s))`,
    );
  }
  parts.push(`${s.clustersTouched} cluster(s) touched`);
  if (s.topMatch) {
    parts.push(
      `top match ${Math.round(s.topMatch.weighted * 100)}% (${s.topMatch.reasons.join(', ')})`,
    );
  }
  return parts.join('; ');
}
