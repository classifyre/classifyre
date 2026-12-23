import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { GovernanceStatus, LegalBasis } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { GOVERNANCE_ROLES } from './governance-rules';
import {
  COLUMN_ACTIONS,
  MASK_KINDS,
  type ColumnAction,
  type MaskKind,
} from '../data-query/column-masks';
import { RowConditionDto } from '../data-query/data-query.dto';

/** A person or group as the governance screens show it. */
export class GovernancePrincipalDto {
  @ApiProperty({ example: 'user:5c1f…' })
  ref: string;

  @ApiProperty({ enum: ['user', 'group'] })
  kind: 'user' | 'group';

  @ApiProperty({ example: 'Jordan Reyes' })
  displayName: string;

  @ApiPropertyOptional({ example: 'jordan@example.org' })
  email?: string;

  @ApiPropertyOptional({
    description: 'For a group: its path in the tenant.',
    example: '/finance/controlling',
  })
  path?: string;
}

export class GovernanceRoleDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: GOVERNANCE_ROLES })
  role: string;

  @ApiProperty({ type: GovernancePrincipalDto })
  principal: GovernancePrincipalDto;

  @ApiProperty({
    description: "Set on the asset's source, not on the asset itself.",
  })
  inherited: boolean;

  @ApiProperty()
  dateIn: Date;

  @ApiPropertyOptional({
    description: 'When the role ended; absent while open.',
  })
  dateOut?: Date;

  @ApiPropertyOptional()
  replacedByRef?: string;

  @ApiPropertyOptional()
  assignedBy?: string;

  @ApiPropertyOptional()
  removedBy?: string;
}

export class GovernanceChecklistItemDto {
  @ApiProperty({
    enum: [
      'owner',
      'steward',
      'description',
      'meaning',
      'classification',
      'quality',
      'certified',
    ],
  })
  key: string;

  @ApiProperty()
  done: boolean;
}

export class AssetGovernanceDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty()
  sourceId: string;

  @ApiProperty({
    description:
      'Whether someone owns the asset, itself or through its source.',
  })
  governed: boolean;

  @ApiPropertyOptional({
    enum: GovernanceStatus,
    nullable: true,
    description: 'Lifecycle; null while the asset is not governed.',
  })
  status: GovernanceStatus | null;

  @ApiPropertyOptional({ nullable: true })
  description: string | null;

  @ApiPropertyOptional({ nullable: true })
  usage: string | null;

  @ApiPropertyOptional({ nullable: true })
  limitations: string | null;

  @ApiPropertyOptional({ enum: LegalBasis, nullable: true })
  legalBasis: LegalBasis | null;

  @ApiPropertyOptional({ nullable: true })
  retention: string | null;

  @ApiPropertyOptional({ nullable: true })
  certifiedAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  certifiedBy: string | null;

  @ApiPropertyOptional({ nullable: true })
  updatedAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  updatedBy: string | null;

  @ApiProperty({
    type: [GovernanceRoleDto],
    description: 'Open roles that apply: its own, else its source’s.',
  })
  roles: GovernanceRoleDto[];

  @ApiProperty({
    type: [GovernanceRoleDto],
    description: 'Ended roles of the asset, newest first.',
  })
  history: GovernanceRoleDto[];

  @ApiProperty({ type: [GovernanceChecklistItemDto] })
  checklist: GovernanceChecklistItemDto[];

  @ApiProperty({
    description:
      'Whether the caller may change it: asset.govern, or owner or steward of the asset or its source.',
  })
  canGovern: boolean;

  @ApiProperty({
    description:
      'Whether the caller may name owners, stewards and custodians: asset.govern only.',
  })
  canAssignRoles: boolean;
}

export class SourceGovernanceCoverageDto {
  @ApiProperty()
  assets: number;

  @ApiProperty({ description: 'Assets with an owner, own or inherited.' })
  owned: number;

  @ApiProperty({ description: 'Owned assets whose lifecycle is ACTIVE.' })
  active: number;

  @ApiProperty({ description: 'Assets with at least one quality check.' })
  checked: number;

