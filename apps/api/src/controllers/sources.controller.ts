import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  BadRequestException,
  NotFoundException,
  Query,
  Logger,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
  ApiQuery,
} from '@nestjs/swagger';
import { SourceService } from '../source.service';
import { NotificationAudienceService } from '../notifications/notification-audience.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  NotificationEvent,
  NotificationType,
} from '../types/notification.types';
import { ValidationService } from '../validation.service';
import { CustomDetectorsService } from '../custom-detectors.service';
import { CliRunnerService } from '../cli-runner/cli-runner.service';
import { SchedulerService } from '../scheduler/scheduler.service';
import {
  createScheduledSource,
  DEFAULT_SCHEDULE_TIMEZONE,
  requireEnabledCron,
  type ScheduleInput,
} from '../scheduler/schedule-input';
import {
  Source as SourceModel,
  RunnerStatus,
  Prisma,
  Severity,
} from '@prisma/client';
import { CreateSourceDto } from '../dto/create-source.dto';
import { PurgeSourceAssetsResponseDto } from '../dto/purge-source-assets.dto';
import {
  restoreOmittedNotebook,
  summarizeNotebook,
} from '../utils/notebook-summary';
import { UpdateSourceDto } from '../dto/update-source.dto';
import {
  BulkUpdateSourcesDto,
  BulkUpdateSourcesResponseDto,
} from '../dto/bulk-update-sources.dto';
import {
  BulkRunSourcesDto,
  BulkRunSourcesResponseDto,
} from '../dto/bulk-run-sources.dto';
import { UpdateRunnerStatusDto } from '../dto/update-runner-status.dto';
import { SourceResponseDto } from '../dto/source-response.dto';
import {
  ConnectionTestStatusDto,
  TestConnectionResponseDto,
} from '../dto/test-connection-response.dto';
import {
  SearchSourcesFiltersDto,
  SearchSourcesRequestDto,
} from '../dto/search-sources-request.dto';
import { SearchSourcesResponseDto } from '../dto/search-sources-response.dto';
import { ReadsOnly } from '../reads-only.decorator';
import { ReadOnlyEndpoint } from '../db/read-only-endpoint.decorator';
import { StorageAccessService } from '../storage/storage-access.service';
import { SourceFilesService } from '../source-files.service';
import { BlockWhenPaused } from '../namespace/block-when-paused.decorator';
import { SourceConfigInterceptor } from '../identity/source-config-access';
import { AccessArea, Requires } from '../identity/access.decorators';
import { ActorContextService } from '../identity/actor-context.service';
import { CONNECTED_SOURCES } from '../source-filters';

@UseInterceptors(SourceConfigInterceptor)
@AccessArea({ view: 'source.view', change: 'source.manage' })
@Controller('sources')
@ApiTags('Sources')
export class SourcesController {
  constructor(
    private readonly sourceService: SourceService,
    private readonly validationService: ValidationService,
    private readonly customDetectorsService: CustomDetectorsService,
    private readonly cliRunnerService: CliRunnerService,
    private readonly schedulerService: SchedulerService,
    private readonly sourceFilesService: SourceFilesService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationAudience: NotificationAudienceService,
    private readonly actors: ActorContextService,
    private readonly storage: StorageAccessService,
  ) {}

  private readonly logger = new Logger(SourcesController.name);

