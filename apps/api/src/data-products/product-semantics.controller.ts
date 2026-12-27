import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { QueryRunDto } from '../data-query/data-query.dto';
import {
  Requires,
  SignedInOnly,
  VisitorsMayRead,
} from '../identity/access.decorators';
import { productMetricsProposalSchema } from '@workspace/schemas/assistant';
import {
  ApplyMetricsProposalDto,
  HeldObjectDto,
  HeldObjectsQueryDto,
  MetricQueryDto,
  OssieExportDto,
  OssieExportQueryDto,
  OssieImportDto,
  OssieImportReportDto,
  ProductMetricsDto,
  ProductMetricsQueryDto,
  PublishSemanticsDto,
  SaveSemanticsDraftDto,
  SemanticsDraftDto,
  SemanticsDraftVersionDto,
  SemanticsSuggestionsDto,
} from './product-semantics.dto';
import { ReadsOnly } from '../reads-only.decorator';
import { ProductExportService } from './product-export.service';
import { ProductImportService } from './product-import.service';
import { ProductSemanticsService } from './product-semantics.service';

/** Where the business objects of the glossary are (03 §5). */
@ApiTags('data-products')
@SignedInOnly()
@UsePipes(new ValidationPipe({ transform: true }))
@Controller('data-products/held-objects')
export class HeldObjectsController {
  constructor(private readonly semantics: ProductSemanticsService) {}

  @Get()
  @VisitorsMayRead()
  @Requires('data_product.view')
  @ApiOperation({
    summary: 'Which tables of Data Products hold which business object',
  })
  @ApiOkResponse({ type: [HeldObjectDto] })
  list(@Query() query: HeldObjectsQueryDto): Promise<HeldObjectDto[]> {
    return this.semantics.heldObjects(query.term);
  }
}

/** Metrics of a Data Product (docs/prd/semantic_layer/01 §7). */
@ApiTags('data-products')
@SignedInOnly()
// The API has no global one: without it the limits of the DTOs are only words.
@UsePipes(new ValidationPipe({ transform: true }))
@Controller('data-products/:id')
export class ProductSemanticsController {
  constructor(
    private readonly semantics: ProductSemanticsService,
    private readonly files: ProductExportService,
    private readonly imports: ProductImportService,
  ) {}

  @Get('ossie')
  @Requires('data_product.view')
  @ApiOperation({
    summary:
      'The metrics and business objects as Apache Ossie documents, without what you may not see',
  })
  @ApiOkResponse({ type: OssieExportDto })
  ossie(
    @Param('id') id: string,
    @Query() query: OssieExportQueryDto,
  ): Promise<OssieExportDto> {
    return this.files.ossie(id, query);
  }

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

  @Post('semantics/proposal')
  @Requires('workspace.view')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Put proposed metrics, keys and links into the draft',
  })
  @ApiOkResponse({ type: SemanticsDraftDto })
  applyProposal(
    @Param('id') id: string,
    @Body() body: ApplyMetricsProposalDto,
  ): Promise<SemanticsDraftDto> {
    const proposal = productMetricsProposalSchema.safeParse(body.proposal);
    if (!proposal.success) {
      const [first] = proposal.error.issues;
      throw new BadRequestException(
        `${first?.path.join('.') ?? 'proposal'}: ${first?.message ?? 'not readable'}`,
      );
    }
    return this.semantics.applyProposal(id, proposal.data, body.draftVersion);
  }

  @Post('semantics/import')
  @Requires('workspace.view')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Read metrics, keys and links from Apache Ossie files: a report, and with `apply` the draft. Nothing is published, and no table or source is added.',
  })
  @ApiOkResponse({ type: OssieImportReportDto })
  importOssie(
    @Param('id') id: string,
    @Body() body: OssieImportDto,
  ): Promise<OssieImportReportDto> {
    return this.imports.ossie(id, body);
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
