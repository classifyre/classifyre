import {
  ApiHideProperty,
  ApiProperty,
  ApiPropertyOptional,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { CaseStatus, InquiryStatus, Severity } from '@prisma/client';
import { CaseCleanupResultDto, CaseFindingFilterDto } from './case-cleanup.dto';
import { CaseHypothesisRuleDto } from './case-hypothesis-rules.dto';
import { CaseSubjectDto, CaseSubjectRefDto } from './case-subjects.dto';
import {
  INCIDENT_SUBJECT_TYPES,
  type IncidentSubjectType,
} from '../incidents/incident-rules';

export class CreateCaseDto {
  @ApiProperty()
  @IsString()
  @MaxLength(300)
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: CaseStatus, default: CaseStatus.OPEN })
  @IsOptional()
  @IsEnum(CaseStatus)
  status?: CaseStatus;

  @ApiPropertyOptional({ enum: Severity, default: Severity.MEDIUM })
  @IsOptional()
  @IsEnum(Severity)
  severity?: Severity;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignee?: string;

  // Set by the server from the signed-in person; never sent by clients.
  @ApiHideProperty()
  @IsOptional()
  @IsString()
  createdBy?: string;

  @ApiPropertyOptional({
    type: [CaseSubjectRefDto],
    description: 'The sources, workflows and Data Products it affects',
  })
  @IsOptional()
  affected?: CaseSubjectRefDto[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Link these questions to the new incident (guides)',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  inquiryIds?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Of the linked inquiries, these also pull their new matches in by ' +
      'themselves as later scans land them. Additive rather than a shape ' +
      'change to inquiryIds, which MCP and autopilot callers already send.',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  autoPullInquiryIds?: string[];

  @ApiPropertyOptional({
    description:
      'Clean-up: take out findings the scans no longer see (retired by a run, or deleted). Off by default.',
  })
  @IsOptional()
  @IsBoolean()
  removeGoneFindings?: boolean;

  @ApiPropertyOptional({
    description:
      'Clean-up: take out findings someone resolved. Off by default.',
  })
  @IsOptional()
  @IsBoolean()
  removeResolvedFindings?: boolean;

  @ApiPropertyOptional({
    description:
      'Clean-up: take out assets deleted from their source, with their findings. Off by default.',
  })
  @IsOptional()
  @IsBoolean()
  removeGoneAssets?: boolean;
}

export class UpdateCaseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: CaseStatus })
  @IsOptional()
  @IsEnum(CaseStatus)
  status?: CaseStatus;

  @ApiPropertyOptional({ enum: Severity })
  @IsOptional()
  @IsEnum(Severity)
  severity?: Severity;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  assignee?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  conclusion?: string;

  @ApiPropertyOptional({
    description:
      'Clean-up: take out findings the scans no longer see (retired by a run, or deleted). Switching one on applies it right away.',
  })
  @IsOptional()
  @IsBoolean()
  removeGoneFindings?: boolean;

  @ApiPropertyOptional({
    description:
      'Clean-up: take out findings someone resolved. Switching one on applies it right away.',
  })
  @IsOptional()
  @IsBoolean()
  removeResolvedFindings?: boolean;

  @ApiPropertyOptional({
    description:
      'Clean-up: take out assets deleted from their source, with their findings. Switching one on applies it right away.',
  })
  @IsOptional()
  @IsBoolean()
  removeGoneAssets?: boolean;
}

