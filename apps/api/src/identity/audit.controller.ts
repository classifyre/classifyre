import { AuditChangeDto } from './audit.dto';
import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Requires } from './access.decorators';
import { resourceList } from './audit-resources';
import { ActorDirectoryService } from './actor-directory.service';
import {
  AuditEventSortBy,
  AuditEventSortOrder,
  AuditEventsResponseDto,
  QueryAuditEventsDto,
  ResolvedActorDto,
} from './audit.dto';
import {
  AUDIT_CHANNELS,
  AuditTrailService,
  type AuditChannel,
} from './audit-trail.service';

/** A time from the query; a wrong one is refused, not silently left out. */
function moment(value: string | undefined, name: string): Date | undefined {
  if (!value?.trim()) return undefined;
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) {
    throw new BadRequestException(`"${name}" must be an ISO 8601 time.`);
  }
  return at;
}

@ApiTags('Identity')
@Requires('workspace.view')
@Controller()
export class AuditController {
  constructor(
    private readonly audit: AuditTrailService,
    private readonly actors: ActorDirectoryService,
  ) {}

  // What people did is not the public's to read: visitors and members
  // reading a public workspace without a grant hold no activity.view.
  @Get('audit-events')
  @Requires('activity.view')
  @ApiOperation({
    summary: 'Changes made in this workspace, newest first',
    description:
      'Filter by entity (e.g. entityType=sources&entityId=…), by what it touched (resource=data, source:<id> or asset:<id>), actor, capability, operation or free text. Sort any column; page with `skip`/`limit` or, for "load more", with `before`, the id of the last event received.',
  })
  @ApiQuery({ name: 'entityType', required: false })
  @ApiQuery({ name: 'entityId', required: false })
  @ApiQuery({ name: 'actor', required: false })
  @ApiQuery({ name: 'channel', required: false, enum: AUDIT_CHANNELS })
  @ApiQuery({ name: 'capability', required: false })
  @ApiQuery({ name: 'operation', required: false })
  @ApiQuery({
    name: 'resource',
    required: false,
    description:
      'Only events that touched this: `data` (SQL reads and data-reader grants), `source:<id>`, `asset:<id>` or `data_product:<id>`. Several, separated by commas, return the events of any of them.',
  })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({
    name: 'since',
    required: false,
    description: 'Only events from this time on (ISO 8601).',
  })
  @ApiQuery({
    name: 'until',
    required: false,
    description: 'Only events before this time (ISO 8601).',
  })
  @ApiQuery({ name: 'before', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'skip', required: false, type: Number })
  @ApiQuery({ name: 'sortBy', required: false, enum: AuditEventSortBy })
  @ApiQuery({ name: 'sortOrder', required: false, enum: AuditEventSortOrder })
  @ApiOkResponse({ type: AuditEventsResponseDto })
  async list(
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('actor') actor?: string,
    @Query('channel') channel?: string,
    @Query('capability') capability?: string,
    @Query('operation') operation?: string,
    @Query('resource') resource?: string,
    @Query('search') search?: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
    @Query('skip') skip?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ): Promise<AuditEventsResponseDto> {
    const page = Math.min(
      Math.max(skip ? Number(skip) : 0, 0),
      Number.MAX_SAFE_INTEGER,
    );
    const dto: QueryAuditEventsDto = {
      entityType,
      entityId,
      actor,
      capability,
      operation,
      search,
      before,
      page: {
        skip: Number.isFinite(page) ? page : 0,
        limit: limit ? Number(limit) : undefined,
        sortBy: (Object.values(AuditEventSortBy) as string[]).includes(
          sortBy ?? '',
        )
          ? (sortBy as AuditEventSortBy)
          : undefined,
        sortOrder: (Object.values(AuditEventSortOrder) as string[]).includes(
          sortOrder ?? '',
        )
          ? (sortOrder as AuditEventSortOrder)
          : undefined,
      },
    };
    const {
      items,
      total,
      skip: usedSkip,
      limit: usedLimit,
    } = await this.audit.list({
      entityType: dto.entityType,
      entityId: dto.entityId,
      actor: dto.actor,
      channel: (AUDIT_CHANNELS as readonly string[]).includes(channel ?? '')
        ? (channel as AuditChannel)
        : undefined,
      capability: dto.capability,
      operation: dto.operation,
      resources: resourceList(resource),
      search: dto.search,
      since: moment(since, 'since'),
      until: moment(until, 'until'),
      before: dto.before,
      limit: dto.page?.limit,
      skip: dto.page?.skip,
      sortBy: dto.page?.sortBy,
      sortOrder: dto.page?.sortOrder,
    });
    return {
      items: items.map((item) => ({
        ...item,
        changes: Array.isArray(item.changes)
          ? (item.changes as unknown as AuditChangeDto[])
          : null,
      })),
      total,
      skip: usedSkip,
      limit: usedLimit,
    };
  }

  @Get('actors/resolve')
  @ApiOperation({
    summary: 'Display names for actor references',
    description:
      'Repeat `refs` once per reference (`?refs=a&refs=b`), at most 200. Names may contain commas, so the list is never comma-separated.',
  })
  @ApiQuery({ name: 'refs', required: true, type: [String] })
  @ApiOkResponse({ type: [ResolvedActorDto] })
  resolve(
    @Query('refs') refs: string | string[] = [],
  ): Promise<ResolvedActorDto[]> {
    return this.actors.resolve(Array.isArray(refs) ? refs : [refs]);
  }
}