  @ApiProperty({ description: 'Assets with a failing quality check.' })
  failing: number;
}

export class SourceGovernanceDto {
  @ApiProperty()
  sourceId: string;

  @ApiProperty({ type: [GovernanceRoleDto] })
  roles: GovernanceRoleDto[];

  @ApiProperty({ type: [GovernanceRoleDto] })
  history: GovernanceRoleDto[];

  @ApiProperty({ type: SourceGovernanceCoverageDto })
  coverage: SourceGovernanceCoverageDto;

  @ApiProperty()
  canGovern: boolean;

  @ApiProperty()
  canAssignRoles: boolean;
}

export class UpdateAssetGovernanceDto {
  @ApiPropertyOptional({ nullable: true, description: 'Markdown.' })
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5_000)
  usage?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5_000)
  limitations?: string | null;

  @ApiPropertyOptional({ enum: LegalBasis, nullable: true })
  @IsOptional()
  @IsEnum(LegalBasis)
  legalBasis?: LegalBasis | null;

  @ApiPropertyOptional({ nullable: true, example: '10 y' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  retention?: string | null;

  @ApiPropertyOptional({
    enum: GovernanceStatus,
    description: 'ACTIVE certifies the asset; it needs an owner.',
  })
  @IsOptional()
  @IsEnum(GovernanceStatus)
  status?: GovernanceStatus;
}

export class AssignGovernanceRoleDto {
  @ApiProperty({ enum: GOVERNANCE_ROLES })
  @IsIn(GOVERNANCE_ROLES)
  role: (typeof GOVERNANCE_ROLES)[number];

  @ApiProperty({
    description:
      '`user:<id>` (owner, steward) or `group:<id>` (steward, custodian).',
  })
  @IsString()
  @MaxLength(200)
  principalRef: string;
}

// ── Columns (G-2) ───────────────────────────────────────────────────────────

const CLASSIFICATION_VALUES = [
  'public',
  'internal',
  'confidential',
  'personal',
  'sensitive',
  'secret',
];

export class ColumnFindingGroupDto {
  @ApiProperty({ example: 'PII' })
  detectorType: string;

  @ApiProperty({ example: 'EMAIL_ADDRESS' })
  findingType: string;

  @ApiProperty()
  count: number;

  @ApiProperty({ enum: ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] })
  maxSeverity: string;
}

export class ColumnTermDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  key: string;

  @ApiProperty()
  term: string;

  @ApiProperty()
  status: string;
}

export class ColumnAccessDto {
  @ApiProperty({ enum: COLUMN_ACTIONS })
  action: ColumnAction;

  @ApiPropertyOptional({ enum: MASK_KINDS })
  mask?: MaskKind;

  @ApiProperty({
    description: 'It follows the classification, not a steward.',
  })
  fromClassification: boolean;
}

export class InheritedColumnSourceDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty({ example: 'shop_lake.shop.customers' })
  table: string;

  @ApiProperty()
  column: string;
}

/** What a Data Product Output Port's column inherits from its Input Ports (RFC-DP-001). */
export class InheritedColumnDto {
  @ApiPropertyOptional({
    nullable: true,
    description:
      'The least it is classified: the strictest of the input columns it comes from.',
  })
  floor: string | null;

  @ApiProperty({ type: [InheritedColumnSourceDto] })
  from: InheritedColumnSourceDto[];

  @ApiProperty({
    description: 'False: lineage could not trace it, so every input counts.',
  })
  traced: boolean;
}

