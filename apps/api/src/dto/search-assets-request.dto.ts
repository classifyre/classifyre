import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { DetectorType, FindingStatus, Severity } from '@prisma/client';
import { QueryAssetsDto } from './query-assets.dto';
import { SemanticFindingsSearchDto } from './search-findings-request.dto';

export class SearchAssetsFiltersDto extends OmitType(QueryAssetsDto, [
  'skip',
  'limit',
] as const) {
  @ApiPropertyOptional({
    type: Object,
    description:
      'Match connector metadata exactly: {"legal_form_code": {"in": ["GES", "AG"]}, ' +
      '"register_status": {"eq": "active"}}. Values compare as JSON (a number matches ' +
      'only a number). Operators here: eq, in. An unknown operator or key shape is a 400.',
    example: { legal_form_code: { in: ['GES', 'AG'] } },
  })
  @IsOptional()
  metadata?: Record<string, { eq?: unknown; in?: unknown[] }>;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Glossary term keys: assets with a current semantic link to one of them ' +
      '(any method). Unknown keys are rejected.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  term?: string[];

  @ApiPropertyOptional({ description: 'With term: include narrower concepts.' })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeNarrower?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Glossary schemes: assets with a current semantic link to any term of one of them. ' +
      'A scheme by its key, the entities of a type as `entity:<TYPE>`, concepts in no scheme as `-`.',
    example: ['financial-distress', 'entity:ORGANIZATION'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  scheme?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Data Products, by slug: the tables they read and the ones they publish. Retired products have none.',
    example: ['daily-revenue'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  product?: string[];

  @ApiPropertyOptional({
    enum: ['BINDING', 'DECLARED', 'MANUAL', 'SUGGESTED', 'MENTION'],
    isArray: true,
    description: 'With term: only links by these methods.',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  meaningMethod?: string[];

  @ApiPropertyOptional({
    enum: [
      'ungoverned',
      'governed',
      'draft',
      'active',
      'deprecated',
      'retired',
      'failing',
    ],
    description:
      'Governance (docs/prd/GOV-governed-data-assets.md): owned or not, a lifecycle of owned assets, or `failing` quality checks.',
  })
  @IsOptional()
  @IsString()
  governance?: string;

  @ApiPropertyOptional({
    description:
      'Assets this person owns (their own or their source’s owner): `user:<id>`, or `me`.',
  })
  @IsOptional()
  @IsString()
  ownerRef?: string;

  @ApiPropertyOptional({
    description:
      'Assets this person or group stewards, on the asset or its source: `user:<id>`, `group:<id>`, or `me` (you and your groups).',
  })
  @IsOptional()
  @IsString()
  stewardRef?: string;

  @ApiPropertyOptional({
    description:
      'Assets this person or group answers for — owns or stewards, on the asset or its source: `user:<id>`, `group:<id>`, or `me` (you and your groups).',
  })
  @IsOptional()
  @IsString()
  responsibleRef?: string;

  @ApiPropertyOptional({
    enum: ['raw', 'data_product'],
    description:
      '`raw`: assets scanned from sources; `data_product`: Data Product Output Ports (RFC-DP-001). Both when omitted.',
  })
  @IsOptional()
  @IsIn(['raw', 'data_product'])
  kind?: 'raw' | 'data_product';

  @ApiPropertyOptional({
    type: [String],
    description:
      'Only assets in these schemas (the schema a database or catalog table lives in). ' +
      'An empty string stands for assets with no schema (files, pages).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  schema?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Only these assets (ids), with the other filters. The assets page asks for the ones worth exploring from this way.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  ids?: string[];

  @ApiPropertyOptional({
    enum: ['failing'],
    description:
      '`failing`: assets with a failing quality rule, whatever their governance. Combines with `governance` (e.g. governed and failing).',
  })
  @IsOptional()
  @IsIn(['failing'])
  quality?: 'failing';
}

const normalizeToStringArray = (value: unknown, uppercase = false) => {
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(',')
      : [];

  const values = raw
    .map((item) => String(item).trim())
    .filter(Boolean)
    .map((item) => (uppercase ? item.toUpperCase() : item));

  return Array.from(new Set(values));
};

export class SearchFindingsFiltersDto {
  @ApiPropertyOptional({ enum: DetectorType, isArray: true })
  @IsOptional()
  @Transform(({ value }) => normalizeToStringArray(value, true))
  @IsArray()
  @ArrayMaxSize(100)
  @IsEnum(DetectorType, { each: true })
  detectorType?: DetectorType[];

  @ApiPropertyOptional({
    description: 'Filter findings by custom detector keys',
    type: [String],
  })
  @IsOptional()
  @Transform(({ value }) => normalizeToStringArray(value))
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  customDetectorKey?: string[];

  @ApiPropertyOptional({
    description: 'Filter by one or more finding runner IDs',
    type: [String],
  })
  @IsOptional()
  @Transform(({ value }) => normalizeToStringArray(value))
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  runnerId?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(({ value }) => normalizeToStringArray(value))
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  findingType?: string[];

  @ApiPropertyOptional({ description: 'Filter by categories', type: [String] })
  @IsOptional()
  @Transform(({ value }) => normalizeToStringArray(value))
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  category?: string[];

  @ApiPropertyOptional({ enum: Severity, isArray: true })
  @IsOptional()
  @Transform(({ value }) => normalizeToStringArray(value, true))
  @IsArray()
  @ArrayMaxSize(100)
  @IsEnum(Severity, { each: true })
  severity?: Severity[];

  @ApiPropertyOptional({ enum: FindingStatus, isArray: true })
  @IsOptional()
  @Transform(({ value }) => normalizeToStringArray(value, true))
  @IsArray()
  @ArrayMaxSize(100)
  @IsEnum(FindingStatus, { each: true })
  status?: FindingStatus[];

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeResolved?: boolean = false;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(({ value }) => normalizeToStringArray(value))
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  detectionIdentity?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  firstDetectedAfter?: Date;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  lastDetectedBefore?: Date;
}

export enum SearchAssetsSortBy {
  NAME = 'NAME',
  SOURCE_ID = 'SOURCE_ID',
  ASSET_TYPE = 'ASSET_TYPE',
  STATUS = 'STATUS',
  LAST_SCANNED_AT = 'LAST_SCANNED_AT',
  UPDATED_AT = 'UPDATED_AT',
  CREATED_AT = 'CREATED_AT',
}

export enum SearchAssetsSortOrder {
  ASC = 'ASC',
  DESC = 'DESC',
}

export class SearchAssetsPageDto {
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
  @Max(200)
  limit?: number = 50;

  @ApiPropertyOptional({
    enum: SearchAssetsSortBy,
    default: SearchAssetsSortBy.LAST_SCANNED_AT,
  })
  @IsOptional()
  @IsEnum(SearchAssetsSortBy)
  sortBy?: SearchAssetsSortBy = SearchAssetsSortBy.LAST_SCANNED_AT;

  @ApiPropertyOptional({
    enum: SearchAssetsSortOrder,
    default: SearchAssetsSortOrder.DESC,
  })
  @IsOptional()
  @IsEnum(SearchAssetsSortOrder)
  sortOrder?: SearchAssetsSortOrder = SearchAssetsSortOrder.DESC;
}

export class SearchAssetsOptionsDto {
  @ApiPropertyOptional({
    description:
      'When true, skip findings join and return assets with empty findings arrays',
    default: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  excludeFindings?: boolean = false;

  @ApiPropertyOptional({
    description:
      'When true, include assets even if they have no findings matching findings filters',
    default: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeAssetsWithoutFindings?: boolean = false;

  @ApiPropertyOptional({
    description:
      'Add the Governance view per row (stewards, checklist gaps, pending access requests, reads over these days).',
    minimum: 1,
    maximum: 365,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  governanceDays?: number;
}

export class SearchAssetsRequestDto {
  @ApiPropertyOptional({ type: SearchAssetsFiltersDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SearchAssetsFiltersDto)
  assets?: SearchAssetsFiltersDto;

  @ApiPropertyOptional({ type: SearchFindingsFiltersDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SearchFindingsFiltersDto)
  findings?: SearchFindingsFiltersDto;

  @ApiPropertyOptional({ type: SearchAssetsPageDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SearchAssetsPageDto)
  page?: SearchAssetsPageDto;

  @ApiPropertyOptional({ type: SearchAssetsOptionsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SearchAssetsOptionsDto)
  options?: SearchAssetsOptionsDto;

  @ApiPropertyOptional({ type: SemanticFindingsSearchDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SemanticFindingsSearchDto)
  semantic?: SemanticFindingsSearchDto;
}

/** One schema of a source and how many scanned assets live in it. */
export class AssetSchemaOptionDto {
  @ApiProperty()
  sourceId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null for assets with no schema (files, pages).',
  })
  schema!: string | null;

  @ApiProperty()
  count!: number;
}
