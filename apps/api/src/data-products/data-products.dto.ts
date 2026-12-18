import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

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
    ],
    description: 'Why the status is what it is.',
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

  @ApiProperty({ enum: ['live_sql'] })
  portType: string;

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

  @ApiPropertyOptional({ enum: ['live_sql'], default: 'live_sql' })
  @IsOptional()
  @IsIn(['live_sql'])
  portType?: 'live_sql';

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
    description: 'Defaults to the parent Data Product owning group.',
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

  @ApiPropertyOptional()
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

export class PreviewOutputPortDto {
  @ApiPropertyOptional({ enum: ['live_sql'], default: 'live_sql' })
  @IsOptional()
  @IsIn(['live_sql'])
  portType?: 'live_sql';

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

export class NextVersionDto {
  @ApiProperty({ description: 'The number it gets unless you raise it.' })
  version: string;

  @ApiProperty({ enum: ['major', 'minor'] })
  bump: string;

  @ApiProperty({ description: 'Columns were removed or changed their type.' })
  breaking: boolean;

  @ApiProperty({ type: [NextVersionPortDto] })
  ports: NextVersionPortDto[];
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