export class AssetColumnDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'As the scan recorded it; empty when unknown.' })
  type: string;

  @ApiPropertyOptional({ nullable: true })
  businessName: string | null;

  @ApiPropertyOptional({ nullable: true })
  description: string | null;

  @ApiPropertyOptional({ type: ColumnTermDto, nullable: true })
  term: ColumnTermDto | null;

  @ApiProperty({ description: 'ODCS criticalDataElement.' })
  criticalDataElement: boolean;

  @ApiPropertyOptional({
    enum: CLASSIFICATION_VALUES,
    nullable: true,
    description: "A steward's classification; null when derived.",
  })
  classification: string | null;

  @ApiPropertyOptional({
    enum: CLASSIFICATION_VALUES,
    nullable: true,
    description: 'What open findings in this column say.',
  })
  derivedClassification: string | null;

  @ApiPropertyOptional({ enum: CLASSIFICATION_VALUES, nullable: true })
  effectiveClassification: string | null;

  @ApiProperty({ type: [ColumnFindingGroupDto] })
  findings: ColumnFindingGroupDto[];

  @ApiProperty({
    enum: COLUMN_ACTIONS,
    nullable: true,
    type: String,
    description: "A steward's access; null when it follows the classification.",
  })
  access: ColumnAction | null;

  @ApiProperty({ enum: MASK_KINDS, nullable: true, type: String })
  maskKind: MaskKind | null;

  @ApiProperty({ type: () => ColumnAccessDto })
  effectiveAccess: ColumnAccessDto;

  @ApiPropertyOptional({ nullable: true })
  reviewedAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  reviewedBy: string | null;

  @ApiPropertyOptional({ nullable: true })
  updatedAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  updatedBy: string | null;

  @ApiPropertyOptional({
    type: () => InheritedColumnDto,
    description:
      'Set on a Data Product Output Port column: what its Input Ports give it.',
  })
  inherited?: InheritedColumnDto;
}

export class AssetColumnsDto {
  @ApiProperty({ type: [AssetColumnDto] })
  columns: AssetColumnDto[];

  @ApiProperty({
    type: [AssetColumnDto],
    description: 'Annotations of columns the last scan no longer has.',
  })
  removed: AssetColumnDto[];

  @ApiProperty({
    description: 'Open findings of a table that name no column.',
  })
  findingsWithoutColumn: number;

  @ApiPropertyOptional({
    description:
      'Whether every column findings classify was reviewed; absent without columns.',
  })
  classificationReviewed?: boolean;

  @ApiProperty()
  canGovern: boolean;

  @ApiProperty({
    description:
      'You read this table in clear (DQ §5.8): only then may you make a column show more than it does.',
  })
  inClear: boolean;
}

export class UpdateAssetColumnDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  businessName?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'A glossary term id.' })
  @IsOptional()
  @IsString()
  termId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  criticalDataElement?: boolean;

  @ApiPropertyOptional({
    enum: CLASSIFICATION_VALUES,
    nullable: true,
    description: 'Null returns to the derived classification.',
  })
  @IsOptional()
  classification?: string | null;

  @ApiPropertyOptional({
    description: 'Confirm the classification as it stands.',
  })
  @IsOptional()
  reviewClassification?: boolean;

  @ApiPropertyOptional({
    enum: COLUMN_ACTIONS,
    nullable: true,
    description:
      'What people who may query the table but not unmask see (DQ §5.8). Null follows the classification.',
  })
  @IsOptional()
  access?: string | null;

  @ApiPropertyOptional({
    enum: MASK_KINDS,
    nullable: true,
    description: 'How a masked column shows. Null is the default (`redact`).',
  })
  @IsOptional()
  maskKind?: string | null;
}

export class MoveAssetColumnDto {
  @ApiProperty({ description: 'The column it became.' })
  @IsString()
  to: string;
}

// ── Usage and summary (G-2) ─────────────────────────────────────────────────

export class UsageDayDto {
  @ApiProperty({ example: '2026-11-12' })
  day: string;

  @ApiProperty()
  reads: number;

  @ApiProperty()
  exports: number;
}

export class UsageReaderDto {
  @ApiProperty()
  actorRef: string;

  @ApiProperty()
  reads: number;

  @ApiProperty()
  exports: number;
}

export class UsageFormatDto {
  @ApiProperty({ example: 'xlsx' })
  format: string;

  @ApiProperty()
  count: number;
}

export class UsageChannelDto {
  @ApiProperty({
    enum: ['rest', 'mcp', 'sql', 'data_product'],
    description:
      '`data_product`: reads that reached this table through a Data Product Output Port (RFC-DP-001).',
  })
  channel: string;

  @ApiProperty()
  reads: number;

