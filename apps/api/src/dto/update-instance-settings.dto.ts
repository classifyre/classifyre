import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  INSTANCE_LANGUAGE_VALUES,
  INSTANCE_TIME_FORMAT_VALUES,
  IncidentRulesDto,
  type InstanceLanguageValue,
  type InstanceTimeFormatValue,
} from './instance-settings-response.dto';

/** Only the rules it names change. */
export class UpdateIncidentRulesDto extends PartialType(IncidentRulesDto) {}

export class UpdateInstanceSettingsDto {
  @ApiPropertyOptional({
    description: 'When false, the MCP endpoint is disabled instance-wide.',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  mcpEnabled?: boolean;

  @ApiPropertyOptional({
    description:
      'When true, only Data Products whose inputs are all governed tables (or other Data Products) can be certified.',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  certifiedNeedsGovernedInputs?: boolean;

  @ApiPropertyOptional({
    type: UpdateIncidentRulesDto,
    description: 'When incidents open by themselves',
  })
  @IsOptional()
  incidentRules?: UpdateIncidentRulesDto;

  @ApiPropertyOptional({ enum: INSTANCE_LANGUAGE_VALUES, example: 'ENGLISH' })
  @IsOptional()
  @IsIn(INSTANCE_LANGUAGE_VALUES)
  language?: InstanceLanguageValue;

  @ApiPropertyOptional({
    description: 'Default IANA timezone used for date/time rendering.',
    example: 'America/New_York',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  timezone?: string;

  @ApiPropertyOptional({
    enum: INSTANCE_TIME_FORMAT_VALUES,
    example: 'TWELVE_HOUR',
  })
  @IsOptional()
  @IsIn(INSTANCE_TIME_FORMAT_VALUES)
  timeFormat?: InstanceTimeFormatValue;

  @ApiPropertyOptional({
    description:
      'Id of the AI provider credential to use for and enable the interactive AI assistant. ' +
      'Pass null or an empty string to clear the selection and disable it.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  aiProviderConfigId?: string | null;

  @ApiPropertyOptional({
    description:
      'Default AI provider credential for Automated Agents. Pass null or an empty string to clear.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  agentAiProviderConfigId?: string | null;

  @ApiPropertyOptional({
    description:
      'Hugging Face token to set. Pass a token value to store (encrypted at rest). ' +
      'Pass null or an empty string to clear the stored token. ' +
      'Ignored when an instance-level HF_TOKEN is configured.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  hfToken?: string | null;
}
