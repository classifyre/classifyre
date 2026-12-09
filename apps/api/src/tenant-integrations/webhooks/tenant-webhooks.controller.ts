import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';
import { Requires, SignedInOnly } from '../../identity/access.decorators';
import type { IdentityService } from '../../identity/identity.service';
import { IDENTITY } from '../../identity/identity.tokens';
import {
  DELIVERY_STATUSES,
  TenantWebhooksService,
  type WebhookCallContext,
} from './tenant-webhooks.service';
import {
  CreateTenantWebhookDto,
  ReplayTenantWebhookDto,
  RotateTenantWebhookSecretDto,
  SendTenantWebhookTestDto,
  TenantWebhookCreatedDto,
  TenantWebhookDeliveriesDto,
  TenantWebhookDeliveryDetailDto,
  TenantWebhookDeliveryDto,
  TenantWebhookDto,
  TenantWebhookOptionsDto,
  TenantWebhookReplayResultDto,
  TenantWebhookSecretDto,
  UpdateTenantWebhookDto,
} from './tenant-webhooks.dto';

/**
 * Tenant webhooks (docs/prd/G3; docs: Webhooks). Endpoints belong to the
 * tenant and each covers the workspaces chosen for it; who may do what is in
 * webhook-access.ts, what each route does in TenantWebhooksService.
 * `tenant` is a reserved first path segment: these routes are not
 * workspace-scoped.
 */
@ApiTags('Webhooks')
@Controller('tenant/webhooks')
@Requires('workspace.view')
@SignedInOnly()
export class TenantWebhooksController {
  constructor(
    private readonly webhooks: TenantWebhooksService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
  ) {}

  // ── Reading ─────────────────────────────────────────────────────────────

  @Get('options')
  @ApiOperation({
    summary:
      'Event types, and the workspaces and events the caller may send to a webhook',
  })
  @ApiOkResponse({ type: TenantWebhookOptionsDto })
  async options(
    @Req() request: FastifyRequest,
  ): Promise<TenantWebhookOptionsDto> {
    return this.webhooks.options(await this.context(request));
  }

  @Get()
  @ApiOperation({ summary: 'The webhooks the caller can see' })
  @ApiQuery({
    name: 'workspaceId',
    required: false,
    description: 'Only webhooks covering this workspace.',
  })
  @ApiQuery({
    name: 'workspaceSlug',
    required: false,
    description: 'Only webhooks covering the workspace with this slug.',
  })
  @ApiOkResponse({ type: [TenantWebhookDto] })
  async list(
    @Req() request: FastifyRequest,
    @Query('workspaceId') workspaceId?: string,
    @Query('workspaceSlug') workspaceSlug?: string,
  ): Promise<TenantWebhookDto[]> {
    return this.webhooks.list(await this.context(request), {
      workspaceId,
      workspaceSlug,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'One webhook' })
  @ApiOkResponse({ type: TenantWebhookDto })
  async get(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
  ): Promise<TenantWebhookDto> {
    return this.webhooks.get(await this.context(request), id);
  }

  @Get(':id/deliveries')
  @ApiOperation({
    summary:
      'The delivery log of a webhook, newest first: the deliveries of workspaces and event types the caller may see',
  })
  @ApiQuery({ name: 'status', required: false, enum: DELIVERY_STATUSES })
  @ApiQuery({ name: 'eventType', required: false })
  @ApiQuery({ name: 'workspaceId', required: false })
  @ApiQuery({
    name: 'before',
    required: false,
    description: 'Cursor: the nextCursor of the page before.',
  })
  @ApiQuery({ name: 'limit', required: false })
  @ApiOkResponse({ type: TenantWebhookDeliveriesDto })
  async deliveries(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
    @Query('status') status?: string,
    @Query('eventType') eventType?: string,
    @Query('workspaceId') workspaceId?: string,
    @Query('before') before?: string,
    @Query('limit') limit?: string,
  ): Promise<TenantWebhookDeliveriesDto> {
    return this.webhooks.deliveries(await this.context(request), id, {
      status,
      eventType,
      workspaceId,
      before,
      limit,
    });
  }

  @Get(':id/deliveries/:deliveryId')
  @ApiOperation({
    summary: 'One delivery: its body and every try, with what came back',
  })
  @ApiOkResponse({ type: TenantWebhookDeliveryDetailDto })
  async delivery(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
    @Param('deliveryId') deliveryId: string,
  ): Promise<TenantWebhookDeliveryDetailDto> {
    return this.webhooks.delivery(await this.context(request), id, deliveryId);
  }

  // ── Changing ────────────────────────────────────────────────────────────

  @Post()
  @ApiOperation({
    summary: 'Create a webhook; its signing secret is in the answer',
  })
  @ApiBody({ type: CreateTenantWebhookDto })
  @ApiOkResponse({ type: TenantWebhookCreatedDto })
  async create(
    @Req() request: FastifyRequest,
    @Body() body: CreateTenantWebhookDto,
  ): Promise<TenantWebhookCreatedDto> {
    return this.webhooks.create(await this.context(request), body);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Rename a webhook, or change its URL, workspaces or events',
  })
  @ApiBody({ type: UpdateTenantWebhookDto })
  @ApiOkResponse({ type: TenantWebhookDto })
  async update(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
    @Body() body: UpdateTenantWebhookDto,
  ): Promise<TenantWebhookDto> {
    return this.webhooks.update(await this.context(request), id, body);
  }