  @ApiProperty()
  exports: number;
}

export class AssetUsageDto {
  @ApiProperty()
  days: number;

  @ApiProperty()
  reads: number;

  @ApiProperty()
  exports: number;

  @ApiProperty({ description: 'Distinct people, however they read.' })
  readers: number;

  @ApiProperty({ type: [UsageDayDto] })
  perDay: UsageDayDto[];

  @ApiProperty({ type: [UsageReaderDto] })
  topReaders: UsageReaderDto[];

  @ApiProperty({ type: [UsageFormatDto] })
  exportsByFormat: UsageFormatDto[];

  @ApiProperty({
    type: [UsageChannelDto],
    description:
      'By how the reads came: `rest` (the app), `mcp`, `sql` (SQL connections).',
  })
  byChannel: UsageChannelDto[];
}

export class DashboardTotalsDto {
  @ApiProperty({ description: 'Live assets in scope.' })
  assets: number;

  @ApiProperty({
    description: 'Of those, with an owner (theirs or their source’s).',
  })
  governed: number;

  @ApiProperty({ description: 'Governed and certified (ACTIVE).' })
  certified: number;

  @ApiProperty({
    description: 'Governed and DRAFT (or no lifecycle set yet).',
  })
  draft: number;

  @ApiProperty({ description: 'Governed and DEPRECATED.' })
  deprecated: number;

  @ApiProperty({
    description:
      'Governed and RETIRED. certified + draft + deprecated + retired = governed.',
  })
  retired: number;

  @ApiProperty({
    description:
      'Governed, with a failing quality rule (an open QUALITY finding).',
  })
  failing: number;

  @ApiProperty({
    description:
      'Enabled rules whose latest run could not measure them: neither passing nor failing.',
  })
  unmeasured: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'Severity-weighted share of rules passing; null without results.',
  })
  score: number | null;
}

export class QualityDayDto {
  @ApiProperty({ example: '2026-11-17' })
  day: string;

  @ApiProperty()
  passed: number;

  @ApiProperty()
  failed: number;
}

export class QualityDimensionScoreDto {
  @ApiProperty({ example: 'completeness' })
  dimension: string;

  @ApiProperty()
  rules: number;

  @ApiProperty({
    description:
      'Enabled rules whose latest run could not measure them: neither passing nor failing.',
  })
  unmeasured: number;

  @ApiProperty({ type: Number, nullable: true })
  score: number | null;
}

export class DashboardQualityDto {
  @ApiProperty({ type: [QualityDayDto] })
  perDay: QualityDayDto[];

  @ApiProperty({ type: [QualityDimensionScoreDto] })
  dimensions: QualityDimensionScoreDto[];
}

export class DashboardAssetDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  sourceId: string;

  @ApiProperty()
  sourceName: string;
}

export class DashboardFailingAssetDto extends DashboardAssetDto {
  @ApiProperty({ description: 'Failing rules (open QUALITY findings).' })
  failing: number;

  @ApiProperty({ example: 'HIGH' })
  severity: string;
}

export class DashboardIncompleteAssetDto extends DashboardAssetDto {
  @ApiProperty({
    type: [String],
    enum: ['steward', 'description', 'certification'],
    isArray: true,
  })
  missing: string[];
}

export class GovernFirstDto extends DashboardAssetDto {
  @ApiProperty()
  reads: number;

  @ApiProperty()
  readers: number;
}

export class SourceCoverageDto {
  @ApiProperty()
  sourceId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  assets: number;

  @ApiProperty()
  owned: number;

  @ApiProperty()
  certified: number;
}

export class GovernanceDashboardDto {
  @ApiProperty({
    enum: ['mine', 'all'],
    description: '`mine` falls back to `all` when you answer for nothing.',
  })
  scope: 'mine' | 'all';

  @ApiProperty()
  days: number;

  @ApiProperty({ type: DashboardTotalsDto })
  totals: DashboardTotalsDto;

  @ApiProperty({ type: DashboardQualityDto })
  quality: DashboardQualityDto;

