import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { SOURCE_TYPE_ENUM, type SourceType } from './source-type-schema';

export class CreateSourceDto {
  @ApiProperty({
    enum: SOURCE_TYPE_ENUM,
    description: 'The type of the source',
    example: 'CONFLUENCE',
  })
  @IsIn(SOURCE_TYPE_ENUM)
  type: SourceType;

  @ApiProperty({
    description: 'The name of the source',
    example: 'Company wiki',
  })
  name: string;

  @ApiPropertyOptional({
    description: 'Optional human-readable description of this source',
    example: 'Company wiki, scanned nightly for leaked secrets',
  })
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
  })
  config: Record<string, any>;

  @ApiProperty({
    description:
      'Whether to enable a recurring schedule for this source. Defaults to true for newly created sources.',
    example: true,
    required: false,
  })
  scheduleEnabled?: boolean;

  @ApiProperty({
    description:
      '5-field cron expression. Defaults to a randomized nightly schedule (00:00–01:59) when scheduling is enabled and no expression is supplied.',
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

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'The bucket its uploaded files are kept in (POST storage/places tests one); null: on this server, where that is possible.',
  })
  @IsOptional()
  @IsString()
  storagePlaceId?: string | null;
}
