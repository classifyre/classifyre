import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AgentCategory,
  AgentReviewStatus,
  AgentReviewUrgency,
  AgentRunOutcome,
  AgentScopeType,
  AgentStatus,
} from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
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
  MinLength,
} from 'class-validator';
import {
  DEFAULT_MAX_RUNS_PER_HOUR,
  MAX_MAX_RUNS_PER_HOUR,
  MIN_MAX_RUNS_PER_HOUR,
} from './agents.constants';

export class AgentOwnerDto {
  @ApiProperty()
  sub: string;

  @ApiProperty()
  ref: string;

  @ApiProperty()
  displayName: string;

  @ApiProperty({
    description:
      'True when the owner still holds workspace access and agent.automate.',
  })
  active: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  inactiveReason?: string | null;
}

export class AgentUsageRecordDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  agentId: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  eventId: string | null;

  @ApiProperty()
  eventType: string;

  @ApiProperty({ enum: AgentRunOutcome })
  status: AgentRunOutcome;

  @ApiPropertyOptional({ type: String, nullable: true })
  summary: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  error: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  model: string | null;

  @ApiProperty()
  inputTokens: number;

  @ApiProperty()
  outputTokens: number;

  @ApiProperty()
  cachedInputTokens: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  costUsd: number | null;

  @ApiProperty()
  toolCalls: number;

  @ApiProperty()
  durationMs: number;

  @ApiProperty({ type: String, format: 'date-time' })
  startedAt: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  finishedAt: Date | null;
}

export class AgentDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ enum: AgentCategory })
  category: AgentCategory;

  @ApiPropertyOptional({ type: String, nullable: true })
  templateId: string | null;

  @ApiProperty({ type: AgentOwnerDto })
  owner: AgentOwnerDto;

  @ApiProperty({ enum: AgentStatus })
  status: AgentStatus;

  @ApiProperty()
  instructions: string;

  @ApiProperty({ type: [String] })
  eventTypes: string[];

  @ApiProperty({ enum: AgentScopeType })
  scopeType: AgentScopeType;

  @ApiProperty({ type: [String] })
  scopeSourceIds: string[];

  @ApiProperty({ type: [String] })
  scopeAssetIds: string[];

  @ApiProperty({ type: [String] })
  toolGroups: string[];

  @ApiProperty({ type: [String] })
  extraToolNames: string[];

  @ApiPropertyOptional({ type: String, nullable: true })
  aiProviderConfigId: string | null;

  @ApiProperty()
  maxRunsPerHour: number;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastTriggeredAt: Date | null;

  @ApiPropertyOptional({ enum: AgentRunOutcome, nullable: true })
  lastRunStatus: AgentRunOutcome | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  lastRunSummary: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  lastError: string | null;

  @ApiProperty({
    description: 'Whether the current signed-in user owns this agent.',
  })
  isMine: boolean;

  @ApiProperty({
    description: 'Whether the current signed-in user may edit/test this agent.',
  })
  canEdit: boolean;

  @ApiProperty({
    description:
      'Whether the current signed-in user may pause or delete this agent.',
  })
  canControl: boolean;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class AgentDetailDto extends AgentDto {
  @ApiProperty({ type: [AgentUsageRecordDto] })
  recentRuns: AgentUsageRecordDto[];
}

export class CreateAgentDto {
  @ApiProperty({ example: 'Access Request Reviewer' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ enum: AgentCategory, default: AgentCategory.CUSTOM })
  @IsOptional()
  @IsEnum(AgentCategory)
  category?: AgentCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  templateId?: string | null;

  @ApiProperty({
    description: 'Plain-language instructions telling the agent what to do.',
  })
  @IsString()
  @MinLength(10)
  @MaxLength(12000)
  instructions: string;

