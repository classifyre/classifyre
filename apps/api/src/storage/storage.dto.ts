import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsString, Matches, MaxLength } from 'class-validator';
import { ConnectionTestStatusDto } from '../dto/test-connection-response.dto';

export class StorageSourceDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'The bucket the source itself reads.' })
  bucket: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Why files cannot be kept in it, as it is set up now.',
  })
  reason: string | null;
}

export class StorageOptionsDto {
  @ApiProperty({
    description: 'Uploaded files can stay on this server (all-in-one image).',
  })
  localUploads: boolean;

  @ApiProperty({
    description:
      'Results of workflows can stay on this server (all-in-one image).',
  })
  localWorkflows: boolean;

  @ApiProperty({
    type: [StorageSourceDto],
    description: 'The S3 sources the person asking may keep files in.',
  })
  sources: StorageSourceDto[];

  @ApiProperty({
    description:
      'S3 sources that are there but closed to the person asking: neither they manage sources, nor did a manager let workflows use them.',
  })
  closed: number;
}

export class StoragePlaceDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  sourceId: string;

  @ApiProperty()
  sourceName: string;

  @ApiProperty()
  bucket: string;
}

export class StoragePlaceDetailDto extends StoragePlaceDto {
  @ApiPropertyOptional({
    type: ConnectionTestStatusDto,
    nullable: true,
    description: 'Its last test: listing, writing, reading and deleting.',
  })
  test: ConnectionTestStatusDto | null;
}

export class TestStoragePlaceDto {
  @ApiProperty({ description: 'The S3 source whose connection is used.' })
  @IsString()
  sourceId: string;

  @ApiProperty({
    description: 'A bucket its keys open. It must exist.',
    example: 'analytics-results',
  })
  @IsString()
  @MaxLength(255)
  @Matches(/^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9._-]+$/, {
    message:
      'A bucket name has letters, digits, dots, hyphens and underscores only.',
  })
  bucket: string;
}

export class StorageUserDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  bucket: string;

  @ApiProperty({
    description: 'False: only files from before it kept them elsewhere.',
  })
  now: boolean;
}

export class SourceStorageDto {
  @ApiProperty({
    description:
      'People who may query this source may keep results of workflows in it.',
  })
  workflowStorage: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Why files cannot be kept in it, as it is set up now.',
  })
  reason: string | null;

  @ApiProperty({ type: [StorageUserDto] })
  workflows: StorageUserDto[];

  @ApiProperty({ type: [StorageUserDto] })
  sources: StorageUserDto[];
}

export class SetWorkflowStorageDto {
  @ApiProperty()
  @IsBoolean()
  enabled: boolean;
}
