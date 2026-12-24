import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WorkflowRunKind, WorkflowRunStatus } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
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

export class WorkflowOutputDto {
  @ApiProperty({
    description: 'What the code writes: ctx.write("monthly_revenue", …).',
  })
  name: string;

  @ApiPropertyOptional()
  description?: string;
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

export class WorkflowDetailDto extends WorkflowDto {
  @ApiProperty()
  sourceId: string;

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
    description:
      'False without object storage: cells and tests work, runs do not.',
  })
  canKeepResults: boolean;

  @ApiProperty({
    description: 'Agents its owner connected over MCP may change and run it.',
  })
  agentAccess: boolean;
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
