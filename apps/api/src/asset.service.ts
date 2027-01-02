import { productAssetIds } from './data-products/product-assets';
import {
  parseSchemes,
  schemeTermWhere,
  termLinkWhere,
} from './semantic/asset-meaning-filter';
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { ScanTagsService, type ScanTag } from './tags/scan-tags.service';
import { storedTagProblems, TagProblems } from './tags/tag-problems';
import {
  governanceAssetSql,
  governanceAssetWhere,
} from './governance/governance-filter';
import { clsPerson } from './governance/cls-person';
import { columnsOf } from './governance/governance-columns.service';
import { redactDeepStrings } from './cli-runner/runner-error-safety';
import {
  Asset,
  Prisma,
  AssetType,
  AssetStatus,
  DetectorType,
  FindingStatus,
  RunnerAssetChangeType,
  RunnerAssetStatus,
  Severity,
  TextExtractionStatus,
  SemanticLinkMethod,
} from '@prisma/client';
import {
  assertKnownTermKeys,
  ensureTermSnapshot,
  resolveTermKeys,
} from './semantic/term-snapshot';
import { generateDetectionIdentity } from './utils/detection-identity';
import { heapOverThreshold } from './utils/heap-guard';
import { computeScopeFingerprint } from './utils/scope-fingerprint';
import { assertKnownAssetSearchKeys } from './utils/asset-search-keys';
import {
  CUSTOM_KEY_PREFIX,
  configuredDetectorKeysFromConfig,
  describeDetectorKey,
  findingDetectorConfigKey,
  orphanedDetectorWhere,
} from './utils/detector-config-keys';
import { HistoryEventType } from './types/finding-history.types';
import {
  historyColumn,
  historyEntryForStorage,
  historyForStorage,
  lastEntry,
  lastEntryOfType,
} from './types/finding-history';
import {
  SearchAssetsRequestDto,
  SearchAssetsSortBy,
} from './dto/search-assets-request.dto';
import { SearchAssetsChartsRequestDto } from './dto/search-assets-charts-request.dto';
import { SearchAssetsChartsResponseDto } from './dto/search-assets-charts-response.dto';
import { CustomDetectorExtractionsService } from './custom-detector-extractions.service';
import { CustomDetectorsService } from './custom-detectors.service';
import {
  embeddingContentHash,
  normalizeEmbeddingText,
} from './embedding/embedding-text';
import { chooseMatch, type AssetMatch } from './embedding/chunk-lexical';
import { fuseHybridRanks } from './embedding/hybrid-rank';
import { EmbeddingService } from './embedding/embedding.service';
import { QueryEmbeddingService } from './embedding/query-embedding.service';
import { EmbeddingQueueService } from './embedding/embedding-queue.service';
import { SemanticSearchMode } from './dto/search-findings-request.dto';
import { InquiryMatchingService } from './matching/inquiry-matching.service';
import { CorrelationJobScheduler } from './correlation/correlation-job-scheduler.service';
import { EntitiesService, declaredEntityOf } from './entities/entities.service';
import { FindingStatsScheduler } from './stats/finding-stats-scheduler.service';
import { FindingStatsService } from './stats/finding-stats.service';
import { citedFindingIds as citedFindingIdsForSource } from './utils/cited-findings';
import {
  metadataPredicatePrisma,
  parseMetadataWhere,
} from './assets/asset-metadata-predicate';
import { GraphService } from './graph.service';
import { tryNormalizeUrn } from './graph/urn';
import {
  preserveDiscoveryMetadata,
  shouldPreserveSourcePermissions,
  stableMetadataEqual,
} from './assets/keep-file-columns';
import { tabularColumnsOf, withTabularColumns } from './utils/tabular-columns';
import { sourceIdFilter, sourcesShownFor } from './workflows/stored-results';

/**
 * Maps a run's per-asset change_type onto the asset-level status enum so a
 * single asset reports the same outcome the run summary counts (R-11). CREATED
 * has no direct AssetStatus member — a newly created asset's status is NEW.
 */
const CHANGE_TYPE_TO_ASSET_STATUS: Record<RunnerAssetChangeType, AssetStatus> =
  {
    [RunnerAssetChangeType.CREATED]: AssetStatus.NEW,
    [RunnerAssetChangeType.UPDATED]: AssetStatus.UPDATED,
    [RunnerAssetChangeType.UNCHANGED]: AssetStatus.UNCHANGED,
    [RunnerAssetChangeType.DELETED]: AssetStatus.DELETED,
  };

/**
 * Batch size for the existing-finding lookup during ingestion. A single parquet
 * page can carry ~9k detections, and one `IN` list that long produces a query
 * Postgres plans poorly and Prisma serialises expensively — chunk it.
 */
const EXISTING_FINDING_LOOKUP_CHUNK = 1000;

/** Findings per update when the system resolves many at once (see call site). */
const FINDING_RESOLVE_CHUNK = 5000;

/** Rows per `createMany` when inserting new findings (see call site). */
const FINDING_CREATE_CHUNK = 500;

/** Assets per prior-row lookup during ingestion (see call site). */
const EXISTING_ASSET_LOOKUP_CHUNK = 1000;

/** Distinct relationship errors kept on a run record. */
const RELATIONSHIP_ERROR_CAP = 5;

/** Per-error truncation, so one huge traceback cannot bloat the run row. */
const RELATIONSHIP_ERROR_MAX_CHARS = 500;

/** Duplicate asset ids named individually in a rejected bulk-ingest payload. */
const DUPLICATE_REPORT_CAP = 5;

/** Orphaned findings per page in the removed-detector cleanup (see call site). */
const REMOVED_DETECTOR_PAGE_SIZE = 1000;

/** Findings returned by default for "what points at this asset" (field report P12). */
const DEFAULT_REFERENCING_FINDINGS_LIMIT = 50;

/**
 * Incoming edges read before the panel gives up and says it is truncated.
 *
 * A hub asset can be referenced by thousands of others — one GENESIS table fed
 * ~900 assets (P13) — and this is a side panel, not an export.
 */
const REFERENCING_ASSET_SCAN_LIMIT = 500;

