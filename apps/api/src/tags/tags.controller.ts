import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Requires, SignedInOnly } from '../identity/access.decorators';
import { TagAssignmentsService } from './tag-assignments.service';
import { readTarget } from './tag-target';
import {
  SetTagDto,
  TagListItemDto,
  TagOnDto,
  TagsOnDto,
  TagTargetDto,
} from './tags.dto';

/**
 * Tags and where they are set (docs/prd/tags/01-model-and-guard.md §8). A tag
 * itself is a custom detector of type TAG and is created at /custom-detectors.
 *
 * Changes declare `asset.view` and the service decides: `asset.tag`, or owner
 * or steward of the asset, or the right to edit the Data Product. It records
 * them in the activity itself.
 */
@Controller('tags')
@ApiTags('Tags')
export class TagsController {
  constructor(private readonly tags: TagAssignmentsService) {}

  @Get()
  @Requires('asset.view')
  @ApiOperation({
    summary: 'All tags',
    description:
      'What each tag may hold, where it can be set, and how often it is set.',
  })
  @ApiOkResponse({ type: TagListItemDto, isArray: true })
  list(): Promise<TagListItemDto[]> {
    return this.tags.list();
  }

  @Get('on')
  @Requires('asset.view')
  @ApiOperation({
    summary: 'The tags on one place',
    description:
      'An asset (with its columns), one column, a Data Product or a link. Each tag has the value that counts, and what others say. A person comes before a scan, a scan before a rule.',
  })
  @ApiOkResponse({ type: TagsOnDto })
  on(@Query() target: TagTargetDto): Promise<TagsOnDto> {
    return this.tags.on(readTarget(target));
  }

  @Put(':id/assignments')
  @Requires('asset.view')
  @SignedInOnly()
  @ApiOperation({
    summary: 'Set a tag',
    description:
      'The value a person sets comes before what scans say, and stays after every scan.',
  })
  @ApiOkResponse({ type: TagOnDto })
  set(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SetTagDto,
  ): Promise<TagOnDto> {
    return this.tags.set(
      id,
      readTarget(body?.target),
      body?.value,
      body?.seenUpdatedAt,
    );
  }

  @Delete(':id/assignments')
  @Requires('asset.view')
  @SignedInOnly()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove a tag',
    description:
      'Stays removed, also when a later scan says it again. See allow-scan.',
  })
  @ApiNoContentResponse()
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() target: TagTargetDto,
  ): Promise<void> {
    return this.tags.remove(id, readTarget(target));
  }

  @Post(':id/assignments/allow-scan')
  @Requires('asset.view')
  @SignedInOnly()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Let the value of the scan count again',
    description: 'Takes back what a person set or removed here.',
  })
  @ApiNoContentResponse()
  allowScan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() target: TagTargetDto,
  ): Promise<void> {
    return this.tags.allowScan(id, readTarget(target));
  }
}
