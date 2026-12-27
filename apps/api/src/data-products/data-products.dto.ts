import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { SemanticChangeDto } from './product-semantics.dto';
import { Type } from 'class-transformer';
import {
  VISUAL_QUERY_RESULT_TYPES,
  type VisualQueryResultType,
} from '@workspace/schemas/visual-query';
import {
  DATA_PRODUCT_HEALTH_STATUSES,
  HEALTH_CAUSE_KINDS,
  type DataProductHealthStatus,
  type HealthCauseKind,
} from './data-product-health';

export class DataProductActorDto {
  @ApiProperty()
  ref: string;

  @ApiProperty()
  name: string;
}

export class DataProductGroupDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

export class DataProductUpstreamColumnDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty()
  table: string;

  @ApiProperty()
  column: string;
}

export class DataProductColumnDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  type: string;

  @ApiProperty({ type: String, nullable: true })
  floor: string | null;

  @ApiProperty({ type: [DataProductUpstreamColumnDto] })
  from: DataProductUpstreamColumnDto[];

  @ApiProperty({ type: [DataProductUpstreamColumnDto] })
  upstreams: DataProductUpstreamColumnDto[];

  @ApiProperty()
  traced: boolean;

  @ApiProperty({ type: String, nullable: true })
  transform: string | null;
}

export class DataProductConsentChangeDto {
  @ApiProperty({
    enum: ['awaiting_owner', 'new_columns', 'owning_group_changed', 'expired'],
  })
  reason: string;

  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      'The columns of the table the product would return; null: whole rows.',
  })
  columns: string[] | null;

  @ApiProperty({ type: DataProductActorDto, nullable: true })
  requestedBy: DataProductActorDto | null;

  @ApiProperty({ type: String, format: 'date-time' })
  requestedAt: string;

  @ApiProperty({ type: String, nullable: true })
  note: string | null;

  @ApiProperty({ description: 'The owner said no to this change.' })
  refused: boolean;

  @ApiProperty({ type: String, nullable: true })
  refusedNote: string | null;
}

export class DataProductInputConsentDto {
  @ApiProperty({
    enum: ['not_required', 'auto_approved', 'pending', 'approved', 'rejected'],
  })
  status: string;

  @ApiProperty({
    enum: [
      'ungoverned',
      'person_role',
      'group_role',
      'awaiting_owner',
      'owner_decision',
      'existing_use',
      'new_columns',
      'owning_group_changed',
      'expired',
    ],
    description:
      'Why the status is what it is. `new_columns`, `owning_group_changed` and `expired` say why an owner is asked again.',
  })
  reason: string;

  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['OWNER', 'STEWARD', 'CUSTODIAN', 'OWNING_GROUP'],
    description: 'The role an automatic approval rests on.',
  })
  basisRole: string | null;

  @ApiProperty({
    type: DataProductActorDto,
    nullable: true,
    description: 'Who holds that role.',
  })
  basis: DataProductActorDto | null;

  @ApiProperty({
    type: [DataProductActorDto],
    description: 'Who can answer: owners and stewards.',
  })
  deciders: DataProductActorDto[];

  @ApiProperty({ type: DataProductActorDto, nullable: true })
  requestedBy: DataProductActorDto | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Null while the owner has not been asked yet.',
  })
  requestedAt: Date | null;

  @ApiProperty({ type: DataProductActorDto, nullable: true })
  decidedBy: DataProductActorDto | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  decidedAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  note: string | null;

  @ApiProperty({ description: 'The caller can approve or reject it.' })
  canDecide: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: "When the owner's approval ends; null: it does not.",
  })
  expiresAt: Date | null;

  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      'The columns of the table the owner agreed to; null: not limited to columns.',
  })
  approvedColumns: string[] | null;

  @ApiProperty({
    type: DataProductConsentChangeDto,
    nullable: true,
    description:
      'What the owner is asked about, or said no to. For an approved table, the approval keeps serving the live version meanwhile.',
  })
  change: DataProductConsentChangeDto | null;
}

export class DataProductGlossaryTermDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  key: string;

  @ApiProperty()
  term: string;
}

export class DataProductInputPortDto {
  @ApiPropertyOptional()
  id?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  outputPortId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  outputPortName?: string | null;

  @ApiProperty({
    enum: [
      'catalog_asset',
      'governed_asset',
      'upstream_output_port',
      'declared_external',
    ],
  })
  inputKind: string;

  @ApiProperty({ type: DataProductInputConsentDto })
  consent: DataProductInputConsentDto;

  @ApiProperty()
  assetId: string;

  @ApiProperty()
  sqlName: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  sourceId: string;

  @ApiProperty()
  sourceName: string;

  @ApiPropertyOptional({
    type: [DataProductGlossaryTermDto],
    description: 'The glossary terms the table is about.',
  })
  terms?: DataProductGlossaryTermDto[];

  @ApiProperty({ type: [DataProductActorDto] })
  answeredBy: DataProductActorDto[];

  @ApiProperty({ type: Boolean, nullable: true })
  groupCanQuery: boolean | null;

  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['all', 'filtered', 'none'],
  })
  groupRows: 'all' | 'filtered' | 'none' | null;

  @ApiProperty()
  youGovern: boolean;

  @ApiProperty()
  blocked: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  blockedReason?: string | null;

  @ApiPropertyOptional({ type: DataProductActorDto, nullable: true })
  blockedBy?: DataProductActorDto | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  blockedAt?: Date | null;
}

