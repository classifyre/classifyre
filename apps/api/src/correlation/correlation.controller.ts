import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CorrelationService } from './correlation.service';
import { DuplicatesFinderAgentService } from './duplicates-finder-agent.service';
import { PairExplanationService } from './pair-explanation.service';
import { AssetPairResponseDto } from '../dto/correlation-pair.dto';
import { BlockWhenPaused } from '../namespace/block-when-paused.decorator';
import {
  AddExclusionDto,
  CaseActionRequestDto,
  CaseActionResponseDto,
  CorrelationConfigResponseDto,
  CorrelationGraphResponseDto,
  CorrelationStatusResponseDto,
  RecomputeCorrelationResponseDto,
  ScheduleCorrelationResponseDto,
  UpdateCorrelationConfigDto,
  ValueOccurrencesResponseDto,
} from '../dto/correlation.dto';
import { AccessArea, Requires } from '../identity/access.decorators';

@ApiTags('correlation')
@AccessArea({ view: 'asset.view', change: 'correlation.manage' })
@Controller()
export class CorrelationController {
  constructor(
    private readonly correlation: CorrelationService,
    private readonly duplicatesFinder: DuplicatesFinderAgentService,
    private readonly pairs: PairExplanationService,
  ) {}

  @Get('correlation/graph')
  @ApiOperation({
    summary:
      'Correlation ("evidence fingerprints") graph for ONE asset or ONE source',
    description:
      'Always scoped. The unscoped whole-corpus graph was removed along with the canvas it fed: it assembled every cluster in the namespace on every request, which is what made the fingerprints page slow. Explore draws matching pairs across the workspace, bounded.',
  })
  @ApiQuery({
    name: 'assetId',
    required: false,
    description: "Scope to one asset's identity cluster",
  })
  @ApiQuery({
    name: 'sourceId',
    required: false,
    description: 'Scope to clusters touching this source (external flagged)',
  })
  @ApiResponse({ status: 200, type: CorrelationGraphResponseDto })
  async graph(
    @Query('assetId') assetId?: string,
    @Query('sourceId') sourceId?: string,
  ): Promise<CorrelationGraphResponseDto> {
    if (assetId) return this.correlation.buildGraph({ assetId });
    if (sourceId) return this.correlation.buildGraph({ sourceId });
    throw new BadRequestException(
      'assetId or sourceId is required — there is no unscoped correlation graph.',
    );
  }

  @Get('correlation/pairs/:aId/:bId')
  @ApiOperation({
    summary: 'Why two assets match: the score, its breakdown, their lineage',
  })
  @ApiResponse({ status: 200, type: AssetPairResponseDto })
  @ApiResponse({ status: 404, description: 'The two assets do not match' })
  async pair(
    @Param('aId') aId: string,
    @Param('bId') bId: string,
  ): Promise<AssetPairResponseDto> {
    return this.pairs.explain(aId, bId);
  }

  @Get('correlation/status')
  @ApiOperation({
    summary: 'How many duplicates there are and when they were last checked',
  })
  @ApiResponse({ status: 200, type: CorrelationStatusResponseDto })
  async status(): Promise<CorrelationStatusResponseDto> {
    return this.correlation.getStatus();
  }

