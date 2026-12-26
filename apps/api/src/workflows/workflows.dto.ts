import {
  VISUAL_QUERY_RESULT_TYPES,
  type VisualQueryResultType,
} from '@workspace/schemas/visual-query';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WorkflowRunKind, WorkflowRunStatus } from '@prisma/client';
import { ENGINE_SOURCE_TYPES } from '@workspace/schemas/engine-sources';
import { StoragePlaceDto } from '../storage/storage.dto';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { WORKFLOW_PARTS, type WorkflowPart } from './workflow-versions';

export class WorkflowCellDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: ['code', 'markdown'] })
  type: 'code' | 'markdown';

  @ApiProperty()
  source: string;
}

export class WorkflowInputDto {
  @ApiProperty({ description: 'What the code calls it: ctx.read("orders").' })
  name: string;

  @ApiProperty()
  assetId: string;
}

export class WorkflowOutputColumnDto {
  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ enum: VISUAL_QUERY_RESULT_TYPES })
  type?: VisualQueryResultType;

  @ApiPropertyOptional()
  description?: string;

  @ApiPropertyOptional({ description: 'Id of its glossary term.' })
  termId?: string;
}

export class WorkflowOutputDto {
  @ApiProperty({
    description: 'What the code writes: ctx.write("monthly_revenue", …).',
  })
  name: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiPropertyOptional({
    type: () => [WorkflowOutputColumnDto],
    description:
      'The columns the table must have. A run that misses one, or returns another type, fails before it is published. Without any, the code decides.',
  })
  columns?: WorkflowOutputColumnDto[];

  @ApiPropertyOptional({
    type: Object,
    description:
      'The canvas the table was drawn on, as the web app keeps it. Runs do not look at it.',
  })
  design?: Record<string, unknown>;
}

export class WorkflowOwnerDto {
  @ApiProperty({ description: 'user:<id>' })
  ref: string;

  @ApiProperty()
  displayName: string;
}

export class WorkflowRunErrorDto {
  @ApiProperty()
  code: string;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  cellId?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  line?: number | null;
}

export class WorkflowRunOutputDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  rowCount: number;

  @ApiProperty()
  bytes: number;
}

export class WorkflowRunDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  workflowId: string;

  @ApiProperty({ enum: WorkflowRunKind, enumName: 'WorkflowRunKind' })
  kind: WorkflowRunKind;

  @ApiProperty({ enum: WorkflowRunStatus, enumName: 'WorkflowRunStatus' })
  status: WorkflowRunStatus;

  @ApiProperty()
  revision: number;

  @ApiProperty({ description: 'Whose rights it ran with.' })
  runAs: WorkflowOwnerDto;

  @ApiPropertyOptional({ type: String, nullable: true })
  triggeredBy: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'For CELL: it ran up to this cell.',
  })
  targetCellId: string | null;

  @ApiProperty({ type: [WorkflowRunOutputDto] })
  outputs: WorkflowRunOutputDto[];

  @ApiPropertyOptional({ type: WorkflowRunErrorDto, nullable: true })
  error: WorkflowRunErrorDto | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The scan that checked the result for personal data.',
  })
  runnerId: string | null;

  @ApiProperty({ description: 'Readers see the result of this run.' })
  published: boolean;

  @ApiPropertyOptional({ type: Date, nullable: true })
  startedAt: Date | null;

  @ApiPropertyOptional({ type: Date, nullable: true })
  finishedAt: Date | null;

  @ApiProperty()
  createdAt: Date;
}

export class WorkflowRunDetailDto extends WorkflowRunDto {
  @ApiPropertyOptional({
    type: Object,
    nullable: true,
    description:
      'Cell outputs as a notebook execution returns them. Only the person it ran as gets them: they can hold rows.',
  })
  result: Record<string, unknown> | null;
}

export class WorkflowProductDto {
  @ApiProperty()
  id: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null for people who may not see Data Products.',
  })
  name: string | null;
}

export class WorkflowDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: WorkflowOwnerDto })
  owner: WorkflowOwnerDto;

  @ApiProperty({ description: 'You own it: you may edit and run it.' })
  mine: boolean;

  @ApiProperty({ type: [WorkflowInputDto] })
  inputs: WorkflowInputDto[];

  @ApiProperty({ type: [WorkflowOutputDto] })
  outputs: WorkflowOutputDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The Spark source it runs on; null: in Classifyre.',
  })
  engineSourceId: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Where its results are kept (GET storage/places): a bucket, a database or a catalog; null: on this server, or not chosen yet.',
  })
  storagePlaceId: string | null;

  @ApiProperty({
    description: 'The source its results are kept in: their scans and assets.',
  })
  sourceId: string;

  @ApiProperty()
  scheduleEnabled: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  scheduleCron: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  scheduleTimezone: string | null;

  @ApiPropertyOptional({ type: WorkflowRunDto, nullable: true })
  lastRun: WorkflowRunDto | null;

  @ApiPropertyOptional({ type: Date, nullable: true })
  publishedAt: Date | null;

  @ApiProperty({
    type: WorkflowProductDto,
    nullable: true,
    description:
      'The Data Product it builds. No other can share its outputs while that one is in use.',
  })
  builds: WorkflowProductDto | null;

  @ApiProperty()
  updatedAt: Date;
}

