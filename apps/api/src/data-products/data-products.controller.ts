import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Requires, SignedInOnly } from '../identity/access.decorators';
import { DataProductsService } from './data-products.service';
import {
  AddOutputPortDto,
  BlockDataProductInputDto,
  ConsumingDataProductUseDto,
  CreateDataProductAccessRequestDto,
  CreateDataProductDto,
  CreateDataProductGrantDto,
  DataProductAccessRequestDto,
  DataProductDto,
  DataProductGrantDto,
  DataProductOptionsDto,
  DataProductSummaryDto,
  DecideDataProductAccessRequestDto,
  ImportOdpsDto,
  ImportOdpsResultDto,
  OdpsExportDto,
  OutputPortPreviewDto,
  PreviewOutputPortDto,
  PublishDataProductVersionDto,
  TransitionDataProductLifecycleDto,
  UpdateDataProductDto,
  UpdateOutputPortDto,
} from './data-products.dto';

@ApiTags('data-products')
@Controller('data-products')
@SignedInOnly()
export class DataProductsController {
  constructor(private readonly products: DataProductsService) {}

  @Get()
  @Requires('data_product.view')
  @ApiOperation({ summary: 'List Data Products in the workspace storefront' })
  @ApiQuery({ name: 'domain', required: false })
  @ApiQuery({ name: 'badge', required: false })
  @ApiQuery({ name: 'health', required: false })
  @ApiQuery({ name: 'lifecycle', required: false })
  @ApiQuery({ name: 'glossaryTermId', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiOkResponse({ type: [DataProductSummaryDto] })
  list(
    @Query('domain') domain?: string,
    @Query('badge') badge?: string,
    @Query('health') health?: string,
    @Query('lifecycle') lifecycle?: string,
    @Query('glossaryTermId') glossaryTermId?: string,
    @Query('q') q?: string,
  ): Promise<DataProductSummaryDto[]> {
    return this.products.list({
      domain,
      badge,
      health,
      lifecycle,
      glossaryTermId,
      q,
    });
  }

  @Get('options')
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Publishing capabilities, eligible owning groups, domains, and editable Data Products',
  })
  @ApiOkResponse({ type: DataProductOptionsDto })
  options(): Promise<DataProductOptionsDto> {
    return this.products.options();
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

  @Get('by-port-asset/:assetId')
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
      'Dry-run or apply a Bitol ODPS v1.0 YAML Data Product manifest (live strict-floor enforcement)',
  })
  @ApiOkResponse({ type: ImportOdpsResultDto })
  importOdps(@Body() body: ImportOdpsDto): Promise<ImportOdpsResultDto> {
    return this.products.importOdps(this.products.currentPrincipal(), body);
  }

  @Post()
  @Requires('workspace.view')
  @ApiOperation({
    summary:
      'Create a Data Product (supports 1-click inline first Output Port)',
  })
  @ApiOkResponse({ type: DataProductDto })
  create(@Body() body: CreateDataProductDto): Promise<DataProductDto> {
    return this.products.create(this.products.currentPrincipal(), body);
  }

  @Get(':id')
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

  @Delete(':id')
  @Requires('workspace.view')
  @ApiOperation({
    summary: 'Delete a Draft, Deprecated, or Retired Data Product',
  })
  remove(@Param('id') id: string): Promise<{ deleted: boolean }> {
    return this.products.remove(id);
  }

  @Post(':id/output-ports')
  @Requires('workspace.view')
  @ApiOperation({ summary: 'Add a live_sql or governed_table Output Port' })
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
  ): Promise<DataProductDto> {
    return this.products.removeOutputPort(id, portId);
  }

  @Post(':id/publish-version')
  @Requires('workspace.view')
  @ApiOperation({
    summary: 'Cut an immutable SemVer release and ODPS snapshot',
  })
  @ApiOkResponse({ type: DataProductDto })
  publishVersion(
    @Param('id') id: string,
    @Body() body: PublishDataProductVersionDto,
  ): Promise<DataProductDto> {
    return this.products.publishVersion(id, body);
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

  @Get(':id/odps')
  @Requires('data_product.view')
  @ApiOperation({
    summary:
      'Export Bitol ODPS v1.0 YAML manifest linking each Output Port ODCS contractId',
  })
  @ApiOkResponse({ type: OdpsExportDto })
  exportOdps(@Param('id') id: string): Promise<OdpsExportDto> {
    return this.products.exportOdps(id);
  }
}
