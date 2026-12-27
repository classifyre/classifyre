import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { QueryRunDto } from '../data-query/data-query.dto';
import {
  Requires,
  SignedInOnly,
  VisitorsMayRead,
} from '../identity/access.decorators';
import {
  MetricQueryDto,
  ProductMetricsDto,
  ProductMetricsQueryDto,
  PublishSemanticsDto,
  SaveSemanticsDraftDto,
  SemanticsDraftDto,
  SemanticsDraftVersionDto,
  SemanticsSuggestionsDto,
} from './product-semantics.dto';
import { ReadsOnly } from '../reads-only.decorator';
import { ProductSemanticsService } from './product-semantics.service';

/** Metrics of a Data Product (docs/prd/semantic_layer/01 §7). */
@ApiTags('data-products')
@SignedInOnly()
@Controller('data-products/:id')
export class ProductSemanticsController {
  constructor(private readonly semantics: ProductSemanticsService) {}

  @Get('metrics')
  @VisitorsMayRead()
  @Requires('data_product.view')
  @ApiOperation({
    summary:
      'The published metrics, what they can be split by, and which you can use',
  })
  @ApiOkResponse({ type: ProductMetricsDto })
  metrics(
    @Param('id') id: string,
    @Query() query: ProductMetricsQueryDto,
  ): Promise<ProductMetricsDto> {
    return this.semantics.metrics(id, query.version);
  }

  @Post('metrics/query')
  @Requires('workspace.view')
  @ReadsOnly()
  @ApiOperation({
    summary:
      'Ask for metrics. Answers with a query run: poll it, then fetch its result',
  })
  @ApiOkResponse({ type: QueryRunDto })
  query(
    @Param('id') id: string,
    @Body() body: MetricQueryDto,
  ): Promise<QueryRunDto> {
    return this.semantics.query(id, body);
  }

  @Get('semantics/draft')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'The draft of the metrics, and its last check' })
  @ApiOkResponse({ type: SemanticsDraftDto })
  draft(@Param('id') id: string): Promise<SemanticsDraftDto> {
    return this.semantics.draft(id);
  }

  @Put('semantics/draft')
  @Requires('workspace.view')
  @ApiOperation({
    summary: 'Save the draft of the metrics; readers keep what they have',
  })
  @ApiOkResponse({ type: SemanticsDraftDto })
  saveDraft(
    @Param('id') id: string,
    @Body() body: SaveSemanticsDraftDto,
  ): Promise<SemanticsDraftDto> {
    return this.semantics.saveDraft(id, body);
  }

  @Delete('semantics/draft')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'Discard the draft of the metrics' })
  @ApiOkResponse({ type: SemanticsDraftDto })
  discardDraft(
    @Param('id') id: string,
    @Query() query: SemanticsDraftVersionDto,
  ): Promise<SemanticsDraftDto> {
    return this.semantics.discardDraft(id, query.draftVersion);
  }

  @Post('semantics/check')
  @Requires('workspace.view')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Check the draft with your rights: keys, links and one value per metric. Read the draft until `check.status` is no longer `running`',
  })
  @ApiOkResponse({ type: SemanticsDraftDto })
  check(
    @Param('id') id: string,
    @Body() body: SemanticsDraftVersionDto,
  ): Promise<SemanticsDraftDto> {
    return this.semantics.check(id, body.draftVersion);
  }

  @Post('semantics/publish')
  @Requires('workspace.view')
  @HttpCode(200)
  @ApiOperation({ summary: 'Publish the checked draft as a version' })
  @ApiOkResponse({ type: SemanticsDraftDto })
  publish(
    @Param('id') id: string,
    @Body() body: PublishSemanticsDto,
  ): Promise<SemanticsDraftDto> {
    return this.semantics.publish(id, body);
  }

  @Get('semantics/suggestions')
  @Requires('workspace.view')
  @ApiOperation({
    summary: 'Keys, links and first metrics the catalog suggests',
  })
  @ApiOkResponse({ type: SemanticsSuggestionsDto })
  suggestions(@Param('id') id: string): Promise<SemanticsSuggestionsDto> {
    return this.semantics.suggestions(id);
  }
}