export class DataProductContextDto {
  @ApiPropertyOptional({
    description: 'How to use the data, for people and AI agents.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  instructions?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'What not to do with the data.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(1000, { each: true })
  constraints?: string[];
}

export class OutputPortSampleQueryDto {
  @ApiProperty()
  @IsString()
  @MaxLength(160)
  title: string;

  @ApiProperty()
  @IsString()
  @MaxLength(10_000)
  sql: string;
}

export class OutputPortDraftDto {
  @ApiProperty({
    type: Object,
    description: 'The canvas: tables, joins and groups (visual query spec).',
  })
  spec: Record<string, unknown>;

  @ApiProperty()
  sql: string;

  @ApiProperty({
    description: 'The SQL was edited by hand and wins over the canvas.',
  })
  sqlEdited: boolean;

  @ApiProperty({ description: 'Send back as baseVersion when saving.' })
  version: number;

  @ApiProperty({ type: [DataProductInputPortDto] })
  inputs: DataProductInputPortDto[];
}

/** A table upstream of an external port's table, from the lineage graph. */
export class ExternalPortUpstreamDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty({ description: 'Its SQL name, or its name when it has none.' })
  name: string;
}

/** What an external port reads and where that table is built. */
export class ExternalPortViewDto {
  @ApiProperty({ description: 'The scanned table the port reads.' })
  targetAssetId: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Its SQL name; null when the table is gone from the catalog.',
  })
  targetTable: string | null;

  @ApiProperty({ type: [String], description: 'The contracted columns.' })
  columns: string[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Where it is built: a repository, dbt model or job URL.',
  })
  transformationUrl: string | null;

  @ApiProperty({
    type: ExternalPortUpstreamDto,
    nullable: true,
    description: 'A scanned notebook or pipeline asset that builds it.',
  })
  linkedAsset: ExternalPortUpstreamDto | null;

  @ApiProperty({
    enum: ['column', 'table', 'none'],
    description:
      'How much of its origin the lineage graph knows: column mappings, tables only, or nothing.',
  })
  lineageCoverage: 'column' | 'table' | 'none';

  @ApiProperty({
    type: [ExternalPortUpstreamDto],
    description:
      'Tables upstream in the lineage graph. Their masks and restricted columns carry to the port; their owners are not asked.',
  })
  builtFrom: ExternalPortUpstreamDto[];
}

/** One column of a table offered to an external port. */
export class ExternalTargetColumnDto {
  @ApiProperty({ type: DataProductColumnDto })
  column: DataProductColumnDto;

  @ApiProperty({
    description:
      'It is restricted, here or upstream in the lineage graph: a Data Product may not share it.',
  })
  restricted: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The table it is restricted on, when that is upstream.',
  })
  restrictedVia: string | null;
}

/** A scanned table as an external port would share it. */
export class ExternalTargetDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty()
  sqlName: string;

  @ApiProperty({ type: [ExternalTargetColumnDto] })
  columns: ExternalTargetColumnDto[];

  @ApiProperty({ enum: ['column', 'table', 'none'] })
  lineageCoverage: 'column' | 'table' | 'none';

  @ApiProperty({ type: [ExternalPortUpstreamDto] })
  builtFrom: ExternalPortUpstreamDto[];

  @ApiProperty({
    type: [String],
    description: 'Worth knowing before picking columns (table-only lineage).',
  })
  warnings: string[];

  @ApiProperty({
    type: [ExternalPortUpstreamDto],
    description:
      'Scanned notebooks or pipelines that write this table, to link as where it is built.',
  })
  builders: ExternalPortUpstreamDto[];
}

/** The workflow behind an output port, and where its first run stands. */
export class PortWorkflowDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null for people who may not see workflows.',
  })
  id: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Null for people who may not see workflows, and once it is deleted.',
  })
  name: string | null;

  @ApiProperty({ description: 'The output the port shares.' })
  output: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'The Spark source it runs on; null: Classifyre itself.',
  })
  engineName: string | null;

  @ApiProperty({
    description: 'A run made the table. Until then the port has no columns.',
  })
  hasResult: boolean;

  @ApiProperty({ type: String, nullable: true })
  lastRunStatus: string | null;

  @ApiProperty({ type: Date, nullable: true })
  lastRunAt: Date | null;

  @ApiProperty({
    description: 'It is published as soon as the first run succeeds.',
  })
  publishOnFirstRun: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Why it was not published after the first run.',
  })
  heldBecause: string | null;
}

export class DataProductOutputPortDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  dataProductId: string;

  @ApiProperty()
  portName: string;

  @ApiProperty()
  displayName: string;

  @ApiProperty()
  description: string;

  @ApiProperty({ enum: ['live_sql', 'external_table'] })
  portType: string;

  @ApiProperty({
    type: PortWorkflowDto,
    nullable: true,
    description: 'The workflow that builds its table, where one does.',
  })
  workflow: PortWorkflowDto | null;

  @ApiProperty({
    type: ExternalPortViewDto,
    nullable: true,
    description: 'Set for an `external_table` port.',
  })
  external: ExternalPortViewDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      '1:1 backing Asset UUID holding data-plane governance; null until the port is published.',
  })
  backingAssetId: string | null;

  @ApiProperty({ description: 'Readers can query it.' })
  isPublished: boolean;

  @ApiProperty({
    description: 'The draft differs from what readers get.',
  })
  hasUnpublishedChanges: boolean;

  @ApiProperty({ type: OutputPortDraftDto, nullable: true })
  draft: OutputPortDraftDto | null;

  @ApiProperty({
    description: 'Canonical 3-part SQL address: products.<slug>.<portName>.',
  })
  sqlName: string;

  @ApiProperty({ type: DataProductGroupDto, nullable: true })
  owningGroup: DataProductGroupDto | null;

  @ApiProperty({ type: String, nullable: true })
  sqlDefinition: string | null;

  @ApiProperty()
  revision: number;

  @ApiProperty()
  isRequiredForHealth: boolean;

  @ApiProperty({ type: Boolean, nullable: true })
  sqlGatewayOverride: boolean | null;

  @ApiProperty({
    enum: ['draft', 'ok', 'degraded', 'blocked', 'unavailable', 'retired'],
  })
  runtimeStatus: string;

  @ApiProperty({ type: String, nullable: true })
  unavailableWhy: string | null;

  @ApiProperty()
  canQuery: boolean;

  @ApiProperty()
  columnCount: number;

  @ApiProperty()
  maskedColumnCount: number;

  @ApiProperty()
  inputCount: number;

  @ApiProperty({ type: [DataProductColumnDto] })
  columns: DataProductColumnDto[];

  @ApiProperty({ type: [DataProductInputPortDto] })
  inputs: DataProductInputPortDto[];

  @ApiProperty({ type: [OutputPortSampleQueryDto] })
  sampleQueries: OutputPortSampleQueryDto[];

  @ApiProperty({ type: DataProductContextDto })
  context: DataProductContextDto;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class DataProductHealthCauseDto {
  @ApiProperty({
    enum: HEALTH_CAUSE_KINDS,
    description:
      'upstream_quality: the rule fails. not_measured: its latest run could not measure it, which leaves the certification as it is.',
  })
  kind: HealthCauseKind;

  @ApiProperty({ description: 'The table, by its SQL name.' })
  table: string;

  @ApiProperty()
  rule: string;

  @ApiProperty({ type: String, nullable: true })
  detail: string | null;
}

