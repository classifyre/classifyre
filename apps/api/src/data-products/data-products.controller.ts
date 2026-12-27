import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import {
  Requires,
  SignedInOnly,
  VisitorsMayRead,
} from '../identity/access.decorators';
import { DataProductsService } from './data-products.service';
import { InputSuggestionsService } from './input-suggestions.service';
import { ProductExportService } from './product-export.service';
import {
  AddOutputPortDto,
  BlockDataProductInputDto,
  ClaimDataProductDto,
  ConsumingDataProductUseDto,
  CreateDataProductAccessRequestDto,
  CreateDataProductDomainDto,
  CreateDataProductDto,
  CreateDataProductGrantDto,
  DataProductAccessRequestDto,
  DataProductConsentRequestDto,
  DataProductConsumersDto,
  DataProductDto,
  ExternalTargetDto,
  DataProductGlossaryTermDto,
  DataProductGrantDto,
  DataProductInputOptionDto,
  DataProductInputSuggestionsDto,
  DataProductOptionsDto,
  DataProductPendingDecisionsDto,
  DataProductSummaryDto,
  DecideDataProductAccessRequestDto,
  DecideInputConsentDto,
  ImportOdpsDto,
  ImportOdpsResultDto,
  MakeMainVersionDto,
  NextVersionDto,
  OdpsExportDto,
  OutputPortPreviewDto,
  PreviewOutputPortDto,
  PublishDataProductVersionDto,
  PublishOutputPortResultDto,
  RemoveOutputPortQueryDto,
  RequestInputConsentDto,
  SaveOutputPortDraftDto,
  SavedOutputPortDraftDto,
  SuggestDataProductInputsDto,
  TransitionDataProductLifecycleDto,
  UpdateDataProductDto,
  UpdateOutputPortDto,
} from './data-products.dto';

/**
 * Visitors of a public workspace look at its Data Products: the list and a
 * product's page. Everything else, exports and who uses them included, asks
 * them to sign in.
 */
@ApiTags('data-products')
@Controller('data-products')
@SignedInOnly()
export class DataProductsController {
  constructor(
    private readonly products: DataProductsService,
    private readonly suggestions: InputSuggestionsService,
    private readonly files: ProductExportService,
  ) {}

  @Get()
  @VisitorsMayRead()
  @Requires('data_product.view')
  @ApiOperation({ summary: 'List Data Products in the workspace storefront' })
  @ApiQuery({
    name: 'domain',
    required: false,
    description: 'Id or key of a domain, or several separated by commas',
  })
  @ApiQuery({ name: 'badge', required: false })
  @ApiQuery({ name: 'health', required: false })
  @ApiQuery({
    name: 'lifecycle',
    required: false,
    description: 'Without it, retired Data Products are left out',
  })
  @ApiQuery({ name: 'glossaryTermId', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({
    name: 'mine',
    required: false,
    description:
      'true: only the ones the signed-in person owns or stews, or whose owning group they belong to',
  })
  @ApiOkResponse({ type: [DataProductSummaryDto] })
  list(
    @Query('domain') domain?: string,
    @Query('badge') badge?: string,
    @Query('health') health?: string,
    @Query('lifecycle') lifecycle?: string,
    @Query('glossaryTermId') glossaryTermId?: string,
    @Query('q') q?: string,
    @Query('mine') mine?: string,
  ): Promise<DataProductSummaryDto[]> {
    return this.products.list({
      domain,
      badge,
      health,
      lifecycle,
      glossaryTermId,
      q,
      mine: mine === 'true',
    });
  }

  @Get('options')
  @VisitorsMayRead()
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Publishing capabilities, eligible owning groups, domains, and editable Data Products',
  })
  @ApiOkResponse({ type: DataProductOptionsDto })
  options(): Promise<DataProductOptionsDto> {
    return this.products.options();
  }

