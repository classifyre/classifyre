import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ModelLeftOut } from './product-ossie';

/**
 * The reading half of upstream's REST API (`rest/openapi.yaml`, beta 0.1.0).
 * Names are upstream's; what is ours says so.
 */
export class OssieServerConfigDto {
  @ApiProperty({ type: [String], example: ['v1'] })
  api_versions: string[];

  @ApiProperty({ type: [String], example: ['0.3.0.dev0'] })
  spec_versions: string[];

  @ApiProperty({ type: [String], example: ['application/vnd.ossie+json'] })
  media_types: string[];

  @ApiProperty({ type: [String], example: ['models', 'validate'] })
  features: string[];
}

export class OssieModelLeftOutDto implements ModelLeftOut {
  @ApiProperty()
  tables: number;

  @ApiProperty()
  columns: number;

  @ApiProperty()
  links: number;

  @ApiProperty()
  metrics: number;
}

export class OssieModelSummaryDto {
  @ApiProperty({ description: 'The short name of the Data Product.' })
  name: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiProperty({ description: 'Version of Ossie, not of the Data Product.' })
  version: string;

  @ApiProperty({
    description: 'Changes whenever what you may read of the model changes.',
  })
  entity_version: string;

  @ApiProperty({
    description:
      'Only in Classifyre: how much is left out because you may not see it.',
  })
  left_out: OssieModelLeftOutDto;
}

export class OssieModelListDto {
  @ApiProperty({ type: [OssieModelSummaryDto] })
  models: OssieModelSummaryDto[];

  @ApiProperty({ type: String, nullable: true })
  next_page_token: string | null;
}

export class OssieDiagnosticDto {
  @ApiPropertyOptional({ description: 'JSON Pointer into the document.' })
  path?: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  message: string;
}

export class OssieValidationDto {
  @ApiProperty({ description: 'False when there are errors.' })
  valid: boolean;

  @ApiProperty({ type: [OssieDiagnosticDto] })
  errors: OssieDiagnosticDto[];

  @ApiProperty({ type: [OssieDiagnosticDto] })
  warnings: OssieDiagnosticDto[];
}