  @Post('bulk-update')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bulk update data sources',
    description:
      'Update scheduling and/or sampling for explicit source IDs or every source matching a filter snapshot. Omitted sections and all other source fields are preserved.',
  })
  @ApiBody({ type: BulkUpdateSourcesDto })
  @ApiResponse({
    status: 200,
    description: 'Sources updated successfully',
    type: BulkUpdateSourcesResponseDto,
  })
  async bulkUpdateSources(
    @Body() dto: BulkUpdateSourcesDto,
  ): Promise<BulkUpdateSourcesResponseDto> {
    if (!dto.schedule && !dto.sampling) {
      throw new BadRequestException(
        'Provide a schedule and/or sampling update.',
      );
    }
    if (dto.schedule?.enabled) {
      requireEnabledCron(dto.schedule.cron, 'schedule.cron');
    }

    const sources = await this.sourceService.sources({
      where: this.buildSourceSelectionWhere(dto),
    });

    // Validate every sampling merge before the first write so an incompatible
    // source cannot leave an otherwise valid batch half-applied.
    const preparedConfigs = new Map<string, Record<string, unknown>>();
    const samplingBefore = new Map<string, string | null>();
    if (dto.sampling) {
      for (const source of sources) {
        const currentConfig = this.sourceService.decryptSourceConfig(
          source.config,
        );
        const previous = (
          currentConfig as { sampling?: { strategy?: unknown } }
        ).sampling?.strategy;
        samplingBefore.set(
          source.id,
          typeof previous === 'string' ? previous : null,
        );
        const normalizedConfig = this.validationService.validate(
          String(source.type),
          { ...currentConfig, sampling: dto.sampling },
        );
        await this.customDetectorsService.sanitizeSourceConfigDetectors(
          normalizedConfig,
        );
        preparedConfigs.set(source.id, normalizedConfig);
      }
    }

    const updatedIds: string[] = [];
    for (const source of sources) {
      const normalizedConfig = preparedConfigs.get(source.id);
      if (normalizedConfig) {
        await this.sourceService.updateFromConfig(source.id, {
          config: normalizedConfig,
        });
      }
      try {
        if (dto.schedule) {
          await this.applySchedule(source.id, {
            scheduleEnabled: dto.schedule.enabled,
            scheduleCron: dto.schedule.cron,
            scheduleTimezone: dto.schedule.timezone,
          });
        }
      } catch (error) {
        if (normalizedConfig) {
          await this.sourceService.updateSource({
            where: { id: source.id },
            data: { config: source.config as Prisma.InputJsonValue },
          });
        }
        throw error;
      }
      updatedIds.push(source.id);
    }

    if (dto.sampling && updatedIds.length > 0) {
      await this.notifySamplingChanged(
        sources,
        updatedIds,
        samplingBefore,
        dto,
      );
    }

    return { updatedCount: updatedIds.length, ids: updatedIds };
  }

  /**
   * A sampling change decides how much of each source the next run reads.
   * Switching a full-universe connector to AUTOMATIC silently cut every scan
   * to a 100-asset window, and nothing recorded who did it or what it was
   * before (GENESIS field report P15). Say so, with the before and after.
   */
  private async notifySamplingChanged(
    sources: Array<{ id: string; name: string }>,
    updatedIds: string[],
    samplingBefore: Map<string, string | null>,
    dto: BulkUpdateSourcesDto,
  ): Promise<void> {
    const after = dto.sampling?.strategy ?? null;
    const changes = sources
      .filter((s) => updatedIds.includes(s.id))
      .map((s) => ({
        sourceId: s.id,
        name: s.name,
        before: samplingBefore.get(s.id) ?? null,
        after,
      }))
      .filter((c) => c.before !== c.after);
    if (changes.length === 0) return;
    const actor = dto.updatedBy?.trim() || null;
    const fromSummary = [
      ...new Set(changes.map((c) => c.before ?? 'default')),
    ].join(', ');
    const [only] = changes;
    try {
      const people = await Promise.all(
        changes.map(({ sourceId }) =>
          this.notificationAudience.participants('source', sourceId),
        ),
      );
      await this.notificationsService.notify({
        to: people.flat(),
        type: NotificationType.SOURCE,
        event: NotificationEvent.SOURCE_CONFIG_CHANGED,
        severity: Severity.MEDIUM,
        title:
          changes.length === 1
            ? `Sampling of ${only.name} changed`
            : `Sampling of ${changes.length} sources changed`,
        message:
          `A bulk update set sampling to ${after} (was ${fromSummary}) on ` +
          changes
            .slice(0, 10)
            .map((c) => `"${c.name}"`)
            .join(', ') +
          (changes.length > 10 ? ` and ${changes.length - 10} more` : '') +
          `${actor ? ` — by ${actor}` : ' — no actor given'}. The next run of each reads accordingly.`,
        actorRef: this.actors.current().ref,
        ...(changes.length === 1
          ? {
              sourceId: only.sourceId,
              actionUrl: `/sources/${only.sourceId}`,
              subject: { type: 'source', id: only.sourceId, name: only.name },
            }
          : { actionUrl: '/sources' }),
        metadata: { changes, updatedBy: actor, via: 'sources/bulk-update' },
      });
    } catch (error) {
      // The change is made; a failed notification must not undo or fail it.
      this.logger.warn(
        `Failed to record sampling change notification: ${String(error)}`,
      );
    }
  }

  @BlockWhenPaused()
  @Requires('source.run')
  @Post('bulk-run')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Start a scan for many data sources at once',
    description:
      'Queues a manual run for explicit source IDs or every source matching a filter snapshot. Runs beyond the configured concurrency limit stay PENDING until a slot frees up; sources that are already in flight are reported as skipped.',
  })
  @ApiBody({ type: BulkRunSourcesDto })
  @ApiResponse({
    status: 200,
    description: 'Runs queued',
    type: BulkRunSourcesResponseDto,
  })
  async bulkRunSources(
    @Body() dto: BulkRunSourcesDto,
  ): Promise<BulkRunSourcesResponseDto> {
    const sources = await this.sourceService.sources({
      where: this.buildSourceSelectionWhere(dto),
    });

    const ids: string[] = [];
    const skipped: BulkRunSourcesResponseDto['skipped'] = [];
    // Sequential on purpose: startRun claims the source, decrypts the config
    // and initialises log storage, and the queue is what absorbs the backlog.
    for (const source of sources) {
      try {
        await this.cliRunnerService.startRun(
          source.id,
          'MANUAL',
          // A run with no actor cannot be traced back to the call that started
          // it (GENESIS field report P15: three runs 4 s after a bulk update).
          dto.triggeredBy?.trim() || 'bulk-run',
          dto.forceFullRescan === true,
        );
        ids.push(source.id);
      } catch (error) {
        skipped.push({
          id: source.id,
          name: source.name,
          reason: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return { startedCount: ids.length, ids, skipped };
  }

  private buildSourceSelectionWhere(dto: {
    ids?: string[];
    filters?: SearchSourcesFiltersDto;
  }): Prisma.SourceWhereInput {
    const hasIds = Boolean(dto.ids?.length);
    const hasFilters = dto.filters !== undefined;
    if (hasIds === hasFilters) {
      throw new BadRequestException(
        'Provide either source ids or filters, but not both.',
      );
    }

    // Spark is neither scanned nor sampled, and one in a selection would
    // refuse the change for all the others. The results of workflows and Data
    // Products are not in the list the selection was made in: their owners
    // decide how those are scanned.
    const scanned = { AND: [CONNECTED_SOURCES] };
    return hasIds
      ? { ...scanned, id: { in: dto.ids } }
      : {
          ...scanned,
          ...(dto.filters?.search
            ? {
                name: {
                  contains: dto.filters.search,
                  mode: 'insensitive' as const,
                },
              }
            : {}),
          ...(dto.filters?.type?.length
            ? { type: { in: dto.filters.type } }
            : {}),
          ...(dto.filters?.status?.length
            ? { runnerStatus: { in: dto.filters.status } }
            : {}),
        };
  }

  @Post()
  @ApiOperation({
    summary: 'Create a new data source',
    description:
      'Register a new data source for metadata ingestion (S3-Compatible Storage, Azure Blob Storage, Google Cloud Storage, PostgreSQL, MySQL, MSSQL, Oracle, Hive, Databricks, Snowflake, Dremio, Trino/Starburst, ODBC, Amazon Athena, Google BigQuery, Amazon Redshift, Iceberg REST catalogs, DuckLake, Delta Sharing, MongoDB, PowerBI, Tableau, Confluence, Jira, Service Desk, Salesforce, HubSpot, Microsoft Dynamics 365, Attio).',
  })
  @ApiBody({
    type: CreateSourceDto,
    examples: {
      s3CompatibleStorage: {
        summary: 'S3-Compatible Storage Source',
        value: {
          type: 'S3_COMPATIBLE_STORAGE',
          name: 'S3-compatible exports',
          config: {
            type: 'S3_COMPATIBLE_STORAGE',
            required: {
              bucket: 'customer-exports',
            },
            masked: {
              aws_access_key_id: 'access-key',
              aws_secret_access_key: 'secret-key',
            },
            optional: {
              connection: {
                endpoint_url: 'https://storage.example.internal',
              },
              scope: {
                prefix: 'daily/',
                include_extensions: ['.csv', '.pdf'],
              },
            },
            sampling: {
              strategy: 'LATEST',
              limit: 100,
            },
          },
        },
      },
      azureBlobStorage: {
        summary: 'Azure Blob Storage Source',
        value: {
          type: 'AZURE_BLOB_STORAGE',
          name: 'Azure blob exports',
          config: {
            type: 'AZURE_BLOB_STORAGE',
            required: {
              account_url: 'https://acme.blob.core.windows.net',
              container: 'customer-exports',
            },
            masked: {
              azure_account_key: 'account-key',
            },
            optional: {
              scope: {
                prefix: 'daily/',
                include_extensions: ['.csv', '.pdf'],
              },
            },
            sampling: {
              strategy: 'LATEST',
              limit: 100,
            },
          },
        },
      },
      googleCloudStorage: {
        summary: 'Google Cloud Storage Source',
        value: {
          type: 'GOOGLE_CLOUD_STORAGE',
          name: 'GCS exports',
          config: {
            type: 'GOOGLE_CLOUD_STORAGE',
            required: {
              bucket: 'customer-exports',
            },
            masked: {
              gcp_credentials_json:
                '{"type":"service_account","project_id":"acme"}',
            },
            optional: {
              connection: {
                project_id: 'acme-prod',
              },
              scope: {
                prefix: 'daily/',
                include_extensions: ['.csv', '.pdf'],
              },
            },
            sampling: {
              strategy: 'LATEST',
              limit: 100,
            },
          },
        },
      },
      postgresql: {
        summary: 'PostgreSQL Source',
        value: {
          type: 'POSTGRESQL',
          name: 'Production PostgreSQL',
          config: {
            type: 'POSTGRESQL',
            required: {
              host: 'localhost',
              port: 5432,
            },
            masked: {
              username: 'postgres',
              password: 'test',
            },
            optional: {
              scope: {
                database: 'postgres',
              },
            },
            sampling: {
              strategy: 'RANDOM',
              limit: 20,
            },
          },
        },
      },
      mysql: {
        summary: 'MySQL Source',
        value: {
          type: 'MYSQL',
          name: 'Production MySQL',
          config: {
            type: 'MYSQL',
            required: {
              host: 'localhost',
              port: 3306,
            },
            masked: {
              username: 'root',
              password: 'example',
            },
            optional: {
              scope: {
                database: 'app_db',
              },
            },
            sampling: {
              strategy: 'RANDOM',
              limit: 20,
            },
          },
        },
      },
      confluence: {
        summary: 'Confluence Source',
        value: {
          type: 'CONFLUENCE',
          name: 'Engineering Confluence',
          config: {
            type: 'CONFLUENCE',
            required: {
              base_url: 'https://your-domain.atlassian.net',
              account_email: 'user@example.com',
            },
            masked: {
              api_token: 'atlassian-api-token',
            },
            optional: {
              scope: {
                spaces: {
                  keys: ['ENG'],
                  status: 'current',
                },
              },
              content: {
                include_attachments: true,
                include_footer_comments: true,
                include_inline_comments: true,
              },
            },
            sampling: {
              strategy: 'LATEST',
              limit: 50,
            },
          },
        },
      },
      jira: {
        summary: 'Jira Source',
        value: {
          type: 'JIRA',
          name: 'Platform Jira',
          config: {
            type: 'JIRA',
            required: {
              base_url: 'https://your-domain.atlassian.net',
              account_email: 'user@example.com',
            },
            masked: {
              api_token: 'atlassian-api-token',
            },
            optional: {
              scope: {
                project_keys: ['PLAT'],
                jql: 'statusCategory != Done',
              },
              content: {
                include_comments: true,
                include_attachments: true,
              },
            },
            sampling: {
              strategy: 'LATEST',
              limit: 100,
            },
          },
        },
      },
      servicedesk: {
        summary: 'Service Desk Source',
        value: {
          type: 'SERVICEDESK',
          name: 'Support Service Desk',
          config: {
            type: 'SERVICEDESK',
            required: {
              base_url: 'https://your-domain.atlassian.net',
              account_email: 'user@example.com',
            },
            masked: {
              api_token: 'atlassian-api-token',
            },
            optional: {
              scope: {
                service_desk_ids: [1],
                request_status: 'OPEN_REQUESTS',
              },
              content: {
                include_comments: true,
                include_attachments: true,
              },
            },
            sampling: {
              strategy: 'LATEST',
              limit: 100,
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Source successfully created',
    type: SourceResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request - validation failed',
  })
  async createSource(
    @Body() createSourceDto: CreateSourceDto,
  ): Promise<SourceModel> {
    // Validate input against schemas
    const normalizedConfig = this.validationService.validate(
      String(createSourceDto.type),
      createSourceDto.config,
    );
    const normalizedConfigRecord =
      normalizedConfig && typeof normalizedConfig === 'object'
        ? normalizedConfig
        : {};
    await this.customDetectorsService.sanitizeSourceConfigDetectors(
      normalizedConfigRecord,
    );

    if (createSourceDto.storagePlaceId) {
      await this.storage.assertUsable(
        createSourceDto.storagePlaceId,
        'uploads',
      );
    }

    return createScheduledSource(
      {
        createSource: () =>
          this.sourceService.createFromConfig({
            ...createSourceDto,
            config: normalizedConfigRecord,
          }),
        deleteSource: (id) => this.sourceService.deleteSource({ id }),
        fetchSource: (id) => this.sourceService.source({ id }),
        upsertSchedule: (id, cron, tz) =>
          this.schedulerService.upsertSchedule(id, cron, tz),
      },
      createSourceDto,
    );
  }

  @Get()
  @ApiOperation({
    summary: 'List all data sources',
    description: 'Retrieve a list of all registered data sources',
  })
  @ApiResponse({
    status: 200,
    description: 'List of sources',
    type: [SourceResponseDto],
  })
  async listSources(): Promise<SourceModel[]> {
    return this.sourceService.sources({});
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get source by ID',
    description:
      'Retrieve detailed information about a specific data source.\n\n' +
      "A CUSTOM source's notebook cells are NOT inlined by default: the whole " +
      'program is many kilobytes and blows a response budget for a caller that ' +
      'wanted the variables. `config.required.notebook` comes back as ' +
      '`{ revision, cellCount, cellsOmitted: true }`. Pass `?include=notebook` ' +
      'for the cells, or use GET /sources/{id}/notebook, which is what the ' +
      'editor uses.',
  })
  @ApiParam({
    name: 'id',
    description: 'Source unique identifier',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiQuery({
    name: 'include',
    required: false,
    description:
      "Comma-separated extras to inline. Only 'notebook' is recognised.",
    example: 'notebook',
  })
  @ApiResponse({
    status: 200,
    description: 'Source details',
    type: SourceResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Source not found' })
  async getSource(
    @Param('id') id: string,
    @Query('include') include?: string,
  ): Promise<SourceModel> {
    const source = await this.sourceService.source({ id });
    if (!source) {
      throw new NotFoundException(`Source with ID ${id} not found`);
    }
    const wanted = new Set(
      (include ?? '')
        .split(',')
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean),
    );
    return wanted.has('notebook') ? source : summarizeNotebook(source);
  }

  @Put(':id')
  @ApiOperation({
    summary: 'Update a data source',
    description:
      'Update the configuration and/or name of an existing data source',
  })
  @ApiParam({
    name: 'id',
    description: 'Source unique identifier',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiBody({
    type: UpdateSourceDto,
    examples: {
      updateConfig: {
        summary: 'Update source configuration',
        value: {
          config: {
            type: 'CONFLUENCE',
            required: {
              base_url: 'https://updated-domain.atlassian.net',
              account_email: 'bot@your-company.com',
            },
            masked: {
              api_token: 'updated-api-token',
            },
            optional: {
              content: {
                include_attachments: false,
              },
            },
            sampling: {
              strategy: 'RANDOM',
              limit: 25,
            },
          },
        },
      },
      updateName: {
        summary: 'Update source name only',
        value: {
          name: 'Updated Source Name',
        },
      },
      updateBoth: {
        summary: 'Update both name and config',
        value: {
          name: 'Updated Source Name',
          config: {
            type: 'CONFLUENCE',
            required: {
              base_url: 'https://updated-domain.atlassian.net',
              account_email: 'bot@your-company.com',
            },
            masked: {
              api_token: 'updated-api-token',
            },
            sampling: {
              strategy: 'RANDOM',
              limit: 25,
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Source successfully updated',
    type: SourceResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request - validation failed',
  })
  @ApiResponse({ status: 404, description: 'Source not found' })
  async updateSource(
    @Param('id') id: string,
    @Body() updateSourceDto: UpdateSourceDto,
  ): Promise<SourceModel> {
    const source = await this.sourceService.source({ id });
    if (!source) {
      throw new NotFoundException(`Source with ID ${id} not found`);
    }

    const { storagePlaceId } = updateSourceDto;
    if (storagePlaceId && storagePlaceId !== source.storagePlaceId) {
      await this.storage.assertUsable(storagePlaceId, 'uploads');
    }

    // Validate config if provided
    let normalizedConfig = updateSourceDto.config;
    let normalizedConfigRecord: Record<string, unknown> | undefined;
    if (updateSourceDto.config) {
      // A read of this source returns the notebook as
      // `{ revision, cellCount, cellsOmitted: true }` rather than its cells, so
      // the obvious read-modify-write — GET, change a variable, PUT — sent that
      // summary back and was rejected by the schema. Slimming the read without
      // this made every config round trip fail, which is worse than the payload
      // it saved. The marker means "the notebook is unchanged", so the stored
      // cells are restored before validation.
      normalizedConfig = restoreOmittedNotebook(
        updateSourceDto.config,
        source.config,
      );
      const sourceType = updateSourceDto.type || source.type;
      normalizedConfig = this.validationService.validate(
        String(sourceType),
        normalizedConfig,
      );
      normalizedConfigRecord =
        normalizedConfig && typeof normalizedConfig === 'object'
          ? (normalizedConfig as Record<string, unknown>)
          : {};
      await this.customDetectorsService.sanitizeSourceConfigDetectors(
        normalizedConfigRecord,
      );
    }

    // Validate cron expression up-front before any mutations
    if (updateSourceDto.scheduleEnabled === true) {
      requireEnabledCron(updateSourceDto.scheduleCron);
    }

    let updated: SourceModel;
    let scheduleUpdated: boolean;

    try {
      // Update source first and compensate if schedule mutation fails.
      updated = await this.sourceService.updateFromConfig(id, {
        ...updateSourceDto,
        config: normalizedConfigRecord ?? normalizedConfig,
      });

      scheduleUpdated = await this.applySchedule(id, updateSourceDto);
    } catch (error) {
      await this.sourceService.updateSource({
        where: { id },
        data: {
          name: source.name,
          type: source.type,
          config: source.config as Prisma.InputJsonValue,
          ...(storagePlaceId === undefined
            ? {}
            : {
                storagePlace: source.storagePlaceId
                  ? { connect: { id: source.storagePlaceId } }
                  : { disconnect: true },
              }),
        },
      });
      throw error;
    }

    // Re-fetch so the response reflects the schedule update
    if (scheduleUpdated) {
      const refreshed = await this.sourceService.source({ id });
      return refreshed ?? updated;
    }

    return updated;
  }

  /**
   * Apply a fixed cron schedule change (enable or disable). Returns whether
   * anything about the schedule changed (the caller re-reads the source when it did).
   */
  private async applySchedule(
    sourceId: string,
    dto: ScheduleInput,
  ): Promise<boolean> {
    if (dto.scheduleEnabled === true) {
      const cron = requireEnabledCron(dto.scheduleCron);
      await this.schedulerService.upsertSchedule(
        sourceId,
        cron,
        dto.scheduleTimezone ?? DEFAULT_SCHEDULE_TIMEZONE,
      );
      return true;
    }

    if (dto.scheduleEnabled === false) {
      await this.schedulerService.removeSchedule(sourceId);
      return true;
    }

    return false;
  }

  @BlockWhenPaused()
  @Post(':id/test')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Test source connection',
    description:
      'Runs a lightweight CLI connection test for the specified source.',
  })
  @ApiParam({
    name: 'id',
    description: 'Source unique identifier',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiResponse({
    status: 200,
    description: 'Connection test completed',
    type: TestConnectionResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Source not found',
  })
  async testConnection(
    @Param('id') id: string,
  ): Promise<TestConnectionResponseDto> {
    await this.sourceFilesService.assertHasFiles(id);
    const result = await this.cliRunnerService.testConnection(id);
    return result as TestConnectionResponseDto;
  }

  @BlockWhenPaused()
  @Post(':id/test/async')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Start a source connection test without waiting for it',
    description:
      'Returns immediately with status RUNNING; poll GET /sources/{id}/test for the answer. Use this rather than POST /sources/{id}/test wherever the test may be slow to start: on Kubernetes the test pod queues behind running scans, and one measured test returned after 422.5 s of which 3 s was the test itself. A second call while a test is already running joins that test instead of starting another.',
  })
  @ApiParam({ name: 'id', description: 'Source unique identifier' })
  @ApiResponse({
    status: 202,
    description: 'Connection test started (or already running)',
    type: ConnectionTestStatusDto,
  })
  @ApiResponse({ status: 404, description: 'Source not found' })
  async startConnectionTest(
    @Param('id') id: string,
  ): Promise<ConnectionTestStatusDto> {
    await this.sourceFilesService.assertHasFiles(id);
    return this.cliRunnerService.startConnectionTest(id, 'api');
  }

  @Get(':id/test')
  @ApiOperation({
    summary: 'The result of the last connection test',
    description:
      'RUNNING while a test started by POST /sources/{id}/test/async is still going. Includes live log lines while running. Null when the source has never been tested.',
  })
  @ApiParam({ name: 'id', description: 'Source unique identifier' })
  @ApiResponse({
    status: 200,
    description: 'The last connection test, or null',
    type: ConnectionTestStatusDto,
  })
  @ApiResponse({ status: 404, description: 'Source not found' })
  async getConnectionTest(
    @Param('id') id: string,
  ): Promise<ConnectionTestStatusDto | null> {
    return this.cliRunnerService.getConnectionTest(id);
  }

  @BlockWhenPaused()
  @Post(':id/test/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Hard-stop a running source connection test',
    description:
      'Kills the local CLI process or deletes the Kubernetes test Job for an in-flight connection test and records status CANCELLED.',
  })
  @ApiParam({ name: 'id', description: 'Source unique identifier' })
  @ApiResponse({
    status: 200,
    description: 'Connection test cancelled (or already finished)',
    type: ConnectionTestStatusDto,
  })
  @ApiResponse({ status: 404, description: 'Source not found' })
  async cancelConnectionTest(
    @Param('id') id: string,
  ): Promise<ConnectionTestStatusDto> {
    return this.cliRunnerService.cancelConnectionTest(id);
  }

  @BlockWhenPaused()
  @Requires('source.run')
  @Post(':id/runs')
  @ApiOperation({
    summary: 'Start a new ingestion run',
    description:
      'Initiate a new data ingestion run for the specified source. This creates a new run ID and sets the runner status to PENDING.',
  })
  @ApiParam({
    name: 'id',
    description: 'Source unique identifier',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiResponse({
    status: 200,
    description: 'Run started successfully',
    type: SourceResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Source not found' })
  async startRun(@Param('id') id: string): Promise<SourceModel> {
    const source = await this.sourceService.source({ id });
    if (!source) {
      throw new NotFoundException(`Source with ID ${id} not found`);
    }
    await this.sourceFilesService.assertHasFiles(id);
    await this.cliRunnerService.startRun(id);

    const updatedSource = await this.sourceService.source({ id });
    if (!updatedSource) {
      throw new NotFoundException(`Source with ID ${id} not found`);
    }

    return updatedSource;
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Update runner status',
    description:
      'Compatibility wrapper that updates the current runner for a source. Only terminal statuses are allowed.',
  })
  @ApiParam({
    name: 'id',
    description: 'Source unique identifier',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['COMPLETED', 'ERROR'],
          example: 'COMPLETED',
        },
      },
      required: ['status'],
    },
    examples: {
      running: {
        summary: 'Set to running',
        value: { status: 'RUNNING' },
      },
      completed: {
        summary: 'Mark as completed',
        value: { status: 'COMPLETED' },
      },
      error: {
        summary: 'Mark as error',
        value: { status: 'ERROR' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Status updated successfully',
    type: SourceResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid status value' })
  @ApiResponse({ status: 404, description: 'Source not found' })
  async updateStatus(
    @Param('id') id: string,
    @Body() updateStatusDto: UpdateRunnerStatusDto,
  ): Promise<SourceModel> {
    const source = await this.sourceService.source({ id });
    if (!source) {
      throw new NotFoundException(`Source with ID ${id} not found`);
    }

    const { status } = updateStatusDto;
    if (status !== RunnerStatus.COMPLETED && status !== RunnerStatus.ERROR) {
      throw new BadRequestException(
        `Invalid status: ${status}. Must be one of: ${RunnerStatus.COMPLETED}, ${RunnerStatus.ERROR}`,
      );
    }

    if (!source.currentRunnerId) {
      throw new BadRequestException(
        `Source ${id} does not have an active runner to update`,
      );
    }

    await this.cliRunnerService.updateRunnerStatus(
      source.currentRunnerId,
      status,
    );

    const updatedSource = await this.sourceService.source({ id });
    if (!updatedSource) {
      throw new NotFoundException(`Source with ID ${id} not found`);
    }

    return updatedSource;
  }

  @Get(':id/schedule')
  @ApiOperation({
    summary: 'Get source schedule',
    description:
      'Retrieve the current cron schedule settings for a data source.',
  })
  @ApiParam({
    name: 'id',
    description: 'Source unique identifier',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiResponse({
    status: 200,
    description: 'Schedule details',
    schema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', example: true },
        cron: { type: 'string', example: '0 2 * * *', nullable: true },
        timezone: { type: 'string', example: 'UTC', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Source not found' })
  async getSchedule(@Param('id') id: string): Promise<{
    enabled: boolean;
    cron: string | null;
    timezone: string | null;
  }> {
    const source = await this.sourceService.source({ id });
    if (!source) {
      throw new NotFoundException(`Source with ID ${id} not found`);
    }
    return this.schedulerService.getSchedule(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete a data source',
    description:
      'Permanently delete a data source and all its associated data. Refused for a ' +
      'governed source: one with an owner, or with assets that have one.',
  })
  @ApiParam({
    name: 'id',
    description: 'Source unique identifier',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiResponse({
    status: 204,
    description: 'Source successfully deleted',
  })
  @ApiResponse({
    status: 404,
    description: 'Source not found',
  })
  @ApiResponse({
    status: 409,
    description: 'The source or some of its assets have an owner (governed)',
  })
  async deleteSource(@Param('id') id: string): Promise<void> {
    const source = await this.sourceService.source({ id });
    if (!source) {
      throw new NotFoundException(`Source with ID ${id} not found`);
    }

    await this.sourceService.assertSourceDeletable(id);
    await this.schedulerService.removeSchedule(id);
    await this.sourceService.deleteSource({ id });
  }

  @Requires('source.purge')
  @Delete(':id/findings')
  @ApiOperation({
    summary: 'Purge all findings of a data source',
    description:
      'Permanently delete every finding of the source (all statuses, including resolved and false-positive). ' +
      'Incident evidence snapshots survive; correlation fingerprints are recomputed in the background. Irreversible.',
  })
  @ApiParam({
    name: 'id',
    description: 'Source unique identifier',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiResponse({
    status: 200,
    description: 'Findings purged; returns the number of deleted findings',
  })
  @ApiResponse({
    status: 404,
    description: 'Source not found',
  })
  async purgeFindings(
    @Param('id') id: string,
  ): Promise<{ purgedFindings: number }> {
    return this.sourceService.purgeFindings(id);
  }

  @Requires('source.purge')
  @Delete(':id/assets')
  @ApiOperation({
    summary: "Retire a source's assets — all of them, or a named subset",
    description:
      'Permanently delete assets of the source, along with their findings, extractions, ' +
      'correlation values, signatures and chunks (all cascade via FK). Correlation fingerprints ' +
      'are recomputed in the background. Irreversible. Governed assets (an owner on them or ' +
      'their source) and assets a person tagged are never purged: they are kept and counted in ' +
      'keptGoverned.\n\n' +
      'With no query parameters this deletes EVERY asset of the source. The optional predicate ' +
      'exists for the case a scan can never resolve on its own: when a connector narrows its ' +
      'scope (one source split into two), the assets it used to produce stay behind forever, ' +
      'because retirement requires a run that covered the whole scope and found them gone — and ' +
      'a rotating-sample connector never has one. Pass dryRun=true first to see what a predicate ' +
      'would take with it.',
  })
  @ApiParam({
    name: 'id',
    description: 'Source unique identifier',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiQuery({
    name: 'externalIdPrefix',
    required: false,
    description:
      "Connector-assigned id prefix (metadata.external_id), e.g. 'fin-'.",
  })
  @ApiQuery({
    name: 'assetKind',
    required: false,
    description: 'Catalog kind: record | document | page | file | table.',
  })
  @ApiQuery({ name: 'namePrefix', required: false })
  @ApiQuery({ name: 'urnPrefix', required: false })
  @ApiQuery({
    name: 'notScannedSince',
    required: false,
    description:
      'ISO-8601 timestamp; matches assets last discovered before it (falling back to lastScannedAt when lastDiscoveredAt is empty).',
  })
  @ApiQuery({
    name: 'dryRun',
    required: false,
    description: 'Report what matches and delete nothing.',
  })
  @ApiResponse({
    status: 200,
    description:
      'What was deleted (or would be), plus the predicate the server understood',
    type: PurgeSourceAssetsResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Source not found',
  })
  async purgeAssets(
    @Param('id') id: string,
    @Query() query: Record<string, string | undefined>,
  ): Promise<PurgeSourceAssetsResponseDto> {
    // Query strings arrive untyped and there is no global ValidationPipe, so
    // an unrecognised parameter would otherwise be silently ignored — and a
    // silently ignored predicate on a delete means deleting the whole source.
    const allowed = new Set([
      'externalIdPrefix',
      'assetKind',
      'namePrefix',
      'urnPrefix',
      'notScannedSince',
      'dryRun',
    ]);
    const unknown = Object.keys(query ?? {}).filter((k) => !allowed.has(k));
    if (unknown.length > 0) {
      throw new BadRequestException(
        `Unknown purge filter(s): ${unknown.join(', ')}. ` +
          `Supported: ${[...allowed].join(', ')}.`,
      );
    }

    return this.sourceService.purgeAssets(id, {
      externalIdPrefix: query?.externalIdPrefix,
      assetKind: query?.assetKind,
      namePrefix: query?.namePrefix,
      urnPrefix: query?.urnPrefix,
      notScannedSince: query?.notScannedSince,
      dryRun: query?.dryRun === 'true' || (query?.dryRun as unknown) === true,
    });
  }
}

@ReadsOnly()
@ReadOnlyEndpoint()
@UseInterceptors(SourceConfigInterceptor)
@AccessArea({ view: 'source.view', change: 'source.manage' })
@Controller('search/sources')
@ApiTags('Sources')
export class SearchSourcesController {
  constructor(private readonly sourceService: SourceService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Search data sources',
    description:
      'Paginated search over data sources with optional filters. Returns source details with the latest runner summary and aggregate totals (total, healthy, errors, running).',
  })
  @ApiBody({ type: SearchSourcesRequestDto })
  @ApiResponse({
    status: 200,
    description: 'Paginated list of sources with totals',
    type: SearchSourcesResponseDto,
  })
  async searchSources(
    @Body() request: SearchSourcesRequestDto,
  ): Promise<SearchSourcesResponseDto> {
    return this.sourceService.searchSources(request);
  }
}