export class QueryCasesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ enum: CaseStatus, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(CaseStatus, { each: true })
  status?: CaseStatus[];

  @ApiPropertyOptional({ enum: Severity, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(Severity, { each: true })
  severity?: Severity[];

  @ApiPropertyOptional({
    description: 'Only incidents holding escalated findings',
  })
  @IsOptional()
  escalated?: boolean;

  @ApiPropertyOptional({
    description: 'Only incidents that opened by themselves',
  })
  @IsOptional()
  automatic?: boolean;

  @ApiPropertyOptional({
    enum: INCIDENT_SUBJECT_TYPES,
    description: 'Only incidents that affect an object of this type',
  })
  @IsOptional()
  affectedType?: IncidentSubjectType;

  @ApiPropertyOptional({
    description: 'With affectedType: only those that affect this very object',
  })
  @IsOptional()
  @IsString()
  affectedId?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Only these incidents (at most 100)',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  ids?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Leave these incidents out (at most 100), e.g. the ones a page already shows above the list',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludeIds?: string[];

  @ApiPropertyOptional({
    description:
      "Add what an incident card shows: finding count, new watch matches and the board's thumbnail sketch",
  })
  @IsOptional()
  withCardDetails?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number = 0;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 50;
}

/** Add an asset as evidence to a case. EntityType must be "asset". */
export class AddEvidenceDto {
  @ApiProperty({ description: 'Entity kind — must be "asset"' })
  @IsString()
  entityType!: string;

  @ApiProperty({ description: 'Asset UUID' })
  @IsString()
  entityId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  // Set by the server from the signed-in person; never sent by clients.
  @ApiHideProperty()
  @IsOptional()
  @IsString()
  addedBy?: string;
}

/** Batch-attach findings to a case. Asset evidence rows are created as needed. */
export class AttachFindingsDto {
  @ApiProperty({
    type: [String],
    description: 'Finding UUIDs to attach as incident evidence',
  })
  @IsArray()
  @IsString({ each: true })
  findingIds!: string[];

  // Set by the server from the signed-in person; never sent by clients.
  @ApiHideProperty()
  @IsOptional()
  @IsString()
  addedBy?: string;
}

export class AttachFindingsResponseDto {
  @ApiProperty({ description: 'Findings newly attached to the incident' })
  attached!: number;
}

/** Attach a finding (inferred observation) to a piece of evidence in a case. */
export class AddFindingDto {
  @ApiProperty({ description: 'Finding UUID' })
  @IsString()
  findingId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

/** Update the analyst note on an evidence row. */
export class UpdateEvidenceNoteDto {
  @ApiPropertyOptional({
    description: 'Analyst note. Pass null or empty string to clear.',
  })
  @IsOptional()
  @IsString()
  note?: string | null;
}

/** Update the analyst note on a case finding row. */
export class UpdateCaseFindingNoteDto {
  @ApiPropertyOptional({
    description: 'Analyst note. Pass null or empty string to clear.',
  })
  @IsOptional()
  @IsString()
  note?: string | null;
}

/** Pull a question's current matches into the case as evidence + findings. */
export class PullFromInquiryDto {
  @ApiProperty({ description: 'Question to pull matches from' })
  @IsString()
  inquiryId!: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Specific finding IDs (omit = all current matches)',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  findingIds?: string[];
}

export class PullFromInquiryResponseDto {
  @ApiProperty({ description: 'Number of findings pulled into the incident' })
  pulled!: number;

  @ApiPropertyOptional({
    description:
      "Matches the incident's finding filters kept out (case-wide, or this watch's own)",
  })
  filtered?: number;
}

/** Resolved display info for an evidence node. */
export class EvidenceEntityDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  label!: string;

  @ApiPropertyOptional()
  assetType?: string;

  @ApiPropertyOptional()
  sourceType?: string;
}

/** A resolved finding attached to a piece of case evidence. */
export class CaseFindingDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  caseEvidenceId!: string;

  @ApiProperty()
  findingId!: string;

  @ApiProperty({ description: 'Finding type label (e.g. "Contains PII")' })
  findingLabel!: string;

  @ApiPropertyOptional()
  severity?: string;

  @ApiPropertyOptional()
  detectorType?: string;

  @ApiPropertyOptional({
    description:
      'Human-readable name for custom detectors (snapshotted at attach time)',
  })
  customDetectorName?: string | null;

  @ApiPropertyOptional({
    description:
      'Matched content snippet snapshotted from the finding at attach time',
  })
  matchedContent?: string | null;

  @ApiPropertyOptional()
  note?: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiPropertyOptional({
    nullable: true,
    description: 'When an escalation rule marked this finding',
  })
  escalatedAt?: Date | null;

  @ApiPropertyOptional({ nullable: true })
  escalationRuleId?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'What the escalation rule matched, in words',
  })
  escalationLabel?: string | null;
}

export class CaseEvidenceDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  entityType!: string;

  @ApiProperty()
  entityId!: string;

  @ApiPropertyOptional()
  note?: string | null;

  @ApiPropertyOptional()
  addedBy?: string | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiPropertyOptional({ type: EvidenceEntityDto, nullable: true })
  entity?: EvidenceEntityDto | null;

  @ApiPropertyOptional({ type: [CaseFindingDto] })
  findings?: CaseFindingDto[];
}

/** An inquiry linked to a case (guides which findings are relevant). */
export class CaseLinkedInquiryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: InquiryStatus })
  status!: InquiryStatus;

  @ApiProperty({ description: 'Findings currently matching this inquiry' })
  matchCount!: number;

  @ApiProperty({
    description:
      'Matches the latest completed run of their source created. Clears when ' +
      'that source runs again, not when the inquiry is read.',
  })
  newMatchCount!: number;

  @ApiProperty({
    description: 'Matches the latest run retired — they no longer exist',
  })
  goneMatchCount!: number;

  @ApiProperty({
    description: 'New matches land in this incident by themselves',
  })
  autoPull!: boolean;
}

/** Link inquiries to an existing case. */
export class LinkInquiriesDto {
  @ApiProperty({ type: [String], description: 'Inquiry UUIDs to link' })
  @IsArray()
  @IsString({ each: true })
  inquiryIds!: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Of the linked inquiries, these also pull their new matches in by ' +
      'themselves as later scans land them. Additive rather than a shape ' +
      'change to inquiryIds, which MCP and autopilot callers already send.',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  autoPullInquiryIds?: string[];
}

