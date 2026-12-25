import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { EmbeddingService } from './embedding.service';
import {
  BoilerplateClusterDto,
  BoilerplateClustersQueryDto,
  EmbeddingCollectionPlanDto,
  EmbeddingRecalibrateResponseDto,
  EmbeddingReindexResponseDto,
  EmbeddingStatusResponseDto,
  GlobalBoilerplateClustersQueryDto,
  PutAssetChunksDto,
  SimilarFindingDto,
  SimilarFindingsQueryDto,
} from './dto/embedding.dto';
import { EmbeddingQueueService } from './embedding-queue.service';
import { InternalOnly } from '../internal-only.decorator';
import { AiProviderConfigService } from '../ai-provider-config.service';
import type { AiProviderConfigResponseDto } from '../dto/ai-provider-config.dto';
import {
  EmbeddingSettingsService,
  SPACE_DEFINING_FIELDS,
  type ResolvedEmbeddingConfig,
} from './embedding-settings.service';
import { EmbeddingStatsService } from './embedding-stats.service';
import {
  MEDIA_COLLECTION,
  mediaCollectionFingerprint,
  mediaScanCacheKey,
} from './embedding-modality';
import { LOCAL_EMBEDDING_MODELS } from './embedding-local-models';
import { EmbeddingRebuildService } from './embedding-rebuild.service';
import { BlockWhenPaused } from '../namespace/block-when-paused.decorator';
import { featureOffMessage } from '../maintenance/workspace-features.constants';
import {
  EmbeddingRebuildResponseDto,
  EmbeddingSettingsResponseDto,
  EmbeddingSettingValueDto,
  UpdateEmbeddingSettingsDto,
  UpdateEmbeddingSettingsResponseDto,
} from './dto/embedding-settings.dto';
import { AccessArea, Requires } from '../identity/access.decorators';

/**
 * Knobs the settings page exposes. Deliberately narrower than
 * ResolvedEmbeddingConfig: cacheDir, localModelPath and the queue-internal
 * pacing values are deployment concerns (a path inside a container, a pg-boss
 * fetch-size trade-off) that no workspace should be retuning from a browser.
 */
const EXPOSED_FIELDS = [
  'enabled',
  'provider',
  'model',
  'revision',
  'dimensions',
  'pooling',
  'normalize',
  'batchSize',
  'workerConcurrency',
  'maxParallelCalls',
  'intraOpThreads',
  'dtype',
  'device',
  'autoBackfill',
  'embedImages',
  'embedAudio',
  'hnswM',
  'hnswEfConstruction',
  'hnswEfSearch',
] as const satisfies readonly (keyof ResolvedEmbeddingConfig)[];

@ApiTags('embeddings')
@AccessArea({ view: 'workspace.view', change: 'workspace.settings' })
@Controller()
export class EmbeddingController {
  constructor(
    private readonly embeddings: EmbeddingService,
    private readonly queue: EmbeddingQueueService,
    private readonly settings: EmbeddingSettingsService,
    private readonly stats: EmbeddingStatsService,
    private readonly rebuilds: EmbeddingRebuildService,
    private readonly aiProviders: AiProviderConfigService,
  ) {}

  @Get('embeddings/settings')
  @ApiOperation({
    summary:
      'Embedding configuration for this workspace, the deployment defaults behind it, and corpus size',
  })
  @ApiOkResponse({ type: EmbeddingSettingsResponseDto })
  async getSettings(): Promise<EmbeddingSettingsResponseDto> {
    return this.describeSettings();
  }

  @Put('embeddings/settings')
  @ApiOperation({
    summary:
      'Change embedding configuration; redefining the vector space purges the corpus and re-embeds it',
  })
  @ApiOkResponse({ type: UpdateEmbeddingSettingsResponseDto })
  async updateSettings(
    @Body() dto: UpdateEmbeddingSettingsDto,
  ): Promise<UpdateEmbeddingSettingsResponseDto> {
    const before = await this.settings.resolve();
    const { requiresRebuild, changedFields } = await this.settings.update(dto);
    // Pictures switched off, or a move to a model that cannot see: what was
    // stored for them goes. Switched on, or a move to one that can: scans go
    // back for the pictures they already passed.
    await this.embeddings.applyMediaChange(
      before.mediaModalities,
      (await this.settings.resolve()).mediaModalities,
    );

    // Started here rather than left to the operator: a workspace whose stored
    // vectors no longer match its configuration would keep answering searches
    // with distances that mean nothing. There is no useful state between the
    // two configurations, so the change and the rebuild are one action.
    let rebuildStarted = false;
    if (requiresRebuild) {
      rebuildStarted = this.rebuilds.start(
        `Configuration changed: ${changedFields.join(', ')}`,
      ).started;
    }

    return {
      settings: await this.describeSettings(),
      rebuildStarted,
      changedFields,
    };
  }