  @ApiProperty({
    type: [DashboardFailingAssetDto],
    description: 'Worst failing assets first (top 5).',
  })
  failing: DashboardFailingAssetDto[];

  @ApiProperty({
    type: [DashboardIncompleteAssetDto],
    description:
      'Governed assets missing a steward, a description or certification (top 5).',
  })
  incomplete: DashboardIncompleteAssetDto[];

  @ApiProperty({
    description: 'All governed assets in scope with something missing.',
  })
  incompleteCount: number;

  @ApiProperty({
    type: [GovernFirstDto],
    description:
      'Ungoverned assets read most in the period: govern these first (top 5).',
  })
  governFirst: GovernFirstDto[];

  @ApiProperty({ type: [SourceCoverageDto] })
  coverage: SourceCoverageDto[];
}

export class UsageTopAssetDto extends DashboardAssetDto {
  @ApiProperty()
  reads: number;

  @ApiProperty()
  exports: number;

  @ApiProperty()
  readers: number;

  @ApiProperty({ description: 'Reads and exports in the period before.' })
  previous: number;
}

export class GovernanceUsageDto {
  @ApiProperty({ enum: ['mine', 'all'] })
  scope: 'mine' | 'all';

  @ApiProperty()
  days: number;

  @ApiProperty({ enum: ['used', 'rising'] })
  sort: 'used' | 'rising';

  @ApiProperty()
  reads: number;

  @ApiProperty()
  exports: number;

  @ApiProperty({ description: 'Reads and exports in the period before.' })
  previous: number;

  @ApiProperty({ type: [UsageDayDto] })
  perDay: UsageDayDto[];

  @ApiProperty({ type: [UsageTopAssetDto] })
  top: UsageTopAssetDto[];
}

export class AssetsOverviewRawDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  new: number;

  @ApiProperty()
  updated: number;
}

export class AssetsOverviewGovernanceDto {
  @ApiProperty()
  governed: number;

  @ApiProperty()
  ungoverned: number;

  @ApiProperty()
  certified: number;

  @ApiProperty()
  failing: number;

  @ApiProperty({ description: 'Access requests waiting for your decision.' })
  requestsForMe: number;
}

export class AssetsOverviewDataProductsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  certified: number;
}

export class AssetsOverviewDto {
  @ApiProperty({ type: AssetsOverviewRawDto })
  raw: AssetsOverviewRawDto;

  @ApiProperty({ type: AssetsOverviewGovernanceDto })
  governance: AssetsOverviewGovernanceDto;

  @ApiProperty({ type: AssetsOverviewDataProductsDto })
  dataProducts: AssetsOverviewDataProductsDto;
}

// ── Meaning ─────────────────────────────────────────────────────────────────

export class MeaningTermRefDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  key: string;

  @ApiProperty()
  term: string;

  @ApiProperty({ enum: ['DRAFT', 'APPROVED', 'DEPRECATED'] })
  status: string;

  @ApiPropertyOptional({ nullable: true })
  definition: string | null;
}

export class GovernanceMeaningTermDto {
  @ApiProperty({ type: MeaningTermRefDto })
  term: MeaningTermRefDto;

  @ApiProperty({
    type: [String],
    description: 'MANUAL, BINDING, DECLARED, SUGGESTED, MENTION',
  })
  methods: string[];

  @ApiPropertyOptional({
    nullable: true,
    description: 'The hand-made link; only these can be removed here.',
  })
  referenceId: string | null;

  @ApiProperty({ description: 'Linked moments ago; still being rolled up.' })
  pending: boolean;
}

export class GovernanceMeaningSuggestionDto {
  @ApiProperty({ type: MeaningTermRefDto })
  term: MeaningTermRefDto;

  @ApiProperty({ enum: ['semantic', 'name', 'column'] })
  source: string;

  @ApiPropertyOptional({ nullable: true })
  suggestionId: string | null;

  @ApiProperty({
    description: 'What it matched: a column, the name, a passage.',
  })
  reason: string;

  @ApiProperty()
  score: number;
}

export class GovernanceMeaningDto {
  @ApiProperty({ type: [GovernanceMeaningTermDto] })
  terms: GovernanceMeaningTermDto[];