const findingForAssetSelect = {
  id: true,
  detectionIdentity: true,
  assetId: true,
  sourceId: true,
  runnerId: true,
  detectorType: true,
  customDetectorId: true,
  customDetectorKey: true,
  customDetectorName: true,
  findingType: true,
  category: true,
  severity: true,
  confidence: true,
  matchedContent: true,
  redactedContent: true,
  contextBefore: true,
  contextAfter: true,
  location: true,
  metadata: true,
  status: true,
  resolutionReason: true,
  detectedAt: true,
  firstDetectedAt: true,
  lastDetectedAt: true,
  resolvedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.FindingSelect;

type NormalizedAsset = Omit<Asset, 'links' | 'metadata'> & {
  links: string[];
  metadata?: Record<string, unknown>;
};

type RawFindingForAssetListItem = Prisma.FindingGetPayload<{
  select: typeof findingForAssetSelect;
}>;

type NormalizedFindingLocation = {
  path: string;
  description?: string;
};

type FindingForAssetListItem = Omit<
  RawFindingForAssetListItem,
  | 'confidence'
  | 'runnerId'
  | 'redactedContent'
  | 'contextBefore'
  | 'contextAfter'
  | 'location'
  | 'metadata'
  | 'resolutionReason'
  | 'firstDetectedAt'
  | 'lastDetectedAt'
  | 'resolvedAt'
  | 'customDetectorId'
  | 'customDetectorKey'
  | 'customDetectorName'
> & {
  confidence: number;
  runnerId?: string;
  customDetectorId?: string;
  customDetectorKey?: string;
  customDetectorName?: string;
  redactedContent?: string;
  contextBefore?: string;
  contextAfter?: string;
  location?: NormalizedFindingLocation;
  metadata?: Record<string, unknown>;
  resolutionReason?: string;
  firstDetectedAt?: Date;
  lastDetectedAt?: Date;
  resolvedAt?: Date;
};

type RawChartsTotals = {
  totalAssets?: number | string | null;
  newAssets?: number | string | null;
  updatedAssets?: number | string | null;
  unchangedAssets?: number | string | null;
};

type RawChartsTopAsset = {
  assetId: string;
  assetName: string;
  sourceId?: string | null;
  findingsCount: number | string;
  severityScore: number | string;
};

type RawChartsTopSource = {
  sourceId: string;
  sourceName: string;
  assetCount: number | string;
};

type RawAssetsChartsQueryRow = {
  totals: RawChartsTotals | string | null;
  topAssetsByFindings: RawChartsTopAsset[] | string | null;
  topSourcesByAssetVolume: RawChartsTopSource[] | string | null;
};

@Injectable()
export class AssetService {
  private readonly logger = new Logger(AssetService.name);

  constructor(
    private prisma: PrismaService,
    private readonly customDetectorExtractionsService: CustomDetectorExtractionsService,
    private readonly embeddings: EmbeddingService,
    private readonly queryEmbeddings: QueryEmbeddingService,
    @Optional() private readonly embeddingQueue?: EmbeddingQueueService,
    // Both optional: they exist only to protect and repair around a detector
    // leaving a config. Without them the service falls back to its previous
    // behaviour rather than failing to construct.
    @Optional() private readonly inquiryMatching?: InquiryMatchingService,
    @Optional() private readonly correlationJobs?: CorrelationJobScheduler,
    @Optional() private readonly statsJobs?: FindingStatsScheduler,
    @Optional() private readonly stats?: FindingStatsService,
    // Optional like its neighbours, and a *value* import above rather than a
    // type-only one: a type-only import of an injected class makes Nest inject
    // undefined, which would silently stop cross-system lineage from stitching.
    @Optional() private readonly graph?: GraphService,
    // TAG detectors are deliberately unselectable on a source, so the stored
    // config can never name them. Without this the removed-detector cleanup
    // below resolves every TAG finding at the end of the run that created it.
    @Optional() private readonly customDetectors?: CustomDetectorsService,
    // Sources that declare entities with the records they ingest (G5 R12).
    @Optional() private readonly entities?: EntitiesService,
    // Tags notebooks set. Optional for the same reason as its neighbours.
    @Optional() private readonly scanTags?: ScanTagsService,
  ) {}

  private async assertSourceAndRunner(sourceId: string, runnerId: string) {
    const source = await this.prisma.source.findUnique({
      where: { id: sourceId },
    });

    if (!source) {
      throw new NotFoundException(`Source with ID ${sourceId} not found`);
    }

    const runner = await this.prisma.runner.findUnique({
      where: { id: runnerId },
    });

    if (!runner) {
      throw new NotFoundException(`Runner with ID ${runnerId} not found`);
    }

    if (runner.sourceId !== sourceId) {
      throw new BadRequestException(
        `Runner ${runnerId} does not belong to source ${sourceId}`,
      );
    }

    return { source, runner };
  }

  /**
   * The persisted asset type is the catalog asset kind (file, image, page,
   * comment, table, ...). Prefer `asset_kind`; fall back to the content type
   * string for older payloads. Free-form lowercase string (no enum).
   */
  private normalizeAssetKind(assetKind: unknown, assetType: unknown): string {
    const candidate =
      typeof assetKind === 'string' && assetKind.trim()
        ? assetKind
        : typeof assetType === 'string' && assetType.trim()
          ? assetType
          : 'other';
    return candidate.trim().toLowerCase();
  }

  private normalizeLinks(value: unknown): string[] {
    if (!Array.isArray(value)) {
      return [];
    }

    return value
      .map((entry) => String(entry).trim())
      .filter((entry) => entry.length > 0);
  }

  /**
   * Accepts the source-supplied `metadata` object and returns it for JSONB
   * persistence, or `undefined` when absent/invalid so existing values are
   * preserved on update (never overwritten with null).
   */
  private normalizeMetadata(value: unknown): Prisma.InputJsonValue | undefined {
    if (value != null && typeof value === 'object' && !Array.isArray(value)) {
      return value;
    }
    return undefined;
  }

  /**
   * Extract the scan-cache state the CLI wants persisted for this asset.
   *
   * Returns undefined when the payload carries none, so the Phase 1 discovery
   * stub — which is sent before anything has been scanned — leaves the stored
   * state untouched rather than erasing the evidence a later run depends on.
   *
   * The state replaces rather than merges: only the CLI knows which detectors
   * errored this run and must therefore be dropped so they retry next time.
   */
  private normalizeScanCache(
    asset: Record<string, any>,
    scopeFingerprint?: string,
  ):
    | { scanCache: Prisma.InputJsonValue; contentHash: string | null }
    | undefined {
    const state = asset?.scan_cache;
    if (state == null || typeof state !== 'object' || Array.isArray(state)) {
      return undefined;
    }
    const contentHash = (state as Record<string, unknown>).content_hash;
    // Bind the reusable state to the immutable facts of the completed payload.
    // Asset.checksum/scopeFingerprint are updated by the discovery stub before
    // phase 2 succeeds and therefore cannot serve as completion evidence.
    const normalizedState = {
      ...(state as Record<string, unknown>),
      completed_checksum: String(asset.checksum),
      ...(scopeFingerprint ? { scope_fingerprint: scopeFingerprint } : {}),
    } as Prisma.InputJsonValue;
    return {
      scanCache: normalizedState,
      contentHash: typeof contentHash === 'string' ? contentHash : null,
    };
  }

  /** Read-side: coerce a JSONB column into a plain object for response DTOs. */
  private metadataRecord(value: unknown): Record<string, unknown> | undefined {
    if (value != null && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return undefined;
  }

  /**
   * Extract the CLI's per-detector outcomes from an incoming asset payload.
   *
   * Returns undefined (rather than an empty array) when the payload carries
   * none, so an older CLI — or a streaming stub sent before detectors run —
   * leaves any previously recorded outcomes untouched instead of erasing them.
   */
  private normalizeDetectorOutcomes(
    asset: Record<string, any>,
  ): Prisma.InputJsonValue | undefined {
    const outcomes = asset?.scan_stats?.detector_outcomes;
    if (!Array.isArray(outcomes) || outcomes.length === 0) return undefined;

    const normalized = outcomes
      .filter((o) => o && typeof o === 'object' && o.detector_type && o.status)
      .map((o) => ({
        detector_type: String(o.detector_type).toUpperCase(),
        custom_detector_key:
          typeof o.custom_detector_key === 'string'
            ? o.custom_detector_key
            : null,
        status: String(o.status).toUpperCase() === 'OK' ? 'OK' : 'ERROR',
        ...(typeof o.error === 'string' ? { error: o.error } : {}),
      }));

    return normalized.length > 0 ? normalized : undefined;
  }

  /**
   * Whether the CLI reported this asset as having yielded no text.
   *
   * Undefined (rather than false) when the payload carries no scan_stats — a
   * streaming stub, or an older CLI — so a stub pass cannot overwrite the real
   * pass's answer with a guess.
   */
  private normalizeEmptyText(asset: Record<string, any>): boolean | undefined {
    const value = asset?.scan_stats?.empty_text;
    return typeof value === 'boolean' ? value : undefined;
  }

  private normalizeTextExtractionStatus(
    asset: Record<string, any>,
  ): TextExtractionStatus | undefined {
    const value = asset?.scan_stats?.text_extraction_status;
    const allowed = new Set([
      'NOT_APPLICABLE',
      'EXTRACTED',
      'EMPTY',
      'ENGINE_UNAVAILABLE',
      'ZERO_FRAMES',
      'FAILED',
    ]);
    const normalized = typeof value === 'string' ? value.toUpperCase() : '';
    return allowed.has(normalized)
      ? (normalized as TextExtractionStatus)
      : undefined;
  }

  /**
   * Record what the scan cache saved on this run.
   *
   * Silently ignored when the CLI reported nothing, so runs from a CLI that
   * predates the cache leave the counters at zero rather than failing.
   */
  async recordScanCacheSavings(
    runnerId: string,
    savings: { assetsSkippedCached?: number; detectorRunsSkipped?: number },
  ): Promise<void> {
    const assetsSkippedCached = Number(savings.assetsSkippedCached);
    const detectorRunsSkipped = Number(savings.detectorRunsSkipped);
    const data: Prisma.RunnerUpdateInput = {};
    if (Number.isFinite(assetsSkippedCached) && assetsSkippedCached >= 0) {
      data.assetsSkippedCached = Math.trunc(assetsSkippedCached);
    }
    if (Number.isFinite(detectorRunsSkipped) && detectorRunsSkipped >= 0) {
      data.detectorRunsSkipped = Math.trunc(detectorRunsSkipped);
    }
    if (Object.keys(data).length === 0) return;

    await this.prisma.runner.update({ where: { id: runnerId }, data });
  }

  /**
   * Record what happened to this run's lineage.
   *
   * Kept separate from the finalize transaction on purpose: the counts are
   * reported by the CLI and must land even when the retirement pass below
   * returns early (which it does for every sampling strategy but ALL). A run
   * whose connector lost its edges is degraded regardless of how it sampled.
   *
   * Errors are truncated so a long scan that failed the same way on every pass
   * cannot grow the run record without bound.
   */
  async recordRelationshipOutcome(
    runnerId: string,
    outcome: {
      relationshipsEmitted?: number;
      relationshipsFailed?: number;
      relationshipsLost?: number;
      relationshipsDropped?: number;
      relationshipErrors?: string[];
    },
  ): Promise<{ failed: number; lost: number; errors: string[] }> {
    const count = (value: unknown): number | undefined => {
      const parsed = Number(value);
      if (!Number.isFinite(parsed) || parsed < 0) return undefined;
      return Math.trunc(parsed);
    };

    const relationshipsEmitted = count(outcome.relationshipsEmitted);
    const relationshipsFailed = count(outcome.relationshipsFailed);
    const relationshipsLost = count(outcome.relationshipsLost);
    const relationshipsDropped = count(outcome.relationshipsDropped);
    const errors = (
      Array.isArray(outcome.relationshipErrors)
        ? outcome.relationshipErrors
        : []
    )
      .filter((e): e is string => typeof e === 'string' && e.length > 0)
      .slice(0, RELATIONSHIP_ERROR_CAP)
      .map((e) => e.slice(0, RELATIONSHIP_ERROR_MAX_CHARS));

    const data: Prisma.RunnerUpdateInput = {};
    if (relationshipsEmitted !== undefined)
      data.relationshipsEmitted = relationshipsEmitted;
    if (relationshipsFailed !== undefined)
      data.relationshipsFailed = relationshipsFailed;
    if (relationshipsLost !== undefined)
      data.relationshipsLost = relationshipsLost;
    if (relationshipsDropped !== undefined)
      data.relationshipsDropped = relationshipsDropped;

    if (Object.keys(data).length > 0) {
      await this.prisma.runner.update({ where: { id: runnerId }, data });
    }

    return {
      failed: relationshipsFailed ?? 0,
      lost: relationshipsLost ?? 0,
      errors,
    };
  }

  /** What went wrong with tags in this run, in words, for the scan page. */
  async recordTagProblems(runnerId: string, sent: unknown): Promise<void> {
    // Names and values come from a notebook, so they are scrubbed like errors.
    const problems = redactDeepStrings(
      storedTagProblems(sent),
    ) as Prisma.InputJsonValue[];
    if (!problems.length) return;
    await this.prisma.runner.update({
      where: { id: runnerId },
      data: { tagProblems: problems },
    });
  }

  /**
   * Build the set of (detector, asset) pairs this run may resolve findings for.
   *
   * Keys are `assetHash|DETECTOR_TYPE|customKey`. Membership means the detector
   * completed on that asset, so a finding it did not re-report is genuinely
   * gone. Absence means the detector crashed, never ran, or predates outcome
   * reporting — in every one of those cases its silence proves nothing and its
   * findings must be left alone.
   */
  private buildResolutionManifest(
    runnerAssets: { assetHash: string; detectorOutcomes: unknown }[],
  ): Set<string> {
    const manifest = new Set<string>();
    for (const { assetHash, detectorOutcomes } of runnerAssets) {
      if (!Array.isArray(detectorOutcomes)) continue;
      for (const outcome of detectorOutcomes) {
        if (!outcome || typeof outcome !== 'object') continue;
        const { detector_type, custom_detector_key, status } =
          outcome as Record<string, unknown>;
        if (status !== 'OK' || typeof detector_type !== 'string') continue;
        manifest.add(
          this.resolutionKey(
            assetHash,
            detector_type,
            typeof custom_detector_key === 'string'
              ? custom_detector_key
              : null,
          ),
        );
      }
    }
    return manifest;
  }

  private resolutionKey(
    assetHash: string,
    detectorType: string,
    customDetectorKey: string | null,
  ): string {
    return `${assetHash}|${detectorType.toUpperCase()}|${customDetectorKey ?? ''}`;
  }

  /**
   * A where-clause matching rows this run may overwrite with `incoming`.
   *
   * A run reports the strongest thing it did to an asset: creating it outranks
   * updating it, which outranks leaving it alone. Nothing-recorded-yet (null)
   * is always overwritable — and must be matched explicitly, since SQL's
   * `IN (NULL, …)` never matches a NULL row.
   */
  private overwritableChangeType(
    incoming: Exclude<RunnerAssetChangeType, 'DELETED'>,
  ): Prisma.RunnerAssetWhereInput {
    const ORDER = [
      RunnerAssetChangeType.UNCHANGED,
      RunnerAssetChangeType.UPDATED,
      RunnerAssetChangeType.CREATED,
    ];
    const rank = ORDER.indexOf(incoming);
    const weaker = rank <= 0 ? [] : ORDER.slice(0, rank);
    return {
      OR: [
        { changeType: null },
        ...(weaker.length > 0 ? [{ changeType: { in: weaker } }] : []),
      ],
    };
  }

  private normalizeBoolean(value: unknown): boolean {
    if (typeof value === 'boolean') {
      return value;
    }

    if (typeof value === 'number') {
      return value === 1;
    }

    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      return normalized === 'true' || normalized === '1';
    }

    return false;
  }

  private normalizeSortOrder(value: unknown): Prisma.SortOrder {
    if (typeof value === 'string' && value.toUpperCase() === 'ASC') {
      return 'asc';
    }

    return 'desc';
  }

  private normalizeSortBy(value: unknown): SearchAssetsSortBy | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }

    const normalized = value.trim().toUpperCase();
    if (!normalized) {
      return undefined;
    }

    if (
      !Object.values(SearchAssetsSortBy).includes(
        normalized as SearchAssetsSortBy,
      )
    ) {
      return undefined;
    }

    return normalized as SearchAssetsSortBy;
  }

  private buildSearchAssetsOrderBy(params: {
    sortBy?: unknown;
    sortOrder?: unknown;
  }): Prisma.AssetOrderByWithRelationInput[] {
    const normalizedSortBy = this.normalizeSortBy(params.sortBy);
    if (!normalizedSortBy) {
      return [
        { lastScannedAt: { sort: 'desc', nulls: 'last' } },
        { updatedAt: 'desc' },
      ];
    }

    const direction = this.normalizeSortOrder(params.sortOrder);

    let primary: Prisma.AssetOrderByWithRelationInput;
    switch (normalizedSortBy) {
      case SearchAssetsSortBy.NAME:
        primary = { name: direction };
        break;
      case SearchAssetsSortBy.SOURCE_ID:
        primary = { sourceId: direction };
        break;
      case SearchAssetsSortBy.ASSET_TYPE:
        primary = { assetType: direction };
        break;
      case SearchAssetsSortBy.STATUS:
        primary = { status: direction };
        break;
      case SearchAssetsSortBy.UPDATED_AT:
        primary = { updatedAt: direction };
        break;
      case SearchAssetsSortBy.CREATED_AT:
        primary = { createdAt: direction };
        break;
      case SearchAssetsSortBy.LAST_SCANNED_AT:
      default:
        primary = { lastScannedAt: { sort: direction, nulls: 'last' } };
        break;
    }

    const withStableFallback: Prisma.AssetOrderByWithRelationInput[] = [
      primary,
    ];

    if (!('updatedAt' in primary)) {
      withStableFallback.push({ updatedAt: 'desc' });
    }

    withStableFallback.push({ id: 'asc' });

    return withStableFallback;
  }

  private normalizeDate(value: unknown): Date | undefined {
    if (value === null || value === undefined) {
      return undefined;
    }

    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value;
    }

    if (typeof value !== 'string' && typeof value !== 'number') {
      return undefined;
    }

    const candidate = new Date(value);
    if (Number.isNaN(candidate.getTime())) {
      return undefined;
    }

    return candidate;
  }

  private normalizeChartLimit(
    value: unknown,
    defaultValue: number,
    maxValue: number,
  ): number {
    const numericValue =
      typeof value === 'number' ? value : Number(value ?? defaultValue);
    if (!Number.isFinite(numericValue)) {
      return defaultValue;
    }

    return Math.min(maxValue, Math.max(1, Math.trunc(numericValue)));
  }

  private toInt(value: unknown): number {
    const numericValue =
      typeof value === 'number'
        ? value
        : typeof value === 'bigint'
          ? Number(value)
          : Number(value ?? 0);

    if (!Number.isFinite(numericValue)) {
      return 0;
    }

    return Math.trunc(numericValue);
  }

  private parseJsonField<T>(value: unknown, fallback: T): T {
    if (value === null || value === undefined) {
      return fallback;
    }

    if (typeof value === 'string') {
      try {
        return JSON.parse(value) as T;
      } catch {
        return fallback;
      }
    }

    return value as T;
  }

  private severityFromScore(score: number): Severity {
    switch (score) {
      case 5:
        return Severity.CRITICAL;
      case 4:
        return Severity.HIGH;
      case 3:
        return Severity.MEDIUM;
      case 2:
        return Severity.LOW;
      default:
        return Severity.INFO;
    }
  }

  private normalizeFindingLocation(
    value: Prisma.JsonValue | null,
  ): NormalizedFindingLocation | undefined {
    if (!value || Array.isArray(value) || typeof value !== 'object') {
      return undefined;
    }

    const record = value as Record<string, unknown>;

    if (typeof record.path !== 'string' || record.path.trim().length === 0) {
      return undefined;
    }

    const location: NormalizedFindingLocation = {
      path: record.path.trim(),
    };

    if (
      typeof record.description === 'string' &&
      record.description.trim().length > 0
    ) {
      location.description = record.description.trim();
    }

    return location;
  }

  private normalizeSourceTypes(value: unknown): AssetType[] | undefined {
    const rawValues = Array.isArray(value)
      ? value
      : typeof value === 'string'
        ? value
            .split(',')
            .map((entry) => entry.trim())
            .filter(Boolean)
        : [];

    const normalized = rawValues
      .map((entry) => String(entry).trim().toUpperCase())
      .filter((entry): entry is AssetType =>
        Object.values(AssetType).includes(entry as AssetType),
      );

    if (normalized.length === 0) {
      return undefined;
    }

    return Array.from(new Set(normalized));
  }

  private normalizeStringArray(
    value: unknown,
    options?: { uppercase?: boolean },
  ): string[] | undefined {
    const values = Array.isArray(value)
      ? value
      : typeof value === 'string'
        ? value.split(',')
        : [];

    const normalized = values
      .map((entry) => String(entry).trim())
      .filter(Boolean)
      .map((entry) => (options?.uppercase ? entry.toUpperCase() : entry));

    if (normalized.length === 0) {
      return undefined;
    }

    return Array.from(new Set(normalized));
  }

  private normalizeEnumArray<TEnum extends string>(
    value: unknown,
    enumValues: readonly TEnum[],
  ): TEnum[] | undefined {
    const normalized = this.normalizeStringArray(value, { uppercase: true });
    if (!normalized) {
      return undefined;
    }

    const filtered = normalized.filter((entry): entry is TEnum =>
      enumValues.includes(entry as TEnum),
    );

    if (filtered.length === 0) {
      return undefined;
    }

    return Array.from(new Set(filtered));
  }

  private buildFindingWhere(params: {
    detectorType?: unknown;
    customDetectorKey?: unknown;
    findingType?: unknown;
    category?: unknown;
    severity?: unknown;
    status?: unknown;
    includeResolved?: unknown;
    detectionIdentity?: unknown;
    firstDetectedAfter?: unknown;
    lastDetectedBefore?: unknown;
    runnerId?: unknown;
  }): Prisma.FindingWhereInput {
    const where: Prisma.FindingWhereInput = {};

    const detectorTypes = this.normalizeEnumArray(
      params.detectorType,
      Object.values(DetectorType),
    );
    if (detectorTypes) {
      where.detectorType = { in: detectorTypes };
    }

    const customDetectorKeys = this.normalizeStringArray(
      params.customDetectorKey,
    );
    if (customDetectorKeys) {
      where.customDetectorKey = { in: customDetectorKeys };
    }

    const findingTypes = this.normalizeStringArray(params.findingType);
    if (findingTypes) {
      where.findingType = { in: findingTypes };
    }

    const categories = this.normalizeStringArray(params.category);
    if (categories) {
      where.category = { in: categories };
    }

    const severities = this.normalizeEnumArray(
      params.severity,
      Object.values(Severity),
    );
    if (severities) {
      where.severity = { in: severities };
    }

    const statuses = this.normalizeEnumArray(
      params.status,
      Object.values(FindingStatus),
    );
    if (statuses) {
      where.status = { in: statuses };
    }

    const includeResolved = this.normalizeBoolean(params.includeResolved);
    if (!includeResolved && !where.status) {
      where.status = { not: FindingStatus.RESOLVED };
    }

    const detectionIdentities = this.normalizeStringArray(
      params.detectionIdentity,
    );
    if (detectionIdentities) {
      where.detectionIdentity = { in: detectionIdentities };
    }

    const runnerIds = this.normalizeStringArray(params.runnerId);
    if (runnerIds) {
      where.runnerId = { in: runnerIds };
    }

    const firstDetectedAfter = this.normalizeDate(params.firstDetectedAfter);
    if (firstDetectedAfter) {
      where.firstDetectedAt = { gte: firstDetectedAfter };
    }

    const lastDetectedBefore = this.normalizeDate(params.lastDetectedBefore);
    if (lastDetectedBefore) {
      where.lastDetectedAt = { lte: lastDetectedBefore };
    }

    return where;
  }

  private hasActiveFindingFilters(params: {
    detectorType?: unknown;
    customDetectorKey?: unknown;
    findingType?: unknown;
    category?: unknown;
    severity?: unknown;
    status?: unknown;
    detectionIdentity?: unknown;
    firstDetectedAfter?: unknown;
    lastDetectedBefore?: unknown;
    runnerId?: unknown;
  }): boolean {
    return Boolean(
      this.normalizeEnumArray(params.detectorType, Object.values(DetectorType))
        ?.length ||
      this.normalizeStringArray(params.customDetectorKey)?.length ||
      this.normalizeStringArray(params.findingType)?.length ||
      this.normalizeStringArray(params.category)?.length ||
      this.normalizeEnumArray(params.severity, Object.values(Severity))
        ?.length ||
      this.normalizeEnumArray(params.status, Object.values(FindingStatus))
        ?.length ||
      this.normalizeStringArray(params.detectionIdentity)?.length ||
      this.normalizeStringArray(params.runnerId)?.length ||
      this.normalizeDate(params.firstDetectedAfter) ||
      this.normalizeDate(params.lastDetectedBefore),
    );
  }

  asset(
    assetWhereUniqueInput: Prisma.AssetWhereUniqueInput,
  ): Promise<Asset | null> {
    return this.prisma.asset.findUnique({
      where: assetWhereUniqueInput,
    });
  }

  /**
   * Findings recorded on OTHER assets that point at this one.
   *
   * An integrity check, a profile or a derived record is its own asset that
   * `references()` the thing it is about. On the Köln region page the Findings
   * tab therefore read "No findings found" while *Zensus-Rebasing: Köln*
   * (−74,346, −6.9%) pointed straight at it: an analyst looking at a district
   * could not see what was known about it without leaving the page (field
   * report P12).
   *
   * Only incoming asset→asset edges count. Following outgoing ones as well
   * would pull in everything a hub table feeds, which is the whole namespace
   * (P13); the asset's own findings are already on the Findings tab.
   */
  async listFindingsOnReferencingAssets(
    assetId: string,
    options?: { limit?: number },
  ): Promise<{
    assetId: string;
    referencingAssets: number;
    truncated: boolean;
    items: Array<{
      findingId: string;
      severity: Severity;
      status: FindingStatus;
      findingType: string;
      matchedContent: string | null;
      detectedAt: Date;
      viaAssetId: string;
      viaAssetName: string;
      relationType: string;
    }>;
  }> {
    const asset = await this.prisma.asset.findUnique({
      where: { id: assetId },
      select: { id: true },
    });
    if (!asset) throw new NotFoundException(`Asset ${assetId} not found`);

    const limit = Math.min(
      200,
      Math.max(1, Number(options?.limit ?? DEFAULT_REFERENCING_FINDINGS_LIMIT)),
    );

    // Bounded on purpose: a hub asset can be referenced by thousands of others
    // and this is a panel, not an export. `truncated` says when that happened.
    const edges = await this.prisma.edge.findMany({
      where: { toType: 'asset', toId: assetId, fromType: 'asset' },
      select: { fromId: true, relationType: true },
      take: REFERENCING_ASSET_SCAN_LIMIT + 1,
      orderBy: { createdAt: 'desc' },
    });
    const truncatedEdges = edges.length > REFERENCING_ASSET_SCAN_LIMIT;
    const relationByAsset = new Map<string, string>();
    for (const edge of edges.slice(0, REFERENCING_ASSET_SCAN_LIMIT)) {
      if (edge.fromId === assetId) continue;
      if (!relationByAsset.has(edge.fromId)) {
        relationByAsset.set(edge.fromId, edge.relationType);
      }
    }
    const referencingIds = [...relationByAsset.keys()];
    if (referencingIds.length === 0) {
      return {
        assetId,
        referencingAssets: 0,
        truncated: truncatedEdges,
        items: [],
      };
    }

    const findings = await this.prisma.finding.findMany({
      where: {
        assetId: { in: referencingIds },
        status: { not: FindingStatus.RESOLVED },
      },
      select: {
        id: true,
        assetId: true,
        severity: true,
        status: true,
        findingType: true,
        matchedContent: true,
        detectedAt: true,
        asset: { select: { name: true } },
      },
      // Worst first: the reason to look at this panel is to notice something.
      orderBy: [{ severity: 'asc' }, { detectedAt: 'desc' }],
      take: limit + 1,
    });

    return {
      assetId,
      referencingAssets: referencingIds.length,
      truncated: truncatedEdges || findings.length > limit,
      items: findings.slice(0, limit).map((finding) => ({
        findingId: finding.id,
        severity: finding.severity,
        status: finding.status,
        findingType: finding.findingType,
        matchedContent: finding.matchedContent,
        detectedAt: finding.detectedAt,
        viaAssetId: finding.assetId,
        viaAssetName: finding.asset?.name ?? finding.assetId,
        relationType: relationByAsset.get(finding.assetId) ?? 'REFERENCES',
      })),
    };
  }

  async getAssetById(assetId: string): Promise<NormalizedAsset | null> {
    const asset = await this.prisma.asset.findUnique({
      where: { id: assetId },
    });

    if (!asset) {
      return null;
    }

    return {
      ...asset,
      status: await this.effectiveAssetStatus(asset),
      links: this.normalizeLinks(asset.links),
      metadata: this.metadataRecord(asset.metadata),
    };
  }

  /**
   * The status to report for a single asset. `Asset.status` is the asset's
   * *current* row state and can be stale for the very run that created it: the
   * CLI's two-pass ingest writes a CREATED asset, then the second pass sees an
   * identical checksum and flips the stored status to UNCHANGED — so a
   * first-seen asset ends up reporting UNCHANGED while the run summary correctly
   * reports assetsCreated (R-11). The run summary reads runner_assets.change_type,
   * which records what a run actually did and is never rewritten by a later run;
   * derive the reported status from that same per-run fact so the two views
   * agree. Falls back to the stored status when there is no runner_asset row
   * (e.g. rows written before change_type existed, or an asset never scanned).
   */
  private async effectiveAssetStatus(asset: {
    runnerId: string | null;
    hash: string;
    status: AssetStatus;
  }): Promise<AssetStatus> {
    if (!asset.runnerId) return asset.status;
    const runnerAsset = await this.prisma.runnerAsset.findUnique({
      where: {
        runnerId_assetHash: {
          runnerId: asset.runnerId,
          assetHash: asset.hash,
        },
      },
      select: { changeType: true },
    });
    if (!runnerAsset?.changeType) return asset.status;
    return CHANGE_TYPE_TO_ASSET_STATUS[runnerAsset.changeType];
  }

  assets(params: {
    skip?: number;
    take?: number;
    cursor?: Prisma.AssetWhereUniqueInput;
    where?: Prisma.AssetWhereInput;
    orderBy?: Prisma.AssetOrderByWithRelationInput;
  }): Promise<Asset[]> {
    const { skip, take, cursor, where, orderBy } = params;
    return this.prisma.asset.findMany({
      skip,
      take,
      cursor,
      where,
      orderBy,
    });
  }

  async listAssets(params: {
    skip?: number;
    limit?: number;
    search?: string;
    sourceId?: string;
    runnerId?: string;
    status?: AssetStatus[];
    sourceTypes?: AssetType[];
  }): Promise<{
    items: NormalizedAsset[];
    total: number;
    skip: number;
    limit: number;
  }> {
    const {
      skip = 0,
      limit = 50,
      search,
      sourceId,
      runnerId,
      status,
      sourceTypes,
    } = params;

    const rawSkip = typeof skip === 'number' ? skip : Number(skip ?? 0);
    const rawLimit = typeof limit === 'number' ? limit : Number(limit ?? 50);
    const safeSkip = Number.isFinite(rawSkip) ? Math.max(0, rawSkip) : 0;
    const safeLimit = Number.isFinite(rawLimit)
      ? Math.min(200, Math.max(1, rawLimit))
      : 50;

    const where: Prisma.AssetWhereInput = {};

    if (search?.trim()) {
      where.name = {
        contains: search.trim(),
        mode: 'insensitive',
      };
    }

    if (sourceId) {
      where.sourceId = sourceIdFilter(
        await sourcesShownFor(this.prisma, [sourceId]),
      );
    }

    if (runnerId) {
      where.runnerId = runnerId;
    }

    const normalizedStatuses = this.normalizeEnumArray(
      status,
      Object.values(AssetStatus),
    );
    if (normalizedStatuses && normalizedStatuses.length > 0) {
      where.status = { in: normalizedStatuses };
    }

    if (sourceTypes && sourceTypes.length > 0) {
      where.sourceType = { in: sourceTypes };
    }

    // Read-only pair: no transaction, so a busy pool degrades into a slightly
    // slower page instead of a P2028 failure.
    const [items, total] = await Promise.all([
      this.prisma.asset.findMany({
        where,
        skip: safeSkip,
        take: safeLimit,
        // The id breaks ties: one run stamps many assets with the same scan
        // time, and without a total order page N and page N+1 can share a
        // row while another is never returned.
        orderBy: [
          { lastScannedAt: { sort: 'desc', nulls: 'last' } },
          { updatedAt: 'desc' },
          { id: 'asc' },
        ],
      }),
      this.prisma.asset.count({ where }),
    ]);

    const normalizedItems = items.map((item) => ({
      ...item,
      links: this.normalizeLinks(item.links),
      metadata: this.metadataRecord(item.metadata),
    }));

    return {
      items: normalizedItems,
      total,
      skip: safeSkip,
      limit: safeLimit,
    };
  }

  /** `ids` of the asset filters: distinct, non-empty, at most 200; null when unset. */
  private assetIdsFilter(assetFilters: { ids?: unknown }): string[] | null {
    if (!Array.isArray(assetFilters.ids)) return null;
    const ids = [
      ...new Set(
        assetFilters.ids.filter(
          (id): id is string => typeof id === 'string' && id.trim() !== '',
        ),
      ),
    ].slice(0, 200);
    return ids.length ? ids : null;
  }

  /**
   * The schemas scanned assets live in, with how many each holds: the asset
   * list's schema filter. Answered from `(source_id, schema_name)`.
   */
  async assetSchemas(
    sourceId?: string,
  ): Promise<
    Array<{ sourceId: string; schema: string | null; count: number }>
  > {
    const rows = await this.prisma.asset.groupBy({
      by: ['sourceId', 'schemaName'],
      where: {
        sourceType: { not: AssetType.DATA_PRODUCT },
        ...(sourceId
          ? {
              sourceId: sourceIdFilter(
                await sourcesShownFor(this.prisma, [sourceId]),
              ),
            }
          : {}),
      },
      _count: { _all: true },
    });
    return rows
      .map((row) => ({
        sourceId: row.sourceId,
        schema: row.schemaName,
        count: row._count._all,
      }))
      .sort(
        (a, b) =>
          a.sourceId.localeCompare(b.sourceId) ||
          (a.schema === null ? 1 : 0) - (b.schema === null ? 1 : 0) ||
          (a.schema ?? '').localeCompare(b.schema ?? ''),
      );
  }

  /**
   * What `POST /search/assets` matches, as a Prisma where: the asset filters,
   * meaning, kind, dataset state, governance, and — when finding filters are
   * set or assets without findings are left out — the findings an asset must
   * have. The ranking and paging are the caller's. The Explore overview reads
   * the same set through it, so the map and the list never disagree.
   */
  async buildAssetSearchWhere(params: SearchAssetsRequestDto): Promise<{
    where: Prisma.AssetWhereInput;
    findingWhere?: Prisma.FindingWhereInput;
  }> {
    const assetFilters = params.assets ?? {};
    const findingFilters = params.findings ?? {};
    const options = params.options ?? {};
    const semantic = params.semantic;
    const semanticEnabled =
      Boolean(semantic?.query?.trim()) &&
      semantic?.mode !== SemanticSearchMode.OFF;
    const search = assetFilters.search;
    const sourceId = assetFilters.sourceId;
    const runnerId = assetFilters.runnerId;
    const assetStatus = assetFilters.status;
    const sourceTypes = assetFilters.sourceTypes;
    const excludeFindings = this.normalizeBoolean(options.excludeFindings);
    const includeAssetsWithoutFindings = this.normalizeBoolean(
      options.includeAssetsWithoutFindings,
    );
    const detectorType = findingFilters.detectorType;
    const customDetectorKey = findingFilters.customDetectorKey;
    const findingType = findingFilters.findingType;
    const category = findingFilters.category;
    const severity = findingFilters.severity;
    const status = findingFilters.status;
    const includeResolved = findingFilters.includeResolved;
    const detectionIdentity = findingFilters.detectionIdentity;
    const firstDetectedAfter = findingFilters.firstDetectedAfter;
    const lastDetectedBefore = findingFilters.lastDetectedBefore;
    const findingRunnerId = findingFilters.runnerId;

    const where: Prisma.AssetWhereInput = {};

    if (!semanticEnabled && typeof search === 'string' && search.trim()) {
      where.name = {
        contains: search.trim(),
        mode: 'insensitive',
      };
    }

    if (typeof sourceId === 'string' && sourceId.trim()) {
      where.sourceId = sourceIdFilter(
        await sourcesShownFor(this.prisma, [sourceId.trim()]),
      );
    }

    if (typeof runnerId === 'string' && runnerId.trim()) {
      where.runnerId = runnerId.trim();
    }

    // Only these assets: the assets page's starting points to explore.
    const ids = this.assetIdsFilter(assetFilters);
    if (ids) where.id = { in: ids };

    // Schemas; "" is an asset with none.
    const schemaWhere = assetSchemaWhere(assetFilters);
    if (schemaWhere) where.AND = [schemaWhere];

    const normalizedAssetStatuses = this.normalizeEnumArray(
      assetStatus,
      Object.values(AssetStatus),
    );
    if (normalizedAssetStatuses && normalizedAssetStatuses.length > 0) {
      where.status = { in: normalizedAssetStatuses };
    }

    const normalizedSourceTypes = this.normalizeSourceTypes(sourceTypes);
    if (normalizedSourceTypes && normalizedSourceTypes.length > 0) {
      where.sourceType = { in: normalizedSourceTypes };
    }

    // Equality only here: see metadataPredicatePrisma for why ranges are not.
    const metadataPredicates = parseMetadataWhere(
      (assetFilters as { metadata?: unknown }).metadata,
      { operators: ['eq', 'in'] },
    );
    if (metadataPredicates.length > 0) {
      const predicates = metadataPredicatePrisma(metadataPredicates);
      where.AND = [
        ...(Array.isArray(where.AND)
          ? where.AND
          : where.AND
            ? [where.AND]
            : []),
        ...(Array.isArray(predicates) ? predicates : [predicates]),
      ];
    }

    const also = (condition: Prisma.AssetWhereInput) => {
      const { AND } = where;
      where.AND = [...(Array.isArray(AND) ? AND : AND ? [AND] : []), condition];
    };

    // Meaning (SL3 R7.5): a current link of any (or the given) method.
    const termKeys = (assetFilters as { term?: unknown }).term;
    if (Array.isArray(termKeys) && termKeys.length > 0) {
      const snapshot = await ensureTermSnapshot(this.prisma);
      const { termIds, unknown } = resolveTermKeys(
        snapshot,
        termKeys.map(String),
        Boolean(
          (assetFilters as { includeNarrower?: unknown }).includeNarrower,
        ),
      );
      assertKnownTermKeys(unknown);
      const rawMethods = (assetFilters as { meaningMethod?: unknown })
        .meaningMethod;
      const methods = Array.isArray(rawMethods)
        ? rawMethods.map((value) => String(value).toUpperCase())
        : [];
      const invalid = methods.filter(
        (method) =>
          !Object.values(SemanticLinkMethod).includes(
            method as SemanticLinkMethod,
          ),
      );
      if (invalid.length) {
        throw new BadRequestException(
          `meaningMethod is one of ${Object.values(SemanticLinkMethod).join(', ')}; got ${invalid.join(', ')}`,
        );
      }
      // A method is one of the asset's own links; without one, the terms of
      // the Data Product a table belongs to count as well.
      if (methods.length) {
        where.assetTerms = {
          some: {
            termId: { in: termIds },
            goneAt: null,
            method: { in: methods as SemanticLinkMethod[] },
          },
        };
      } else {
        also(termLinkWhere({ id: { in: termIds } }));
      }
    }

    const schemes = parseSchemes((assetFilters as { scheme?: unknown }).scheme);
    if (schemes) also(termLinkWhere(schemeTermWhere(schemes)));

    const products = (assetFilters as { product?: unknown }).product;
    if (Array.isArray(products) && products.length > 0) {
      also({
        id: { in: await productAssetIds(this.prisma, products.map(String)) },
      });
    }

    // Raw scanned assets or Data Product Output Ports (RFC-DP-001).
    const kind = (assetFilters as { kind?: unknown }).kind;
    if (kind === 'raw') {
      where.sourceType = {
        ...(where.sourceType as object | undefined),
        not: AssetType.DATA_PRODUCT,
      };
    } else if (kind === 'data_product') {
      where.sourceType = AssetType.DATA_PRODUCT;
    }

    // Governance (GOV §5.6): owned or not, lifecycle, owner, steward.
    const governanceWhere = await governanceAssetWhere(
      this.prisma,
      assetFilters,
      clsPerson(),
    );
    if (governanceWhere) {
      where.AND = [
        ...(Array.isArray(where.AND)
          ? where.AND
          : where.AND
            ? [where.AND]
            : []),
        governanceWhere,
      ];
    }

    const findingWhere = excludeFindings
      ? undefined
      : this.buildFindingWhere({
          detectorType,
          customDetectorKey,
          findingType,
          category,
          severity,
          status,
          includeResolved,
          detectionIdentity,
          firstDetectedAfter,
          lastDetectedBefore,
          runnerId: findingRunnerId,
        });

    const hasActiveFindingFilters = this.hasActiveFindingFilters({
      detectorType,
      customDetectorKey,
      findingType,
      category,
      severity,
      status,
      detectionIdentity,
      firstDetectedAfter,
      lastDetectedBefore,
      runnerId: findingRunnerId,
    });

    if (
      findingWhere &&
      (!includeAssetsWithoutFindings || hasActiveFindingFilters)
    ) {
      where.findings = { some: findingWhere };
    }

    return { where, findingWhere };
  }

  async searchAssets(params: SearchAssetsRequestDto): Promise<{
    items: Array<{
      asset: NormalizedAsset;
      findings: FindingForAssetListItem[];
      match?: AssetMatch;
    }>;
    total: number;
    skip: number;
    limit: number;
    ranking?: { mode: string; query: string; explained: boolean };
  }> {
    // Fails closed like the findings search: an unrecognised key would widen
    // the result instead of narrowing it, and the caller would read the whole
    // corpus as the filtered answer.
    assertKnownAssetSearchKeys(params);
    const page = params.page ?? {};
    const options = params.options ?? {};
    const semantic = params.semantic;
    const semanticEnabled =
      Boolean(semantic?.query?.trim()) &&
      semantic?.mode !== SemanticSearchMode.OFF;

    const skip = page.skip ?? 0;
    const limit = page.limit ?? 50;
    const sortBy = page.sortBy;
    const sortOrder = page.sortOrder;
    const excludeFindings = this.normalizeBoolean(options.excludeFindings);

    const rawSkip = typeof skip === 'number' ? skip : Number(skip ?? 0);
    const rawLimit = typeof limit === 'number' ? limit : Number(limit ?? 50);
    const safeSkip = Number.isFinite(rawSkip) ? Math.max(0, rawSkip) : 0;
    const safeLimit = Number.isFinite(rawLimit)
      ? Math.min(200, Math.max(1, rawLimit))
      : 50;

    const orderBy = this.buildSearchAssetsOrderBy({ sortBy, sortOrder });
    const { where, findingWhere } = await this.buildAssetSearchWhere(params);

    let assets: Asset[];
    let total: number;
    // Semantic and hybrid hits: where in each asset the query matched best.
    const matchById = new Map<string, AssetMatch>();
    let ranking:
      { mode: string; query: string; explained: boolean } | undefined;
    if (semanticEnabled) {
      const query = semantic?.query.trim() as string;
      const scopeSourceId =
        // Several sources are held apart by `where` alone.
        typeof where.sourceId === 'string' ? where.sourceId : undefined;
      const vector =
        semantic?.mode === SemanticSearchMode.VECTOR
          ? await this.queryEmbeddings.embed(query)
          : await this.queryEmbeddings.embedIfAvailable(query);
      const semanticRows = vector
        ? await this.embeddings.semanticAssetIds(vector, 200, scopeSourceId)
        : [];
      const hybrid = semantic?.mode !== SemanticSearchMode.VECTOR;
      // The lexical half is two lists: the words of the question in the
      // passages of each asset, and the whole query in an asset's name.
      const passageHits = hybrid
        ? await this.embeddings.lexicalAssetIds(query, 200, scopeSourceId)
        : [];
      const nameHits = hybrid
        ? await this.prisma.asset.findMany({
            where: {
              AND: [where, { name: { contains: query, mode: 'insensitive' } }],
            },
            select: { id: true },
            take: 200,
            orderBy,
          })
        : [];
      const meaningById = new Map<
        string,
        { score: number; page: number | null; text: string | null }
      >();
      semanticRows.forEach((row) => {
        meaningById.set(row.id, {
          score: Number(row.score),
          page: row.page == null ? null : Number(row.page),
          text: row.text ?? null,
        });
      });
      const wordsById = new Map(passageHits.map((hit) => [hit.id, hit]));
      for (const id of new Set([...meaningById.keys(), ...wordsById.keys()])) {
        const match = chooseMatch(meaningById.get(id), wordsById.get(id));
        if (match) matchById.set(id, match);
      }
      const ranked = fuseHybridRanks(semanticRows, passageHits, nameHits);
      const permitted = ranked.length
        ? await this.prisma.asset.findMany({
            where: { AND: [where, { id: { in: ranked.map(([id]) => id) } }] },
            select: { id: true },
          })
        : [];
      const permittedSet = new Set(permitted.map((item) => item.id));
      const filteredRanked = ranked.filter(([id]) => permittedSet.has(id));
      const pageIds = filteredRanked
        .slice(safeSkip, safeSkip + safeLimit)
        .map(([id]) => id);
      const unordered = pageIds.length
        ? await this.prisma.asset.findMany({ where: { id: { in: pageIds } } })
        : [];
      const byId = new Map(unordered.map((asset) => [asset.id, asset]));
      assets = pageIds.flatMap((id) => {
        const asset = byId.get(id);
        return asset ? [asset] : [];
      });
      total = filteredRanked.length;
      ranking = {
        mode: vector
          ? (semantic?.mode ?? SemanticSearchMode.HYBRID)
          : 'lexical-fallback',
        query,
        explained: true,
      };
    } else {
      [assets, total] = await Promise.all([
        this.prisma.asset.findMany({
          where,
          skip: safeSkip,
          take: safeLimit,
          orderBy,
        }),
        this.prisma.asset.count({ where }),
      ]);
    }

    if (assets.length === 0) {
      return {
        items: [],
        total,
        skip: safeSkip,
        limit: safeLimit,
        ranking,
      };
    }

    if (excludeFindings) {
      return {
        items: assets.map((asset) => ({
          asset: {
            ...asset,
            links: this.normalizeLinks(asset.links),
            metadata: this.metadataRecord(asset.metadata),
          },
          findings: [],
          ...(matchById.has(asset.id)
            ? { match: matchById.get(asset.id) }
            : {}),
        })),
        total,
        skip: safeSkip,
        limit: safeLimit,
        ranking,
      };
    }

    const findings = await this.prisma.finding.findMany({
      where: {
        ...(findingWhere ?? {}),
        assetId: {
          in: assets.map((asset) => asset.id),
        },
      },
      orderBy: [
        { assetId: 'asc' },
        { lastDetectedAt: 'desc' },
        { detectedAt: 'desc' },
      ],
      select: findingForAssetSelect,
    });

    const findingsByAssetId = new Map<string, FindingForAssetListItem[]>();

    for (const finding of findings) {
      const normalizedFinding: FindingForAssetListItem = {
        ...finding,
        confidence: Number(finding.confidence),
        runnerId: finding.runnerId ?? undefined,
        customDetectorId: finding.customDetectorId ?? undefined,
        customDetectorKey: finding.customDetectorKey ?? undefined,
        customDetectorName: finding.customDetectorName ?? undefined,
        redactedContent: finding.redactedContent ?? undefined,
        contextBefore: finding.contextBefore ?? undefined,
        contextAfter: finding.contextAfter ?? undefined,
        location: this.normalizeFindingLocation(finding.location),
        metadata:
          finding.metadata != null &&
          typeof finding.metadata === 'object' &&
          !Array.isArray(finding.metadata)
            ? finding.metadata
            : undefined,
        resolutionReason: finding.resolutionReason ?? undefined,
        firstDetectedAt: finding.firstDetectedAt ?? undefined,
        lastDetectedAt: finding.lastDetectedAt ?? undefined,
        resolvedAt: finding.resolvedAt ?? undefined,
      };

      const existing = findingsByAssetId.get(finding.assetId);
      if (!existing) {
        findingsByAssetId.set(finding.assetId, [normalizedFinding]);
        continue;
      }

      existing.push(normalizedFinding);
    }

    return {
      items: assets.map((asset) => ({
        asset: {
          ...asset,
          links: this.normalizeLinks(asset.links),
          metadata: this.metadataRecord(asset.metadata),
        },
        findings: findingsByAssetId.get(asset.id) ?? [],
        ...(matchById.has(asset.id) ? { match: matchById.get(asset.id) } : {}),
      })),
      total,
      skip: safeSkip,
      limit: safeLimit,
      ranking,
    };
  }

  /**
   * Whether the finding statistics rollup is populated for this workspace.
   *
   * Optional dependency: on a fresh install (or a boot before the first build)
   * it is absent or unbuilt, and every caller falls back to counting live.
   */
  private async findingStatsUsable(): Promise<boolean> {
    if (!this.stats) return false;
    try {
      return await this.stats.isUsable();
    } catch {
      return false;
    }
  }

  async searchAssetsCharts(
    params: SearchAssetsChartsRequestDto,
  ): Promise<SearchAssetsChartsResponseDto> {
    const assetFilters = params?.assets ?? {};
    const findingFilters = params?.findings ?? {};
    const options = params?.options ?? {};

    const topAssetsLimit = this.normalizeChartLimit(
      options.topAssetsLimit,
      15,
      50,
    );
    const topSourcesLimit = this.normalizeChartLimit(
      options.topSourcesLimit,
      10,
      50,
    );

    const assetConditions: Prisma.Sql[] = [];
    const search = assetFilters.search?.trim();
    if (search) {
      const pattern = `%${search}%`;
      assetConditions.push(
        Prisma.sql`(
          a.name ILIKE ${pattern}
          OR a.external_url ILIKE ${pattern}
          OR a.hash ILIKE ${pattern}
          OR a.id ILIKE ${pattern}
        )`,
      );
    }

    if (typeof assetFilters.sourceId === 'string' && assetFilters.sourceId) {
      const shown = await sourcesShownFor(this.prisma, [assetFilters.sourceId]);
      assetConditions.push(Prisma.sql`a.source_id = ANY(${shown}::text[])`);
    }

    if (typeof assetFilters.runnerId === 'string' && assetFilters.runnerId) {
      assetConditions.push(Prisma.sql`a.runner_id = ${assetFilters.runnerId}`);
    }

    const assetStatuses = this.normalizeEnumArray(
      assetFilters.status,
      Object.values(AssetStatus),
    );
    if (assetStatuses?.length) {
      assetConditions.push(
        Prisma.sql`a.status IN (${Prisma.join(assetStatuses)})`,
      );
    }

    const sourceTypes = this.normalizeSourceTypes(assetFilters.sourceTypes);
    if (sourceTypes?.length) {
      assetConditions.push(
        Prisma.sql`a.source_type IN (${Prisma.join(sourceTypes)})`,
      );
    }

    const ids = this.assetIdsFilter(assetFilters);
    if (ids) assetConditions.push(Prisma.sql`a.id = ANY(${ids}::text[])`);

    if (assetFilters.kind === 'raw') {
      assetConditions.push(
        Prisma.sql`a.source_type::text <> ${AssetType.DATA_PRODUCT}`,
      );
    } else if (assetFilters.kind === 'data_product') {
      assetConditions.push(
        Prisma.sql`a.source_type::text = ${AssetType.DATA_PRODUCT}`,
      );
    }

    // Governance (GOV §5.6), as the asset list applies it.
    const governanceSql = await governanceAssetSql(
      this.prisma,
      assetFilters,
      clsPerson(),
    );
    if (governanceSql) assetConditions.push(governanceSql);

    const findingConditions: Prisma.Sql[] = [];

    const detectorTypes = this.normalizeEnumArray(
      findingFilters.detectorType,
      Object.values(DetectorType),
    );
    if (detectorTypes?.length) {
      findingConditions.push(
        Prisma.sql`f.detector_type IN (${Prisma.join(detectorTypes)})`,
      );
    }

    const customDetectorKeys = this.normalizeStringArray(
      findingFilters.customDetectorKey,
    );
    if (customDetectorKeys?.length) {
      findingConditions.push(
        Prisma.sql`f.custom_detector_key IN (${Prisma.join(customDetectorKeys)})`,
      );
    }

    const findingTypes = this.normalizeStringArray(findingFilters.findingType);
    if (findingTypes?.length) {
      findingConditions.push(
        Prisma.sql`f.finding_type IN (${Prisma.join(findingTypes)})`,
      );
    }

    const categories = this.normalizeStringArray(findingFilters.category);
    if (categories?.length) {
      findingConditions.push(
        Prisma.sql`f.category IN (${Prisma.join(categories)})`,
      );
    }

    const severities = this.normalizeEnumArray(
      findingFilters.severity,
      Object.values(Severity),
    );
    if (severities?.length) {
      findingConditions.push(
        Prisma.sql`f.severity IN (${Prisma.join(severities)})`,
      );
    }

    const statuses = this.normalizeEnumArray(
      findingFilters.status,
      Object.values(FindingStatus),
    );
    if (statuses?.length) {
      findingConditions.push(
        Prisma.sql`f.status IN (${Prisma.join(statuses)})`,
      );
    }

    const detectionIdentities = this.normalizeStringArray(
      findingFilters.detectionIdentity,
    );
    if (detectionIdentities?.length) {
      findingConditions.push(
        Prisma.sql`f.detection_identity IN (${Prisma.join(detectionIdentities)})`,
      );
    }

    const findingRunnerIds = this.normalizeStringArray(findingFilters.runnerId);
    if (findingRunnerIds?.length) {
      findingConditions.push(
        Prisma.sql`f.runner_id IN (${Prisma.join(findingRunnerIds)})`,
      );
    }

    const firstDetectedAfter = this.normalizeDate(
      findingFilters.firstDetectedAfter,
    );
    if (firstDetectedAfter) {
      findingConditions.push(
        Prisma.sql`f.first_detected_at >= ${firstDetectedAfter}`,
      );
    }

    const lastDetectedBefore = this.normalizeDate(
      findingFilters.lastDetectedBefore,
    );
    if (lastDetectedBefore) {
      findingConditions.push(
        Prisma.sql`f.last_detected_at <= ${lastDetectedBefore}`,
      );
    }

    const includeResolved = this.normalizeBoolean(
      findingFilters.includeResolved,
    );
    if (!includeResolved && !statuses?.length) {
      findingConditions.push(Prisma.sql`f.status <> ${FindingStatus.RESOLVED}`);
    }

    const assetWhereSql = assetConditions.length
      ? Prisma.sql`WHERE ${Prisma.join(assetConditions, ' AND ')}`
      : Prisma.empty;
    const findingWhereSql = findingConditions.length
      ? Prisma.sql`WHERE ${Prisma.join(findingConditions, ' AND ')}`
      : Prisma.empty;

    // `top_assets` is the only part of this query that touches `findings`, and
    // it is the whole cost: joining every finding to its asset to rank the top
    // 15 took 24.5 s on a 5.17M-finding workspace, to produce a 4 KB response.
    //
    // finding_stats_asset_daily already holds (asset, severity, status) counts,
    // so when the request adds no finding predicate beyond severity/status the
    // ranking can be read from ~27k pre-aggregated rows instead. Anything
    // narrower — a detector, a custom-detector key, a finding type, a date
    // bound — is not in that grain and still runs live.
    const rollupServableFindingFilters =
      this.normalizeStringArray(findingFilters.customDetectorKey) ===
        undefined &&
      this.normalizeStringArray(findingFilters.findingType) === undefined &&
      this.normalizeStringArray(findingFilters.category) === undefined &&
      this.normalizeStringArray(findingFilters.detectionIdentity) ===
        undefined &&
      this.normalizeStringArray(findingFilters.runnerId) === undefined &&
      !detectorTypes?.length &&
      !findingFilters.firstDetectedAfter &&
      !findingFilters.lastDetectedBefore;

    const rollupConditions: Prisma.Sql[] = [];
    if (severities?.length) {
      rollupConditions.push(
        Prisma.sql`r.severity IN (${Prisma.join(severities)})`,
      );
    }
    if (statuses?.length) {
      rollupConditions.push(Prisma.sql`r.status IN (${Prisma.join(statuses)})`);
    } else if (!includeResolved) {
      rollupConditions.push(Prisma.sql`r.status <> ${FindingStatus.RESOLVED}`);
    }
    const rollupWhereSql = rollupConditions.length
      ? Prisma.sql`WHERE ${Prisma.join(rollupConditions, ' AND ')}`
      : Prisma.empty;

    const useRollup =
      rollupServableFindingFilters && (await this.findingStatsUsable());

    const topAssetsSql = useRollup
      ? Prisma.sql`
      top_assets AS (
        SELECT
          fa.id AS "assetId",
          COALESCE(NULLIF(fa.name, ''), NULLIF(fa.external_url, ''), fa.id) AS "assetName",
          fa.source_id AS "sourceId",
          SUM(r.count)::int AS "findingsCount",
          COALESCE(
            MAX(
              CASE r.severity
                WHEN 'CRITICAL' THEN 5
                WHEN 'HIGH' THEN 4
                WHEN 'MEDIUM' THEN 3
                WHEN 'LOW' THEN 2
                ELSE 1
              END
            ),
            1
          )::int AS "severityScore"
        FROM filtered_assets fa
        INNER JOIN finding_stats_asset_daily r ON r.asset_id = fa.id
        ${rollupWhereSql}
        GROUP BY fa.id, fa.name, fa.external_url, fa.source_id
        ORDER BY "severityScore" DESC, "findingsCount" DESC, "assetName" ASC
        LIMIT ${topAssetsLimit}
      )`
      : Prisma.sql`
      filtered_findings AS (
        SELECT
          f.asset_id,
          f.severity
        FROM findings f
        INNER JOIN filtered_assets fa ON fa.id = f.asset_id
        ${findingWhereSql}
      ),
      top_assets AS (
        SELECT
          fa.id AS "assetId",
          COALESCE(NULLIF(fa.name, ''), NULLIF(fa.external_url, ''), fa.id) AS "assetName",
          fa.source_id AS "sourceId",
          COUNT(ff.asset_id)::int AS "findingsCount",
          COALESCE(
            MAX(
              CASE ff.severity
                WHEN 'CRITICAL' THEN 5
                WHEN 'HIGH' THEN 4
                WHEN 'MEDIUM' THEN 3
                WHEN 'LOW' THEN 2
                ELSE 1
              END
            ),
            1
          )::int AS "severityScore"
        FROM filtered_assets fa
        INNER JOIN filtered_findings ff ON ff.asset_id = fa.id
        GROUP BY fa.id, fa.name, fa.external_url, fa.source_id
        ORDER BY "severityScore" DESC, "findingsCount" DESC, "assetName" ASC
        LIMIT ${topAssetsLimit}
      )`;

    const rows = await this.prisma.$queryRaw<
      RawAssetsChartsQueryRow[]
    >(Prisma.sql`
      WITH filtered_assets AS (
        SELECT
          a.id,
          a.name,
          a.external_url,
          a.status,
          a.source_id
        FROM assets a
        ${assetWhereSql}
      ),
      totals AS (
        SELECT
          COUNT(*)::int AS "totalAssets",
          COUNT(*) FILTER (WHERE status = 'NEW')::int AS "newAssets",
          COUNT(*) FILTER (WHERE status = 'UPDATED')::int AS "updatedAssets",
          COUNT(*) FILTER (WHERE status = 'UNCHANGED')::int AS "unchangedAssets"
        FROM filtered_assets
      ),
      ${topAssetsSql},
      top_sources AS (
        SELECT
          fa.source_id AS "sourceId",
          COALESCE(NULLIF(s.name, ''), fa.source_id) AS "sourceName",
          COUNT(*)::int AS "assetCount"
        FROM filtered_assets fa
        LEFT JOIN sources s ON s.id = fa.source_id
        GROUP BY fa.source_id, s.name
        ORDER BY "assetCount" DESC, "sourceName" ASC
        LIMIT ${topSourcesLimit}
      )
      SELECT
        COALESCE((SELECT row_to_json(t) FROM totals t), '{}'::json) AS "totals",
        COALESCE((SELECT json_agg(ta) FROM top_assets ta), '[]'::json) AS "topAssetsByFindings",
        COALESCE((SELECT json_agg(ts) FROM top_sources ts), '[]'::json) AS "topSourcesByAssetVolume"
    `);

    const row = rows[0];
    const totals = this.parseJsonField<RawChartsTotals>(row?.totals, {});
    const topAssets = this.parseJsonField<RawChartsTopAsset[]>(
      row?.topAssetsByFindings,
      [],
    );
    const topSources = this.parseJsonField<RawChartsTopSource[]>(
      row?.topSourcesByAssetVolume,
      [],
    );

    return {
      totals: {
        totalAssets: this.toInt(totals.totalAssets),
        newAssets: this.toInt(totals.newAssets),
        updatedAssets: this.toInt(totals.updatedAssets),
        unchangedAssets: this.toInt(totals.unchangedAssets),
      },
      topAssetsByFindings: topAssets.map((item) => {
        const severityScore = Math.min(
          5,
          Math.max(1, this.toInt(item.severityScore)),
        );
        return {
          assetId: item.assetId,
          assetName: item.assetName,
          sourceId: item.sourceId ?? null,
          findingsCount: this.toInt(item.findingsCount),
          severityScore,
          highestSeverity: this.severityFromScore(severityScore),
        };
      }),
      topSourcesByAssetVolume: topSources.map((item) => ({
        sourceId: item.sourceId,
        sourceName: item.sourceName,
        assetCount: this.toInt(item.assetCount),
      })),
    };
  }

  createAsset(data: Prisma.AssetCreateInput): Promise<Asset> {
    return this.prisma.asset.create({
      data,
    });
  }

  async updateAsset(params: {
    where: Prisma.AssetWhereUniqueInput;
    data: Prisma.AssetUpdateInput;
  }): Promise<Asset> {
    const { where, data } = params;
    const asset = await this.prisma.asset.update({
      data,
      where,
    });
    return asset;
  }

  /**
   * Reject a payload that names the same asset twice, saying which one.
   *
   * The connector-facing id is `metadata.external_id` (a notebook's own
   * `Asset(id=...)`); `hash` is what the database constrains. Both are
   * reported, because the author can only act on the first and can only
   * correlate logs by the second.
   */
  private assertNoDuplicateHashes(assets: Record<string, any>[]): void {
    const firstIndexByHash = new Map<string, number>();
    const duplicates = new Map<
      string,
      { externalId: string | null; name: string | null; count: number }
    >();

    assets.forEach((asset, index) => {
      const hash = String(asset?.hash ?? '');
      if (!hash) return;
      const seenAt = firstIndexByHash.get(hash);
      if (seenAt === undefined) {
        firstIndexByHash.set(hash, index);
        return;
      }
      const existing = duplicates.get(hash);
      if (existing) {
        existing.count += 1;
        return;
      }
      const metadata = (asset?.metadata ?? {}) as Record<string, unknown>;
      duplicates.set(hash, {
        externalId:
          typeof metadata.external_id === 'string'
            ? metadata.external_id
            : null,
        name: typeof asset?.name === 'string' ? asset.name : null,
        // The first occurrence plus this one.
        count: 2,
      });
    });

    if (duplicates.size === 0) return;

    const described = [...duplicates.entries()]
      .slice(0, DUPLICATE_REPORT_CAP)
      .map(([hash, info]) => {
        const label = info.externalId ?? info.name ?? '(unnamed)';
        return `'${label}' (hash ${hash}, ${info.count} copies)`;
      });
    const more =
      duplicates.size > DUPLICATE_REPORT_CAP
        ? ` and ${duplicates.size - DUPLICATE_REPORT_CAP} more`
        : '';

    throw new ConflictException({
      statusCode: 409,
      error: 'Conflict',
      message:
        `This batch names the same asset more than once: ${described.join(', ')}${more}. ` +
        'An asset id must be unique within a source, so give each object a ' +
        'distinct id (or keep only the current one — for a superseded revision, ' +
        'the first row of a newest-first manifest).',
      duplicates: [...duplicates.entries()].map(([hash, info]) => ({
        hash,
        externalId: info.externalId,
        name: info.name,
        count: info.count,
      })),
    });
  }

  async bulkIngest(
    sourceId: string,
    runnerId: string,
    assets: Record<string, any>[],
    options?: {
      finalizeRun?: boolean;
      isFullScan?: boolean;
      skipFindings?: boolean;
    },
  ) {
    // Shed the batch before it allocates anything if the heap is already near
    // the V8 ceiling. The CLI retries 503s with backoff, so the work is not
    // lost — whereas a heap OOM here takes the whole API down mid-scan.
    const pressure = heapOverThreshold();
    if (pressure) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: 'Service Unavailable',
        message: `Server is low on memory (heap ${Math.round(
          pressure.usedBytes / 1024 / 1024,
        )} MB of ${Math.round(
          pressure.thresholdBytes / 1024 / 1024,
        )} MB) — please retry in a moment.`,
      });
    }

    const finalizeRun = options?.finalizeRun ?? true;
    const skipFindings = options?.skipFindings ?? false;
    const { source, runner } = await this.assertSourceAndRunner(
      sourceId,
      runnerId,
    );
    // A run covers the scope that existed when the runner was created. Source
    // config may change while a long scan is in flight, so deriving this from
    // the live source can stamp one run with multiple incompatible scopes.
    const scopeFingerprint =
      runner.scopeFingerprint ??
      computeScopeFingerprint(source.type, source.config);

    // Process in batches to avoid transaction timeout.
    // Each batch runs its own transaction (timeout: 60 s). Keep batches small
    // so a single finding-heavy asset group can't exhaust the window.
    const BATCH_SIZE = 15;
    const batches: Record<string, any>[][] = [];

    for (let i = 0; i < assets.length; i += BATCH_SIZE) {
      batches.push(assets.slice(i, i + BATCH_SIZE));
    }

    // Prior rows for the assets in *this* payload, fetched once outside the
    // per-batch transactions. Never `where: { sourceId }` on its own: that
    // loads every asset the source has ever seen (all columns, source metadata
    // JSONB included) to answer questions about the handful being reported, and
    // grows without bound as a corpus grows — the same shape as the findings
    // query that was crashing the desktop API. `@@unique([sourceId, hash])`
    // makes the scoped lookup an index hit.
    // Two rows with the same hash in one payload violate @@unique([sourceId,
    // hash]) — but only after the transaction has begun, which surfaced as a
    // bare `500 {"code":"P2002"}` naming neither the id nor the asset. The
    // constraint text ("source_id, hash") stayed in the API log. One repeated
    // id therefore destroyed a 1,140-asset run that had already spent minutes
    // downloading real filings, and told the author nothing about which id to
    // fix. Caught here instead, before any work, naming the duplicate.
    this.assertNoDuplicateHashes(assets);

    const incomingHashes = Array.from(
      new Set(assets.map((asset) => String(asset.hash))),
    );
    const existingAssetsMap = new Map<string, Asset>();
    for (
      let offset = 0;
      offset < incomingHashes.length;
      offset += EXISTING_ASSET_LOOKUP_CHUNK
    ) {
      const rows = await this.prisma.asset.findMany({
        where: {
          sourceId,
          hash: {
            in: incomingHashes.slice(
              offset,
              offset + EXISTING_ASSET_LOOKUP_CHUNK,
            ),
          },
        },
      });
      for (const asset of rows) existingAssetsMap.set(asset.hash, asset);
    }

    // Track overall statistics
    let totalCreated = 0;
    let totalUpdated = 0;
    let totalUnchanged = 0;
    let totalFindings = 0;
    const tagProblems = new TagProblems();

    const preservePermissions = shouldPreserveSourcePermissions(
      source.type,
      source.config,
    );

    // Process each batch in its own transaction
    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
      const batch = batches[batchIndex];

      const result = await this.processBatch(
        batch,
        sourceId,
        runnerId,
        source.type,
        existingAssetsMap,
        skipFindings,
        scopeFingerprint,
        preservePermissions,
      );
      result.tagProblems.list().forEach((found) => tagProblems.add(found));

      totalCreated += result.created;
      totalUpdated += result.updated;
      totalUnchanged += result.unchanged;
      totalFindings += result.findings;

      // Log progress
      console.log(
        `Processed batch ${batchIndex + 1}/${batches.length}: ` +
          `${result.created} created, ${result.updated} updated, ` +
          `${result.unchanged} unchanged, ${result.findings} findings`,
      );
    }

    // Accumulated as batches land rather than counted at the end. The CLI sends
    // many bulkIngest calls per run, and a post-run count cannot distinguish a
    // finding this run discovered from one it merely re-detected or resolved —
    // which is exactly why totalFindings never meant "new findings".
    if (totalFindings > 0) {
      await this.prisma.runner.update({
        where: { id: runnerId },
        data: { findingsCreated: { increment: totalFindings } },
      });
    }

    if (!finalizeRun) {
      return {
        ingested: assets.length,
        created: totalCreated,
        updated: totalUpdated,
        unchanged: totalUnchanged,
        deleted: 0,
        findings: totalFindings,
        tagProblems: tagProblems.list(),
      };
    }

    // Update final runner stats
    await this.prisma.$transaction(
      async (tx) => {
        await tx.runner.update({
          where: { id: runnerId },
          data: {
            assetsCreated: totalCreated,
            assetsUpdated: totalUpdated,
            assetsUnchanged: totalUnchanged,
            totalFindings: totalFindings,
          },
        });
      },
      {
        timeout: 15000,
        // Fail fast (P2028 → 503) rather than queue behind heavy batch
        // transactions when the connection pool is exhausted.
        maxWait: 5000,
      },
    );

    return {
      ingested: assets.length,
      created: totalCreated,
      updated: totalUpdated,
      unchanged: totalUnchanged,
      deleted: 0,
      findings: totalFindings,
      tagProblems: tagProblems.list(),
    };
  }

  async finalizeIngestRun(
    sourceId: string,
    runnerId: string,
    seenHashes: string[],
    isFullScan: boolean,
    /**
     * Every asset this run yielded was read whole (sampling strategy ALL),
     * whether or not the run covered the whole source. Defaults to
     * `isFullScan`: a full scan is one.
     */
    scannedAssetsComplete: boolean = isFullScan,
  ): Promise<{
    deleted: number;
    outOfScope: number;
    resolvedForAbsence: number;
    resolvedForRemovedDetectors: number;
    /** Orphaned findings kept because a case cites them or an inquiry watches them. */
    retainedForCitation: number;
  }> {
    const { source, runner } = await this.assertSourceAndRunner(
      sourceId,
      runnerId,
    );

    // Findings from detectors that are no longer configured (removed or
    // disabled) resolve on the next run unless the source opts out via
    // cleanup_removed_detector_findings: false. Leaving them OPEN makes every
    // detector-set change accumulate stale noise. Config-based, not
    // observation-based, so it applies to sampled runs too. Findings an
    // investigation cites are exempt — see resolveRemovedDetectorFindings.
    const { resolved: resolvedForRemovedDetectors, retained } =
      (source.config as Record<string, unknown> | null)
        ?.cleanup_removed_detector_findings === false
        ? { resolved: 0, retained: 0 }
        : await this.resolveRemovedDetectorFindings(source, runnerId);

    if (!isFullScan) {
      // Not every asset appears in this run, so an asset's absence proves
      // nothing and none is retired. That is a statement about assets the run
      // did NOT visit. An asset it did visit, and read whole, is another
      // matter: its detectors ran to completion on it, and a finding they no
      // longer report is gone. A connector that picks its own cohort each run
      // (a change feed, a resumable sweep) declares partial coverage on every
      // run, so treating both alike meant such a source could never lose a
      // finding: a company that filed its overdue accounts stayed "overdue",
      // and a case built on that finding never let it go.
      //
      // Only when the assets were read whole. Under RANDOM or LATEST sampling
      // a run sees part of an asset, and a finding in the rows it skipped is
      // not absent.
      const resolvedForAbsence = scannedAssetsComplete
        ? await this.prisma.$transaction(
            (tx) => this.resolveFindingsNotRedetected(tx, sourceId, runnerId),
            { timeout: 60000, maxWait: 10000 },
          )
        : 0;
      return {
        deleted: 0,
        outOfScope: 0,
        resolvedForAbsence,
        resolvedForRemovedDetectors,
        retainedForCitation: retained,
      };
    }

    const scopeFingerprint =
      runner.scopeFingerprint ??
      computeScopeFingerprint(source.type, source.config);
    if (!runner.scopeFingerprint) {
      await this.prisma.runner.update({
        where: { id: runnerId },
        data: { scopeFingerprint },
      });
    }

    // A full scan that saw nothing is far more likely to be a broken mount, a
    // bad filter, or a credential failure than a source that genuinely emptied.
    // Deleting here would retire every asset in the source, so absence of
    // evidence is not treated as evidence of absence.
    if (seenHashes.length === 0) {
      console.warn(
        `[finalizeIngestRun] Runner ${runnerId} reported a full scan of source ` +
          `${sourceId} with zero assets seen. Skipping retirement — a zero-result ` +
          `scan is treated as a failed scan, not an emptied source.`,
      );
      return {
        deleted: 0,
        outOfScope: 0,
        resolvedForAbsence: 0,
        resolvedForRemovedDetectors,
        retainedForCitation: retained,
      };
    }

    // Full scan (strategy=ALL): every object in the *current* scope was visited,
    // so an asset absent from this run is either gone from the source or was
    // ingested under a scope this run no longer covers. Compare against this
    // run's runner_assets rows and seenHashes via a single PostgreSQL text[]
    // parameter (ANY($::text[])) instead of Prisma `notIn`, which fails with
    // P2029 past PostgreSQL's 32,767 bind-parameter limit.
    const missingAssets = await this.prisma.$queryRaw<
      Array<{
        id: string;
        hash: string;
        scopeFingerprint: string | null;
        absentUnderScope: string | null;
      }>
    >(Prisma.sql`
      SELECT
        a.id,
        a.hash,
        a.scope_fingerprint AS "scopeFingerprint",
        a.absent_under_scope AS "absentUnderScope"
      FROM assets a
      WHERE a.source_id = ${sourceId}
        AND a.status <> 'DELETED'::"AssetStatus"
        AND NOT EXISTS (
          SELECT 1
          FROM runner_assets ra
          WHERE ra.runner_id = ${runnerId}
            AND ra.asset_hash = a.hash
        )
        AND NOT (a.hash = ANY(${seenHashes}::text[]))
    `);

    // An asset is only comparable to this run if it was last ingested under the
    // same scope. When the scope moved, absence proves nothing about the object
    // — it just means we stopped looking there — so the asset and its findings
    // are retained and reported instead. Assets predating scope fingerprinting
    // carry null and are retained on the same reasoning.
    //
    // `absentUnderScope` is what makes that recoverable. A retained asset is
    // stamped with the scope this run covered, so the NEXT full scan under the
    // same scope has two independent passes saying the object is not there and
    // can retire it. Without it, an asset that vanished in the same run as a
    // notebook variable change was exempt for good: it kept the old
    // fingerprint, every later run carried the new one, and they never matched
    // again (field report §14 operational note).
    const deletableAssets = missingAssets.filter(
      (a) =>
        a.scopeFingerprint === scopeFingerprint ||
        a.absentUnderScope === scopeFingerprint,
    );
    const outOfScopeAssets = missingAssets.filter(
      (a) =>
        a.scopeFingerprint !== scopeFingerprint &&
        a.absentUnderScope !== scopeFingerprint,
    );

    const SQL_IN_CHUNK_SIZE = 5000;

    if (outOfScopeAssets.length > 0) {
      console.warn(
        `[finalizeIngestRun] Source ${sourceId}: retaining ${outOfScopeAssets.length} ` +
          `asset(s) absent from this run but ingested under a different scope. ` +
          `Their findings stay OPEN. A second full scan under this same scope ` +
          `will retire them; retire them explicitly to do it now.`,
      );
      // Recorded before the deletions below so a run that dies part-way still
      // leaves the "we looked here" evidence behind rather than starting over.
      const outOfScopeIds = outOfScopeAssets.map((a) => a.id);
      for (let i = 0; i < outOfScopeIds.length; i += SQL_IN_CHUNK_SIZE) {
        await this.prisma.asset.updateMany({
          where: { id: { in: outOfScopeIds.slice(i, i + SQL_IN_CHUNK_SIZE) } },
          data: { absentUnderScope: scopeFingerprint },
        });
      }
    }

    const missingAssetIds = deletableAssets.map((a) => a.id);

    let resolvedForAbsence = 0;

    await this.prisma.$transaction(
      async (tx) => {
        // Mark assets as DELETED. Their findings are resolved below, so their
        // scan-cache state no longer describes what stands: an asset that comes
        // back unchanged must be detected again, not skipped as already judged.
        if (missingAssetIds.length > 0) {
          const retiredAt = new Date();
          for (let i = 0; i < missingAssetIds.length; i += SQL_IN_CHUNK_SIZE) {
            const idChunk = missingAssetIds.slice(i, i + SQL_IN_CHUNK_SIZE);
            const assetChunk = deletableAssets.slice(i, i + SQL_IN_CHUNK_SIZE);
            await tx.asset.updateMany({
              where: { id: { in: idChunk } },
              data: {
                status: AssetStatus.DELETED,
                runnerId,
                scanCache: Prisma.DbNull,
              },
            });

            // A retired asset was, by definition, not discovered by this run, so
            // it normally has no runner_assets row. Updating alone matched nothing
            // and every run reported assetsDeleted = 0 (GENESIS field report P16).
            // Create the row; the update below covers the rare asset that has one.
            await tx.runnerAsset.createMany({
              data: assetChunk.map((a) => ({
                runnerId,
                assetHash: a.hash,
                status: RunnerAssetStatus.PROCESSED,
                changeType: RunnerAssetChangeType.DELETED,
                completedAt: retiredAt,
              })),
              skipDuplicates: true,
            });

            // Retirement is the strongest thing a run can do to an asset, so it
            // overwrites any earlier change type unconditionally.
            await tx.runnerAsset.updateMany({
              where: {
                runnerId,
                assetHash: { in: assetChunk.map((a) => a.hash) },
              },
              data: { changeType: RunnerAssetChangeType.DELETED },
            });
          }
        }

        // Resolve open findings on deleted assets. The asset itself is gone, so
        // this needs no detector manifest — nothing can re-detect on it.
        const openFindings: Array<{ id: string; history: Prisma.JsonValue }> =
          [];
        for (let i = 0; i < missingAssetIds.length; i += SQL_IN_CHUNK_SIZE) {
          const idChunk = missingAssetIds.slice(i, i + SQL_IN_CHUNK_SIZE);
          const chunkFindings = await tx.finding.findMany({
            where: {
              assetId: { in: idChunk },
              status: FindingStatus.OPEN,
            },
            select: { id: true, history: true },
          });
          openFindings.push(...chunkFindings);
        }

        const findingsToResolve = openFindings.filter(
          (f) => !this.findingHasManualStatusOverride(f),
        );

        await this.resolveFindings(
          tx,
          findingsToResolve.map((f) => f.id),
          runnerId,
          'Asset deleted from source (full scan)',
        );

        // A run that listed everything but read each asset only in part (a
        // sampled catalog) can retire an asset, yet a finding missing from the
        // rows it skipped is not absent.
        resolvedForAbsence = scannedAssetsComplete
          ? await this.resolveFindingsNotRedetected(tx, sourceId, runnerId)
          : 0;

        // Update runner stats with deleted count
        await tx.runner.update({
          where: { id: runnerId },
          data: {
            assetsDeleted: missingAssetIds.length,
            assetsOutOfScope: outOfScopeAssets.length,
          },
        });
      },
      {
        timeout: 60000,
        // Fail fast (P2028 → 503) rather than queue when the pool is full.
        maxWait: 10000,
      },
    );

    return {
      deleted: missingAssetIds.length,
      outOfScope: outOfScopeAssets.length,
      resolvedForAbsence,
      resolvedForRemovedDetectors,
      retainedForCitation: retained,
    };
  }

  /**
   * Resolve the OPEN findings of assets this run scanned that the run did not
   * re-detect, and return how many.
   *
   * `finding.runnerId` is updated on create and on re-detect, so a stale
   * runnerId on an asset the run visited means the finding was not reported
   * again. Absence alone is not enough. It previously was, on the reasoning
   * that a scanned asset means every detector re-reported — which is false
   * when a detector crashed, was removed from the config, was skipped by the
   * scan cache, or never applied to that content type. The manifest narrows
   * this to detectors that completed on that specific asset in this run. A
   * status a person set is never overwritten.
   */
  private async resolveFindingsNotRedetected(
    tx: Prisma.TransactionClient,
    sourceId: string,
    runnerId: string,
  ): Promise<number> {
    const runnerAssets = await this.prisma.runnerAsset.findMany({
      where: { runnerId },
      select: { assetHash: true, detectorOutcomes: true },
    });
    const resolutionManifest = this.buildResolutionManifest(runnerAssets);

    const staleFindings = await tx.finding.findMany({
      where: {
        sourceId,
        status: FindingStatus.OPEN,
        runnerId: { not: runnerId },
        // A tag another source's notebook put here (ctx.tag()) is that
        // source's to retire, not this scan's: its silence says nothing.
        assertedBySourceId: null,
        asset: {
          runnerId,
          status: { not: AssetStatus.DELETED },
        },
      },
      include: { asset: { select: { hash: true } } },
    });

    const resolvable = staleFindings.filter((f) => {
      if (this.findingHasManualStatusOverride(f)) return false;
      return resolutionManifest.has(
        this.resolutionKey(
          f.asset.hash,
          f.detectorType,
          f.customDetectorKey ?? null,
        ),
      );
    });

    const skipped = staleFindings.length - resolvable.length;
    if (skipped > 0) {
      console.warn(
        `[finalizeIngestRun] Source ${sourceId}: leaving ${skipped} finding(s) ` +
          `OPEN despite not being re-detected — their detector did not complete ` +
          `on that asset in this run, so its silence is not evidence of absence.`,
      );
    }

    await this.resolveFindings(
      tx,
      resolvable.map((f) => f.id),
      runnerId,
      'Detection no longer present in scan',
    );
    return resolvable.length;
  }

  /**
   * Resolve findings as the system, appending to each one's history.
   *
   * In batches, not row by row. These run inside finalize's 60 s transaction,
   * and a source whose scope moved can retire tens of thousands of findings at
   * once: one update each outlives the transaction, it rolls back, the run
   * retries the same work and never finishes.
   *
   * RESOLVED, not STATUS_CHANGED: a status change is what an operator's resolve
   * records, and it pins the finding against re-opening. The system retiring it
   * must not: an asset that comes back with the same detection re-opens it.
   */
  private async resolveFindings(
    tx: Prisma.TransactionClient,
    ids: string[],
    runnerId: string,
    reason: string,
  ): Promise<void> {
    if (ids.length === 0) return;
    const now = new Date();
    const entry = JSON.stringify([
      historyEntryForStorage({
        timestamp: now,
        runnerId,
        eventType: HistoryEventType.RESOLVED,
        status: FindingStatus.RESOLVED,
        changeReason: reason,
      }),
    ]);
    for (let i = 0; i < ids.length; i += FINDING_RESOLVE_CHUNK) {
      const chunk = ids.slice(i, i + FINDING_RESOLVE_CHUNK);
      await tx.$executeRaw`
        UPDATE "findings" SET
          "status" = 'RESOLVED'::"FindingStatus",
          "runner_id" = ${runnerId},
          "resolved_at" = ${now},
          "resolution_reason" = ${reason},
          "history" = "history" || ${entry}::jsonb,
          "updated_at" = ${now}
        WHERE "id" = ANY(${chunk}::text[])
      `;
    }
  }

  /**
   * Resolve OPEN findings whose detector is no longer in the source's
   * configured detector set. Skips entirely when the config carries no readable
   * detector list — an unknown detector set must never be treated as an empty
   * one.
   *
   * Findings an investigation is relying on are exempt. On a live instance the
   * config agent's tuning resolved 47,870 of 49,671 findings across two days,
   * and 6 of the 17 findings attached to cases went with them: the operator's
   * evidence disappeared as a side effect of a detector change nobody
   * connected it to. Detection is a setting; cited evidence is a record, and a
   * setting change must not silently rewrite a record. Those findings stay
   * OPEN with a history note explaining why they outlive their detector.
   */
  private async resolveRemovedDetectorFindings(
    source: { id: string; config: unknown },
    runnerId: string,
  ): Promise<{ resolved: number; retained: number }> {
    const none = { resolved: 0, retained: 0 };
    const configured = await this.configuredDetectorKeys(source.config);
    if (configured === null) return none;
    const { keys: configuredKeys, customOnly } = configured;

    // Which detectors on this source are no longer configured, counted in SQL.
    // This used to read every OPEN finding of the source — 465,967 rows and
    // their history on one Register source — at the end of every run, only to
    // discard nearly all of them in memory. The GROUP BY returns a row per
    // orphaned detector, usually none, and has no LIMIT the planner could turn
    // into a walk of the primary key.
    const identities = await this.prisma.finding.groupBy({
      by: ['detectorType', 'customDetectorKey'],
      where: {
        sourceId: source.id,
        status: FindingStatus.OPEN,
        assertedBySourceId: null,
        // Quality findings belong to rules, not to a configured detector.
        detectorType: { not: DetectorType.QUALITY },
        OR: orphanedDetectorWhere(configuredKeys),
      },
      _count: { _all: true },
    });
    const orphanedIdentities = identities.filter((identity) => {
      const key = this.findingDetectorConfigKey(identity);
      // Unknown identity (e.g. CUSTOM finding without a key): keep it — we
      // cannot prove its detector was removed.
      if (key === null || configuredKeys.has(key)) return false;
      // Built-in types are not configurable on a CUSTOM source carrying only
      // custom_detectors ids, so a non-CUSTOM finding there was never in the
      // configured set to be removed from — leave it alone.
      if (customOnly && identity.detectorType !== DetectorType.CUSTOM) {
        return false;
      }
      return true;
    });
    if (orphanedIdentities.length === 0) return none;

    // Dry-run-style preview before touching anything: the first run after this
    // cleanup starts covering CUSTOM sources resolves findings operators have
    // seen OPEN for months, so say exactly what is about to happen. Citations
    // and ACTIVE inquiry watchers still exempt individual findings below.
    console.warn(
      `[finalizeIngestRun] Source ${source.id}: ` +
        orphanedIdentities
          .map(
            (identity) =>
              `${identity._count._all} open finding(s) from ` +
              `${describeDetectorKey(
                this.findingDetectorConfigKey(identity) as string,
              )} no longer configured on the source`,
          )
          .join('; ') +
        `. They resolve at the end of this run unless an incident cites them or ` +
        `an active inquiry watches them.`,
    );

    const orphanedTypes = orphanedIdentities
      .filter((identity) => identity.detectorType !== DetectorType.CUSTOM)
      .map((identity) => identity.detectorType);
    const orphanedKeys = orphanedIdentities
      .filter((identity) => identity.detectorType === DetectorType.CUSTOM)
      .map((identity) => identity.customDetectorKey as string);
    const identityWhere: Prisma.FindingWhereInput[] = [
      ...(orphanedTypes.length > 0
        ? [{ detectorType: { in: orphanedTypes } }]
        : []),
      ...(orphanedKeys.length > 0
        ? [
            {
              detectorType: DetectorType.CUSTOM,
              customDetectorKey: { in: orphanedKeys },
            },
          ]
        : []),
    ];

    const attached = await citedFindingIdsForSource(this.prisma, source.id);
    const reason = 'Detector removed from source configuration';
    const now = new Date();
    let resolved = 0;
    let retained = 0;
    let cursor: string | undefined;
    // Paged and set-based: one UPDATE per page, where this was one UPDATE per
    // finding inside a single 60-second transaction.
    for (;;) {
      const page = await this.prisma.finding.findMany({
        where: {
          sourceId: source.id,
          status: FindingStatus.OPEN,
          assertedBySourceId: null,
          OR: identityWhere,
          ...(cursor ? { id: { gt: cursor } } : {}),
        },
        select: {
          id: true,
          history: true,
          sourceId: true,
          detectorType: true,
          findingType: true,
          customDetectorKey: true,
          matchedContent: true,
        },
        orderBy: { id: 'asc' },
        take: REMOVED_DETECTOR_PAGE_SIZE,
      });
      if (page.length === 0) break;
      cursor = page[page.length - 1].id;

      const orphaned = page.filter((finding) => {
        if (this.findingHasManualStatusOverride(finding)) return false;
        const key = this.findingDetectorConfigKey(finding);
        if (key === null || configuredKeys.has(key)) return false;
        if (customOnly && finding.detectorType !== DetectorType.CUSTOM) {
          return false;
        }
        return true;
      });
      if (orphaned.length > 0) {
        const cited = await this.citedFindingIds(orphaned, attached);
        const removed = orphaned.filter((f) => !cited.has(f.id));
        const kept = orphaned.filter((f) => cited.has(f.id));
        if (removed.length > 0) {
          resolved += await this.resolveOrphanedFindings(
            removed.map((f) => f.id),
            runnerId,
            now,
            reason,
          );
        }
        await this.noteRetainedForCitation(kept, runnerId, now);
        retained += kept.length;
      }
      if (page.length < REMOVED_DETECTOR_PAGE_SIZE) break;
    }

    if (resolved === 0 && retained === 0) return none;

    console.warn(
      `[finalizeIngestRun] Source ${source.id}: resolved ${resolved} ` +
        `finding(s) from detectors no longer configured on the source ` +
        `(cleanup_removed_detector_findings is enabled)` +
        (retained > 0
          ? `; retained ${retained} that an incident cites or an active ` +
            `inquiry watches`
          : '') +
        `.`,
    );

    // Correlation fingerprints are derived from findings, and only assets this
    // run touched get rebuilt — so without a full recompute a resolved
    // finding's value keeps correlating assets forever. On the live instance
    // that left 36,641 of 49,497 correlation values (74%) on assets with no
    // open finding at all, and 681k edges resting on them.
    if (resolved > 0) {
      await this.scheduleCorrelationRecompute(source.id, resolved);
    }

    return { resolved, retained };
  }

  /** Resolve one page of orphaned findings in a single statement. */
  private async resolveOrphanedFindings(
    ids: string[],
    runnerId: string,
    now: Date,
    reason: string,
  ): Promise<number> {
    const entry = historyEntryForStorage({
      timestamp: now,
      runnerId,
      eventType: HistoryEventType.RESOLVED,
      status: FindingStatus.RESOLVED,
      changeReason: reason,
    });
    return this.prisma.$executeRaw`
      UPDATE findings
      SET status = 'RESOLVED'::"FindingStatus",
          runner_id = ${runnerId},
          resolved_at = now(),
          resolution_reason = ${reason},
          updated_at = now(),
          history = COALESCE(history, '[]'::jsonb) || ${JSON.stringify([entry])}::jsonb
      WHERE id = ANY(${ids}::text[])
        AND status = 'OPEN'::"FindingStatus"
    `;
  }

  /**
   * Of these orphaned findings, the ones an investigation is relying on:
   * attached to a case, or matched by an ACTIVE inquiry.
   *
   * `attached` is the source's case citations, read once per cleanup rather
   * than once per page: this runs at the end of every scan.
   */
  private async citedFindingIds(
    orphaned: Array<{
      id: string;
      sourceId: string;
      detectorType: DetectorType;
      findingType: string;
      customDetectorKey: string | null;
      matchedContent: string | null;
    }>,
    attached: Set<string>,
  ): Promise<Set<string>> {
    const cited = new Set<string>();

    for (const finding of orphaned) {
      if (attached.has(finding.id)) cited.add(finding.id);
    }

    // Optional so unit tests and any context without the matching module keep
    // working; the effect of its absence is the old behaviour, not a crash.
    if (this.inquiryMatching) {
      try {
        const watched =
          await this.inquiryMatching.watchersForFindings(orphaned);
        for (const id of watched.keys()) cited.add(id);
      } catch (error) {
        // Never fail an ingest run over this. Erring toward resolving is the
        // pre-existing behaviour, so a failure here is a regression to it.
        console.warn(
          `[finalizeIngestRun] Could not determine inquiry coverage for ` +
            `orphaned findings: ${String(error)}`,
        );
      }
    }

    return cited;
  }

  /**
   * Record on each retained finding why it outlives its detector — once. The
   * check runs at the end of every scan, so without the idempotence guard a
   * finding cited by a long-running case would accrue one history entry per
   * scan forever.
   */
  private async noteRetainedForCitation(
    retained: Array<{ id: string; history: unknown }>,
    runnerId: string,
    now: Date,
  ): Promise<void> {
    const note =
      'Detector removed from source configuration, but this finding is kept ' +
      'because an incident cites it or an active inquiry watches it';
    const needsNote = retained.filter((finding) => {
      // Rendered, so the comparison is against the sentence in both stored
      // shapes — the compact one holds a reason CODE, not this text.
      return lastEntry(finding.history)?.changeReason !== note;
    });
    if (needsNote.length === 0) return;

    const entry = historyEntryForStorage({
      timestamp: now,
      runnerId,
      eventType: HistoryEventType.RE_DETECTED,
      status: FindingStatus.OPEN,
      changeReason: note,
    });
    await this.prisma.$executeRaw`
      UPDATE findings
      SET history = COALESCE(history, '[]'::jsonb) || ${JSON.stringify([entry])}::jsonb
      WHERE id = ANY(${needsNote.map((finding) => finding.id)}::text[])
    `;
  }

  /**
   * Best-effort full correlation recompute plus stats rebuild. Mirrors the
   * purge path in SourceService and retire's afterOperation: resolving
   * findings invalidates both derived states, and a scheduling failure must
   * never fail the run that already succeeded — fingerprints and rollups
   * refresh on a later recompute.
   */
  private async scheduleCorrelationRecompute(
    sourceId: string,
    resolvedCount: number,
  ): Promise<void> {
    await this.correlationJobs?.scheduleFull(
      `source ${sourceId} resolved ${resolvedCount} finding(s)`,
    );
    await this.statsJobs?.scheduleFull(
      `source ${sourceId} resolved ${resolvedCount} finding(s)`,
    );
  }

  /**
   * The source's enabled detector identities as comparison keys, or null when
   * the config has no readable detector list (skip cleanup rather than treat
   * unknown as empty). `customOnly` marks a CUSTOM source carrying only
   * `custom_detectors` ids: its non-CUSTOM findings were never configurable
   * and must not count as orphaned.
   */
  private async configuredDetectorKeys(
    config: unknown,
  ): Promise<{ keys: Set<string>; customOnly: boolean } | null> {
    const parsed = configuredDetectorKeysFromConfig(config);
    if (parsed === null) return null;
    const { keys, legacyCustomIds, customOnly } = parsed;

    // Legacy path: recipe.custom_detectors is an array of custom-detector IDs,
    // which only the database can resolve to keys.
    if (legacyCustomIds.length > 0) {
      const rows = await this.prisma.customDetector.findMany({
        where: { id: { in: legacyCustomIds } },
        select: { key: true },
      });
      for (const row of rows) keys.add(`${CUSTOM_KEY_PREFIX}${row.key}`);
    }

    // TAG detectors are global, not per-source: every active one runs wherever
    // augmentation (or a CUSTOM connector) asserts its key. They belong in the
    // configured set for the same reason the runner injects them into the
    // recipe — otherwise each scan resolves its own TAG findings as "removed".
    if (this.customDetectors) {
      try {
        const tags = await this.customDetectors.buildRuntimeTagDetectors();
        for (const tag of tags ?? []) {
          if (tag && typeof tag.key === 'string' && tag.key.trim()) {
            keys.add(`${CUSTOM_KEY_PREFIX}${tag.key.trim()}`);
          }
        }
      } catch (error) {
        // Cleanup is a courtesy, not the scan: a detector listing failure must
        // not fail ingestion. Worst case the next run retries the cleanup.
        this.logger.warn(
          `Skipping TAG detectors in removed-detector cleanup: ${String(error)}`,
        );
      }
    }

    return { keys, customOnly };
  }

  private findingDetectorConfigKey(finding: {
    detectorType: string;
    customDetectorKey: string | null;
  }): string | null {
    return findingDetectorConfigKey(finding);
  }

  private findingHasManualStatusOverride(finding: {
    history: unknown;
  }): boolean {
    // Through `lastEntryOfType` rather than matching on `eventType` directly:
    // history is stored compact now and only the legacy shape has that key, so
    // a raw scan would quietly stop recognising overrides on new rows — and an
    // unrecognised override is a finding re-opened against the operator.
    const lastStatusChange = lastEntryOfType(
      finding.history,
      HistoryEventType.STATUS_CHANGED,
    );
    return lastStatusChange
      ? lastStatusChange.status !== FindingStatus.OPEN
      : false;
  }

  /**
   * Merge link arrays preserving existing order and appending new, unique entries.
   * Links accumulate across ingestions — they are never removed — so an asset that
   * references extracted children (e.g. images in a parquet/office file) keeps them.
   */
  private mergeLinks(existing: unknown, incoming: string[]): string[] {
    const merged = this.normalizeLinks(existing);
    const seen = new Set(merged);
    for (const link of incoming) {
      if (!seen.has(link)) {
        seen.add(link);
        merged.push(link);
      }
    }
    return merged;
  }

  private async processBatch(
    batch: Record<string, any>[],
    sourceId: string,
    runnerId: string,
    sourceType: AssetType,
    existingAssetsMap: Map<string, Asset>,
    skipFindings: boolean = false,
    scopeFingerprint?: string,
    preservePermissions: boolean = true,
  ): Promise<{
    created: number;
    updated: number;
    unchanged: number;
    findings: number;
    tagProblems: TagProblems;
  }> {
    const tagProblems = new TagProblems();
    const embeddingContents = batch.flatMap((asset) =>
      (Array.isArray(asset.findings) ? asset.findings : []).flatMap(
        (finding: Record<string, unknown>) => {
          const text = normalizeEmbeddingText(
            finding.context_before as string | undefined,
            finding.matched_content as string | undefined,
            finding.context_after as string | undefined,
          );
          return text ? [{ hash: embeddingContentHash(text), text }] : [];
        },
      ),
    );
    const result = await this.prisma.$transaction(
      async (tx) => {
        const scannedAt = new Date();
        // Categorize assets for bulk operations
        const assetsToCreate: Prisma.AssetCreateManyInput[] = [];
        const assetsToUpdate: { id: string; data: any }[] = [];
        // Platform names this batch supplied. Another source may already have
        // drawn a lineage edge at one of them, waiting for it to exist.
        const ingestedUrns = new Set<string>();
        const assetsUnchanged: string[] = [];
        // What this run did to each asset, recorded per hash for the
        // runner_assets rows below. DELETED is excluded: only
        // finalizeIngestRun can retire an asset, and it does so unconditionally.
        const changeTypeByHash = new Map<
          string,
          Exclude<RunnerAssetChangeType, 'DELETED'>
        >();
        // Metadata isn't part of the checksum, so an asset whose only change is
        // richer metadata stays UNCHANGED — the bulk updateMany below can't
        // carry per-asset data. Patch those rows individually so asset.metadata
        // is backfilled even when the asset is otherwise unchanged.
        const unchangedMetadataUpdates: {
          id: string;
          metadata: Prisma.InputJsonValue;
        }[] = [];
        // Nor is the URN. It names the connection as well as the object, so a
        // source moved to another host or port renames every asset without
        // changing one of them, and another source's lineage would never bind.
        const unchangedUrnUpdates: { id: string; urn: string }[] = [];
        // Same reasoning for scan-cache state: an asset can be UNCHANGED and
        // still owe a fresh fingerprint map, because a detector that re-ran
        // (its config changed) has a new fingerprint to record even though the
        // content did not move.
        const unchangedScanCacheUpdates: {
          id: string;
          scanCache: Prisma.InputJsonValue;
          contentHash: string | null;
        }[] = [];

        for (const asset of batch) {
          const { hash, checksum, name, external_url, links, asset_type } =
            asset;

          const assetHash = String(hash);
          const existingAsset = existingAssetsMap.get(assetHash);

          // Links accumulate (append, never remove): an asset that embeds others
          // — e.g. a parquet/office file referencing extracted child images —
          // gains a link per child, merged with whatever it already had.
          const incomingLinks = this.normalizeLinks(links);
          const mergedLinks = existingAsset
            ? this.mergeLinks(existingAsset.links, incomingLinks)
            : incomingLinks;

          // Kept out of `assetData` (which seeds the Asset-typed map) because
          // Prisma's write-time InputJsonValue is not assignable to the model's
          // JsonValue. Added only to the DB create/update payloads below.
          const rawMetadata = this.normalizeMetadata(asset.metadata);
          const metadata =
            rawMetadata !== undefined && existingAsset && skipFindings
              ? preserveDiscoveryMetadata(rawMetadata, existingAsset.metadata, {
                  preservePermissions,
                })
              : rawMetadata;
          const metadataPayload = metadata !== undefined ? { metadata } : {};

          const scanCache = this.normalizeScanCache(asset, scopeFingerprint);
          const scanCachePayload = scanCache ?? {};

          // The platform's own name for this object, when the connector could
          // work one out. This is what lets another source's lineage edge point
          // at this asset without knowing its hash — see
          // GraphService.stitchExternalEdges.
          const urn = tryNormalizeUrn(
            typeof asset.urn === 'string' ? asset.urn : null,
          );

          if (urn) ingestedUrns.add(urn);

          // Discovery stubs (skipFindings=true) advance lastDiscoveredAt only;
          // lastScannedAt is reserved for assets that actually ran Phase 2 so
          // SKIPPED assets never look freshly scanned to freshness rules.
          const assetData = {
            checksum: String(checksum),
            name: String(name),
            externalUrl: String(external_url),
            links: mergedLinks,
            ...(urn ? { urn } : {}),
            assetType: this.normalizeAssetKind(asset.asset_kind, asset_type),
            sourceType,
            runnerId,
            sourceId,
            lastDiscoveredAt: scannedAt,
            ...(skipFindings ? {} : { lastScannedAt: scannedAt }),
            // Records the scope this asset was seen under, so a later run can
            // tell "the object is gone" from "we stopped looking there".
            ...(scopeFingerprint ? { scopeFingerprint } : {}),
            // It is here, so no earlier run's "looked and did not find it"
            // still stands. Left set, a reappearing asset would be retired by
            // the next scan that happened to miss it.
            absentUnderScope: null,
          };

          if (!existingAsset) {
            // Asset is NEW - prepare for bulk create
            changeTypeByHash.set(assetHash, RunnerAssetChangeType.CREATED);
            assetsToCreate.push({
              hash: assetHash,
              ...assetData,
              ...metadataPayload,
              ...scanCachePayload,
              status: AssetStatus.NEW,
            });
          } else if (existingAsset.checksum !== String(checksum)) {
            // Asset is UPDATED - prepare for individual update
            changeTypeByHash.set(assetHash, RunnerAssetChangeType.UPDATED);
            assetsToUpdate.push({
              id: existingAsset.id,
              data: {
                ...assetData,
                ...metadataPayload,
                ...scanCachePayload,
                status: AssetStatus.UPDATED,
              },
            });

            // Update map
            existingAssetsMap.set(assetHash, {
              ...existingAsset,
              ...assetData,
              status: AssetStatus.UPDATED,
            });
          } else {
            // Asset is UNCHANGED
            changeTypeByHash.set(assetHash, RunnerAssetChangeType.UNCHANGED);
            assetsUnchanged.push(existingAsset.id);
            if (metadata !== undefined) {
              // Skip no-op JSONB updates when metadata is identical so catch-up
              // runs over 100k unchanged assets don't emit per-row UPDATEs.
              // Full scans (skipFindings=false) use rawMetadata directly so
              // removed Phase 2 fields / disabled permissions are cleared.
              if (!stableMetadataEqual(metadata, existingAsset.metadata)) {
                unchangedMetadataUpdates.push({
                  id: existingAsset.id,
                  metadata,
                });
              }
            }
            if (urn && existingAsset.urn !== urn) {
              unchangedUrnUpdates.push({ id: existingAsset.id, urn });
            }
            if (scanCache !== undefined) {
              unchangedScanCacheUpdates.push({
                id: existingAsset.id,
                ...scanCache,
              });
            }
            existingAssetsMap.set(assetHash, {
              ...existingAsset,
              ...assetData,
              status: AssetStatus.UNCHANGED,
            });
          }
        }

        // Bulk create NEW assets
        if (assetsToCreate.length > 0) {
          await tx.asset.createMany({
            data: assetsToCreate,
          });

          const createdAssets = await tx.asset.findMany({
            where: {
              sourceId,
              hash: { in: assetsToCreate.map((a) => a.hash) },
            },
          });

          for (const createdAsset of createdAssets) {
            existingAssetsMap.set(createdAsset.hash, createdAsset);
          }
        }

        // Individual updates for UPDATED assets (Prisma limitation - no bulk update with different data)
        for (const { id, data } of assetsToUpdate) {
          await tx.asset.update({
            where: { id },
            data,
          });
        }

        // Bulk update UNCHANGED assets (same data for all)
        if (assetsUnchanged.length > 0) {
          await tx.asset.updateMany({
            where: { id: { in: assetsUnchanged } },
            data: {
              runnerId,
              status: AssetStatus.UNCHANGED,
              lastDiscoveredAt: scannedAt,
              ...(skipFindings ? {} : { lastScannedAt: scannedAt }),
              ...(scopeFingerprint ? { scopeFingerprint } : {}),
              absentUnderScope: null,
            },
          });
        }

        // Backfill metadata on UNCHANGED assets only when it actually changed.
        for (const { id, metadata } of unchangedMetadataUpdates) {
          await tx.asset.update({ where: { id }, data: { metadata } });
        }

        for (const { id, urn } of unchangedUrnUpdates) {
          await tx.asset.update({ where: { id }, data: { urn } });
        }

        // Same for scan-cache state on UNCHANGED assets.
        for (const {
          id,
          scanCache,
          contentHash,
        } of unchangedScanCacheUpdates) {
          await tx.asset.update({
            where: { id },
            data: { scanCache, contentHash },
          });
        }

        // Denormalize metadata/outcomes onto runner_assets for Phase 2 passes.
        // Skip copying metadata onto runner_assets during Phase 1 discovery
        // stubs (skipFindings=true): searchRunnerAssets falls back to
        // asset.metadata automatically, avoiding redundant JSONB copies across
        // 100k-asset catch-up runs.
        for (const asset of batch) {
          const assetHash = String(asset.hash);
          const metadata = skipFindings
            ? undefined
            : this.normalizeMetadata(asset.metadata);
          const detectorOutcomes = this.normalizeDetectorOutcomes(asset);
          const emptyText = this.normalizeEmptyText(asset);
          const textExtractionStatus =
            this.normalizeTextExtractionStatus(asset);

          if (
            metadata !== undefined ||
            detectorOutcomes !== undefined ||
            emptyText !== undefined ||
            textExtractionStatus !== undefined
          ) {
            await tx.runnerAsset.updateMany({
              where: { runnerId, assetHash },
              data: {
                ...(metadata !== undefined ? { metadata } : {}),
                ...(detectorOutcomes !== undefined ? { detectorOutcomes } : {}),
                ...(emptyText !== undefined ? { emptyText } : {}),
                ...(textExtractionStatus !== undefined
                  ? { textExtractionStatus }
                  : {}),
              },
            });
          }
        }

        // Bulk-stamp runner_assets.changeType grouped by changeType (at most 3
        // groups: CREATED, UPDATED, UNCHANGED) instead of 2 queries per asset.
        // Update existing rows first (fast path for registered runs); only
        // insert missing rows when fewer rows matched than expected.
        const hashesByChangeType = new Map<
          'CREATED' | 'UPDATED' | 'UNCHANGED',
          string[]
        >();
        for (const [assetHash, changeType] of changeTypeByHash.entries()) {
          const group = hashesByChangeType.get(changeType) ?? [];
          group.push(assetHash);
          hashesByChangeType.set(changeType, group);
        }
        for (const [changeType, hashes] of hashesByChangeType.entries()) {
          const stamped = await tx.runnerAsset.updateMany({
            where: {
              runnerId,
              assetHash: { in: hashes },
              ...this.overwritableChangeType(changeType),
            },
            data: { changeType },
          });
          if (stamped.count < hashes.length) {
            await tx.runnerAsset.createMany({
              data: hashes.map((assetHash) => ({
                runnerId,
                assetHash,
                changeType,
              })),
              skipDuplicates: true,
            });
          }
        }

        // When streaming ingestion, stubs are sent before detector results.
        // Skip all findings processing so existing findings are not resolved prematurely.
        if (skipFindings) {
          return {
            created: assetsToCreate.length,
            updated: assetsToUpdate.length,
            unchanged: assetsUnchanged.length,
            findings: 0,
            tagProblems,
          };
        }

        const tagRun = { sourceId, runnerId };
        const tags = await this.scanTags?.check(
          tx,
          tagRun,
          batch.flatMap((asset) => {
            const known = existingAssetsMap.get(String(asset.hash));
            if (!known || !Array.isArray(asset.asserted_tags)) return [];
            return {
              id: known.id,
              name: String(asset.name ?? known.name),
              columns: columnsOf(asset.metadata).map((column) => column.name),
              said: asset.asserted_tags as ScanTag[],
              complete: asset.asserted_tags_complete === true,
            };
          }),
          tagProblems,
        );

        // Collect individual detections with identity
        const incomingDetections: Map<string, any> = new Map();

        for (const asset of batch) {
          if (asset.findings?.length > 0) {
            const assetHash = String(asset.hash);
            const mappedAsset = existingAssetsMap.get(assetHash);

            if (!mappedAsset) {
              continue;
            }

            const assetId = mappedAsset.id;

            for (const finding of asset.findings) {
              // A tag that was removed by a person or refused finds nothing.
              if (tags?.dropsFinding(assetId, finding.custom_detector_key)) {
                continue;
              }
              const identity = generateDetectionIdentity({
                assetId,
                detectorType: finding.detector_type,
                findingType: finding.finding_type,
                matchedContent: finding.matched_content,
                customDetectorKey: finding.custom_detector_key,
                identityKey: finding.identity_key,
              });

              // Deduplicate within same scan
              const earlier = incomingDetections.get(identity);
              if (earlier) {
                // The same value in another column: that column is
                // classified by it too (utils/tabular-columns.ts).
                earlier.metadata = withTabularColumns(
                  earlier.metadata,
                  tabularColumnsOf(finding.metadata),
                );
              } else {
                incomingDetections.set(identity, {
                  detectionIdentity: identity,
                  assetId,
                  sourceId,
                  runnerId,
                  detectorType: finding.detector_type,
                  customDetectorId: finding.custom_detector_id || null,
                  customDetectorKey: finding.custom_detector_key || null,
                  customDetectorName: finding.custom_detector_name || null,
                  findingType: finding.finding_type,
                  category: finding.category,
                  severity: finding.severity.toUpperCase(),
                  confidence: finding.confidence,
                  matchedContent: finding.matched_content,
                  redactedContent: finding.redacted_content || null,
                  contextBefore: finding.context_before || null,
                  contextAfter: finding.context_after || null,
                  embedContentHash: embeddingContentHash(
                    finding.context_before,
                    finding.matched_content,
                    finding.context_after,
                  ),
                  location: finding.location || null,
                  metadata: (() => {
                    const raw = finding.metadata;
                    if (!raw || typeof raw !== 'object') return null;
                    const filtered = Object.fromEntries(
                      Object.entries(raw as Record<string, unknown>).filter(
                        ([k]) => k !== 'embedding' && k !== 'pipeline_result',
                      ),
                    );
                    return Object.keys(filtered).length > 0 ? filtered : null;
                  })(),
                  detectedAt: new Date(finding.detected_at || Date.now()),
                  pipelineResult:
                    finding.pipeline_result || finding.extracted_data || null,
                });
              }
            }
          }
        }

        const customDetectorKeys = Array.from(
          new Set(
            Array.from(incomingDetections.values())
              .map((d) => d.customDetectorKey)
              .filter(
                (key): key is string =>
                  typeof key === 'string' && key.trim().length > 0,
              )
              .map((key) => key.trim()),
          ),
        );
        if (customDetectorKeys.length > 0) {
          const customDetectors = await tx.customDetector.findMany({
            where: {
              key: { in: customDetectorKeys },
            },
            select: {
              id: true,
              key: true,
              name: true,
            },
          });
          const customDetectorByKey = new Map(
            customDetectors.map((detector) => [detector.key, detector]),
          );
          for (const detection of incomingDetections.values()) {
            const key = detection.customDetectorKey;
            if (typeof key !== 'string' || key.trim().length === 0) {
              continue;
            }
            const mapped = customDetectorByKey.get(key.trim());
            if (!mapped) {
              continue;
            }
            detection.customDetectorId = mapped.id;
            if (!detection.customDetectorName) {
              detection.customDetectorName = mapped.name;
            }
          }
        }

        // Look up the prior row for each *incoming* detection so re-detections
        // keep their history/manual overrides. Scoped by detectionIdentity (a
        // unique index), never by assetId: an asset can accumulate hundreds of
        // thousands of findings across pages, and loading them all — with
        // matched_content, contexts, metadata and history — is what drove the
        // API into repeated JS-heap OOM crashes on desktop. Memory here is now
        // O(incoming batch) instead of O(asset history).
        //
        // Findings that disappeared are *not* resolved here; that is the
        // runner-scoped stale-findings pass in finalizeIngestRun.
        const incomingIdentities = Array.from(incomingDetections.keys());
        const existingMap = new Map<
          string,
          {
            id: string;
            detectionIdentity: string;
            status: FindingStatus;
            severity: Severity;
            confidence: Prisma.Decimal | null;
            matchedContent: string | null;
            resolvedAt: Date | null;
            resolutionReason: string | null;
            history: Prisma.JsonValue;
            detectedAt: Date;
            firstDetectedAt: Date | null;
          }
        >();
        for (
          let offset = 0;
          offset < incomingIdentities.length;
          offset += EXISTING_FINDING_LOOKUP_CHUNK
        ) {
          const rows = await tx.finding.findMany({
            where: {
              detectionIdentity: {
                in: incomingIdentities.slice(
                  offset,
                  offset + EXISTING_FINDING_LOOKUP_CHUNK,
                ),
              },
            },
            // Only the columns the reconciliation below actually reads. The
            // omitted ones (contexts, redacted content, metadata, location)
            // are always overwritten from the incoming detection anyway.
            select: {
              id: true,
              detectionIdentity: true,
              status: true,
              severity: true,
              confidence: true,
              matchedContent: true,
              resolvedAt: true,
              resolutionReason: true,
              history: true,
              // Read only to invalidate the statistics rollup. Re-detecting a
              // finding MOVES detected_at to this run's time, so its old day's
              // pre-aggregated row still counts a finding that is no longer
              // there. Without the previous value there is nothing to mark
              // dirty and that day over-counts until the next full rebuild.
              detectedAt: true,
              firstDetectedAt: true,
            },
          });
          for (const row of rows) existingMap.set(row.detectionIdentity, row);
        }

        // The columns earlier pages and runs found the same values in, kept
        // (utils/tabular-columns.ts). Read apart from the rows above and only
        // as names, so whole metadata documents stay out of memory.
        const tabularIdentities = incomingIdentities.filter((identity) => {
          const known = existingMap.get(identity);
          return known !== undefined && known.status !== FindingStatus.RESOLVED;
        });
        for (
          let offset = 0;
          offset < tabularIdentities.length;
          offset += EXISTING_FINDING_LOOKUP_CHUNK
        ) {
          const rows = await tx.$queryRaw<
            { detection_identity: string; tabular: unknown }[]
          >`
            SELECT detection_identity,
                   jsonb_build_object(
                     'tabular_column_name', metadata->'tabular_column_name',
                     'tabular_column_names', metadata->'tabular_column_names'
                   ) AS tabular
              FROM findings
             WHERE detection_identity = ANY(${tabularIdentities.slice(
               offset,
               offset + EXISTING_FINDING_LOOKUP_CHUNK,
             )})
               AND metadata ? 'tabular_column_name'`;
          for (const row of rows) {
            const detection = incomingDetections.get(row.detection_identity);
            if (!detection) continue;
            detection.metadata = withTabularColumns(
              detection.metadata,
              tabularColumnsOf(row.tabular),
            );
          }
        }

        const toCreate: any[] = [];
        const toUpdate: any[] = [];
        // Days whose pre-aggregated finding counts this batch invalidates.
        // Re-detection moves detected_at forward, so the day a finding is
        // leaving needs recomputing just as much as the day it lands on.
        const staleStatsDays: Date[] = [];
        let newFindings = 0;

        // Process each detection
        for (const [identity, detection] of incomingDetections) {
          const existing = existingMap.get(identity);

          if (!existing) {
            // NEW DETECTION
            // Strip extraction-only fields that don't belong on the Finding model
            const findingData = Object.fromEntries(
              Object.entries(detection as Record<string, unknown>).filter(
                ([k]) => k !== 'pipelineResult',
              ),
            );
            toCreate.push({
              ...findingData,
              status: FindingStatus.OPEN,
              firstDetectedAt: detection.detectedAt,
              lastDetectedAt: detection.detectedAt,
              history: historyColumn(
                historyForStorage([
                  {
                    timestamp: detection.detectedAt,
                    runnerId,
                    eventType: HistoryEventType.DETECTED,
                    status: FindingStatus.OPEN,
                    severity: detection.severity,
                    confidence: detection.confidence,
                  },
                ]),
              ),
            });
            newFindings++;
          } else {
            // EXISTING DETECTION
            const currentHistory: unknown[] = Array.isArray(existing.history)
              ? existing.history
              : [];
            const lastStatusChange = lastEntryOfType(
              currentHistory,
              HistoryEventType.STATUS_CHANGED,
            );
            const lastSeverityChange = lastEntryOfType(
              currentHistory,
              HistoryEventType.SEVERITY_CHANGED,
            );
            const statusOverride = lastStatusChange
              ? lastStatusChange.status !== FindingStatus.OPEN
              : false;
            const severityOverride = Boolean(lastSeverityChange);
            const wasResolved = existing.status === FindingStatus.RESOLVED;
            const shouldReopen = wasResolved && !statusOverride;
            const statusToApply = shouldReopen
              ? FindingStatus.OPEN
              : existing.status;
            const severityToApply = severityOverride
              ? existing.severity
              : detection.severity;

            // Check if finding content has changed
            const hasChanged =
              shouldReopen ||
              (!severityOverride && existing.severity !== detection.severity) ||
              Number(existing.confidence) !== detection.confidence ||
              existing.matchedContent !== detection.matchedContent;

            if (hasChanged) {
              // Finding changed - add history entry
              const eventType = shouldReopen
                ? HistoryEventType.RE_OPENED
                : HistoryEventType.RE_DETECTED;

              // When re-opening, also append STATUS_CHANGED(OPEN) so that
              // hasManualStatusOverride correctly reflects the current state.
              // Without this, a previous STATUS_CHANGED(RESOLVED) in history
              // would prevent future auto-resolution when the finding disappears.
              const extraHistoryEntries = shouldReopen
                ? historyForStorage([
                    {
                      timestamp: detection.detectedAt,
                      runnerId,
                      eventType: HistoryEventType.STATUS_CHANGED,
                      status: FindingStatus.OPEN,
                      severity: severityToApply,
                      changeReason:
                        'Re-opened: detection found again after resolution',
                    },
                  ])
                : [];

              if (existing.detectedAt) staleStatsDays.push(existing.detectedAt);
              if (existing.firstDetectedAt) {
                staleStatsDays.push(existing.firstDetectedAt);
              }
              toUpdate.push({
                id: existing.id,
                data: {
                  runnerId,
                  severity: severityToApply,
                  confidence: detection.confidence,
                  matchedContent: detection.matchedContent,
                  redactedContent: detection.redactedContent,
                  contextBefore: detection.contextBefore,
                  contextAfter: detection.contextAfter,
                  embedContentHash: detection.embedContentHash,
                  location: detection.location,
                  metadata: detection.metadata,
                  customDetectorId: detection.customDetectorId,
                  customDetectorKey: detection.customDetectorKey,
                  customDetectorName: detection.customDetectorName,
                  status: statusToApply,
                  detectedAt: detection.detectedAt,
                  lastDetectedAt: detection.detectedAt,
                  resolvedAt: shouldReopen ? null : existing.resolvedAt,
                  resolutionReason: shouldReopen
                    ? null
                    : existing.resolutionReason,
                  history: historyColumn([
                    ...currentHistory,
                    historyEntryForStorage({
                      timestamp: detection.detectedAt,
                      runnerId,
                      eventType,
                      status: statusToApply,
                      severity: severityToApply,
                      confidence: detection.confidence,
                    }),
                    ...extraHistoryEntries,
                  ]),
                },
              });
            } else {
              // Finding unchanged - just update lastDetectedAt without history entry
              if (existing.detectedAt) staleStatsDays.push(existing.detectedAt);
              toUpdate.push({
                id: existing.id,
                data: {
                  runnerId,
                  lastDetectedAt: detection.detectedAt,
                  detectedAt: detection.detectedAt,
                  // Update context and location in case they changed
                  contextBefore: detection.contextBefore,
                  contextAfter: detection.contextAfter,
                  embedContentHash: detection.embedContentHash,
                  location: detection.location,
                  metadata: detection.metadata,
                  customDetectorId: detection.customDetectorId,
                  customDetectorKey: detection.customDetectorKey,
                  customDetectorName: detection.customDetectorName,
                },
              });
            }

            existingMap.delete(identity); // Mark as processed
          }
        }

        // Bulk create new findings. Chunked: a finding-dense page can produce
        // ~9k rows, and handing Prisma one array that large means the whole
        // parameter set (matched content, contexts, metadata, history) is
        // serialised at once — a multi-hundred-MB spike on exactly the path
        // that was OOMing.
        for (
          let offset = 0;
          offset < toCreate.length;
          offset += FINDING_CREATE_CHUNK
        ) {
          await tx.finding.createMany({
            data: toCreate.slice(offset, offset + FINDING_CREATE_CHUNK),
          });
        }

        // Update existing findings
        for (const update of toUpdate) {
          await tx.finding.update({
            where: { id: update.id },
            data: update.data,
          });
        }

        // Save extraction data for findings that have it
        // We need to look up the finding IDs after createMany since Prisma doesn't return them
        const detectionsWithExtraction = Array.from(
          incomingDetections.values(),
        ).filter((d) => d.pipelineResult != null && d.customDetectorKey);
        if (detectionsWithExtraction.length > 0) {
          const identities = detectionsWithExtraction.map(
            (d) => d.detectionIdentity,
          );
          const savedFindings = await tx.finding.findMany({
            where: { detectionIdentity: { in: identities } },
            select: { id: true, detectionIdentity: true },
          });
          const savedFindingByIdentity = new Map(
            savedFindings.map((f) => [f.detectionIdentity, f]),
          );
          for (const detection of detectionsWithExtraction) {
            const savedFinding = savedFindingByIdentity.get(
              detection.detectionIdentity,
            );
            if (!savedFinding) continue;
            await this.customDetectorExtractionsService.createFromIngestion(
              {
                findingId: savedFinding.id,
                customDetectorId: detection.customDetectorId ?? null,
                customDetectorKey: detection.customDetectorKey,
                sourceId: detection.sourceId,
                assetId: detection.assetId,
                runnerId: detection.runnerId ?? null,
                detectorVersion: 1,
                pipelineResult: detection.pipelineResult,
                extractedAt: detection.detectedAt ?? new Date(),
              },
              // Use the transaction client so the FK to the just-created finding resolves.
              tx,
            );
          }
        }

        // Last, because it locks the tags it changes until the commit.
        if (tags) await this.scanTags!.write(tx, tagRun, tags);

        return {
          created: assetsToCreate.length,
          updated: assetsToUpdate.length,
          unchanged: assetsUnchanged.length,
          findings: newFindings,
          tagProblems,
          staleStatsDays,
          ingestedUrns: [...ingestedUrns],
        };
      },
      {
        timeout: 60000, // 60 s — reduced batch size (15) keeps this achievable even under load
        // Fail fast (P2028 → 503) rather than queue when the pool is exhausted.
        // The CLI retry policy backs off and retries, so a fast rejection is
        // preferable to piling more work onto an already-overloaded database.
        maxWait: 10000,
      },
    );
    this.embeddingQueue?.enqueue(embeddingContents);
    // Scheduled after the transaction commits so the refresh reads the rows it
    // was told about. Ingest calls this once per batch and a scan runs
    // thousands of batches; the scheduler coalesces them onto one job per
    // window, so the cost here is one `ON CONFLICT DO NOTHING` insert.
    // `new Date()` covers the rows this batch wrote; staleStatsDays covers the
    // rows it moved off an earlier day.
    const { staleStatsDays = [], ingestedUrns = [], ...ingestResult } = result;
    if (ingestResult.findings > 0 || staleStatsDays.length > 0) {
      await this.statsJobs?.scheduleForDays(
        [new Date(), ...staleStatsDays],
        'findings ingested',
      );
    }

    // Another source may have drawn a lineage edge at one of these objects
    // before it existed here. Binding them now is what makes cross-system
    // lineage independent of the order the two sources were scanned in.
    //
    // After the commit, and never fatal: a scan that ingested its assets has
    // done its job even if the stitch fails, and the next run retries it.
    if (ingestedUrns.length > 0 && this.graph) {
      try {
        const stitched = await this.graph.stitchExternalEdges(ingestedUrns);
        if (stitched > 0) {
          this.logger.log(
            `Stitched ${stitched} cross-system lineage edge(s) onto newly ingested assets`,
          );
        }
      } catch (error) {
        this.logger.warn(
          `Could not stitch cross-system lineage edges: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    // What these assets link to, and what already links to them, as edges:
    // without them a link is only a hash in a list, and nothing that walks
    // the graph (Explore, lineage, cases) can see it. Never fatal, like the
    // stitch above.
    if (this.graph) {
      try {
        await this.graph.linkReferences(
          sourceId,
          batch.map((asset) => String(asset.hash)),
        );
      } catch (error) {
        this.logger.warn(
          `Could not link referenced assets: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    await this.declareEntities(sourceId, batch);
    return ingestResult;
  }

  /**
   * Upsert the entities this batch's assets declared (G5 R12): a register-like
   * source says "this record *is* ACME Holding GmbH", and the entity is
   * anchored to the record's URN. After the commit and never fatal, like the
   * lineage stitch above — the assets are ingested whatever happens here, and
   * the declaration is re-read from asset metadata on the next scan.
   */
  private async declareEntities(
    sourceId: string,
    assets: Record<string, any>[],
  ): Promise<void> {
    if (!this.entities) return;
    const declaring = assets.filter((asset) =>
      declaredEntityOf(this.metadataRecord(asset.metadata)),
    );
    if (declaring.length === 0) return;
    try {
      const rows = await this.prisma.asset.findMany({
        where: {
          sourceId,
          hash: { in: declaring.map((asset) => String(asset.hash)) },
        },
        select: { id: true, hash: true, urn: true },
      });
      const byHash = new Map(rows.map((row) => [row.hash, row]));
      const declarations = declaring.flatMap((asset) => {
        const row = byHash.get(String(asset.hash));
        const entity = declaredEntityOf(this.metadataRecord(asset.metadata));
        return row && entity
          ? [{ assetId: row.id, urn: row.urn, sourceId, entity }]
          : [];
      });
      const result = await this.entities.declareMany(declarations);
      if (result.declared > 0) {
        this.logger.log(
          `Declared ${result.declared} entit(ies) from source ${sourceId} (${result.created} new)`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Could not upsert declared entities: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}

/**
 * The schema filter: assets in any of these schemas, `""` standing for an
 * asset with none (a file, a page). Null when nothing is asked for.
 */
export function assetSchemaWhere(assetFilters: {
  schema?: unknown;
}): Prisma.AssetWhereInput | null {
  if (!Array.isArray(assetFilters.schema)) return null;
  const asked = [
    ...new Set(
      assetFilters.schema.filter(
        (value): value is string => typeof value === 'string',
      ),
    ),
  ];
  if (!asked.length) return null;
  const named = asked.filter((value) => value !== '');
  const parts: Prisma.AssetWhereInput[] = [];
  if (named.length) parts.push({ schemaName: { in: named } });
  if (named.length < asked.length) parts.push({ schemaName: null });
  return { OR: parts };
}