  @BlockWhenPaused()
  @Post('correlation/recompute')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Check every asset for duplicates again, in the background',
  })
  @ApiResponse({ status: 200, type: ScheduleCorrelationResponseDto })
  @ApiResponse({
    status: 409,
    description: 'Duplicate detection is turned off for this workspace',
  })
  async recomputeAll(): Promise<ScheduleCorrelationResponseDto> {
    await this.correlation.assertEnabled();
    return {
      scheduled: await this.correlation.scheduleFullRecompute(
        'manual duplicate check',
        true,
      ),
    };
  }

  @Get('correlation/config')
  @ApiOperation({
    summary:
      'Duplicate settings: what counts as a match, thresholds, label weights',
  })
  @ApiResponse({ status: 200, type: CorrelationConfigResponseDto })
  async getConfig(): Promise<CorrelationConfigResponseDto> {
    return this.correlation.getConfig();
  }

  @Put('correlation/config')
  @ApiOperation({
    summary: 'Update duplicate settings and schedule a full recompute',
  })
  @ApiResponse({ status: 200, type: CorrelationConfigResponseDto })
  async updateConfig(
    @Body() dto: UpdateCorrelationConfigDto,
  ): Promise<CorrelationConfigResponseDto> {
    const config = await this.correlation.saveConfig(dto);
    // saveConfig deliberately leaves scheduling to its caller, and this caller
    // never did: new weights waited for the next scan's incremental recompute,
    // which re-scores only the assets that scan touched (GENESIS field report P6).
    await this.correlation.scheduleFullRecompute('correlation config updated');
    return config;
  }

  @Post('correlation/exclusions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add an exclusion rule (ignore noisy values) and recompute',
  })
  @ApiResponse({ status: 200, type: CorrelationConfigResponseDto })
  async addExclusion(
    @Body() dto: AddExclusionDto,
  ): Promise<CorrelationConfigResponseDto> {
    const config = await this.correlation.addExclusion({
      mode: dto.mode,
      label: dto.label ?? null,
      value: dto.value ?? null,
    });
    await this.correlation.scheduleFullRecompute('correlation exclusion added');
    return config;
  }

  @Delete('correlation/exclusions/:id')
  @ApiOperation({ summary: 'Remove an exclusion rule and recompute' })
  @ApiResponse({ status: 200, type: CorrelationConfigResponseDto })
  async removeExclusion(
    @Param('id') id: string,
  ): Promise<CorrelationConfigResponseDto> {
    const config = await this.correlation.removeExclusion(id);
    await this.correlation.scheduleFullRecompute(
      'correlation exclusion removed',
    );
    return config;
  }

  @Requires('case.edit')
  @Post('correlation/case-action')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Create an incident (or add to one) from assets selected in the fingerprints graph',
  })
  @ApiResponse({ status: 200, type: CaseActionResponseDto })
  async caseAction(
    @Body() dto: CaseActionRequestDto,
  ): Promise<CaseActionResponseDto> {
    return this.duplicatesFinder.runCaseAction({
      assetIds: dto.assetIds ?? [],
      caseId: dto.caseId ?? null,
      title: dto.title ?? null,
      description: dto.description ?? null,
      severity: dto.severity ?? null,
      attachFindings: dto.attachFindings ?? false,
    });
  }

  @BlockWhenPaused()
  @Post('assets/:id/recompute-correlation')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Recompute correlation for a single asset (on demand)',
  })
  @ApiResponse({ status: 200, type: RecomputeCorrelationResponseDto })
  @ApiResponse({
    status: 409,
    description: 'Duplicate detection is turned off for this workspace',
  })
  async recompute(
    @Param('id') id: string,
  ): Promise<RecomputeCorrelationResponseDto> {
    const s = await this.correlation.recomputeForAsset(id);
    return {
      assetsProcessed: s.assetsProcessed,
      valuesIndexed: s.valuesIndexed,
      relatedPairs: s.relatedPairs,
      duplicatePairs: s.duplicatePairs,
      clustersTouched: s.clustersTouched,
    };
  }

  @Requires('finding.view')
  @Get('findings/occurrences')
  @ApiOperation({
    summary: 'Where else a normalized finding value appears (reverse index)',
  })
  @ApiQuery({ name: 'label', required: false })
  @ApiQuery({ name: 'value', required: false })
  @ApiQuery({ name: 'valueHash', required: false })
  @ApiResponse({ status: 200, type: ValueOccurrencesResponseDto })
  async occurrences(
    @Query('label') label?: string,
    @Query('value') value?: string,
    @Query('valueHash') valueHash?: string,
  ): Promise<ValueOccurrencesResponseDto> {
    return this.correlation.getValueOccurrences({ label, value, valueHash });
  }
}