  @Post(':id/pause')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Pause a webhook: events are kept for it and sent when it is resumed',
  })
  @ApiOkResponse({ type: TenantWebhookDto })
  async pause(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
  ): Promise<TenantWebhookDto> {
    return this.webhooks.pause(await this.context(request), id);
  }

  @Post(':id/resume')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Resume a paused webhook, or re-enable a disabled one (its failure count starts over)',
  })
  @ApiOkResponse({ type: TenantWebhookDto })
  async resume(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
  ): Promise<TenantWebhookDto> {
    return this.webhooks.resume(await this.context(request), id);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a webhook; nothing more is sent to it',
  })
  @ApiOkResponse({ schema: { example: { deleted: true } } })
  async remove(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
  ): Promise<{ deleted: true }> {
    await this.webhooks.remove(await this.context(request), id);
    return { deleted: true };
  }

  @Post(':id/secret/reveal')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Show the signing secret (recorded in the tenant activity)',
  })
  @ApiOkResponse({ type: TenantWebhookSecretDto })
  async revealSecret(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
  ): Promise<TenantWebhookSecretDto> {
    return this.webhooks.revealSecret(await this.context(request), id);
  }

  @Post(':id/secret/rotate')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Replace the signing secret; the old one keeps signing during the grace period',
  })
  @ApiBody({ type: RotateTenantWebhookSecretDto })
  @ApiOkResponse({ type: TenantWebhookSecretDto })
  async rotateSecret(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
    @Body() body: RotateTenantWebhookSecretDto,
  ): Promise<TenantWebhookSecretDto> {
    return this.webhooks.rotateSecret(await this.context(request), id, body);
  }

  @Post(':id/test')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Send an example event, marked "test": true; it is tried once and shows in the delivery log',
  })
  @ApiBody({ type: SendTenantWebhookTestDto })
  @ApiOkResponse({ type: TenantWebhookDeliveryDto })
  async test(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
    @Body() body: SendTenantWebhookTestDto,
  ): Promise<TenantWebhookDeliveryDto> {
    return this.webhooks.test(await this.context(request), id, body);
  }

  @Post(':id/deliveries/:deliveryId/resend')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Send a delivery again, as a new delivery with the same body and webhook-id',
  })
  @ApiOkResponse({ type: TenantWebhookDeliveryDto })
  async resend(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
    @Param('deliveryId') deliveryId: string,
  ): Promise<TenantWebhookDeliveryDto> {
    return this.webhooks.resend(await this.context(request), id, deliveryId);
  }

  @Post(':id/replay')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Resend, once each, the events not received since a moment (after an outage); only to an active webhook',
  })
  @ApiBody({ type: ReplayTenantWebhookDto })
  @ApiOkResponse({ type: TenantWebhookReplayResultDto })
  async replay(
    @Req() request: FastifyRequest,
    @Param('id') id: string,
    @Body() body: ReplayTenantWebhookDto,
  ): Promise<TenantWebhookReplayResultDto> {
    return this.webhooks.replay(await this.context(request), id, body);
  }

  private async context(request: FastifyRequest): Promise<WebhookCallContext> {
    return this.webhooks.context(await this.identity.authenticate(request.raw));
  }
}