export class WorkflowResultTableDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  assetId: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'How SQL names it, once it was published.',
  })
  sqlName: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Why it cannot be queried now.',
  })
  reason: string | null;
}

/** A Data Product that shares or reads what the workflow builds. */
export class WorkflowDataProductDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({
    description:
      '`proposed` | `draft` | `active` | `deprecated`: how far the product is.',
  })
  lifecycleStatus: string;

  @ApiProperty()
  portName: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The output its port shares; null: its SQL reads a result of the workflow.',
  })
  output: string | null;

  @ApiProperty({ description: 'Readers can query the port.' })
  published: boolean;

  @ApiProperty({
    description: 'It is published as soon as the first run succeeds.',
  })
  publishOnFirstRun: boolean;
}

export class WorkflowDetailDto extends WorkflowDto {
  @ApiProperty()
  revision: number;

  @ApiProperty({ type: [WorkflowCellDto] })
  cells: WorkflowCellDto[];

  @ApiProperty({ type: [String] })
  packages: string[];

  @ApiProperty({ type: Object })
  variables: Record<string, string>;

  @ApiProperty({
    type: [String],
    description: 'Names only: a secret never leaves again.',
  })
  secretNames: string[];

  @ApiProperty({ type: [WorkflowResultTableDto] })
  results: WorkflowResultTableDto[];

  @ApiProperty({
    type: [WorkflowDataProductDto],
    description:
      'The Data Products built on it, for people who may see Data Products.',
  })
  dataProducts: WorkflowDataProductDto[];

  @ApiProperty({
    description:
      'False until storage is chosen: cells and tests work, runs with outputs do not.',
  })
  canKeepResults: boolean;

  @ApiProperty({
    description: 'Agents its owner connected over MCP may change and run it.',
  })
  agentAccess: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'What that source is called; null when it is gone.',
  })
  engineName: string | null;

  @ApiPropertyOptional({
    type: StoragePlaceDto,
    nullable: true,
    description:
      'Where its results are kept; null: on this server, or not chosen yet.',
  })
  storage: StoragePlaceDto | null;
}

/** How the results are scanned. */
export class WorkflowScanDto {
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description:
      'Built-in detectors as `{ type, enabled, config }`. PII and SECRETS are always on.',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @IsObject({ each: true })
  detectors: Record<string, unknown>[];

  @ApiProperty({ type: [String], description: 'Ids of custom detectors.' })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  customDetectors: string[];

  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 10,
    maximum: 10000,
    description:
      'Rows looked at in each result, from a random place. Null: every row.',
  })
  @ValidateIf((scan: WorkflowScanDto) => scan.rows !== null)
  @IsInt()
  @Min(10)
  @Max(10000)
  rows: number | null;
}

/** Detectors of the S3 source the results are kept in. */
export class WorkflowStorageDetectorsDto {
  @ApiProperty()
  sourceId: string;

  @ApiProperty()
  sourceName: string;

  @ApiProperty({ type: [String], description: 'Types of built-in detectors.' })
  detectors: string[];

  @ApiProperty({ description: 'How many custom detectors.' })
  customDetectors: number;
}

export class WorkflowScanSettingsDto extends WorkflowScanDto {
  @ApiPropertyOptional({
    type: WorkflowStorageDetectorsDto,
    nullable: true,
    description:
      'What the S3 source the results are kept in adds, with its own settings. Only changed there. Null: they stay on this server, or nothing was chosen.',
  })
  storage: WorkflowStorageDetectorsDto | null;
}

export class WorkflowScanStartedDto {
  @ApiProperty({ description: 'The scan that was started.' })
  runnerId: string;
}

/** A source that runs the code of workflows. */
export class WorkflowEngineDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: ENGINE_SOURCE_TYPES })
  type: (typeof ENGINE_SOURCE_TYPES)[number];

  @ApiProperty({ description: 'Host and port.' })
  address: string;
}

export class WorkflowChangeDto {
  @ApiProperty({ enum: WORKFLOW_PARTS })
  what: WorkflowPart;

  @ApiProperty({ enum: ['added', 'changed', 'removed'] })
  change: 'added' | 'changed' | 'removed';

  @ApiPropertyOptional({ description: 'Which cell, table, package, …' })
  name?: string;
}

export class WorkflowVersionDto {
  @ApiProperty()
  revision: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Who saved it and through what; null for what was there before versions were kept.',
  })
  actor: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  note: string | null;

  @ApiProperty({
    type: [WorkflowChangeDto],
    description: 'Against the version before.',
  })
  changes: WorkflowChangeDto[];

  @ApiPropertyOptional({ type: Number, nullable: true })
  restoredFrom: number | null;

  @ApiProperty()
  createdAt: Date;
}

export class WorkflowSnapshotScheduleDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  cron: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  timezone: string | null;
}