  @ApiProperty({ type: [GovernanceMeaningSuggestionDto] })
  suggestions: GovernanceMeaningSuggestionDto[];

  @ApiProperty()
  canGovern: boolean;

  @ApiProperty({ description: 'Whether the caller may create glossary terms.' })
  canEditGlossary: boolean;
}

export class LinkGovernanceTermDto {
  @ApiProperty()
  @IsString()
  termId: string;
}

// ── Quality (G-3) ───────────────────────────────────────────────────────────

const DIMENSION_VALUES = [
  'accuracy',
  'completeness',
  'conformity',
  'consistency',
  'coverage',
  'timeliness',
  'uniqueness',
];
const METRIC_VALUES = [
  'openFindings',
  'rowCount',
  'freshness',
  'nullValues',
  'missingValues',
  'invalidValues',
  'duplicateValues',
  'query',
];
const OPERATOR_VALUES = [
  'mustBe',
  'mustNotBe',
  'mustBeGreaterThan',
  'mustBeGreaterOrEqualTo',
  'mustBeLessThan',
  'mustBeLessOrEqualTo',
  'mustBeBetween',
  'mustNotBeBetween',
];

export class QualityRuleArgumentsDto {
  @ApiPropertyOptional({
    type: 'array',
    items: { oneOf: [{ type: 'string' }, { type: 'number' }] },
    description: 'library: values counted as missing besides null.',
  })
  missingValues?: (string | number)[];

  @ApiPropertyOptional({
    type: 'array',
    items: { oneOf: [{ type: 'string' }, { type: 'number' }] },
    description: 'library invalidValues: the only values allowed.',
  })
  validValues?: (string | number)[];

  @ApiPropertyOptional({
    description:
      'library invalidValues: a regular expression valid values match.',
  })
  pattern?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'library duplicateValues on the table: columns unique together.',
  })
  properties?: string[];

  @ApiPropertyOptional({
    description:
      'sql: one SELECT returning one number; {object} and {property} are substituted.',
  })
  query?: string;

  @ApiPropertyOptional({ example: 'PII' })
  detectorType?: string;

  @ApiPropertyOptional()
  customDetectorKey?: string;

  @ApiPropertyOptional({ example: 'EMAIL_ADDRESS' })
  findingType?: string;

  @ApiPropertyOptional({ example: 'QUALITY' })
  category?: string;
}

export class QualityResultDto {
  @ApiProperty()
  evaluatedAt: Date;

  @ApiPropertyOptional({ nullable: true })
  measuredValue: number | null;

  @ApiProperty()
  passed: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Why it could not be measured; says nothing about the data.',
  })
  error: string | null;
}

export class QualityRuleDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ description: 'ODCS id, unique per asset.' })
  key: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  description: string | null;

  @ApiPropertyOptional({ nullable: true })
  columnName: string | null;

  @ApiProperty({ enum: DIMENSION_VALUES })
  dimension: string;

  @ApiProperty({ enum: ['detector', 'metadata', 'library', 'sql'] })
  type: string;

  @ApiProperty({ enum: METRIC_VALUES })
  metric: string;

  @ApiProperty({ type: QualityRuleArgumentsDto })
  arguments: QualityRuleArgumentsDto;

  @ApiProperty({ enum: OPERATOR_VALUES })
  operator: string;

  @ApiProperty({
    description: 'A number, or [low, high] for the between operators.',
    oneOf: [
      { type: 'number' },
      { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
    ],
  })
  threshold: number | [number, number];

  @ApiProperty({ example: 'findings' })
  unit: string;

  @ApiProperty({ enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'] })
  severity: string;

  @ApiPropertyOptional({ nullable: true })
  businessImpact: string | null;

  @ApiProperty()
  enabled: boolean;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Cron in UTC; null = after each scan and on request.',
  })
  schedule: string | null;

  @ApiPropertyOptional({ nullable: true })
  createdBy: string | null;

  @ApiProperty()
  updatedAt: Date;

  @ApiPropertyOptional({ type: QualityResultDto, nullable: true })
  latest: QualityResultDto | null;

  @ApiProperty({
    type: [QualityResultDto],
    description: 'Oldest first, at most 20.',
  })
  history: QualityResultDto[];

  @ApiPropertyOptional({
    nullable: true,
    description: 'The open QUALITY finding while the rule fails.',
  })
  findingId: string | null;
}