  @Post('domains')
  @HttpCode(200)
  @Requires('data_product.view')
  @ApiOperation({
    summary:
      'Start a domain, a glossary term of the "Domains" scheme, or get the one with this name',
  })
  @ApiOkResponse({ type: DataProductGlossaryTermDto })
  createDomain(
    @Body() body: CreateDataProductDomainDto,
  ): Promise<DataProductGlossaryTermDto> {
    return this.products.createDomain(body.name);
  }

  @Get('uses')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'List Data Products consuming an upstream table or source (with 30d reads and block controls)',
  })
  @ApiQuery({ name: 'scopeType', enum: ['asset', 'source'] })
  @ApiQuery({ name: 'scopeId', type: String })
  @ApiOkResponse({ type: [ConsumingDataProductUseDto] })
  uses(
    @Query('scopeType') scopeType: string,
    @Query('scopeId') scopeId: string,
  ): Promise<ConsumingDataProductUseDto[]> {
    return this.products.usesOf(scopeType, scopeId);
  }

  @Get('input-options')
  @Requires('data_product.view')
  @ApiOperation({
    summary:
      'What each visible table needs before a Data Product can use it: nothing, an approval already given, or an owner who is asked',
  })
  @ApiQuery({ name: 'productId', required: false })
  @ApiOkResponse({ type: [DataProductInputOptionDto] })
  inputOptions(
    @Query('productId') productId?: string,
  ): Promise<DataProductInputOptionDto[]> {
    return this.products.inputOptions(productId || undefined);
  }

  @Post('suggest-inputs')
  @HttpCode(200)
  @Requires('data_product.view')
  @ApiOperation({
    summary:
      'Tables and Data Products a Data Product could be built from, with the reasons: its name and description, foreign keys, lineage and key columns. Only what the caller can see.',
  })
  @ApiOkResponse({ type: DataProductInputSuggestionsDto })
  suggestInputs(
    @Body() body: SuggestDataProductInputsDto,
  ): Promise<DataProductInputSuggestionsDto> {
    return this.suggestions.suggest(body);
  }

  @Get('pending-decisions')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Approvals waiting for the caller, and proposals a team of theirs can claim',
  })
  @ApiOkResponse({ type: DataProductPendingDecisionsDto })
  pendingDecisions(): Promise<DataProductPendingDecisionsDto> {
    return this.products.pendingDecisions();
  }

  @Get('input-consents')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Data Products that asked to use a table or source, and the answer',
  })
  @ApiQuery({ name: 'scopeType', enum: ['asset', 'source'] })
  @ApiQuery({ name: 'scopeId', type: String })
  @ApiOkResponse({ type: [DataProductConsentRequestDto] })
  inputConsents(
    @Query('scopeType') scopeType: string,
    @Query('scopeId') scopeId: string,
  ): Promise<DataProductConsentRequestDto[]> {
    return this.products.consentsOf(scopeType, scopeId);
  }

  @Get('by-port-asset/:assetId')
  @VisitorsMayRead()
  @Requires('data_product.view')
  @ApiOperation({
    summary: 'Look up the parent Data Product for an Output Port backing Asset',
  })
  @ApiOkResponse({ type: DataProductDto })
  async byPortAsset(
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ): Promise<DataProductDto> {
    const { product } = await this.products.getByOutputPortAssetId(assetId);
    return product;
  }

  @Get('external-target/:assetId')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'A scanned table to share as an external Data Product port: its columns with the masks they inherit, which are restricted (also through lineage), and where it comes from',
  })
  @ApiOkResponse({ type: ExternalTargetDto })
  externalTarget(
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
  ): Promise<ExternalTargetDto> {
    return this.products.externalTarget(assetId);
  }

  @Post('preview-port')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Pre-flight Output Port check: auto-derived Input Ports, owning-group access, strict-floor column preview, and breaking-change check',
  })
  @ApiOkResponse({ type: OutputPortPreviewDto })
  previewPort(
    @Body() body: PreviewOutputPortDto,
  ): Promise<OutputPortPreviewDto> {
    return this.products.previewPort(body);
  }

  @Post('import-odps')
  @Requires('data_product.publish')
  @ApiOperation({
    summary:
      'Dry-run or apply a Bitol ODPS v1.1.0 YAML Data Product manifest, checked against the official schema',
  })
  @ApiOkResponse({ type: ImportOdpsResultDto })
  importOdps(@Body() body: ImportOdpsDto): Promise<ImportOdpsResultDto> {
    return this.products.importOdps(this.products.currentPrincipal(), body);
  }

  @Post()
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Create a Data Product, or propose one by leaving out the owning group',
  })
  @ApiOkResponse({ type: DataProductDto })
  create(@Body() body: CreateDataProductDto): Promise<DataProductDto> {
    return this.products.create(this.products.currentPrincipal(), body);
  }

  @Get(':id')
  @VisitorsMayRead()
  @Requires('data_product.view')
  @ApiOperation({ summary: 'Get full Data Product specification and ports' })
  @ApiOkResponse({ type: DataProductDto })
  get(@Param('id') id: string): Promise<DataProductDto> {
    return this.products.get(id);
  }

  @Patch(':id')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Update Data Product metadata, SLA, glossary terms, or SQL gateway toggle',
  })
  @ApiOkResponse({ type: DataProductDto })
  update(
    @Param('id') id: string,
    @Body() body: UpdateDataProductDto,
  ): Promise<DataProductDto> {
    return this.products.update(id, body);
  }

  @Post(':id/output-ports')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Add an Output Port: published when it has SQL and nobody has to approve first, else a draft',
  })
  @ApiOkResponse({ type: DataProductDto })
  addOutputPort(
    @Param('id') id: string,
    @Body() body: AddOutputPortDto,
  ): Promise<DataProductDto> {
    return this.products.addOutputPort(
      this.products.currentPrincipal(),
      id,
      body,
    );
  }

  @Patch(':id/output-ports/:portId')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'Update an Output Port definition or metadata' })
  @ApiOkResponse({ type: DataProductDto })
  updateOutputPort(
    @Param('id') id: string,
    @Param('portId', new ParseUUIDPipe()) portId: string,
    @Body() body: UpdateOutputPortDto,
  ): Promise<DataProductDto> {
    return this.products.updateOutputPort(id, portId, body);
  }

  @Delete(':id/output-ports/:portId')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'Remove an Output Port from a Data Product' })
  @ApiOkResponse({ type: DataProductDto })
  removeOutputPort(
    @Param('id') id: string,
    @Param('portId', new ParseUUIDPipe()) portId: string,
    @Query() query: RemoveOutputPortQueryDto,
  ): Promise<DataProductDto> {
    return this.products.removeOutputPort(id, portId, query.metrics);
  }

  @Put(':id/output-ports/:portId/draft')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Save the canvas and SQL of an Output Port; readers keep the published version',
  })
  @ApiOkResponse({ type: SavedOutputPortDraftDto })
  saveDraft(
    @Param('id') id: string,
    @Param('portId', new ParseUUIDPipe()) portId: string,
    @Body() body: SaveOutputPortDraftDto,
  ): Promise<SavedOutputPortDraftDto> {
    return this.products.saveDraft(id, portId, body);
  }

  @Post(':id/output-ports/:portId/publish')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Publish the draft of an Output Port, or ask the owners whose approval is missing',
  })
  @ApiOkResponse({ type: PublishOutputPortResultDto })
  publishPort(
    @Param('id') id: string,
    @Param('portId', new ParseUUIDPipe()) portId: string,
  ): Promise<PublishOutputPortResultDto> {
    return this.products.publishPort(
      this.products.currentPrincipal(),
      id,
      portId,
    );
  }

  @Post(':id/claim')
  @Requires('data_product.publish')
  @ApiOperation({ summary: 'Take a proposed Data Product on for a group' })
  @ApiOkResponse({ type: DataProductDto })
  claim(
    @Param('id') id: string,
    @Body() body: ClaimDataProductDto,
  ): Promise<DataProductDto> {
    return this.products.claim(id, body);
  }

  @Post(':id/input-consents/request')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'Ask the owners of governed inputs for approval' })
  @ApiOkResponse({ type: DataProductDto })
  requestConsent(
    @Param('id') id: string,
    @Body() body: RequestInputConsentDto,
  ): Promise<DataProductDto> {
    return this.products.requestConsent(id, body);
  }

  @Post(':id/input-consents/:assetId/decide')
  @Requires('workspace.view')
  @ApiOperation({
    summary: 'An owner or steward allows or refuses the use of a table',
  })
  @ApiOkResponse({ type: DataProductConsentRequestDto })
  decideConsent(
    @Param('id') id: string,
    @Param('assetId', new ParseUUIDPipe()) assetId: string,
    @Body() body: DecideInputConsentDto,
  ): Promise<DataProductConsentRequestDto> {
    return this.products.decideConsent(id, assetId, body);
  }

  @Post(':id/publish-version')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Publish the changed drafts as the next version, or ask the owners whose approval is missing',
  })
  @ApiOkResponse({ type: PublishOutputPortResultDto })
  publishVersion(
    @Param('id') id: string,
    @Body() body: PublishDataProductVersionDto,
  ): Promise<PublishOutputPortResultDto> {
    return this.products.publishVersion(
      this.products.currentPrincipal(),
      id,
      body,
    );
  }

  @Get(':id/versions/next')
  @Requires('workspace.view')
  @ApiOperation({
    summary: 'What the next version would be, and what it would change',
  })
  @ApiOkResponse({ type: NextVersionDto })
  nextVersion(@Param('id') id: string): Promise<NextVersionDto> {
    return this.products.nextVersion(id);
  }

  @Post(':id/versions/:versionId/main')
  @Requires('workspace.view')
  @ApiOperation({
    summary: 'Make a version the one products.<slug>.<port> gives',
  })
  @ApiOkResponse({ type: DataProductDto })
  makeMainVersion(
    @Param('id') id: string,
    @Param('versionId', new ParseUUIDPipe()) versionId: string,
    @Body() body: MakeMainVersionDto,
  ): Promise<DataProductDto> {
    return this.products.makeMainVersion(
      this.products.currentPrincipal(),
      id,
      versionId,
      body,
    );
  }

  @Post(':id/versions/:versionId/serve')
  @Requires('workspace.view')
  @ApiOperation({
    summary: 'Make a retired version readable again, at its own address',
  })
  @ApiOkResponse({ type: DataProductDto })
  serveVersion(
    @Param('id') id: string,
    @Param('versionId', new ParseUUIDPipe()) versionId: string,
  ): Promise<DataProductDto> {
    return this.products.serveVersion(
      this.products.currentPrincipal(),
      id,
      versionId,
    );
  }

  @Post(':id/versions/:versionId/retire')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'Close the own address of a version' })
  @ApiOkResponse({ type: DataProductDto })
  retireVersion(
    @Param('id') id: string,
    @Param('versionId', new ParseUUIDPipe()) versionId: string,
  ): Promise<DataProductDto> {
    return this.products.retireVersion(id, versionId);
  }

  @Post(':id/lifecycle')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Transition Data Product lifecycle or badge (runs Certification Gate for Certified)',
  })
  @ApiOkResponse({ type: DataProductDto })
  transitionLifecycle(
    @Param('id') id: string,
    @Body() body: TransitionDataProductLifecycleDto,
  ): Promise<DataProductDto> {
    return this.products.transitionLifecycle(id, body);
  }

  @Post(':id/grants')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Grant a group Data reader access across all Output Ports of this Data Product',
  })
  @ApiOkResponse({ type: [DataProductGrantDto] })
  addGrant(
    @Param('id') id: string,
    @Body() body: CreateDataProductGrantDto,
  ): Promise<DataProductGrantDto[]> {
    return this.products.addGrant(this.products.currentPrincipal(), id, body);
  }

  @Delete(':id/grants/:grantId')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'Revoke a group grant from a Data Product' })
  @ApiOkResponse({ type: [DataProductGrantDto] })
  removeGrant(
    @Param('id') id: string,
    @Param('grantId', new ParseUUIDPipe()) grantId: string,
  ): Promise<DataProductGrantDto[]> {
    return this.products.removeGrant(
      this.products.currentPrincipal(),
      id,
      grantId,
    );
  }

  @Post(':id/access-requests')
  @Requires('data_product.view')
  @ApiOperation({ summary: 'Request Data reader access to a Data Product' })
  @ApiOkResponse({ type: DataProductAccessRequestDto })
  requestAccess(
    @Param('id') id: string,
    @Body() body: CreateDataProductAccessRequestDto,
  ): Promise<DataProductAccessRequestDto> {
    return this.products.requestAccess(id, body);
  }

  @Post(':id/access-requests/:requestId/decide')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'Approve or deny a Data Product access request' })
  @ApiOkResponse({ type: DataProductDto })
  decideAccessRequest(
    @Param('id') id: string,
    @Param('requestId', new ParseUUIDPipe()) requestId: string,
    @Body() body: DecideDataProductAccessRequestDto,
  ): Promise<DataProductDto> {
    return this.products.decideAccessRequest(
      this.products.currentPrincipal(),
      id,
      requestId,
      body,
    );
  }

  @Post(':id/blocks')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Upstream table/source owner blocks a Data Product Input Port immediately',
  })
  @ApiOkResponse({ type: [ConsumingDataProductUseDto] })
  blockInput(
    @Param('id') id: string,
    @Body() body: BlockDataProductInputDto,
  ): Promise<ConsumingDataProductUseDto[]> {
    return this.products.blockInput(id, body);
  }

  @Delete(':id/blocks/:inputPortId')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'Lift an upstream owner block on an Input Port' })
  @ApiOkResponse({ type: [ConsumingDataProductUseDto] })
  unblockInput(
    @Param('id') id: string,
    @Param('inputPortId', new ParseUUIDPipe()) inputPortId: string,
  ): Promise<ConsumingDataProductUseDto[]> {
    return this.products.unblockInput(id, inputPortId);
  }

  @Get(':id/consumers')
  @Requires('data_product.view')
  @ApiOperation({
    summary:
      'Who uses a Data Product: products built on it, SQL connections and MCP readers of the last 30 days',
  })
  @ApiOkResponse({ type: DataProductConsumersDto })
  consumers(@Param('id') id: string): Promise<DataProductConsumersDto> {
    return this.products.consumers(id);
  }

  @Get(':id/odps')
  @Requires('data_product.view')
  @ApiOperation({
    summary:
      'Export the Bitol ODPS v1.1.0 document; contractId names the ODCS contract of each port',
  })
  @ApiOkResponse({ type: OdpsExportDto })
  exportOdps(@Param('id') id: string): Promise<OdpsExportDto> {
    return this.files.odps(id);
  }

  @Get(':id/bundle')
  @Requires('data_product.view')
  @ApiOperation({
    summary:
      'Download the ODPS document, the ODCS contract of every published port and the Ossie documents of the metrics as a ZIP',
  })
  @ApiProduces('application/zip')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async exportBundle(
    @Param('id') id: string,
    @Res() reply: FastifyReply,
  ): Promise<void> {
    const { fileName, content } = await this.files.bundle(id);
    await reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="${fileName}"`)
      .send(content);
  }
}
