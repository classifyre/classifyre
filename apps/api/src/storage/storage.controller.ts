import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Requires, SignedInOnly } from '../identity/access.decorators';
import { BlockWhenPaused } from '../namespace/block-when-paused.decorator';
import { StorageAccessService } from './storage-access.service';
import {
  SetWorkflowStorageDto,
  SourceStorageDto,
  StorageOptionsDto,
  StoragePlaceDetailDto,
  TestStoragePlaceDto,
} from './storage.dto';

/**
 * Buckets of S3 sources that files are kept in (docs/prd/WF-workflows.md §5a).
 * `source.view` opens these routes; what a person may choose, each decides.
 */
@ApiTags('Storage')
@SignedInOnly()
@Controller()
export class StorageController {
  constructor(private readonly storage: StorageAccessService) {}

  @Get('storage/options')
  @Requires('source.view')
  @ApiOperation({ summary: 'Where the person asking may keep files' })
  @ApiOkResponse({ type: StorageOptionsDto })
  options(): Promise<StorageOptionsDto> {
    return this.storage.options();
  }

  @BlockWhenPaused()
  @Post('storage/places')
  @HttpCode(HttpStatus.ACCEPTED)
  @Requires('source.view')
  @ApiOperation({
    summary: 'Test a bucket of an S3 source, writing included',
    description:
      'Answers at once with the test RUNNING; ask GET /storage/places/{id} for its end. The id is what a workflow or a source keeps as its `storagePlaceId`.',
  })
  @ApiOkResponse({ type: StoragePlaceDetailDto })
  test(@Body() dto: TestStoragePlaceDto): Promise<StoragePlaceDetailDto> {
    return this.storage.test(dto.sourceId, dto.bucket);
  }

  @Get('storage/places/:id')
  @Requires('source.view')
  @ApiOperation({ summary: 'A bucket files are kept in, and its last test' })
  @ApiOkResponse({ type: StoragePlaceDetailDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<StoragePlaceDetailDto> {
    return this.storage.get(id);
  }

  @Post('storage/places/:id/test/cancel')
  @HttpCode(HttpStatus.OK)
  @Requires('source.view')
  @ApiOperation({ summary: 'Stop the test of a bucket' })
  @ApiOkResponse({ type: StoragePlaceDetailDto })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StoragePlaceDetailDto> {
    return this.storage.cancelTest(id);
  }

  @Get('sources/:id/storage')
  @Requires('source.view')
  @ApiOperation({ summary: 'What keeps files in an S3 source' })
  @ApiOkResponse({ type: SourceStorageDto })
  ofSource(@Param('id') id: string): Promise<SourceStorageDto> {
    return this.storage.ofSource(id);
  }

  @Put('sources/:id/workflow-storage')
  @Requires('source.manage')
  @ApiOperation({
    summary: 'Let workflows keep results in an S3 source, or stop it',
  })
  @ApiOkResponse({ type: SourceStorageDto })
  setWorkflowStorage(
    @Param('id') id: string,
    @Body() dto: SetWorkflowStorageDto,
  ): Promise<SourceStorageDto> {
    return this.storage.setWorkflowStorage(id, dto.enabled);
  }
}
