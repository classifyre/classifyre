import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ReadsOnly } from '../reads-only.decorator';
import { ReadOnlyEndpoint } from '../db/read-only-endpoint.decorator';
import {
  ExploreColumnsRequestDto,
  ExploreColumnsResponseDto,
  ExploreNeighbourhoodRequestDto,
  ExploreNeighbourhoodResponseDto,
  ExplorePositionDto,
  ExploreStartersResponseDto,
  ExploreViewDto,
  SaveExploreViewDto,
  ExploreFindRequestDto,
  ExploreFindResponseDto,
  ExploreOverlayRequestDto,
  ExploreOverlayResponseDto,
  ExploreOverviewRequestDto,
  ExploreOverviewResponseDto,
} from './explore.dto';
import { ExploreOverlayService } from './explore-overlay.service';
import { ExploreOverviewService } from './explore-overview.service';
import { ExploreService } from './explore.service';
import { ExploreViewsService } from './explore-views.service';
import { AccessArea } from '../identity/access.decorators';

@ApiTags('explore')
@ApiExtraModels(ExplorePositionDto)
@AccessArea({ view: 'asset.view', change: 'asset.tag' })
@Controller('explore')
export class ExploreController {
  constructor(
    private readonly explore: ExploreService,
    private readonly views: ExploreViewsService,
    private readonly overviews: ExploreOverviewService,
    private readonly overlays: ExploreOverlayService,
  ) {}

  @ReadsOnly()
  @ReadOnlyEndpoint()
  @Post('overview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Every asset a filter matches, as a map',
    description:
      "The asset list's filter (the sections of POST /search/assets, without paging) as a map read one " +
      'level at a time: the sources, the schemas of a source, or the assets of a schema (`at`). ' +
      'Lineage is summed between the nodes shown, and what the level is linked to elsewhere comes along ' +
      'as an `outside` node. A large level has a node for its most connected part; `more` says how many ' +
      'have none, `rest` names the sources or schemas, and POST /search/assets pages through the assets.',
  })
  @ApiResponse({ status: 200, type: ExploreOverviewResponseDto })
  overview(
    @Body() body: ExploreOverviewRequestDto,
  ): Promise<ExploreOverviewResponseDto> {
    return this.overviews.overview(body ?? {});
  }

  @ReadsOnly()
  @ReadOnlyEndpoint()
  @Post('overview/overlay')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'The glossary, Data Products or duplicates of the cards on the map',
    description:
      'For the cards of an overview level: which glossary schemes (or terms, once one is filtered by) their ' +
      'assets carry, with colours and a legend; which Data Products read or publish them; or how many of their assets are the same as another, and ' +
      'between which cards.',
  })
  @ApiResponse({ status: 200, type: ExploreOverlayResponseDto })
  overlay(
    @Body() body: ExploreOverlayRequestDto,
  ): Promise<ExploreOverlayResponseDto> {
    return this.overlays.overlay(body);
  }

  @ReadsOnly()
  @ReadOnlyEndpoint()
  @Post('neighbourhood')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'What these assets are connected to, and why',
    description:
      'Starts from up to ten assets and returns their neighbourhood by kind of connection: ' +
      'lineage and links (traced as far as asked, upstream, downstream or both), duplicates, ' +
      'shared values, shared glossary terms (drawn as the term itself), and likeness by ' +
      'meaning. Every link carries its reason; every asset says which cases hold it and ' +
      'which watches it answers. Each kind is read with its own bound, and assets deleted ' +
      'at their source are left out.',
  })
  @ApiResponse({ status: 200, type: ExploreNeighbourhoodResponseDto })
  neighbourhood(
    @Body() body: ExploreNeighbourhoodRequestDto,
  ): Promise<ExploreNeighbourhoodResponseDto> {
    return this.explore.neighbourhood(body);
  }

  @ReadsOnly()
  @ReadOnlyEndpoint()
  @Post('find')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Which of the assets on a canvas answer a question',
    description:
      'Reads only the assets given (what an Explore canvas shows): those whose name or a ' +
      'passage holds the words, then the rest by meaning, closest first. The few that stand ' +
      'out are marked lit.',
  })
  @ApiResponse({ status: 200, type: ExploreFindResponseDto })
  find(@Body() body: ExploreFindRequestDto): Promise<ExploreFindResponseDto> {
    return this.explore.find(body);
  }

  @ReadsOnly()
  @ReadOnlyEndpoint()
  @Post('columns')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Columns and column lineage of the assets on a canvas',
    description:
      'For up to 80 assets: the columns each table has (with keys and types), and every ' +
      'field-level data-flow edge into or out of them, both directions, with which column ' +
      'feeds which, the transformation on the way, how the edge was learned and the SQL it ' +
      'was read from. Explore and Visual Schema draw column lineage from this.',
  })
  @ApiResponse({ status: 200, type: ExploreColumnsResponseDto })
  columns(
    @Body() body: ExploreColumnsRequestDto,
  ): Promise<ExploreColumnsResponseDto> {
    return this.explore.columns(body);
  }

  @ReadsOnly()
  @ReadOnlyEndpoint()
  @Get('starters')
  @ApiOperation({
    summary: 'Where to start exploring',
    description:
      'The assets with the most lineage, the duplicate patterns with the most pairs (each ' +
      'with its strongest pair), and the links people drew last.',
  })
  @ApiResponse({ status: 200, type: ExploreStartersResponseDto })
  starters(): Promise<ExploreStartersResponseDto> {
    return this.explore.starters();
  }

  @ReadsOnly()
  @ReadOnlyEndpoint()
  @Get('views')
  @ApiOperation({
    summary: 'Saved Explore views, the last changed first',
    description:
      'Each with its starting points that still exist, by name: an asset deleted at its ' +
      'source is left out, and comes back if the asset does.',
  })
  @ApiResponse({ status: 200, type: [ExploreViewDto] })
  listViews(): Promise<ExploreViewDto[]> {
    return this.views.list();
  }

  @ReadsOnly()
  @ReadOnlyEndpoint()
  @Get('views/:id')
  @ApiOperation({ summary: 'One saved Explore view' })
  @ApiResponse({ status: 200, type: ExploreViewDto })
  getView(@Param('id') id: string): Promise<ExploreViewDto> {
    return this.views.get(id);
  }

  @Post('views')
  @ApiOperation({
    summary: 'Save an Explore view',
    description:
      'A name, the assets it starts from, how it is traced, and where people put things.',
  })
  @ApiResponse({ status: 201, type: ExploreViewDto })
  createView(@Body() body: SaveExploreViewDto): Promise<ExploreViewDto> {
    return this.views.create(body);
  }

  @Patch('views/:id')
  @ApiOperation({
    summary: 'Change a saved Explore view; what is left out stays',
  })
  @ApiResponse({ status: 200, type: ExploreViewDto })
  updateView(
    @Param('id') id: string,
    @Body() body: SaveExploreViewDto,
  ): Promise<ExploreViewDto> {
    return this.views.update(id, body);
  }

  @Delete('views/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a saved Explore view' })
  async deleteView(@Param('id') id: string): Promise<void> {
    await this.views.remove(id);
  }
}