  @BlockWhenPaused()
  @Post('embeddings/rebuild')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Purge every stored vector for this workspace and re-embed the corpus from scratch',
  })
  @ApiAcceptedResponse({ type: EmbeddingRebuildResponseDto })
  @ApiConflictResponse({ description: 'Embeddings are turned off' })
  async rebuild(): Promise<EmbeddingRebuildResponseDto> {
    await this.assertEnabled();
    return this.rebuilds.start('Requested from the settings page');
  }

  /** 409 for work that only makes sense while embeddings are on. */
  private async assertEnabled(): Promise<void> {
    if (!(await this.settings.enabledNow())) {
      throw new ConflictException(featureOffMessage('embeddings'));
    }
  }

  private async describeSettings(): Promise<EmbeddingSettingsResponseDto> {
    const [effective, overrides, providers] = await Promise.all([
      this.settings.resolve(),
      this.settings.overrides(),
      // Annotated so the fallback does not widen the tuple element to
      // `AiProviderConfigResponseDto[] | never[]`, which collapses the
      // `.filter()` callback parameter to `never`.
      this.aiProviders.list().catch((): AiProviderConfigResponseDto[] => []),
    ]);
    const defaults = this.settings.deploymentDefaults();
    const space = effective.enabled
      ? await this.embeddings.configuredSpace().catch(() => null)
      : null;
    const stats = await this.stats.collect(space?.id);

    const fields: Record<string, EmbeddingSettingValueDto> = {};
    for (const field of EXPOSED_FIELDS) {
      fields[field] = {
        value: effective[field],
        deploymentDefault: defaults[field],
        overridden:
          overrides != null &&
          (overrides as Record<string, unknown>)[field] !== null &&
          (overrides as Record<string, unknown>)[field] !== undefined,
      };
    }

    return {
      enabled: effective.enabled,
      disabledMode: effective.enabled
        ? null
        : (effective.disabledMode ?? 'kept'),
      provider: effective.provider,
      model: effective.model,
      revision: effective.revision,
      dimensions: effective.dimensions,
      pooling: effective.pooling,
      normalize: effective.normalize,
      batchSize: effective.batchSize,
      workerConcurrency: effective.workerConcurrency,
      maxParallelCalls: effective.maxParallelCalls,
      intraOpThreads: effective.intraOpThreads,
      dtype: effective.dtype,
      device: effective.device,
      autoBackfill: effective.autoBackfill,
      embedImages: effective.embedImages,
      embedAudio: effective.embedAudio,
      supportedMedia: effective.supportedMedia,
      mediaModalities: effective.mediaModalities,
      mediaFormat: effective.mediaFormat ?? null,
      localModels: LOCAL_EMBEDDING_MODELS.map((model) => ({
        id: model.id,
        label: model.label,
        dimensions: model.dimensions,
        pooling: model.pooling,
        mediaModalities: [...model.mediaModalities],
        aliases: [...(model.aliases ?? [])],
        downloadMb: model.downloadMb ?? null,
      })),
      hnswM: effective.hnswM,
      hnswEfConstruction: effective.hnswEfConstruction,
      hnswEfSearch: effective.hnswEfSearch,
      aiProviderConfigId: effective.aiProviderConfigId ?? null,
      allowRemoteModels: effective.allowRemoteModels,
      fields,
      // Only providers marked as serving embeddings. Chat completions and
      // embeddings are separate endpoints with separate model names, so
      // offering every saved provider here would mostly offer choices that
      // fail on the first batch. The currently bound provider is kept in the
      // list even if the flag was cleared later, so the page can still show
      // what is in force rather than rendering an empty selector.
      aiProviders: providers
        .filter(
          (provider) =>
            provider.supportsEmbedding ||
            provider.id === effective.aiProviderConfigId,
        )
        .map((provider) => ({
          id: provider.id,
          name: provider.name,
          provider: provider.provider,
          baseUrl: provider.baseUrl ?? null,
          hasApiKey: provider.hasApiKey,
          supportsEmbedding: provider.supportsEmbedding,
          embeddingModalities: provider.embeddingModalities ?? [],
          embeddingMediaFormat: provider.embeddingMediaFormat ?? null,
        })),
      // `enabled` is not a trigger any more: turning embeddings off keeps or
      // deletes the corpus by explicit choice (Settings → Cleanup), and on
      // resumes into the same space.
      rebuildTriggerFields: [...SPACE_DEFINING_FIELDS],
      stats,
      rebuildRunning: this.rebuilds.isRunning(),
      rebuildStartedAt: overrides?.rebuildStartedAt?.toISOString() ?? null,
      rebuildCompletedAt: overrides?.rebuildCompletedAt?.toISOString() ?? null,
      rebuildError: overrides?.rebuildError ?? null,
      rebuildReason: overrides?.rebuildReason ?? null,
    };
  }

  @Get('embeddings/status')
  @ApiOperation({ summary: 'Get semantic storage and search capability' })
  @ApiOkResponse({ type: EmbeddingStatusResponseDto })
  async status() {
    const [storage, queue] = await Promise.all([
      this.embeddings.status(),
      this.queue.status(),
    ]);
    return { ...storage, ...queue };
  }

  @BlockWhenPaused()
  @Post('embeddings/reindex')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Reconcile stored findings and asset chunks into the configured embedding space',
  })
  @ApiAcceptedResponse({ type: EmbeddingReindexResponseDto })
  @ApiConflictResponse({ description: 'Embeddings are turned off' })
  async reindex(): Promise<EmbeddingReindexResponseDto> {
    await this.assertEnabled();
    return this.queue.startBackfill();
  }

  @InternalOnly()
  @Post('sources/:sourceId/embeddings/chunks')
  @ApiOperation({ summary: 'Store asset chunk-to-content mappings' })
  async chunks(
    @Param('sourceId') sourceId: string,
    @Body() dto: PutAssetChunksDto,
  ) {
    // After "turn off and delete" the corpus is meant to stay empty, so a
    // scan's chunks are acknowledged and dropped. Off as a pause keeps saving
    // them (only the embedding stops), because an asset whose chunks were
    // skipped is never sent again — the scan cache marks it done.
    if (!(await this.settings.collectsChunks())) {
      return { stored: 0, queued: 0 };
    }
    // Media is kept only for what this workspace embeds; anything else a scan
    // sent (one started before a setting changed) is dropped on arrival.
    const { mediaModalities } = await this.settings.resolve();
    const result = await this.embeddings.putChunks(
      sourceId,
      dto,
      mediaModalities,
    );
    this.queue.enqueue(result.contents);
    return { stored: result.stored, queued: result.contents.length };
  }

  @InternalOnly()
  @Get('embeddings/collection')
  @ApiOperation({
    summary:
      'What a scan should prepare for embedding in this workspace: text chunks, and which media in what form',
  })
  @ApiOkResponse({ type: EmbeddingCollectionPlanDto })
  async collection(): Promise<EmbeddingCollectionPlanDto> {
    const [chunks, cfg] = await Promise.all([
      this.settings.collectsChunks(),
      this.settings.resolve(),
    ]);
    // Nothing is prepared for a corpus that is meant to stay empty, and media
    // is only worth preparing while embeddings are on: unlike text, which is
    // kept through a pause so nothing has to be rescanned, a paused workspace
    // would be storing bytes for a model that is not running.
    const modalities = chunks && cfg.enabled ? cfg.mediaModalities : [];
    return {
      chunks,
      media: modalities.map((modality) => ({
        modality,
        ...MEDIA_COLLECTION[modality],
        cacheKey: mediaScanCacheKey(modality),
        fingerprint: mediaCollectionFingerprint(modality),
      })),
    };
  }

  @Requires('finding.view')
  @Get('findings/:findingId/similar')
  @ApiOperation({
    summary: 'Find semantically similar findings with ranking evidence',
  })
  @ApiOkResponse({ type: [SimilarFindingDto] })
  similar(
    @Param('findingId') findingId: string,
    @Query() query: SimilarFindingsQueryDto,
  ) {
    return this.embeddings.similarFindings(findingId, query.limit);
  }

  @Requires('asset.view')
  @Get('embeddings/boilerplate-clusters')
  @ApiOperation({
    summary:
      'Near-duplicate finding clusters across the corpus, optionally filtered to specific sources',
  })
  @ApiOkResponse({ type: [BoilerplateClusterDto] })
  boilerplateGlobal(@Query() query: GlobalBoilerplateClustersQueryDto) {
    return this.embeddings.boilerplateClusters({
      sourceIds:
        typeof query.sourceIds === 'string'
          ? [query.sourceIds]
          : query.sourceIds,
      threshold: query.threshold,
      limit: query.limit,
    });
  }

  @BlockWhenPaused()
  @Post('embeddings/recalibrate')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Schedule a full evidence-ranking recalibration pass (importance scores, outliers, near-duplicate groups)',
  })
  @ApiAcceptedResponse({ type: EmbeddingRecalibrateResponseDto })
  @ApiConflictResponse({ description: 'Embeddings are turned off' })
  async recalibrate(): Promise<EmbeddingRecalibrateResponseDto> {
    await this.assertEnabled();
    return { scheduled: await this.queue.scheduleRecalibration() };
  }

  @Requires('asset.view')
  @Get('sources/:sourceId/boilerplate-clusters')
  @ApiOperation({
    summary:
      'Near-duplicate finding clusters in a source (repeated boilerplate)',
  })
  @ApiOkResponse({ type: [BoilerplateClusterDto] })
  boilerplate(
    @Param('sourceId') sourceId: string,
    @Query() query: BoilerplateClustersQueryDto,
  ) {
    return this.embeddings.boilerplateClusters({
      sourceIds: [sourceId],
      threshold: query.threshold,
      limit: query.limit,
    });
  }
}
