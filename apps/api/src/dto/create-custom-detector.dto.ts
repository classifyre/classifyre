import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  DETECTOR_LEVELS,
  type DetectorLevel,
} from '../governance/governance-rules';

export class CreateCustomDetectorDto {
  @ApiProperty({
    description: 'Human-friendly detector name',
    example: 'Support Ticket Extractor',
  })
  @IsString()
  @MinLength(2)
  name: string;

  @ApiPropertyOptional({
    description: 'Stable key override. If omitted, generated from name.',
    example: 'cust_support_ticket_extractor',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9_-]+$/, {
    message:
      'key must contain lowercase letters, numbers, underscores, or dashes',
  })
  key?: string;

  @ApiPropertyOptional({
    description: 'Optional detector description',
    example: 'Extracts order IDs, amounts, and intent from support tickets',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: 'Whether this detector can be selected in sources',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    description:
      'AI provider credential ID. Required for LLM (AI) detectors; the API resolves and injects the decrypted provider config at scan time.',
    example: '3f1c2b6e-1d4a-4c7e-9c2a-7b6d5e4f3a21',
  })
  @IsOptional()
  @IsUUID()
  aiProviderConfigId?: string;

  @ApiPropertyOptional({
    description:
      'What a column holds when this detector finds something in it. Findings then classify the column: personal and sensitive columns are masked and secret ones hidden by default, confidential is only a label. Null (the default) classifies nothing. A regex match, a GLiNER2 entity or a code finding protects the column it is in. An answer about the whole table (LLM, DECISION, TEXT_CLASSIFICATION, TAG, GLINER2 without entities, a code finding that names no column) protects every column, or those in classifiedColumns. Not for IMAGE_CLASSIFICATION and OBJECT_DETECTION. Lowering or clearing it needs data.unmask on the workspace.',
    enum: DETECTOR_LEVELS,
    enumName: 'DetectorColumnClassification',
    nullable: true,
  })
  @IsOptional()
  @IsIn(DETECTOR_LEVELS)
  columnClassification?: DetectorLevel | null;

  @ApiPropertyOptional({
    description:
      'Which columns columnClassification protects when a finding is about the whole table, whatever their case. Empty (the default): every column, as in a table with none of these. A finding that names its column always protects that one, so REGEX, and GLINER2 with entities, cannot have any. With a level set, changing it, except to an empty list, needs data.unmask on the workspace.',
    type: [String],
    example: ['notes', 'salary'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(255, { each: true })
  classifiedColumns?: string[];

  @ApiProperty({
    description:
      'Pipeline schema defining the detector behaviour (type: GLINER2 | REGEX | LLM | DECISION | TEXT_CLASSIFICATION | IMAGE_CLASSIFICATION | OBJECT_DETECTION | TAG | CODE_DETECTOR). DECISION asks a decision model (Decisions API / System One, reached through LiteLLM) typed questions and carries its own write-only secrets.api_key. TAG is a placeholder that runs nothing: it exists so a CUSTOM connector notebook can assert a fact it already knows with Asset(tags={"<key>": "<value>"}), and it is not selectable on a source.',
  })
  @IsObject()
  pipelineSchema: Record<string, unknown>;
}
