import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { SOURCE_TYPE_ENUM, type SourceType } from './source-type-schema';

export class UpdateSourceDto {
  @ApiProperty({
    enum: SOURCE_TYPE_ENUM,
    description: 'The type of the source',
    example: 'CONFLUENCE',
    required: false,
  })
  @IsOptional()
  @IsIn(SOURCE_TYPE_ENUM)
  type?: SourceType;

  @ApiProperty({
    description: 'The name of the source',
    example: 'Company wiki',
    required: false,
  })
  name?: string;

  @ApiProperty({
    description: 'Optional human-readable description of this source',
    example: 'Company wiki, scanned nightly for leaked secrets',
    required: false,
  })
  @IsOptional()
  description?: string;

  @ApiProperty({
    description: 'Configuration for the source (depends on type)',
    example: {
      type: 'CONFLUENCE',
      required: {
        base_url: 'https://your-domain.atlassian.net',
        account_email: 'bot@your-company.com',
      },
      masked: {
        api_token: 'your-api-token',
      },
      optional: {
        content: {
          include_attachments: true,
        },
      },
    },
    required: false,
  })
  config?: Record<string, any>;

  @ApiProperty({
    description: 'Whether to enable a recurring schedule for this source',
    example: true,
    required: false,
  })
  scheduleEnabled?: boolean;

  @ApiProperty({
    description:
      '5-field cron expression (required when scheduleEnabled is true)',
    example: '30 1 * * *',
    required: false,
  })
  scheduleCron?: string;

  @ApiProperty({
    description: 'IANA timezone for the cron schedule',
    example: 'UTC',
    required: false,
  })
  scheduleTimezone?: string;

  @ApiProperty({
    description:
      'Which scheduler owns this source. OFF = never runs automatically. ' +
      'CRON = the fixed cron schedule in scheduleCron. AUTO = adaptive: run ' +
      'back-to-back while each scan is still ingesting new data, then settle ' +
      'into a slow interval that only picks up what is new. When omitted, the ' +
      'legacy scheduleEnabled/scheduleCron pair is used unchanged.',
    enum: ['OFF', 'CRON', 'AUTO'],
    required: false,
  })
  scheduleMode?: 'OFF' | 'CRON' | 'AUTO';
}