export class DataProductHealthSummaryDto {
  @ApiProperty()
  totalPorts: number;

  @ApiProperty()
  healthyPorts: number;

  @ApiProperty()
  failingQualityPorts: number;

  @ApiProperty()
  blockedPorts: number;

  @ApiProperty()
  unavailablePorts: number;

  @ApiProperty()
  updatedAt: string;

  @ApiPropertyOptional({
    enum: DATA_PRODUCT_HEALTH_STATUSES,
    description:
      'Health leaving out rules that could not be measured; the certification follows it.',
  })
  measuredStatus?: DataProductHealthStatus;

  @ApiPropertyOptional({
    type: [DataProductHealthCauseDto],
    description:
      'Why it is degraded: rules of its tables that fail or could not be measured. Missing on summaries computed before causes were recorded.',
  })
  causes?: DataProductHealthCauseDto[];
}

export class CreateDataProductDomainDto {
  @ApiProperty({ description: 'As people say it: "Customer service".' })
  @IsString()
  @MaxLength(120)
  name: string;
}

export class DataProductSlaMetadataDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  freshnessTarget?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  availabilityNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  supportChannel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  reviewCycleDays?: number;
}

export class DataProductUsageDto {
  @ApiProperty({ description: 'Length of the period, in days.' })
  days: number;

  @ApiProperty({ description: 'Reads and exports of all Output Ports.' })
  reads: number;

  @ApiProperty({ description: 'People who read it, each counted once.' })
  readers: number;

  @ApiProperty({ description: 'Reads and exports in the period before.' })
  previous: number;

  @ApiProperty({
    type: [Number],
    description: 'Reads and exports a day, oldest first.',
  })
  perDay: number[];
}

export class DataProductReplacementDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  name: string;
}

export class DataProductSunsetDto {
  @ApiProperty({ type: String, format: 'date-time' })
  at: Date;

  @ApiProperty({ type: DataProductReplacementDto, nullable: true })
  replacement: DataProductReplacementDto | null;

  @ApiProperty({ type: String, nullable: true })
  note: string | null;
}

export class DataProductCertificationDto {
  @ApiProperty({
    enum: ['active', 'suspended', 'recertify'],
    description:
      '`suspended` while health is not healthy (back by itself); `recertify` after a major version or an input nobody governs, until a certifier certifies it again.',
  })
  state: string;

  @ApiProperty({ type: String, nullable: true })
  reason: string | null;
}

export class DataProductSummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    type: [DataProductGlossaryTermDto],
    description: 'Glossary terms of the "Domains" scheme, the main one first.',
  })
  domains: DataProductGlossaryTermDto[];

  @ApiProperty()
  description: string;

  @ApiProperty({ type: DataProductActorDto })
  owner: DataProductActorDto;

  @ApiProperty({
    type: DataProductGroupDto,
    nullable: true,
    description: 'Null while it is only proposed.',
  })
  owningGroup: DataProductGroupDto | null;

  @ApiProperty({
    enum: ['live_sql', 'external', 'workflow'],
    description:
      '`live_sql`: Classifyre runs SQL on every read. `external`: each port reads one table a pipeline outside Classifyre builds.',
  })
  buildKind: 'live_sql' | 'external' | 'workflow';

  @ApiProperty({
    enum: ['proposed', 'draft', 'active', 'deprecated', 'retired'],
  })
  lifecycleStatus: string;

  @ApiProperty({ enum: ['none', 'promoted', 'certified'] })
  badge: string;

  @ApiProperty()
  currentVersion: string;

  @ApiProperty({
    enum: ['healthy', 'degraded', 'blocked', 'unavailable', 'retired'],
  })
  healthStatus: string;

  @ApiProperty({ type: DataProductHealthSummaryDto })
  healthSummary: DataProductHealthSummaryDto;

  @ApiProperty()
  sqlGatewayOpen: boolean;

  @ApiProperty({ type: [String] })
  tags: string[];

  @ApiProperty()
  outputPortCount: number;

  @ApiProperty()
  inputPortCount: number;

  @ApiProperty({
    description: 'True when the caller can query at least one Output Port.',
  })
  canQuery: boolean;

  @ApiProperty({ type: [DataProductGlossaryTermDto] })
  glossaryTerms: DataProductGlossaryTermDto[];

  @ApiProperty({ type: DataProductUsageDto })
  usage: DataProductUsageDto;

  @ApiProperty({
    type: DataProductSunsetDto,
    nullable: true,
    description:
      'Set while deprecated: when it retires and what to use instead.',
  })
  sunset: DataProductSunsetDto | null;

  @ApiProperty({
    type: DataProductCertificationDto,
    nullable: true,
    description:
      'Set while certified: whether the certification holds right now.',
  })
  certification: DataProductCertificationDto | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

export class DataProductGrantDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ type: DataProductGroupDto })
  group: DataProductGroupDto;

  @ApiProperty()
  role: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt: Date | null;

  @ApiProperty({ type: DataProductActorDto, nullable: true })
  grantedBy: DataProductActorDto | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class DataProductAccessRequestDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  dataProductId: string;

  @ApiProperty({ type: DataProductActorDto })
  requester: DataProductActorDto;

  @ApiProperty({ type: DataProductGroupDto })
  group: DataProductGroupDto;

  @ApiProperty()
  reason: string;

  @ApiProperty()
  durationDays: number;

  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'DENIED', 'WITHDRAWN'] })
  status: string;

  @ApiProperty({ type: DataProductActorDto, nullable: true })
  decidedBy: DataProductActorDto | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  decidedAt: Date | null;

  @ApiProperty({ type: String, nullable: true })
  decisionNote: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class DataProductVersionColumnDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  type: string;
}

export class DataProductVersionInputDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty()
  sqlName: string;
}

export class DataProductVersionPortDto {
  @ApiProperty({ description: 'Output Port id; the port may be gone.' })
  id: string;

  @ApiProperty()
  portName: string;

