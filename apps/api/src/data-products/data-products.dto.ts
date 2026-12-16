import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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

export class DataProductInputPortDto {
  @ApiPropertyOptional()
  id?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  outputPortId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  outputPortName?: string | null;

  @ApiProperty({
    enum: ['catalog_asset', 'upstream_output_port', 'declared_external'],
  })
  inputKind: string;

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

  @ApiProperty({ enum: ['live_sql', 'governed_table'] })
  portType: string;

  @ApiProperty({
    description: '1:1 backing Asset UUID holding data-plane governance.',
  })
  backingAssetId: string;

  @ApiProperty({
    description: 'Canonical 3-part SQL address: products.<slug>.<portName>.',
  })
  sqlName: string;

  @ApiProperty({ type: DataProductGroupDto })
  owningGroup: DataProductGroupDto;

  @ApiProperty({ type: String, nullable: true })
  sqlDefinition: string | null;

  @ApiProperty({ type: String, nullable: true })
  sourceAssetId: string | null;

  @ApiProperty({ type: [String] })
  selectedColumns: string[];

  @ApiProperty()
  revision: number;

  @ApiProperty()
  isRequiredForHealth: boolean;

  @ApiProperty({ type: Boolean, nullable: true })
  sqlGatewayOverride: boolean | null;

  @ApiProperty({
    enum: ['ok', 'degraded', 'blocked', 'unavailable', 'retired'],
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

export class DataProductGlossaryTermDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  key: string;

  @ApiProperty()
  term: string;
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

export class DataProductSummaryDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  slug: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  domain: string;

  @ApiProperty()
  description: string;

  @ApiProperty({ type: DataProductActorDto })
  owner: DataProductActorDto;

  @ApiProperty({ type: DataProductGroupDto })
  owningGroup: DataProductGroupDto;

  @ApiProperty({ enum: ['draft', 'active', 'deprecated', 'retired'] })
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

export class DataProductVersionDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  version: string;

  @ApiProperty()
  changeSummary: string;

  @ApiProperty({ type: Object })
  portsSnapshot: Record<string, unknown>;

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

  @ApiProperty({ type: [DataProductVersionDto] })
  versions: DataProductVersionDto[];

  @ApiProperty({ type: CertificationGateDto })
  certificationGate: CertificationGateDto;

  @ApiProperty({ type: DataProductActorDto, nullable: true })
  createdBy: DataProductActorDto | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty()
  canEdit: boolean;

  @ApiProperty()
  canManage: boolean;

  @ApiProperty()
  canCertify: boolean;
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

  @ApiPropertyOptional({
    enum: ['live_sql', 'governed_table'],
    default: 'live_sql',
  })
  @IsOptional()
  @IsIn(['live_sql', 'governed_table'])
  portType?: 'live_sql' | 'governed_table';

  @ApiPropertyOptional({ description: 'Required when portType is live_sql.' })
  @IsOptional()
  @IsString()
  @MaxLength(100_000)
  sqlDefinition?: string;

  @ApiPropertyOptional({
    description: 'Required when portType is governed_table.',
  })
  @IsOptional()
  @IsUUID()
  sourceAssetId?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  selectedColumns?: string[];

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

  @ApiProperty()
  @IsString()
  @MaxLength(63)
  domain: string;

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

  @ApiProperty()
  @IsString()
  owningGroupId: string;

  @ApiPropertyOptional({ type: DataProductSlaMetadataDto })
  @IsOptional()
  @IsObject()
  slaMetadata?: DataProductSlaMetadataDto;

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(63)
  domain?: string;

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

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  selectedColumns?: string[];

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
}

export class PreviewOutputPortDto {
  @ApiPropertyOptional({
    enum: ['live_sql', 'governed_table'],
    default: 'live_sql',
  })
  @IsOptional()
  @IsIn(['live_sql', 'governed_table'])
  portType?: 'live_sql' | 'governed_table';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100_000)
  sqlDefinition?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  sourceAssetId?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  selectedColumns?: string[];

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

export class BreakingSchemaChangeDto {
  @ApiProperty()
  breaking: boolean;

  @ApiProperty({ type: [String] })
  removedColumns: string[];

  @ApiProperty({ type: [Object] })
  typeChangedColumns: { name: string; from: string; to: string }[];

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

  @ApiProperty()
  canPublish: boolean;

  @ApiProperty({ type: [String] })
  problems: string[];

  @ApiPropertyOptional({ type: BreakingSchemaChangeDto, nullable: true })
  breakingChanges?: BreakingSchemaChangeDto | null;
}

export class PublishDataProductVersionDto {
  @ApiPropertyOptional({ enum: ['major', 'minor', 'patch'], default: 'minor' })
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

  @ApiProperty({ type: DataProductGroupDto })
  owningGroup: DataProductGroupDto;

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

  @ApiProperty()
  domain: string;

  @ApiProperty()
  owningGroupId: string;
}

export class DataProductOptionsDto {
  @ApiProperty()
  canPublish: boolean;

  @ApiProperty()
  viaRole: boolean;

  @ApiProperty({ type: [DataProductGroupDto] })
  groups: DataProductGroupDto[];

  @ApiProperty({ type: [String] })
  domains: string[];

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
  @ApiProperty({ description: 'Bitol ODPS v1.0 YAML document.' })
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

  @ApiProperty()
  domain: string;

  @ApiProperty({ type: [String] })
  warnings: string[];

  @ApiProperty({ type: [String] })
  problems: string[];

  @ApiProperty()
  portCount: number;

  @ApiPropertyOptional({ type: DataProductDto, nullable: true })
  product?: DataProductDto | null;
}