  @ApiProperty({
    type: [String],
    example: ['access_request.created'],
    description:
      'Domain event types (or <category>.* wildcards) that trigger this agent.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsString({ each: true })
  eventTypes: string[];

  @ApiPropertyOptional({
    enum: AgentScopeType,
    default: AgentScopeType.WORKSPACE,
  })
  @IsOptional()
  @IsEnum(AgentScopeType)
  scopeType?: AgentScopeType;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  scopeSourceIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  scopeAssetIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    example: ['access_requests:write', 'assets_governance:read'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  toolGroups?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @IsString({ each: true })
  extraToolNames?: string[];

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  aiProviderConfigId?: string | null;

  @ApiPropertyOptional({
    default: DEFAULT_MAX_RUNS_PER_HOUR,
    minimum: MIN_MAX_RUNS_PER_HOUR,
    maximum: MAX_MAX_RUNS_PER_HOUR,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_MAX_RUNS_PER_HOUR)
  @Max(MAX_MAX_RUNS_PER_HOUR)
  maxRunsPerHour?: number;
}

export class UpdateAgentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ enum: AgentCategory })
  @IsOptional()
  @IsEnum(AgentCategory)
  category?: AgentCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(10)
  @MaxLength(12000)
  instructions?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsString({ each: true })
  eventTypes?: string[];

  @ApiPropertyOptional({ enum: AgentScopeType })
  @IsOptional()
  @IsEnum(AgentScopeType)
  scopeType?: AgentScopeType;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  scopeSourceIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  scopeAssetIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  toolGroups?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(60)
  @IsString({ each: true })
  extraToolNames?: string[];

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  aiProviderConfigId?: string | null;

  @ApiPropertyOptional({
    minimum: MIN_MAX_RUNS_PER_HOUR,
    maximum: MAX_MAX_RUNS_PER_HOUR,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_MAX_RUNS_PER_HOUR)
  @Max(MAX_MAX_RUNS_PER_HOUR)
  maxRunsPerHour?: number;
}

export class UpdateAgentScopeDto {
  @ApiPropertyOptional({ description: 'Attach or detach a source id.' })
  @IsOptional()
  @IsString()
  sourceId?: string;

  @ApiPropertyOptional({ description: 'Attach or detach an asset id.' })
  @IsOptional()
  @IsString()
  assetId?: string;

  @ApiProperty({
    description: 'True to allow this agent on the target, false to remove it.',
  })
  @IsBoolean()
  enabled: boolean;
}

export class TestAgentDto {
  @ApiPropertyOptional({
    description:
      'Event type to simulate; defaults to the agent’s first trigger event.',
  })
  @IsOptional()
  @IsString()
  eventType?: string;

  @ApiPropertyOptional({
    description:
      'When true (default), only read tools and flag_for_human_review are exposed so no workspace data is mutated.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;

  @ApiPropertyOptional({
    description: 'Optional custom event payload data for the test run.',
    type: Object,
  })
  @IsOptional()
  @IsObject()
  sampleData?: Record<string, unknown>;
}

export class TestAgentToolCallDto {
  @ApiProperty()
  tool: string;

  @ApiProperty({ type: Object })
  arguments: Record<string, unknown>;

  @ApiProperty()
  ok: boolean;

  @ApiProperty()
  preview: string;
}

export class TestAgentResultDto {
  @ApiProperty({ enum: AgentRunOutcome })
  status: AgentRunOutcome;

  @ApiProperty()
  dryRun: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  summary: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  error: string | null;

  @ApiProperty({ type: [TestAgentToolCallDto] })
  toolCalls: TestAgentToolCallDto[];

  @ApiProperty()
  inputTokens: number;

  @ApiProperty()
  outputTokens: number;

  @ApiPropertyOptional({ type: Number, nullable: true })
  costUsd: number | null;

  @ApiProperty()
  durationMs: number;
}

export class AgentActionGroupDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  description: string;

  @ApiProperty()
  canRead: boolean;

  @ApiProperty()
  canWrite: boolean;

  @ApiProperty()
  hasWriteTools: boolean;

  @ApiProperty({ type: [String] })
  readTools: string[];

  @ApiProperty({ type: [String] })
  writeTools: string[];
}

export class AgentTemplateDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: AgentCategory })
  category: AgentCategory;

  @ApiProperty()
  summary: string;

  @ApiProperty()
  description: string;

  @ApiProperty({ type: [String] })
  eventTypes: string[];

  @ApiProperty({ enum: AgentScopeType })
  defaultScopeType: AgentScopeType;

  @ApiProperty({ type: [String] })
  defaultToolGroups: string[];

  @ApiProperty()
  instructions: string;
}

export class AgentTriggerEventDto {
  @ApiProperty()
  type: string;

  @ApiProperty()
  category: string;

  @ApiProperty()
  categoryTitle: string;

  @ApiProperty()
  description: string;

  @ApiProperty()
  allowed: boolean;
}

export class AgentTemplatesResponseDto {
  @ApiProperty({ type: [AgentTemplateDto] })
  templates: AgentTemplateDto[];

  @ApiProperty({ type: [AgentActionGroupDto] })
  actionGroups: AgentActionGroupDto[];

  @ApiProperty({ type: [AgentTriggerEventDto] })
  events: AgentTriggerEventDto[];
}

export class AgentUsageByDayDto {
  @ApiProperty({ example: '2026-12-10' })
  date: string;

  @ApiProperty()
  runs: number;

  @ApiProperty()
  inputTokens: number;

  @ApiProperty()
  outputTokens: number;

  @ApiProperty()
  costUsd: number;
}

export class AgentUsageByAgentDto {
  @ApiProperty()
  agentId: string;

  @ApiProperty()
  agentName: string;

  @ApiProperty()
  runs: number;

  @ApiProperty()
  failedRuns: number;

  @ApiProperty()
  blockedRuns: number;

  @ApiProperty()
  inputTokens: number;

  @ApiProperty()
  outputTokens: number;

  @ApiProperty()
  costUsd: number;
}

export class AgentUsageResponseDto {
  @ApiProperty()
  days: number;

  @ApiProperty()
  totalRuns: number;

  @ApiProperty()
  totalInputTokens: number;

  @ApiProperty()
  totalOutputTokens: number;

  @ApiProperty()
  totalCostUsd: number;

  @ApiProperty({ type: [AgentUsageByDayDto] })
  byDay: AgentUsageByDayDto[];

  @ApiProperty({ type: [AgentUsageByAgentDto] })
  byAgent: AgentUsageByAgentDto[];
}

export class AgentReviewItemDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  agentId: string;

  @ApiProperty()
  agentName: string;

  @ApiProperty()
  title: string;

  @ApiProperty()
  summary: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  recommendation: string | null;

  @ApiProperty({ enum: AgentReviewUrgency })
  urgency: AgentReviewUrgency;

  @ApiPropertyOptional({ type: String, nullable: true })
  entityType: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  entityId: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  actionUrl: string | null;

  @ApiProperty({ enum: AgentReviewStatus })
  status: AgentReviewStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  handledAt: Date | null;
}
