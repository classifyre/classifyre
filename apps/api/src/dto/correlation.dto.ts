import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { Severity } from '@prisma/client';
import { GraphResponseDto } from './graph.dto';
import {
  COMMON_VALUE_MAX,
  COMMON_VALUE_MIN,
} from '../correlation/correlation.constants';

export class AssetSimilarityDto {
  @ApiProperty() fromId!: string;
  @ApiProperty() toId!: string;
  @ApiProperty({ description: 'Weighted match in [0,1]' }) weighted!: number;
  @ApiProperty({ description: '"related" | "likely_duplicate"' })
  relationType!: string;
}

export class CorrelationGraphResponseDto extends GraphResponseDto {
  @ApiProperty({ type: [AssetSimilarityDto] })
  similarities!: AssetSimilarityDto[];
}

export class CorrelationLabelWeightDto {
  @ApiProperty({ description: 'Normalized finding label (dynamic)' })
  label!: string;
  @ApiProperty({ description: 'Effective weight used in scoring' })
  weight!: number;
  @ApiProperty({
    description: 'Whether the label currently appears in the data',
  })
  inUse!: boolean;
}

export class ExclusionRuleDto {
  @ApiPropertyOptional({ description: 'Server-assigned id' })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiProperty({
    enum: ['value', 'regex', 'label'],
    description:
      'value = exact normalized value; regex = pattern on value; label = ignore the whole label',
  })
  @IsIn(['value', 'regex', 'label'])
  mode!: 'value' | 'regex' | 'label';

  @ApiPropertyOptional({
    nullable: true,
    description: 'Label scope (or the excluded label when mode=label)',
  })
  @IsOptional()
  @IsString()
  label?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Exact value (mode=value) or regex source (mode=regex)',
  })
  @IsOptional()
  @IsString()
  value?: string | null;
}

export class CorrelationRecomputeNoteDto {
  @ApiProperty({
    description:
      'Whether this call queued a full recompute. False on a read, and false ' +
      'on a write whose recompute could not be queued.',
  })
  scheduled!: boolean;

  @ApiProperty({
    description: 'Seconds a queued recompute may wait before it starts.',
  })
  startsWithinSeconds!: number;

  @ApiProperty({
    description: 'One sentence a client can show verbatim.',
  })
  note!: string;
}

export class CorrelationConfigResponseDto {
  @ApiProperty({
    description:
      'Whether duplicate detection runs in this workspace (Settings → Duplicates). Settings can be saved while it is off; it takes effect in the full recompute that runs when it is turned back on.',
  })
  enabled!: boolean;
  @ApiProperty({ description: 'Fallback weight for any unlisted label' })
  defaultWeight!: number;
  @ApiProperty({
    description: 'Min weighted match to record a related link (0-1)',
  })
  relatedMin!: number;
  @ApiProperty({
    description: 'Min weighted match for a likely duplicate (0-1)',
  })
  duplicateMin!: number;
  @ApiProperty({ description: 'Files with the same bytes are duplicates' })
  matchIdentical!: boolean;
  @ApiProperty({
    description: 'Assets sharing detected values are scored against each other',
  })
  matchValues!: boolean;
  @ApiProperty({
    description:
      'Values that only sound or look alike count too. Has no effect without matchValues.',
  })
  matchSpelling!: boolean;
  @ApiProperty({
    description:
      'Assets repeating the same passage match too. Needs embeddings switched on.',
  })
  matchRepeatedText!: boolean;
  @ApiProperty({
    description:
      'A value or passage found in more assets than this is too common to be evidence',
  })
  commonValueMax!: number;
  @ApiProperty({ type: [CorrelationLabelWeightDto] })
  labels!: CorrelationLabelWeightDto[];
  @ApiProperty({ type: [ExclusionRuleDto] })
  exclusions!: ExclusionRuleDto[];

  @ApiProperty({
    type: CorrelationRecomputeNoteDto,
    description:
      'When these settings take effect. Weights and exclusions are ' +
      "applied while a scan indexes an asset's correlation values, so a change " +
      'is not retroactive on its own — a write schedules a full recompute and ' +
      'this says whether that succeeded.',
  })
  recompute!: CorrelationRecomputeNoteDto;
}

export class CorrelationStatusResponseDto {
  @ApiProperty({ description: 'Whether duplicate detection runs here' })
  enabled!: boolean;
  @ApiProperty({ description: 'Matched asset pairs, whatever they match on' })
  pairs!: number;
  @ApiProperty({ description: 'Groups of assets taken for the same thing' })
  groups!: number;
  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'When duplicates were last checked; null before the first',
  })
  lastCheckedAt!: Date | null;
}

