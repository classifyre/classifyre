import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AssetType } from '@prisma/client';
import {
  STORAGE_CONTAINERS,
  type StorageContainer,
} from '@workspace/schemas/storage-sources';
import { IsBoolean, IsString, MaxLength } from 'class-validator';
import { ConnectionTestStatusDto } from '../dto/test-connection-response.dto';
import type { StorageArea } from './storage-kinds';

const CONTAINERS: StorageContainer[] = Object.values(STORAGE_CONTAINERS);
const AREAS: StorageArea[] = ['uploads', 'workflows'];

export class StorageSourceDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: AssetType, enumName: 'AssetType' })
  type: AssetType;

  @ApiProperty({
    enum: CONTAINERS,
    description:
      'What has to be named in it: a bucket (S3), a database (PostgreSQL) or a catalog (Databricks).',
  })
  containerKind: StorageContainer;

  @ApiProperty({
    description:
      'The bucket, database or catalog the source itself reads; empty when it names none.',
  })
  container: string;

  @ApiProperty({
    enum: AREAS,
    isArray: true,
    description:
      'What it can keep: results of workflows, and in S3 uploaded files too.',
  })
  keeps: StorageArea[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Why nothing can be kept in it, as it is set up now.',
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
    description:
      'The S3, PostgreSQL and Databricks sources the person asking may keep files or results in.',
  })
  sources: StorageSourceDto[];

  @ApiProperty({
    description:
      'Such sources that are there but closed to the person asking: neither they manage sources, nor did a manager let workflows use them.',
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

  @ApiProperty({ enum: AssetType, enumName: 'AssetType' })
  sourceType: AssetType;

  @ApiProperty({ description: 'The bucket, database or catalog.' })
  container: string;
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
  @ApiProperty({
    description:
      'The S3, PostgreSQL or Databricks source whose connection is used.',
  })
  @IsString()
  sourceId: string;

  @ApiProperty({
    description:
      'A bucket, database or catalog its sign-in opens. It must exist.',
    example: 'analytics-results',
  })
  @IsString()
  @MaxLength(255)
  container: string;
}

export class StorageUserDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ description: 'The bucket, database or catalog.' })
  container: string;

  @ApiProperty({
    description: 'False: only what is from before it kept them elsewhere.',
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
    description: 'Why nothing can be kept in it, as it is set up now.',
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