/** What a workflow was at one version; secrets by name only. */
export class WorkflowSnapshotDto {
  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: [WorkflowCellDto] })
  cells: WorkflowCellDto[];

  @ApiProperty({ type: [WorkflowInputDto] })
  inputs: WorkflowInputDto[];

  @ApiProperty({ type: [WorkflowOutputDto] })
  outputs: WorkflowOutputDto[];

  @ApiProperty({ type: [String] })
  packages: string[];

  @ApiProperty({ type: Object })
  variables: Record<string, string>;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The Spark source it ran on; missing or null: in Classifyre.',
  })
  engineSourceId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Where its results went; missing or null: this server, or none.',
  })
  storagePlaceId?: string | null;

  @ApiProperty({ type: [String] })
  secretNames: string[];

  @ApiPropertyOptional({ type: WorkflowSnapshotScheduleDto, nullable: true })
  schedule: WorkflowSnapshotScheduleDto | null;
}

export class WorkflowVersionDetailDto extends WorkflowVersionDto {
  @ApiProperty({ type: WorkflowSnapshotDto })
  snapshot: WorkflowSnapshotDto;

  @ApiPropertyOptional({
    type: WorkflowSnapshotDto,
    nullable: true,
    description: 'The version before; null for the first one.',
  })
  previous: WorkflowSnapshotDto | null;
}

export class WorkflowLatestRunDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: WorkflowRunKind, enumName: 'WorkflowRunKind' })
  kind: WorkflowRunKind;

  @ApiProperty({ enum: WorkflowRunStatus, enumName: 'WorkflowRunStatus' })
  status: WorkflowRunStatus;

  @ApiPropertyOptional({ type: String, nullable: true })
  triggeredBy: string | null;

  @ApiProperty()
  createdAt: Date;
}

export class WorkflowStateDto {
  @ApiProperty()
  revision: number;

  @ApiProperty()
  agentAccess: boolean;

  @ApiPropertyOptional({ type: WorkflowVersionDto, nullable: true })
  version: WorkflowVersionDto | null;

  @ApiPropertyOptional({
    type: WorkflowLatestRunDto,
    nullable: true,
    description: 'The newest run of any kind, also a test or a cell.',
  })
  latestRun: WorkflowLatestRunDto | null;
}

export class RestoreWorkflowVersionDto {
  @ApiProperty({
    description: 'The latest revision the caller saw; refused when it moved.',
  })
  @IsInt()
  revision: number;
}

export class WorkflowVersionNoteDto {
  @ApiProperty({ description: 'Empty removes it.' })
  @IsString()
  @MaxLength(500)
  note: string;
}

export class WorkflowAgentAccessDto {
  @ApiProperty()
  @IsBoolean()
  enabled: boolean;
}

export class CreateWorkflowDto {
  @ApiProperty()
  @IsString()
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

/** The parts that decide what a run does; checked in workflow-rules.ts. */
export class WorkflowDraftDto {
  @ApiPropertyOptional({ type: [WorkflowCellDto] })
  @IsOptional()
  @IsArray()
  cells?: WorkflowCellDto[];

  @ApiPropertyOptional({ type: [WorkflowInputDto] })
  @IsOptional()
  @IsArray()
  inputs?: WorkflowInputDto[];

  @ApiPropertyOptional({ type: [WorkflowOutputDto] })
  @IsOptional()
  @IsArray()
  outputs?: WorkflowOutputDto[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  packages?: string[];

  @ApiPropertyOptional({ type: Object })
  @IsOptional()
  @IsObject()
  variables?: Record<string, string>;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The Spark source its code runs on (see GET workflow-engines); null runs it in Classifyre.',
  })
  @IsOptional()
  @IsString()
  engineSourceId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Where its results are kept (POST storage/places tests a place): a bucket, a database or a catalog; null: on this server, where that is possible.',
  })
  @IsOptional()
  @IsString()
  storagePlaceId?: string | null;
}

export class UpdateWorkflowDto extends WorkflowDraftDto {
  @ApiProperty({
    description:
      'The revision this changes; refused when it is not the latest.',
  })
  @IsInt()
  revision: number;

  @ApiPropertyOptional({ description: 'What this version is for.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({
    type: Object,
    description: 'Secrets to set by name; null removes one. Others stay.',
  })
  @IsOptional()
  @IsObject()
  secrets?: Record<string, string | null>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  scheduleEnabled?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  scheduleCron?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  scheduleTimezone?: string | null;
}

export class StartWorkflowRunDto {
  @ApiProperty({
    enum: WorkflowRunKind,
    enumName: 'WorkflowRunKind',
    description:
      'RUN publishes its results; TEST reads at most 1,000 rows per table and keeps nothing; CELL runs up to one cell.',
  })
  @IsEnum(WorkflowRunKind)
  kind: WorkflowRunKind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetCellId?: string;

  @ApiPropertyOptional({
    type: WorkflowDraftDto,
    description: 'Changes not saved yet, for CELL and TEST.',
  })
  @IsOptional()
  @IsObject()
  draft?: WorkflowDraftDto;
}