export class QualityDimensionDto {
  @ApiProperty({ enum: DIMENSION_VALUES })
  dimension: string;

  @ApiPropertyOptional({ nullable: true })
  score: number | null;

  @ApiProperty()
  rules: number;
}

export class AssetQualityDto {
  @ApiProperty({ type: [QualityRuleDto] })
  rules: QualityRuleDto[];

  @ApiPropertyOptional({
    nullable: true,
    description: '0–100 weighted by severity; null until a rule has a result.',
  })
  score: number | null;

  @ApiProperty({ type: [QualityDimensionDto] })
  dimensions: QualityDimensionDto[];

  @ApiProperty()
  failing: number;

  @ApiProperty({
    description:
      'Enabled rules whose latest run could not measure them: neither passing nor failing.',
  })
  unmeasured: number;

  @ApiPropertyOptional({ nullable: true })
  lastEvaluatedAt: Date | null;

  @ApiProperty({
    description: 'A whole-table query for its rules is still out.',
  })
  measuring: boolean;

  @ApiProperty()
  canGovern: boolean;
}

export class QualityTestResultDto {
  @ApiPropertyOptional({ nullable: true })
  measuredValue: number | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'null when it could not be measured.',
  })
  passed: boolean | null;

  @ApiPropertyOptional({ nullable: true })
  error: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Rows the whole-table query read.',
  })
  rowsChecked: number | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'The query that measured it (table rules).',
  })
  sql: string | null;

  @ApiProperty()
  tookMs: number;

  @ApiPropertyOptional({
    nullable: true,
    description: 'What the finding would say when it fails.',
  })
  failure: string | null;
}

export class QualityOptionCountDto {
  @ApiProperty()
  value: string;

  @ApiProperty()
  count: number;
}

export class QualityOptionColumnDto {
  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  type: string | null;
}

export class QualityOptionsDto {
  @ApiPropertyOptional({
    nullable: true,
    description: 'SQL name of the table; null when SQL cannot read it.',
  })
  table: string | null;

  @ApiProperty({ type: [QualityOptionColumnDto] })
  columns: QualityOptionColumnDto[];

  @ApiPropertyOptional({ nullable: true })
  rowCount: number | null;

  @ApiPropertyOptional({ nullable: true })
  lastScannedAt: Date | null;

  @ApiProperty()
  openFindings: number;

  @ApiProperty({ type: [QualityOptionCountDto] })
  detectorTypes: QualityOptionCountDto[];

  @ApiProperty({ type: [QualityOptionCountDto] })
  customDetectors: QualityOptionCountDto[];

  @ApiProperty({ type: [QualityOptionCountDto] })
  findingTypes: QualityOptionCountDto[];

  @ApiProperty({ type: [QualityOptionCountDto] })
  categories: QualityOptionCountDto[];

  @ApiProperty({ type: [QualityOptionCountDto] })
  columnsWithFindings: QualityOptionCountDto[];
}

export class SaveQualityRuleDto {
  @ApiPropertyOptional({ description: 'Derived from the name when absent.' })
  key?: string;

  @ApiProperty()
  name: string;

  @ApiPropertyOptional({ nullable: true })
  description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  columnName?: string | null;

  @ApiProperty({ enum: DIMENSION_VALUES })
  dimension: string;

  @ApiProperty({ enum: ['detector', 'metadata', 'library', 'sql'] })
  type: string;

  @ApiProperty({ enum: METRIC_VALUES })
  metric: string;

  @ApiPropertyOptional({ type: QualityRuleArgumentsDto })
  arguments?: QualityRuleArgumentsDto;