  @ApiProperty()
  displayName: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Its own address, `products.<slug>.<port>_v1_0_0`; null when it has none.',
  })
  sqlName: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The table behind its own address; stays after the version is retired.',
  })
  assetId: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null in versions from before they kept their SQL.',
  })
  sql: string | null;

  @ApiProperty({ type: [DataProductVersionColumnDto] })
  columns: DataProductVersionColumnDto[];

  @ApiProperty({ type: [DataProductVersionInputDto] })
  inputs: DataProductVersionInputDto[];
}

export class DataProductVersionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  version: string;

  @ApiProperty({
    enum: ['main', 'available', 'retired'],
    description:
      '`main`: what `products.<slug>.<port>` gives. `available`: can be read at its own address. `retired`: cannot be read.',
  })
  state: string;

  @ApiProperty()
  changeSummary: string;

  @ApiProperty({ type: [DataProductVersionPortDto] })
  ports: DataProductVersionPortDto[];

  @ApiProperty({
    type: [SemanticChangeDto],
    description: 'What it changed about metrics, keys and links.',
  })
  metricChanges: SemanticChangeDto[];

  @ApiProperty({
    description: 'Its SQL is known, so it can be made main or available again.',
  })
  canServe: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When it last became the main version.',
  })
  mainSince: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  mainUntil: Date | null;

  @ApiProperty({ type: DataProductUsageDto })
  usage: DataProductUsageDto;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Last read or export of this version, within a year.',
  })
  lastReadAt: Date | null;

  @ApiProperty({ type: DataProductActorDto, nullable: true })
  publishedBy: DataProductActorDto | null;

  @ApiProperty({ type: String, format: 'date-time' })
  publishedAt: Date;
}

export class CertificationGateCheckDto {
  @ApiProperty()
  key: string;

  @ApiProperty()
  passed: boolean;

  @ApiProperty()
  message: string;
}

export class CertificationGateDto {
  @ApiProperty()
  passed: boolean;

  @ApiProperty({ type: [CertificationGateCheckDto] })
  checks: CertificationGateCheckDto[];
}

export class DataProductDto extends DataProductSummaryDto {
  @ApiProperty({ description: 'Metrics in the main version.' })
  metricCount: number;

  @ApiProperty({
    type: [SemanticChangeDto],
    description:
      'Changes to metrics, keys and links that readers do not have yet; empty for everybody who may not edit.',
  })
  unpublishedMetrics: SemanticChangeDto[];

  @ApiProperty()
  intendedAudience: string;

  @ApiProperty({ type: DataProductSlaMetadataDto })
  slaMetadata: DataProductSlaMetadataDto;

  @ApiProperty({ type: DataProductContextDto })
  context: DataProductContextDto;

  @ApiProperty({ type: [DataProductActorDto] })
  stewards: DataProductActorDto[];

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  promotedAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  certifiedAt: Date | null;

  @ApiProperty({ type: [DataProductOutputPortDto] })
  outputPorts: DataProductOutputPortDto[];

  @ApiProperty({ type: [DataProductInputPortDto] })
  inputPorts: DataProductInputPortDto[];

  @ApiProperty({ type: [DataProductGrantDto] })
  grants: DataProductGrantDto[];

  @ApiProperty({ type: [DataProductAccessRequestDto] })
  accessRequests: DataProductAccessRequestDto[];

  @ApiProperty({ type: [DataProductVersionDto], description: 'Newest first.' })
  versions: DataProductVersionDto[];

  @ApiProperty({ type: CertificationGateDto })
  certificationGate: CertificationGateDto;

  @ApiProperty({ type: DataProductActorDto, nullable: true })
  createdBy: DataProductActorDto | null;

  @ApiProperty()
  canEdit: boolean;

  @ApiProperty()
  canManage: boolean;

  @ApiProperty()
  canCertify: boolean;

  @ApiProperty({
    description: 'It is proposed, and the caller can take it on for a group.',
  })
  canClaim: boolean;
}

export class DataProductAudienceInputDto {
  @ApiProperty()
  @IsString()
  groupId: string;

  @ApiPropertyOptional({ enum: ['data-reader'], default: 'data-reader' })
  @IsOptional()
  @IsIn(['data-reader'])
  role?: 'data-reader';

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsString()
  expiresAt?: string;
}

/**
 * An external port: named columns of one scanned table that a pipeline
 * outside Classifyre (dbt, Databricks, Spark, Airflow…) builds. Classifyre
 * writes the SQL; a whole row is never shared.
 */
export class ExternalPortSpecDto {
  @ApiProperty({ description: 'The scanned catalog table to read.' })
  @IsUUID()
  targetAssetId: string;

