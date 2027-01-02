import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  TriggerType,
  RunnerExecutionMode,
  RunnerStatus,
  RunnerAssetStatus,
} from '@prisma/client';
import {
  IsOptional,
  IsBoolean,
  IsEnum,
  IsString,
  IsInt,
  Min,
  IsArray,
  IsObject,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

import {
  TAG_PROBLEM_REASONS,
  type TagProblem,
  type TagProblemReason,
} from '../../tags/tag-problems';

export const LOG_LEVELS = [
  'TRACE',
  'DEBUG',
  'INFO',
  'WARN',
  'ERROR',
  'FATAL',
  'UNKNOWN',
] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const LOG_SORT_ORDERS = ['asc', 'desc'] as const;
export type LogSortOrder = (typeof LOG_SORT_ORDERS)[number];

export const LOG_STREAMS = ['stderr', 'stdout', 'combined'] as const;
export type LogStream = (typeof LOG_STREAMS)[number];

export class StartRunnerDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  triggeredBy?: string;

  @ApiProperty({ enum: TriggerType, default: TriggerType.MANUAL })
  @IsOptional()
  @IsEnum(TriggerType)
  triggerType?: TriggerType = TriggerType.MANUAL;

  @ApiProperty({
    required: false,
    default: false,
    description:
      "Ignore the scan cache for this run and re-process every asset with every detector. The source's stored configuration is untouched, so subsequent runs cache again.",
  })
  @IsOptional()
  @IsBoolean()
  forceFullRescan?: boolean;
}

export class CreateExternalRunnerDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  triggeredBy?: string;
}