/** Turn automatic pulling on or off for one linked inquiry. */
export class SetInquiryAutoPullDto {
  @ApiProperty({
    description:
      "Pull this inquiry's new matches into the incident as later scans land " +
      'them, without anyone re-opening the inquiry.',
  })
  @IsBoolean()
  autoPull!: boolean;
}

/** The board drawn small for the case card (BoardSketch). */
export class CaseThumbnailDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'BoardSketch (packages/schemas/src/case-board.ts): shapes with integer coordinates in their own box',
  })
  sketch!: Record<string, unknown>;

  @ApiProperty()
  updatedAt!: Date;
}

export class CaseResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiPropertyOptional()
  description?: string | null;

  @ApiProperty({ enum: CaseStatus })
  status!: CaseStatus;

  @ApiProperty({ enum: Severity })
  severity!: Severity;

  @ApiPropertyOptional()
  assignee?: string | null;

  @ApiPropertyOptional()
  createdBy?: string | null;

  @ApiPropertyOptional()
  conclusion?: string | null;

  @ApiProperty()
  evidenceCount!: number;

  @ApiProperty()
  hypothesisCount!: number;

  @ApiProperty()
  inquiryCount!: number;

  @ApiProperty({
    description:
      'Clean-up: findings the scans no longer see leave the incident by themselves',
  })
  removeGoneFindings!: boolean;

  @ApiProperty({
    description: 'Clean-up: findings someone resolved leave the incident',
  })
  removeResolvedFindings!: boolean;

  @ApiProperty({
    description:
      'Clean-up: assets deleted from their source leave the incident, with their findings',
  })
  removeGoneAssets!: boolean;

  @ApiProperty({
    description: 'Findings of the incident an escalation rule marked',
  })
  escalatedCount!: number;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'When an escalation rule last marked a finding of the incident',
  })
  lastEscalatedAt?: Date | null;

  @ApiPropertyOptional({
    description:
      'Findings attached to the incident (list with withCardDetails)',
  })
  findingCount?: number;

  @ApiPropertyOptional({
    description:
      'New matches waiting across the linked inquiry watches (list with withCardDetails)',
  })
  newMatchCount?: number;

  @ApiPropertyOptional({
    type: CaseThumbnailDto,
    nullable: true,
    description:
      'The board drawn small; null until the board has been opened once (list with withCardDetails)',
  })
  thumbnail?: CaseThumbnailDto | null;

  @ApiProperty({ description: 'It opened by itself' })
  automatic!: boolean;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'When it was resolved; null while it is open',
  })
  closedAt!: Date | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  closedBy!: string | null;

  @ApiProperty({
    type: [CaseSubjectDto],
    description:
      'The sources, workflows and Data Products it affects, and how they are doing',
  })
  affected!: CaseSubjectDto[];

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;

  @ApiPropertyOptional({ type: [CaseEvidenceDto] })
  evidence?: CaseEvidenceDto[];

  @ApiPropertyOptional({ type: [CaseLinkedInquiryDto] })
  inquiries?: CaseLinkedInquiryDto[];

  @ApiPropertyOptional({
    type: [CaseFindingFilterDto],
    description: 'Finding filters, case-wide and per watch',
  })
  findingFilters?: CaseFindingFilterDto[];

  @ApiPropertyOptional({
    type: [CaseHypothesisRuleDto],
    description:
      'Hypothesis rules: which hypothesis, with which stance, the answers of each watch are linked to',
  })
  hypothesisRules?: CaseHypothesisRuleDto[];

  @ApiPropertyOptional({
    type: CaseCleanupResultDto,
    description:
      'On an update that switched a clean-up rule on: what it took out right away',
  })
  cleanup?: CaseCleanupResultDto;
}

/** Close a case with a conclusion. Linked inquiries are archived. */
export class CloseCaseDto {
  @ApiProperty({
    description: 'Final conclusion — required to close the incident',
  })
  @IsString()
  conclusion!: string;

  // Set by the server from the signed-in person; never sent by clients.
  @ApiHideProperty()
  @IsOptional()
  @IsString()
  closedBy?: string;

  @ApiPropertyOptional({
    description:
      "Keep the linked inquiries active. By default closing archives them; an answered incident whose inquiries are standing checks (they catch next year's occurrence) should keep them.",
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  keepInquiries?: boolean;
}

export class CloseCaseResponseDto {
  @ApiProperty({ type: CaseResponseDto })
  case!: CaseResponseDto;

  @ApiProperty({
    description: 'Linked inquiries archived by closing this incident',
  })
  archivedInquiries!: number;
}

export class CaseListResponseDto {
  @ApiProperty({ type: [CaseResponseDto] })
  items!: CaseResponseDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  skip!: number;

  @ApiProperty()
  limit!: number;
}