  @ApiPropertyOptional({
    enum: ['rows', 'percent'],
    description: 'library counts: rows (default) or percent of the rows.',
  })
  unit?: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'hourly, daily, weekly or a 5-field cron (UTC, at most hourly); null = after each scan.',
  })
  schedule?: string | null;

  @ApiProperty({ enum: OPERATOR_VALUES })
  operator: string;

  @ApiProperty({
    oneOf: [
      { type: 'number' },
      { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 },
    ],
  })
  threshold: number | [number, number];

  @ApiPropertyOptional({ enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'] })
  severity?: string;

  @ApiPropertyOptional({ nullable: true })
  businessImpact?: string | null;

  @ApiPropertyOptional()
  enabled?: boolean;
}

// ── ODCS contract (G-4) ─────────────────────────────────────────────────────

export class ImportContractDto {
  @ApiProperty({ description: 'The contract as YAML or JSON text.' })
  @IsString()
  contract: string;
}

export class ContractAppliedDto {
  @ApiProperty()
  governance: boolean;

  @ApiProperty()
  members: number;

  @ApiProperty()
  columns: number;

  @ApiProperty()
  rules: number;
}

export class ContractSkippedDto {
  @ApiProperty({ example: 'schema.properties: notes' })
  path: string;

  @ApiProperty()
  reason: string;
}

export class ContractImportResultDto {
  @ApiProperty({ type: ContractAppliedDto })
  applied: ContractAppliedDto;

  @ApiProperty({ type: [ContractSkippedDto] })
  skipped: ContractSkippedDto[];
}

/** One row rule of a table (DQ §5.10): who it is for and which rows. */
export class AssetRowRuleDto {
  @ApiProperty()
  id: string;

  @ApiProperty({
    example: 'group:9f2c…',
    description: '`group:<id>`, or `everyone`.',
  })
  principalRef: string;

  @ApiPropertyOptional({
    type: GovernancePrincipalDto,
    nullable: true,
    description: 'The group, by name; null for everyone.',
  })
  principal: GovernancePrincipalDto | null;

  @ApiProperty({
    type: [RowConditionDto],
    description: 'A row must meet all of them; none selects every row.',
  })
  conditions: RowConditionDto[];

  @ApiProperty()
  updatedAt: Date;

  @ApiPropertyOptional({ nullable: true })
  updatedBy: string | null;
}

/** Row filtering of a table (DQ §5.10). */
export class ReaderWithoutRowsDto {
  @ApiProperty()
  groupId: string;

  @ApiProperty({ example: '/admins' })
  path: string;

  @ApiProperty({ example: 'tenant-admin' })
  roleKey: string;
}

export class AssetRowsDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty({
    description:
      'Rows are filtered: each reader sees only what a rule for them selects, and no row without one.',
  })
  enabled: boolean;

  @ApiProperty({
    type: [AssetRowRuleDto],
    description: 'Empty for people who do not govern the table.',
  })
  rules: AssetRowRuleDto[];

  @ApiProperty()
  canGovern: boolean;

  @ApiProperty({
    description:
      'You see every row (owner or steward of the table or its source): only you may show readers more.',
  })
  readsEveryRow: boolean;

  @ApiPropertyOptional({
    type: [ReaderWithoutRowsDto],
    description:
      'Groups that may query the table and would read no row (no rule covers them; filters fail closed). For whoever governs it, when filtering is on.',
  })
  readersWithoutRows?: ReaderWithoutRowsDto[];

  @ApiPropertyOptional({ nullable: true })
  updatedAt: Date | null;

  @ApiPropertyOptional({ nullable: true })
  updatedBy: string | null;
}

export class RowRuleInputDto {
  @ApiPropertyOptional({ description: 'Set to keep an existing rule.' })
  id?: string;

  @ApiProperty({
    example: 'group:9f2c…',
    description: '`group:<id>` or `everyone`.',
  })
  principalRef: string;

  @ApiProperty({ type: [RowConditionDto] })
  conditions: RowConditionDto[];
}

export class UpdateAssetRowsDto {
  @ApiProperty()
  enabled: boolean;

  @ApiPropertyOptional({ type: [RowRuleInputDto] })
  rules?: RowRuleInputDto[];
}