export class ScheduleCorrelationResponseDto {
  @ApiProperty({
    description: 'False when the job queue could not take the check',
  })
  scheduled!: boolean;
}

export class UpdateCorrelationConfigDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  defaultWeight?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  relatedMin?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  duplicateMin?: number;

  @ApiPropertyOptional({
    description: 'Files with the same bytes are duplicates',
  })
  @IsOptional()
  @IsBoolean()
  matchIdentical?: boolean;

  @ApiPropertyOptional({
    description: 'Score assets that share detected values',
  })
  @IsOptional()
  @IsBoolean()
  matchValues?: boolean;

  @ApiPropertyOptional({
    description: 'Also count values that only sound or look alike',
  })
  @IsOptional()
  @IsBoolean()
  matchSpelling?: boolean;

  @ApiPropertyOptional({
    description: 'Also match assets repeating the same passage',
  })
  @IsOptional()
  @IsBoolean()
  matchRepeatedText?: boolean;

  @ApiPropertyOptional({
    minimum: COMMON_VALUE_MIN,
    maximum: COMMON_VALUE_MAX,
    description:
      'Ignore values and passages found in more assets than this. The maximum is a safety limit: above it one value can project more pairs than the disk holds.',
  })
  @IsOptional()
  @IsInt()
  @Min(COMMON_VALUE_MIN)
  @Max(COMMON_VALUE_MAX)
  commonValueMax?: number;

  @ApiPropertyOptional({
    description: 'Per-label weight overrides ({ label: weight })',
    type: 'object',
    additionalProperties: { type: 'number' },
  })
  @IsOptional()
  @IsObject()
  labelWeights?: Record<string, number>;

  @ApiPropertyOptional({
    type: [ExclusionRuleDto],
    description: 'Full replacement list of exclusion rules',
  })
  @IsOptional()
  @IsArray()
  exclusions?: ExclusionRuleDto[];
}

/** Append a single exclusion rule (right-click quick-exclude). */
export class AddExclusionDto {
  @ApiProperty({ enum: ['value', 'regex', 'label'] })
  @IsIn(['value', 'regex', 'label'])
  mode!: 'value' | 'regex' | 'label';

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  label?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  value?: string | null;
}

export class CaseActionRequestDto {
  @ApiProperty({
    type: [String],
    description: 'Assets to add (graph selection)',
  })
  @IsArray()
  @IsString({ each: true })
  assetIds!: string[];

  @ApiPropertyOptional({
    description: 'Existing incident to extend; omit to create one',
  })
  @IsOptional()
  @IsString()
  caseId?: string;

  @ApiPropertyOptional({ description: 'Title for a newly created incident' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ enum: Severity })
  @IsOptional()
  severity?: Severity;

  @ApiPropertyOptional({ description: "Also attach the assets' findings" })
  @IsOptional()
  @IsBoolean()
  attachFindings?: boolean;
}

export class CaseActionResponseDto {
  @ApiProperty() caseId!: string;
  @ApiProperty() caseTitle!: string;
  @ApiProperty() created!: boolean;
  @ApiProperty() assetsAdded!: number;
  @ApiProperty() findingsAttached!: number;
}

export class ValueOccurrenceAssetDto {
  @ApiProperty() assetId!: string;
  @ApiPropertyOptional({ nullable: true }) findingId!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty() externalUrl!: string;
  @ApiProperty() assetType!: string;
  @ApiProperty() sourceType!: string;
  @ApiProperty() sourceId!: string;
  @ApiProperty() sourceName!: string;
  @ApiPropertyOptional({ nullable: true }) clusterId!: string | null;
}

export class ValueOccurrencesResponseDto {
  @ApiProperty() label!: string;
  @ApiProperty() value!: string;
  @ApiProperty() valueHash!: string;
  @ApiProperty({ type: [ValueOccurrenceAssetDto] })
  assets!: ValueOccurrenceAssetDto[];
}

export class RecomputeCorrelationResponseDto {
  @ApiProperty() assetsProcessed!: number;
  @ApiProperty() valuesIndexed!: number;
  @ApiProperty() relatedPairs!: number;
  @ApiProperty() duplicatePairs!: number;
  @ApiProperty() clustersTouched!: number;
}