export class ListRunnersQueryDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  sourceId?: string;

  @ApiProperty({ enum: RunnerStatus, required: false })
  @IsOptional()
  @IsEnum(RunnerStatus)
  status?: RunnerStatus;

  @ApiProperty({ required: false, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number = 0;

  @ApiProperty({ required: false, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  take?: number = 20;
}

export class SourceInfoDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  type: string;
}

export class TextCoverageDto {
  @ApiProperty({ default: 0 })
  extracted: number;

  @ApiProperty({ default: 0 })
  empty: number;

  @ApiProperty({ default: 0 })
  engineUnavailable: number;

  @ApiProperty({ default: 0 })
  zeroFrames: number;

  @ApiProperty({ default: 0 })
  failed: number;

  @ApiProperty({ default: 0 })
  notApplicable: number;

  @ApiProperty({ default: 0 })
  unknown: number;
}

export class RunnerDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  sourceId: string;

  @ApiProperty({ required: false, nullable: true })
  triggeredBy?: string | null;

  @ApiProperty()
  triggeredAt: Date;

  @ApiProperty({ enum: TriggerType })
  triggerType: TriggerType;

  @ApiProperty({ enum: RunnerStatus })
  status: RunnerStatus;

  @ApiProperty({
    enum: RunnerExecutionMode,
    required: false,
    nullable: true,
  })
  executionMode?: RunnerExecutionMode | null;

  @ApiProperty({ required: false, nullable: true })
  startedAt?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  completedAt?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  durationMs?: number | null;

  @ApiProperty({ type: Object })
  recipe: Record<string, unknown>;

  @ApiProperty({ type: Object, required: false, nullable: true })
  detectors?: Record<string, unknown> | null;

  @ApiProperty({ default: 0 })
  assetsCreated: number;

  @ApiProperty({ default: 0 })
  assetsUpdated: number;

  @ApiProperty({ default: 0 })
  assetsUnchanged: number;

  @ApiProperty({ default: 0 })
  assetsDeleted: number;

  @ApiProperty({
    default: 0,
    description:
      'Assets absent from this run but retained because they were ingested ' +
      'under a different source scope. Their findings remain OPEN. A non-zero ' +
      'value means the scope moved and those assets are no longer covered.',
  })
  assetsOutOfScope: number;

  @ApiProperty({
    default: 0,
    description:
      'Assets this run skipped entirely because their content and every ' +
      'applicable detector configuration were unchanged since their last ' +
      'completed scan. Their findings were carried forward, not re-detected.',
  })
  assetsSkippedCached: number;

  @ApiProperty({
    default: 0,
    description:
      'Individual detector runs the scan cache avoided across all assets, ' +
      'including partial skips where only some detectors had to re-run.',
  })
  detectorRunsSkipped: number;

  @ApiProperty({
    default: 0,
    description: 'Relationship edges this run emitted and the API resolved.',
  })
  relationshipsEmitted: number;

  @ApiProperty({
    default: 0,
    description:
      "Relationship passes that raised inside the connector's own code. " +
      'Counts passes, not edges — a pass that failed never got to say how ' +
      'many edges it would have produced. Any non-zero value makes the run ' +
      'WARNING: lineage can otherwise be entirely absent from a green run.',
  })
  relationshipsFailed: number;

  @ApiProperty({
    default: 0,
    description:
      'Edges the connector assembled and could not send. Also makes the run ' +
      'WARNING.',
  })
  relationshipsLost: number;

  @ApiProperty({
    default: 0,
    description:
      'Edges accepted with an endpoint that could not be resolved. Routinely ' +
      'the other half of a cross-source edge that has not been ingested yet, ' +
      'so this never downgrades a run on its own.',
  })
  relationshipsDropped: number;

  @ApiProperty({
    required: false,
    nullable: true,
    type: () => [RunnerTagProblemDto],
    description:
      'What went wrong with tags, once per tag and reason. A tag never fails ' +
      'a run; anything but person_set and person_removed makes it WARNING.',
  })
  tagProblems?: RunnerTagProblemDto[] | null;

  @ApiProperty({
    required: false,
    nullable: true,
    description:
      'Fingerprint of the scope-determining config this run covered. Runs ' +
      'sharing a fingerprint are directly comparable.',
  })
  scopeFingerprint?: string | null;

  @ApiProperty({
    default: 0,
    description:
      'Findings currently associated with this run — created, re-detected, or ' +
      'resolved by it. NOT a count of new discoveries: after reconciliation it ' +
      "is closer to the source's open set as of this run. Use findingsCreated " +
      'for what this run actually found that was new.',
  })
  totalFindings: number;

  @ApiProperty({
    default: 0,
    description: 'Findings first seen by this run.',
  })
  findingsCreated: number;

  @ApiProperty({
    default: 0,
    description: 'Previously open findings resolved by this run.',
  })
  findingsResolved: number;

  @ApiProperty({
    default: 0,
    description:
      'Previously known findings re-detected and retained as current by this run.',
  })
  findingsRetained: number;

  @ApiProperty({
    default: 0,
    description:
      'Assets that should have carried text but yielded none — typically OCR ' +
      'or transcription returning empty. These are not errors: the asset ' +
      'ingested fine, but its content was never read, so any detector result ' +
      'for it covers nothing. Read alongside assetsUnchanged before trusting a ' +
      'run: a high value means the corpus is largely unscanned.',
  })
  assetsWithoutText: number;

  @ApiProperty({ type: TextCoverageDto, required: false, nullable: true })
  textCoverage?: TextCoverageDto | null;

  @ApiProperty({
    type: Object,
    required: false,
    nullable: true,
    description:
      'Per ctx.cohort() the run walked: {bands: {newest|oldest|random: {visited, hits, exhausted}}, ' +
      'weightsUsed, declared, minShare, universeSize}. hits = keys with a new HIGH/CRITICAL finding.',
  })
  cohortYield?: Record<string, unknown> | null;

  @ApiProperty({ required: false, nullable: true })
  errorMessage?: string | null;

  @ApiProperty({ type: Object, required: false, nullable: true })
  errorDetails?: Record<string, unknown> | null;

  @ApiProperty({ required: false, nullable: true })
  jobName?: string | null;

  @ApiProperty({ required: false, nullable: true })
  jobNamespace?: string | null;

  @ApiProperty({ type: SourceInfoDto, required: false })
  source?: SourceInfoDto;
}

export class ListRunnersResponseDto {
  @ApiProperty({ type: [RunnerDto] })
  runners: RunnerDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  skip: number;

  @ApiProperty()
  take: number;
}

export class StopRunnerResponseDto {
  @ApiProperty()
  message: string;
}

export class DeleteRunnerResponseDto {
  @ApiProperty()
  message: string;
}

export class SearchRunnerLogsBodyDto {
  @ApiProperty({
    required: false,
    description: 'Opaque pagination cursor (i:N = skip N entries)',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiProperty({
    required: false,
    description: 'Index-based skip (takes precedence over cursor)',
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;

  @ApiProperty({ required: false, default: 200, minimum: 1, maximum: 1000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  take?: number = 200;

  @ApiProperty({ required: false, description: 'Full-text search on message' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiProperty({
    required: false,
    type: [String],
    enum: LOG_LEVELS,
    description: 'Filter by log levels',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  levels?: string[];

  @ApiProperty({
    required: false,
    enum: LOG_SORT_ORDERS,
    default: 'asc',
    description:
      'asc = oldest first (cursor-based), desc = newest first (index-based)',
  })
  @IsOptional()
  @IsString()
  sortOrder?: LogSortOrder = 'asc';

  @ApiProperty({
    required: false,
    type: [String],
    enum: LOG_STREAMS,
    description: 'Filter by stream type',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  streams?: string[];
}

export class RunnerLogEntryDto {
  @ApiProperty({ description: 'Opaque pagination cursor for this entry' })
  cursor: string;

  @ApiProperty({
    description: 'Log timestamp in ISO-8601 format',
    required: false,
    nullable: true,
  })
  timestamp: string | null;

  @ApiProperty({
    description: 'Log stream source',
    enum: LOG_STREAMS,
  })
  stream: 'stderr' | 'stdout' | 'combined';

  @ApiProperty()
  message: string;

  @ApiProperty({
    description: 'Inferred log level',
    enum: LOG_LEVELS,
  })
  level: LogLevel;
}

export class RunnerLogsResponseDto {
  @ApiProperty()
  runnerId: string;

  @ApiProperty({ type: [RunnerLogEntryDto] })
  entries: RunnerLogEntryDto[];

  @ApiProperty({ required: false, nullable: true })
  nextCursor: string | null;

  @ApiProperty({ description: 'Cursor for the next page (i:N format)' })
  cursor: string;

  @ApiProperty()
  hasMore: boolean;

  @ApiProperty({ minimum: 1, maximum: 1000 })
  take: number;

  @ApiProperty({ description: 'Total filtered entry count (for pagination)' })
  total: number;
}

export class RegisterDiscoveredAssetsDto {
  @ApiProperty({
    type: [String],
    description: 'Asset hashes to register as PENDING',
  })
  @IsArray()
  @IsString({ each: true })
  @ArrayMinSize(1)
  assetHashes: string[];

  @ApiProperty({
    required: false,
    default: false,
    description:
      "Return each asset's persisted scan-cache state alongside the registration. The CLI uses it to skip assets whose content and detector configuration are unchanged. It must be read here, before the discovery ingest overwrites the stored checksum with the incoming one.",
  })
  @IsOptional()
  @IsBoolean()
  includeScanCache?: boolean;

  @ApiProperty({
    required: false,
    default: false,
    description:
      'Return a map of assetHash -> stored checksum for registered assets that already have non-empty metadata.columns persisted. The CLI uses this to skip re-probing unchanged files and continue schema discovery across runs.',
  })
  @IsOptional()
  @IsBoolean()
  includeColumnChecksums?: boolean;
}

export class ScanCacheEntryDto {
  @ApiProperty()
  hash: string;

  @ApiProperty({ nullable: true })
  checksum: string | null;

  @ApiProperty({ nullable: true })
  contentHash: string | null;

  @ApiProperty({ nullable: true })
  scopeFingerprint: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    description:
      'Configuration fingerprint each detector last succeeded with, keyed by detector type or CUSTOM::<key>',
  })
  detectors: Record<string, string>;

  @ApiProperty({ nullable: true })
  findingsTotal: number | null;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  findingsBySeverity: Record<string, number> | null;

  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  findingsByDetector: Record<string, Record<string, number>> | null;

  @ApiProperty({ nullable: true })
  emptyText: boolean | null;

  @ApiProperty({ nullable: true })
  textExtractionStatus: string | null;
}

export class FindingsBySeverityDto {
  @ApiProperty({ required: false, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  critical?: number;

  @ApiProperty({ required: false, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  high?: number;

  @ApiProperty({ required: false, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  medium?: number;

  @ApiProperty({ required: false, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  low?: number;

  @ApiProperty({ required: false, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  info?: number;
}

export class RunnerAssetStatusUpdateItem {
  @ApiProperty({ description: 'Asset hash' })
  @IsString()
  assetHash: string;

  @ApiProperty({ enum: ['PROCESSING', 'PROCESSED', 'SKIPPED', 'ERROR'] })
  @IsEnum(RunnerAssetStatus)
  status: 'PROCESSING' | 'PROCESSED' | 'SKIPPED' | 'ERROR';

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  errorMessage?: string;

  @ApiProperty({
    required: false,
    minimum: 0,
    description: 'Total findings count',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  findingsTotal?: number;

  @ApiProperty({
    required: false,
    type: FindingsBySeverityDto,
    description: 'Finding counts per severity level',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => FindingsBySeverityDto)
  findingsBySeverity?: FindingsBySeverityDto;

  @ApiProperty({
    required: false,
    description:
      'Finding counts per detector: { [detectorType]: { total, critical?, high?, … } }',
  })
  @IsOptional()
  @IsObject()
  findingsByDetector?: Record<
    string,
    { total: number } & Partial<FindingsBySeverityDto>
  >;

  @ApiProperty({
    required: false,
    default: false,
    description:
      'The run skipped this asset on scan-cache evidence instead of scanning it. Its finding counts are carried forward from the previous scan.',
  })
  @IsOptional()
  @IsBoolean()
  cacheHit?: boolean;
}

export class UpdateRunnerAssetStatusDto {
  @ApiProperty({ type: [RunnerAssetStatusUpdateItem] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RunnerAssetStatusUpdateItem)
  @ArrayMinSize(1)
  assets: RunnerAssetStatusUpdateItem[];
}

export class RegisterDiscoveredAssetsResponseDto {
  @ApiProperty()
  registered: number;

  @ApiProperty({
    type: [ScanCacheEntryDto],
    required: false,
    description:
      'Present only when includeScanCache was requested. An asset appears here only if its last scan completed cleanly enough to persist scan-cache state, so an absent hash always means "process this in full".',
  })
  cache?: ScanCacheEntryDto[];

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
    description:
      'Present only when includeColumnChecksums was requested. Maps assetHash -> stored checksum for assets that already have persisted metadata.columns.',
  })
  columnChecksums?: Record<string, string>;
}

export class RunnerAssetProgressDto {
  @ApiProperty()
  pending: number;

  @ApiProperty()
  processing: number;

  @ApiProperty()
  processed: number;

  @ApiProperty()
  skipped: number;

  @ApiProperty()
  error: number;

  @ApiProperty()
  total: number;
}

/**
 * Why a queued run has not started yet.
 *
 * A PENDING run used to show as PENDING and nothing else, so a run about to
 * start and one waiting behind another tenant's 13.9-hour sweep looked the
 * same (GENESIS field report P1).
 */
export class RunnerQueuePositionDto {
  @ApiProperty()
  runnerId!: string;

  @ApiProperty({ enum: RunnerStatus })
  status!: RunnerStatus;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      "1-based place in this workspace's own queue. Null when the run is not queued.",
  })
  positionInNamespace!: number | null;

  @ApiProperty({
    description:
      'True when this run is in the lane that goes ahead of scheduled sweeps: an operator-triggered run, or a source that has never completed one.',
  })
  priority!: boolean;

  @ApiProperty({
    description:
      'Scans running across the whole deployment. -1 when that count could not be read, which is not the same as zero.',
  })
  runningNow!: number;

  @ApiProperty({
    description: 'Concurrent scans this deployment allows. 0 means unlimited.',
  })
  concurrencyLimit!: number;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Human-readable explanation, or null when the run is not queued.',
  })
  reason!: string | null;
}

/** `ctx.query_assets()` from a CUSTOM notebook, relayed by the CLI. */
export class RunnerAssetQueryDto {
  @ApiProperty({
    required: false,
    description:
      'Id or exact name of the source whose assets to read. Leave out to read every source in the namespace.',
  })
  source?: string;

  @ApiProperty({
    required: false,
    description: 'Asset kind, e.g. "record".',
  })
  kind?: string;

  @ApiProperty({
    required: false,
    type: Object,
    description:
      'Metadata predicates: {"legal_form_code": {"in": ["GES", "AG"]}, "filing_count": {"gt": 0}}. ' +
      'Operators: eq, in, exists, gt, gte, lt, lte. Values compare as JSON: a number matches only a number.',
  })
  where?: Record<string, Record<string, unknown>>;

  @ApiProperty({
    required: false,
    type: Object,
    description:
      'Leave out assets whose metadata[key] matches an asset the calling source scanned within sinceDays: {"key": "firmenbuchnummer", "sinceDays": 90}.',
  })
  excludeVisited?: { key: string; sinceDays: number };

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Metadata keys to return with each asset (at most 20).',
  })
  select?: string[];

  @ApiProperty({
    required: false,
    description: 'Case-insensitive match on the asset name.',
  })
  search?: string;

  @ApiProperty({
    required: false,
    type: [String],
    description:
      'Asset statuses (NEW, UPDATED, UNCHANGED, DELETED). Default: all but DELETED.',
  })
  status?: string[];

  @ApiProperty({
    required: false,
    type: Object,
    description:
      'Assets with a current link to glossary terms: {"keys": ["pii"], "includeNarrower": true, "methods": ["DECLARED"]}.',
  })
  term?: { keys: string[]; includeNarrower?: boolean; methods?: string[] };

  @ApiProperty({
    required: false,
    type: Object,
    description:
      'Assets that have findings matching: {"detectorType": [...], "customDetectorKey": [...], "findingType": [...], "severity": [...], "status": [...] (default OPEN), "assertedBySourceId": [...]}.',
  })
  findings?: Record<string, string[]>;

  @ApiProperty({
    required: false,
    type: Object,
    description:
      'Meaning search, best match first: {"query": "...", "mode": "hybrid" | "vector"}. Ranks at most 200 assets; page with the returned cursor.',
  })
  semantic?: { query: string; mode?: string };

  @ApiProperty({
    required: false,
    type: [String],
    description: 'Extras per asset. "findings": its first 50 open findings.',
  })
  include?: string[];

  @ApiProperty({ required: false, default: 1000, maximum: 5000 })
  limit?: number;

  @ApiProperty({
    required: false,
    description: 'nextCursor from the previous page of the same query.',
  })
  cursor?: string;
}

export class RunnerAssetFindingSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() detectorType!: string;
  @ApiProperty({ nullable: true, type: String }) customDetectorKey!:
    string | null;
  @ApiProperty() findingType!: string;
  @ApiProperty() severity!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ nullable: true, type: String }) assertedBySourceId!:
    string | null;
}

export class RunnerAssetQueryItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() assetHash!: string;
  @ApiProperty({ nullable: true, type: String }) urn!: string | null;
  @ApiProperty() sourceId!: string;
  @ApiProperty() sourceName!: string;
  @ApiProperty({ nullable: true, type: String }) externalId!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() url!: string;
  @ApiProperty({ type: Object }) metadata!: Record<string, unknown>;
  @ApiProperty({ required: false, type: [RunnerAssetFindingSummaryDto] })
  findings?: RunnerAssetFindingSummaryDto[];
}

export class RunnerAssetQueryResponseDto {
  @ApiProperty({ type: [RunnerAssetQueryItemDto] })
  items!: RunnerAssetQueryItemDto[];

  @ApiProperty({ nullable: true, type: String })
  nextCursor!: string | null;
}

/** `ctx.query_sources()`: which sources exist. Never returns configuration. */
export class RunnerSourceQueryDto {
  @ApiProperty({ required: false }) search?: string;
  @ApiProperty({
    required: false,
    type: [String],
    description: 'Source types, e.g. POSTGRESQL.',
  })
  type?: string[];
  @ApiProperty({
    required: false,
    type: [String],
    description: 'Latest run status.',
  })
  status?: string[];
  @ApiProperty({ required: false, default: 1000, maximum: 5000 })
  limit?: number;
  @ApiProperty({ required: false }) cursor?: string;
}

export class RunnerSourceItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() type!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ nullable: true, type: String }) runnerStatus!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

export class RunnerSourceQueryResponseDto {
  @ApiProperty({ type: [RunnerSourceItemDto] }) items!: RunnerSourceItemDto[];
  @ApiProperty({ nullable: true, type: String }) nextCursor!: string | null;
}

/** `ctx.query_findings()`: findings by detector, type, severity, source or asset. */
export class RunnerFindingQueryDto {
  @ApiProperty({ required: false, type: [String] }) detectorType?: string[];
  @ApiProperty({ required: false, type: [String] })
  customDetectorKey?: string[];
  @ApiProperty({ required: false, type: [String] }) findingType?: string[];
  @ApiProperty({ required: false, type: [String] }) severity?: string[];
  @ApiProperty({
    required: false,
    type: [String],
    description: 'Default: OPEN.',
  })
  status?: string[];
  @ApiProperty({ required: false, type: [String] }) sourceId?: string[];
  @ApiProperty({ required: false, type: [String] }) assetId?: string[];
  @ApiProperty({ required: false, type: [String] })
  assertedBySourceId?: string[];
  @ApiProperty({ required: false, default: 1000, maximum: 5000 })
  limit?: number;
  @ApiProperty({ required: false }) cursor?: string;
}

export class RunnerFindingItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() assetId!: string;
  @ApiProperty() sourceId!: string;
  @ApiProperty() detectorType!: string;
  @ApiProperty({ nullable: true, type: String }) customDetectorKey!:
    string | null;
  @ApiProperty({ nullable: true, type: String }) customDetectorName!:
    string | null;
  @ApiProperty() findingType!: string;
  @ApiProperty() category!: string;
  @ApiProperty() severity!: string;
  @ApiProperty() status!: string;
  @ApiProperty() confidence!: number;
  @ApiProperty({ nullable: true, type: String }) content!: string | null;
  @ApiProperty({ nullable: true, type: Object }) metadata!: Record<
    string,
    unknown
  > | null;
  @ApiProperty({ nullable: true, type: String }) assertedBySourceId!:
    string | null;
  @ApiProperty({ nullable: true, type: String }) firstDetectedAt!:
    string | null;
  @ApiProperty({ nullable: true, type: String }) lastDetectedAt!: string | null;
}

export class RunnerFindingQueryResponseDto {
  @ApiProperty({ type: [RunnerFindingItemDto] }) items!: RunnerFindingItemDto[];
  @ApiProperty({ nullable: true, type: String }) nextCursor!: string | null;
}

/** `ctx.query_detectors()`: custom detectors, without their pipelines. */
export class RunnerDetectorQueryDto {
  @ApiProperty({
    required: false,
    type: [String],
    description: 'Detector types, e.g. TAG, REGEX.',
  })
  type?: string[];
  @ApiProperty({ required: false }) includeInactive?: boolean;
  @ApiProperty({ required: false, default: 1000, maximum: 5000 })
  limit?: number;
  @ApiProperty({ required: false }) cursor?: string;
}

export class RunnerDetectorItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() key!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty() type!: string;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty({
    required: false,
    nullable: true,
    type: Object,
    description: 'Tags only: what the tag holds. Null: any text.',
  })
  value?: Record<string, unknown> | null;
  @ApiProperty({
    required: false,
    nullable: true,
    type: [String],
    description: 'Tags only: where it can be set.',
  })
  appliesTo?: string[] | null;
}

export class RunnerDetectorQueryResponseDto {
  @ApiProperty({ type: [RunnerDetectorItemDto] })
  items!: RunnerDetectorItemDto[];
  @ApiProperty({ nullable: true, type: String }) nextCursor!: string | null;
}

export class RunnerAugmentationTagDto {
  @ApiProperty({ description: 'Platform id of the asset (QueriedAsset.id).' })
  assetId!: string;
  @ApiProperty({ description: 'Key of a tag.' }) key!: string;
  @ApiProperty({
    type: Object,
    description: 'What the tag allows: text, number, yes/no, list or object.',
  })
  value!: unknown;
  @ApiProperty({ required: false, description: 'Set it on this column.' })
  column?: string;
  @ApiProperty({
    required: false,
    description: '`value` is a list of values written one by one.',
  })
  several?: boolean;
  @ApiProperty({
    required: false,
    description: 'The value as text, for a tag that takes any text.',
  })
  text?: string;
  @ApiProperty({
    required: false,
    description: 'Lowered to the Tag detector severity when it asks for more.',
  })
  severity?: string;
}

/** `ctx.tag()` / `ctx.tags()` from a CUSTOM notebook: tags on assets of other sources. */
export class RunnerAugmentationTagsDto {
  @ApiProperty({ type: [RunnerAugmentationTagDto] })
  tags!: RunnerAugmentationTagDto[];
}

export class RunnerAugmentationEdgeDto {
  @ApiProperty({ required: false }) fromId?: string;
  @ApiProperty({ required: false }) toId?: string;
  @ApiProperty({
    required: false,
    description: 'URN, or term://glossary/<key>.',
  })
  fromUrn?: string;
  @ApiProperty({
    required: false,
    description: 'URN, or term://glossary/<key>.',
  })
  toUrn?: string;
  @ApiProperty() relationType!: string;
  @ApiProperty({ required: false }) relationClass?: string;
  @ApiProperty({ required: false }) method?: string;
  @ApiProperty({ required: false }) confidence?: number;
  @ApiProperty({ required: false, type: Object }) evidence?: Record<
    string,
    unknown
  >;
}

/** `ctx.link()` / `ctx.means()` from a CUSTOM notebook. */
export class RunnerAugmentationEdgesDto {
  @ApiProperty({ type: [RunnerAugmentationEdgeDto] })
  edges!: RunnerAugmentationEdgeDto[];
}

export class RunnerTagProblemDto {
  @ApiProperty({ enum: TAG_PROBLEM_REASONS }) reason!: TagProblemReason;
  @ApiProperty({ required: false }) tag?: string;
  @ApiProperty({ description: 'On how many assets.' }) count!: number;
  @ApiProperty({ required: false, type: [String], maxItems: 3 })
  names?: string[];
  @ApiProperty({
    required: false,
    type: [String],
    maxItems: 3,
    description: 'Values that were not allowed. Never of a tag for any text.',
  })
  got?: string[];
  @ApiProperty({ required: false, description: 'What the tag allows.' })
  needs?: string;
  @ApiProperty({ required: false, description: 'The key probably meant.' })
  hint?: string;
  @ApiProperty({ description: 'The problem in one sentence.' }) text!: string;
}

export class RunnerAugmentationResultDto {
  @ApiProperty() written!: number;
  @ApiProperty({
    required: false,
    description: 'Rows owned by someone else, left as they were.',
  })
  skipped?: number;
  @ApiProperty({
    required: false,
    description:
      'Rows that could not be placed, e.g. an asset linked to itself.',
  })
  dropped?: number;
  @ApiProperty({
    required: false,
    type: [Object],
    description:
      'Tags only: why some were skipped, once per tag and reason. The right ' +
      'ones of the same call are saved.',
  })
  problems?: TagProblem[];
}

export class RunnerAugmentationFinishDto {
  @ApiProperty() retiredTags!: number;
  @ApiProperty() retiredEdges!: number;
}
