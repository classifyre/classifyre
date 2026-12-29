import { ApiProperty } from '@nestjs/swagger';
import { MAX_FAILURES_IN_A_ROW } from '../incidents/incident-rules';

export const INSTANCE_LANGUAGE_VALUES = [
  'AUTOMATIC',
  'ENGLISH',
  'GERMAN',
  'SPANISH',
  'ITALIAN',
  'FRENCH',
  'SWEDISH',
  'POLISH',
] as const;
export type InstanceLanguageValue = (typeof INSTANCE_LANGUAGE_VALUES)[number];

export const INSTANCE_TIME_FORMAT_VALUES = [
  'AUTOMATIC',
  'TWELVE_HOUR',
  'TWENTY_FOUR_HOUR',
] as const;
export type InstanceTimeFormatValue =
  (typeof INSTANCE_TIME_FORMAT_VALUES)[number];

/** When incidents open by themselves. */
export class IncidentRulesDto {
  @ApiProperty({ description: 'Open one when scans of a source keep failing' })
  scanFailures!: boolean;

  @ApiProperty({
    description: 'Open one when scheduled runs of a workflow keep failing',
  })
  workflowFailures!: boolean;

  @ApiProperty({
    description: 'Open one when an active Data Product is no longer healthy',
  })
  dataProductHealth!: boolean;

  @ApiProperty({
    description: 'Open one when a scan finds far more than usual',
  })
  findingsSpikes!: boolean;

  @ApiProperty({
    minimum: 1,
    maximum: MAX_FAILURES_IN_A_ROW,
    description: 'How many scans or scheduled runs in a row have to fail first',
  })
  failuresInARow!: number;
}

export class InstanceSettingsResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({
    description: 'When false, the MCP endpoint is disabled instance-wide.',
    example: true,
  })
  mcpEnabled: boolean;

  @ApiProperty({
    description:
      'When true, only Data Products whose inputs are all governed tables (or other Data Products) can be certified.',
    example: false,
  })
  certifiedNeedsGovernedInputs: boolean;

  @ApiProperty({
    type: IncidentRulesDto,
    description: 'When incidents open by themselves',
  })
  incidentRules: IncidentRulesDto;

  @ApiProperty({ enum: INSTANCE_LANGUAGE_VALUES, example: 'ENGLISH' })
  language: InstanceLanguageValue;

  @ApiProperty({
    description:
      'Default IANA timezone used for date/time rendering. Use "AUTOMATIC" to detect from browser.',
    example: 'AUTOMATIC',
  })
  timezone: string;

  @ApiProperty({
    enum: INSTANCE_TIME_FORMAT_VALUES,
    example: 'TWELVE_HOUR',
  })
  timeFormat: InstanceTimeFormatValue;

  @ApiProperty({
    description:
      'Id of the AI provider credential used by the interactive AI assistant. Assigning a provider enables the Assistant; null disables it.',
    nullable: true,
  })
  aiProviderConfigId: string | null;

  @ApiProperty({
    description:
      'Default AI provider credential used by Automated Agents when an agent does not pick its own model.',
    nullable: true,
  })
  agentAiProviderConfigId: string | null;

  @ApiProperty({
    description:
      'Read-only. Whether a user-configured Hugging Face token is stored (encrypted at rest).',
    example: false,
  })
  hfTokenSet: boolean;

  @ApiProperty({
    description:
      'Read-only. Whether an instance-level HF_TOKEN is configured via Kubernetes Secret. ' +
      'When true, the instance token takes priority over any user-configured token.',
    example: false,
  })
  hfTokenInstanceSet: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

/** What every page needs to show dates and text, for anyone in the workspace. */
export class DisplaySettingsDto {
  @ApiProperty({ enum: INSTANCE_LANGUAGE_VALUES, example: 'ENGLISH' })
  language: InstanceLanguageValue;

  @ApiProperty({
    description:
      'Default IANA timezone used for date/time rendering. Use "AUTOMATIC" to detect from browser.',
    example: 'AUTOMATIC',
  })
  timezone: string;

  @ApiProperty({ enum: INSTANCE_TIME_FORMAT_VALUES, example: 'TWELVE_HOUR' })
  timeFormat: InstanceTimeFormatValue;
}
