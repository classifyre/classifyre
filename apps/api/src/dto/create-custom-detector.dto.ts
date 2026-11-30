import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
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
      'What a column holds when this detector finds something in it. Findings then classify the column: personal and sensitive columns are masked and secret ones hidden by default, confidential is only a label. Null (the default) classifies nothing. Only REGEX, GLINER2 and CODE_DETECTOR. Lowering or clearing it needs data.unmask on the workspace.',
    enum: DETECTOR_LEVELS,
    enumName: 'DetectorColumnClassification',
    nullable: true,
  })
  @IsOptional()
  @IsIn(DETECTOR_LEVELS)
  columnClassification?: DetectorLevel | null;

  @ApiProperty({
    description:
      'Pipeline schema defining the detector behaviour (type: GLINER2 | REGEX | LLM | DECISION | TEXT_CLASSIFICATION | IMAGE_CLASSIFICATION | OBJECT_DETECTION | TAG | CODE_DETECTOR). DECISION asks a decision model (Decisions API / System One, reached through LiteLLM) typed questions and carries its own write-only secrets.api_key. TAG is a placeholder that runs nothing: it exists so a CUSTOM connector notebook can assert a fact it already knows with Asset(tags={"<key>": "<value>"}), and it is not selectable on a source.',
  })
  @IsObject()
  pipelineSchema: Record<string, unknown>;
}