  @ApiProperty({
    type: [String],
    description: 'The columns readers get, at least one.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsString({ each: true })
  @MaxLength(255, { each: true })
  columns: string[];

  @ApiPropertyOptional({
    description:
      'Where the table is built: a repository, dbt model or job URL.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  transformationUrl?: string;

  @ApiPropertyOptional({
    description: 'A scanned notebook or pipeline asset that builds it.',
  })
  @IsOptional()
  @IsUUID()
  linkedAssetId?: string;
}

/** A port of a Data Product that a workflow builds: one of its outputs. */
export class WorkflowPortSpecDto {
  @ApiProperty()
  @IsUUID()
  workflowId: string;

  @ApiProperty({ description: 'The name of an output of that workflow.' })
  @IsString()
  @MaxLength(63)
  output: string;

  @ApiPropertyOptional({
    description:
      'Before its first run: publish the port when that run succeeds, with the rights you have then. If somebody has to approve, or something is missing, it stays a draft and you are told.',
  })
  @IsOptional()
  @IsBoolean()
  publishOnFirstRun?: boolean;
}

export class InitialOutputPortInputDto {
  @ApiPropertyOptional({
    description: 'SQL-safe port name (defaults to "main" or slug).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(63)
  portName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({
    enum: ['live_sql', 'external_table'],
    default: 'live_sql',
    description: "Follows the Data Product's build kind.",
  })
  @IsOptional()
  @IsIn(['live_sql', 'external_table'])
  portType?: 'live_sql' | 'external_table';

  @ApiPropertyOptional({
    type: ExternalPortSpecDto,
    description:
      'For an external Data Product, instead of `sqlDefinition`: the table and columns to share.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ExternalPortSpecDto)
  external?: ExternalPortSpecDto;

  @ApiPropertyOptional({
    type: WorkflowPortSpecDto,
    description:
      'For a Data Product built by workflows, any number of them; but a workflow builds one Data Product only. Its table and every column that may be shared are filled in from the last run, or by the first one. `external` narrows the columns.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => WorkflowPortSpecDto)
  workflow?: WorkflowPortSpecDto;

  @ApiPropertyOptional({
    default: true,
    description:
      'False keeps the port a draft, also when it could be published now: for several ports that `publish-version` publishes together.',
  })
  @IsOptional()
  @IsBoolean()
  publish?: boolean;

  @ApiPropertyOptional({
    description:
      'Publishes the port when nobody has to approve first. Leave it out to start an empty draft.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100_000)
  sqlDefinition?: string;

  @ApiPropertyOptional({
    type: Object,
    description: 'The canvas the SQL came from (visual query spec).',
  })
  @IsOptional()
  @IsObject()
  spec?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isRequiredForHealth?: boolean;
}

export class CreateDataProductDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({
    description: 'SQL-safe slug (auto-derived from name if omitted).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(63)
  slug?: string;

  @ApiProperty({
    type: [String],
    description:
      'Ids of the domains it belongs to, the main one first: at least one, from `GET data-products/options` or `POST data-products/domains`.',
  })
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(10)
  domainIds: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  intendedAudience?: string;

  @ApiPropertyOptional({
    description:
      'The group that builds it. Without one the Data Product is a proposal any publishing team can claim.',
  })
  @IsOptional()
  @IsString()
  owningGroupId?: string;

  @ApiPropertyOptional({
    enum: ['live_sql', 'external', 'workflow'],
    default: 'live_sql',
    description:
      '`live_sql`: Classifyre runs SQL on every read. `external`: each port reads named columns of one table a pipeline outside Classifyre builds. `workflow`: each port shares an output of a workflow in Classifyre, which may run on Spark. Cannot be changed later.',
  })
  @IsOptional()
  @IsIn(['live_sql', 'external', 'workflow'])
  buildKind?: 'live_sql' | 'external' | 'workflow';

  @ApiPropertyOptional({ type: DataProductSlaMetadataDto })
  @IsOptional()
  @IsObject()
  slaMetadata?: DataProductSlaMetadataDto;

  @ApiPropertyOptional({ type: DataProductContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DataProductContextDto)
  context?: DataProductContextDto;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  glossaryTermIds?: string[];

  @ApiPropertyOptional({ type: [DataProductAudienceInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DataProductAudienceInputDto)
  audience?: DataProductAudienceInputDto[];

  @ApiPropertyOptional({
    type: InitialOutputPortInputDto,
    description:
      'Optional first Output Port created atomically (1-click fast path).',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => InitialOutputPortInputDto)
  initialPort?: InitialOutputPortInputDto;
}

export class UpdateDataProductDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Ids of the domains it belongs to, the main one first.',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @ArrayMaxSize(10)
  domainIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  intendedAudience?: string;

  @ApiPropertyOptional({ type: DataProductSlaMetadataDto })
  @IsOptional()
  @IsObject()
  slaMetadata?: DataProductSlaMetadataDto;

  @ApiPropertyOptional({ type: DataProductContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DataProductContextDto)
  context?: DataProductContextDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ownerUserRef?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  stewardUserRefs?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  owningGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  sqlGatewayOpen?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  glossaryTermIds?: string[];
}

export class AddOutputPortDto extends InitialOutputPortInputDto {
  @ApiProperty()
  @IsString()
  @MaxLength(63)
  declare portName: string;

  @ApiPropertyOptional({
    deprecated: true,
    description:
      "Always the Data Product's owning group; another group is refused. Move the Data Product instead.",
  })
  @IsOptional()
  @IsString()
  owningGroupId?: string;

  @ApiPropertyOptional({ type: [OutputPortSampleQueryDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OutputPortSampleQueryDto)
  sampleQueries?: OutputPortSampleQueryDto[];

  @ApiPropertyOptional({ type: DataProductContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DataProductContextDto)
  context?: DataProductContextDto;
}

export class UpdateOutputPortDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100_000)
  sqlDefinition?: string;

  @ApiPropertyOptional({
    type: ExternalPortSpecDto,
    description: 'An external port: the table and columns, instead of SQL.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ExternalPortSpecDto)
  external?: ExternalPortSpecDto;

  @ApiPropertyOptional({
    deprecated: true,
    description:
      "Always the Data Product's owning group; another group is refused. Move the Data Product instead.",
  })
  @IsOptional()
  @IsString()
  owningGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isRequiredForHealth?: boolean;

  @ApiPropertyOptional({ type: Boolean, nullable: true })
  @IsOptional()
  sqlGatewayOverride?: boolean | null;

  @ApiPropertyOptional({ type: [OutputPortSampleQueryDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OutputPortSampleQueryDto)
  sampleQueries?: OutputPortSampleQueryDto[];

  @ApiPropertyOptional({ type: DataProductContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DataProductContextDto)
  context?: DataProductContextDto;
}

export class SaveOutputPortDraftDto {
  @ApiProperty({
    description:
      'The draft version this edit started from. An older one is refused with 409.',
  })
  @IsInt()
  @Min(0)
  baseVersion: number;

  @ApiProperty({ type: Object, description: 'Visual query spec.' })
  @IsObject()
  spec: Record<string, unknown>;

  @ApiProperty()
  @IsString()
  @MaxLength(100_000)
  sql: string;

  @ApiProperty()
  @IsBoolean()
  sqlEdited: boolean;

  @ApiPropertyOptional({
    type: ExternalPortSpecDto,
    description:
      'An external port: the table and columns. `spec` and `sql` are ignored then.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ExternalPortSpecDto)
  external?: ExternalPortSpecDto;

  @ApiPropertyOptional({
    type: WorkflowPortSpecDto,
    description: 'A port built by a workflow, before it is published.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => WorkflowPortSpecDto)
  workflow?: WorkflowPortSpecDto;
}

export class SavedOutputPortDraftDto {
  @ApiProperty()
  version: number;

  @ApiProperty({ type: [DataProductInputPortDto] })
  inputs: DataProductInputPortDto[];
}

export class ClaimDataProductDto {
  @ApiProperty({ description: 'A group of yours that will build it.' })
  @IsString()
  owningGroupId: string;
}

export class RequestInputConsentDto {
  @ApiPropertyOptional({
    type: [String],
    description: 'Defaults to every input that still needs approval.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  assetIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class DecideInputConsentDto {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'])
  decision: 'approve' | 'reject';

  @ApiPropertyOptional({ description: 'Required when rejecting.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description:
      'For an approval: when it ends, at most two years ahead. Leave out for no end.',
  })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class DataProductConsentColumnDto {
  @ApiProperty()
  name: string;

  @ApiProperty({
    enum: ['clear', 'mask', 'hide', 'restrict'],
    description:
      "How the product's readers get it: never more than the table's own readers.",
  })
  access: string;

  @ApiProperty({ type: String, nullable: true })
  mask: string | null;
}

export class DataProductConsentReaderGroupDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt: Date | null;
}

export class DataProductConsentUsageDto {
  @ApiProperty({ description: "The product's purpose, as its team wrote it." })
  purpose: string;

  @ApiProperty({ type: DataProductActorDto })
  owner: DataProductActorDto;

  @ApiProperty({
    type: [DataProductConsentReaderGroupDto],
    description: 'Groups that read the product. Nobody else does.',
  })
  readerGroups: DataProductConsentReaderGroupDto[];

  @ApiProperty({
    type: [DataProductConsentColumnDto],
    nullable: true,
    description:
      'The columns of this table the product returns; null when it returns whole rows.',
  })
  columns: DataProductConsentColumnDto[] | null;

  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['all', 'filtered', 'none'],
    description:
      'The rows the owning group reads: every row, the rows of its row rule, or none. Null without an owning group.',
  })
  rows: string | null;
}

export class DataProductConsentRequestDto {
  @ApiProperty()
  dataProductId: string;

  @ApiProperty()
  dataProductName: string;

  @ApiProperty()
  dataProductSlug: string;

  @ApiProperty({ type: DataProductGroupDto, nullable: true })
  owningGroup: DataProductGroupDto | null;

  @ApiProperty()
  assetId: string;

  @ApiProperty()
  inputName: string;

  @ApiProperty({ type: DataProductInputConsentDto })
  consent: DataProductInputConsentDto;

  @ApiProperty({
    type: DataProductConsentUsageDto,
    description:
      'What the owner agrees to: who reads, which columns, which rows.',
  })
  usage: DataProductConsentUsageDto;
}

export class DataProductProposalDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    type: [DataProductGlossaryTermDto],
    description: 'Glossary terms of the "Domains" scheme, the main one first.',
  })
  domains: DataProductGlossaryTermDto[];

  @ApiProperty()
  description: string;

  @ApiProperty({ type: DataProductActorDto })
  proposedBy: DataProductActorDto;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

export class DataProductPendingDecisionsDto {
  @ApiProperty({
    type: [DataProductConsentRequestDto],
    description: 'Tables you answer for that a Data Product asks to use.',
  })
  consents: DataProductConsentRequestDto[];

  @ApiProperty({
    type: [DataProductProposalDto],
    description: 'Proposals no team has claimed, when you can publish.',
  })
  proposals: DataProductProposalDto[];
}

export class DataProductInputOptionDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty({
    enum: ['catalog_asset', 'governed_asset', 'upstream_output_port'],
  })
  kind: string;

  @ApiProperty({ type: DataProductInputConsentDto })
  consent: DataProductInputConsentDto;

  @ApiProperty()
  blocked: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    enum: ['you_cannot_query', 'group_cannot_query'],
    description: 'Why a table nobody owns cannot be used as it is.',
  })
  problem: string | null;
}

export class SuggestDataProductInputsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Assets already chosen: what they link to is suggested.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  pickedAssetIds?: string[];

  @ApiPropertyOptional({
    description: 'The Data Product it is for: its own ports are left out.',
  })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({
    description:
      'Let the AI provider sort and explain the suggestions. It only sees their names and columns, and cannot add any.',
  })
  @IsOptional()
  @IsBoolean()
  useAi?: boolean;
}

export class DataProductInputSuggestionReasonDto {
  @ApiProperty({
    enum: ['words', 'search', 'foreign_key', 'lineage', 'key_column'],
  })
  kind: string;

  @ApiPropertyOptional({
    description: 'SQL name of the table it is connected to.',
  })
  via?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'The words or the column that matched.',
  })
  terms?: string[];
}

export class DataProductInputSuggestionDto {
  @ApiProperty()
  assetId: string;

  @ApiProperty()
  sqlName: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  sourceName: string;

  @ApiProperty()
  sourceType: string;

  @ApiProperty()
  columnCount: number;

  @ApiProperty({ type: [DataProductInputSuggestionReasonDto] })
  reasons: DataProductInputSuggestionReasonDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: "The AI provider's explanation, when it was asked.",
  })
  note: string | null;
}

export class DataProductInputSuggestionsDto {
  @ApiProperty({ type: [DataProductInputSuggestionDto] })
  suggestions: DataProductInputSuggestionDto[];

  @ApiProperty({
    description: 'The AI provider sorted them. False when it did not answer.',
  })
  byAi: boolean;
}

/** A column asked for on the port's result table: part of its contract. */
export class ResultContractColumnDto {
  @ApiProperty({ minLength: 1, maxLength: 255 })
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({ enum: [...VISUAL_QUERY_RESULT_TYPES] })
  @IsOptional()
  @IsIn([...VISUAL_QUERY_RESULT_TYPES])
  type?: VisualQueryResultType;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ description: 'A glossary term the column means.' })
  @IsOptional()
  @IsString()
  termId?: string;
}

export class PreviewOutputPortDto {
  @ApiPropertyOptional({
    enum: ['live_sql', 'external_table'],
    default: 'live_sql',
  })
  @IsOptional()
  @IsIn(['live_sql', 'external_table'])
  portType?: 'live_sql' | 'external_table';

  @ApiPropertyOptional({
    type: ExternalPortSpecDto,
    description: 'An external port, instead of `sqlDefinition`.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ExternalPortSpecDto)
  external?: ExternalPortSpecDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100_000)
  sqlDefinition?: string;

  @ApiPropertyOptional({
    description: 'The Data Product it is for: answers already given count.',
  })
  @IsOptional()
  @IsUUID()
  dataProductId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  owningGroupId?: string;

  @ApiPropertyOptional({
    description:
      'When editing an existing Output Port, check for cycles and breaking changes.',
  })
  @IsOptional()
  @IsUUID()
  existingPortId?: string;

  @ApiPropertyOptional({
    type: [ResultContractColumnDto],
    description:
      'The columns asked for on the result table: each must be in the output, with the type asked for.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ResultContractColumnDto)
  result?: ResultContractColumnDto[];
}

export class RetypedColumnDto {
  @ApiProperty()
  name: string;

  @ApiProperty()
  from: string;

  @ApiProperty()
  to: string;
}

export class BreakingSchemaChangeDto {
  @ApiProperty()
  breaking: boolean;

  @ApiProperty({ type: [String] })
  removedColumns: string[];

  @ApiProperty({ type: [RetypedColumnDto] })
  typeChangedColumns: RetypedColumnDto[];

  @ApiProperty({ type: [String] })
  addedColumns: string[];

  @ApiProperty({ enum: ['major', 'minor', 'patch'] })
  recommendedBump: 'major' | 'minor' | 'patch';
}

export class OutputPortPreviewDto {
  @ApiProperty({ type: [DataProductColumnDto] })
  columns: DataProductColumnDto[];

  @ApiProperty({ type: [DataProductInputPortDto] })
  inputs: DataProductInputPortDto[];

  @ApiProperty({ type: [String] })
  untraced: string[];

  @ApiProperty({ description: 'No problem, and no approval is missing.' })
  canPublish: boolean;

  @ApiProperty({ description: 'An owner has to approve an input first.' })
  needsConsent: boolean;

  @ApiProperty({ type: [String] })
  problems: string[];

  @ApiProperty({
    type: [String],
    description:
      'Worth knowing before publishing, but no reason to refuse it: a long chain of Data Products.',
  })
  warnings: string[];

  @ApiPropertyOptional({ type: BreakingSchemaChangeDto, nullable: true })
  breakingChanges?: BreakingSchemaChangeDto | null;
}

export class NextVersionPortDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  portName: string;

  @ApiProperty({ description: 'Readers do not have this port yet.' })
  isNew: boolean;

  @ApiProperty({ type: BreakingSchemaChangeDto, nullable: true })
  changes: BreakingSchemaChangeDto | null;

  @ApiProperty({
    type: [String],
    description: 'Why it cannot be published as it is.',
  })
  problems: string[];

  @ApiProperty({
    type: [String],
    description: 'Tables whose owner has to agree first.',
  })
  waitingFor: string[];
}

export class BrokenMetricDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  label: string;
}

export class BrokenLinkDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;
}

const DROP_BROKEN = {
  enum: ['drop_broken'],
  description:
    'Removes the metrics and links this would break. Without it, such a version is refused (409 `METRICS_WOULD_BREAK`).',
};

export class RemoveOutputPortQueryDto {
  @ApiPropertyOptional(DROP_BROKEN)
  @IsOptional()
  @IsIn(['drop_broken'])
  metrics?: 'drop_broken';
}

export class NextVersionDto {
  @ApiProperty({ description: 'The number it gets unless you raise it.' })
  version: string;

  @ApiProperty({ enum: ['major', 'minor'] })
  bump: string;

  @ApiProperty({ description: 'Columns were removed or changed their type.' })
  breaking: boolean;

  @ApiProperty({ type: [NextVersionPortDto] })
  ports: NextVersionPortDto[];

  @ApiProperty({
    type: [BrokenMetricDto],
    description: 'Metrics over a column that goes away or changes its type.',
  })
  brokenMetrics: BrokenMetricDto[];

  @ApiProperty({ type: [BrokenLinkDto] })
  brokenLinks: BrokenLinkDto[];
}

export class PublishOutputPortResultDto {
  @ApiProperty({
    description: 'False when owners were asked and the port stays a draft.',
  })
  published: boolean;

  @ApiProperty({ type: [String] })
  waitingFor: string[];

  @ApiProperty({ type: DataProductDto })
  product: DataProductDto;
}

const PREVIOUS_VERSION = {
  enum: ['retire', 'keep'],
  default: 'retire',
  description:
    'What happens to the version that stops being the main one: `retire`, or `keep` it readable at its own address.',
};

export class MakeMainVersionDto {
  @ApiPropertyOptional(PREVIOUS_VERSION)
  @IsOptional()
  @IsIn(['retire', 'keep'])
  previous?: 'retire' | 'keep';
}

export class PublishDataProductVersionDto extends MakeMainVersionDto {
  @ApiPropertyOptional({
    type: [String],
    description:
      'Ports whose draft goes into it; all changed ones if left out.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  portIds?: string[];

  @ApiPropertyOptional({
    default: true,
    description:
      'False publishes it next to the main version, at its own address.',
  })
  @IsOptional()
  @IsBoolean()
  makeMain?: boolean;

  @ApiPropertyOptional({
    enum: ['major', 'minor', 'patch'],
    default: 'minor',
    description: 'Removed or retyped columns always make it a major version.',
  })
  @IsOptional()
  @IsIn(['major', 'minor', 'patch'])
  bump?: 'major' | 'minor' | 'patch';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  changeSummary?: string;

  @ApiPropertyOptional(DROP_BROKEN)
  @IsOptional()
  @IsIn(['drop_broken'])
  metrics?: 'drop_broken';
}

export class TransitionDataProductLifecycleDto {
  @ApiPropertyOptional({ enum: ['draft', 'active', 'deprecated', 'retired'] })
  @IsOptional()
  @IsIn(['draft', 'active', 'deprecated', 'retired'])
  lifecycleStatus?: 'draft' | 'active' | 'deprecated' | 'retired';

  @ApiPropertyOptional({ enum: ['none', 'promoted', 'certified'] })
  @IsOptional()
  @IsIn(['none', 'promoted', 'certified'])
  badge?: 'none' | 'promoted' | 'certified';

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description:
      'Required when deprecating: the day it retires and stops answering, at most two years ahead. May be moved while deprecated.',
  })
  @IsOptional()
  @IsDateString()
  sunsetAt?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'The Data Product readers should use instead.',
  })
  @IsOptional()
  @IsUUID()
  replacementProductId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'What readers should know: how to move, what changes.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  deprecationNote?: string | null;
}

export class CreateDataProductGrantDto {
  @ApiProperty()
  @IsString()
  groupId: string;

  @ApiPropertyOptional({ enum: ['data-reader'], default: 'data-reader' })
  @IsOptional()
  @IsIn(['data-reader'])
  role?: 'data-reader';

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsString()
  expiresAt?: string;
}

export class CreateDataProductAccessRequestDto {
  @ApiProperty()
  @IsString()
  groupId: string;

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  reason: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 365, default: 90 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  durationDays?: number;
}

export class DecideDataProductAccessRequestDto {
  @ApiProperty({ enum: ['approve', 'deny'] })
  @IsIn(['approve', 'deny'])
  decision: 'approve' | 'deny';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 365 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  durationDays?: number;
}

export class BlockDataProductInputDto {
  @ApiProperty({ enum: ['asset', 'source'] })
  @IsIn(['asset', 'source'])
  scopeType: 'asset' | 'source';

  @ApiProperty()
  @IsUUID()
  scopeId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

export class ConsumingDataProductUseDto {
  @ApiProperty()
  dataProductId: string;

  @ApiProperty()
  dataProductName: string;

  @ApiProperty()
  dataProductSlug: string;

  @ApiProperty()
  outputPortId: string;

  @ApiProperty()
  outputPortName: string;

  @ApiProperty()
  backingAssetId: string;

  @ApiProperty()
  sqlName: string;

  @ApiProperty()
  inputPortId: string;

  @ApiProperty({ type: DataProductActorDto })
  owner: DataProductActorDto;

  @ApiProperty({ type: DataProductGroupDto, nullable: true })
  owningGroup: DataProductGroupDto | null;

  @ApiProperty()
  blocked: boolean;

  @ApiProperty({ type: String, nullable: true })
  blockedReason: string | null;

  @ApiProperty({ type: DataProductActorDto, nullable: true })
  blockedBy: DataProductActorDto | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  blockedAt: Date | null;

  @ApiProperty()
  reads30d: number;

  @ApiProperty()
  canBlock: boolean;
}

export class DataProductExistingOptionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  name: string;

  @ApiProperty({
    type: [DataProductGlossaryTermDto],
    description: 'Glossary terms of the "Domains" scheme, the main one first.',
  })
  domains: DataProductGlossaryTermDto[];

  @ApiProperty({ type: String, nullable: true })
  owningGroupId: string | null;

  @ApiProperty({ enum: ['live_sql', 'external', 'workflow'] })
  buildKind: 'live_sql' | 'external' | 'workflow';
}

export class DataProductOptionsDto {
  @ApiProperty()
  canPublish: boolean;

  @ApiProperty({
    description: 'May propose a Data Product for a team to build.',
  })
  canPropose: boolean;

  @ApiProperty()
  viaRole: boolean;

  @ApiProperty({ type: [DataProductGroupDto] })
  groups: DataProductGroupDto[];

  @ApiProperty({
    type: [DataProductGlossaryTermDto],
    description: 'The domains there are: terms of the "Domains" scheme.',
  })
  domains: DataProductGlossaryTermDto[];

  @ApiProperty({ description: 'May start a new domain.' })
  canCreateDomain: boolean;

  @ApiProperty({ type: [DataProductExistingOptionDto] })
  editableProducts: DataProductExistingOptionDto[];
}

export class OdpsExportDto {
  @ApiProperty()
  yaml: string;

  @ApiProperty({ type: Object })
  manifest: Record<string, unknown>;
}

export class ImportOdpsDto {
  @ApiProperty({ description: 'Bitol ODPS v1.1.0 (or v1.0.0) YAML document.' })
  @IsString()
  @MaxLength(200_000)
  yaml: string;

  @ApiProperty({
    description: 'Owning group ID for the imported Data Product.',
  })
  @IsString()
  owningGroupId: string;

  @ApiPropertyOptional({
    default: true,
    description: 'When true, validates and previews without writing.',
  })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

export class ImportOdpsResultDto {
  @ApiProperty()
  dryRun: boolean;

  @ApiProperty()
  valid: boolean;

  @ApiProperty()
  name: string;

  @ApiProperty()
  slug: string;

  @ApiProperty({
    type: [String],
    description: 'Names; one the glossary does not know yet is started.',
  })
  domains: string[];

  @ApiProperty({ type: [String] })
  warnings: string[];

  @ApiProperty({ type: [String] })
  problems: string[];

  @ApiProperty()
  portCount: number;

  @ApiPropertyOptional({ type: DataProductDto, nullable: true })
  product?: DataProductDto | null;
}

export class DataProductDownstreamDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: DataProductActorDto })
  owner: DataProductActorDto;

  @ApiProperty({
    enum: ['proposed', 'draft', 'active', 'deprecated', 'retired'],
  })
  lifecycleStatus: string;

  @ApiProperty({
    type: [String],
    description: 'Which of this product’s Output Ports it reads.',
  })
  reads: string[];
}

export class DataProductConnectionUseDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ type: DataProductActorDto })
  person: DataProductActorDto;

  @ApiProperty({
    description:
      'True when the connection is made for this product only; false when it reaches it among others.',
  })
  scoped: boolean;

  @ApiProperty({
    description: 'Reads of the product through it in the period.',
  })
  queries: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastUsedAt: Date | null;
}

export class DataProductAgentReadDto {
  @ApiProperty({ type: DataProductActorDto })
  actor: DataProductActorDto;

  @ApiProperty()
  reads: number;

  @ApiProperty({ type: String, format: 'date-time' })
  lastReadAt: Date;
}

export class DataProductConsumersDto {
  @ApiProperty({ description: 'The period the counts cover, in days.' })
  days: number;

  @ApiProperty({
    type: [DataProductDownstreamDto],
    description: 'Data Products built on this one: they break with it.',
  })
  downstream: DataProductDownstreamDto[];

  @ApiProperty({
    type: [DataProductConnectionUseDto],
    description:
      'SQL connections (BI tools, notebooks) that read it, or are made for it.',
  })
  connections: DataProductConnectionUseDto[];

  @ApiProperty({
    type: [DataProductAgentReadDto],
    description: 'People and AI agents that read it through MCP.',
  })
  agents: DataProductAgentReadDto[];

  @ApiProperty({ description: 'Reads through any channel in the period.' })
  reads: number;
}
