import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const WORKSPACE_IDS_DESCRIPTION =
  'Workspaces whose events the webhook sends. Null for every workspace of the tenant, including ones created later (needs tenant.webhooks.manage).';

const EVENT_TYPES_DESCRIPTION =
  'Event types (`source.updated`) or whole categories (`cases.*`, which also takes events added to the category later). See GET /tenant/webhooks/options.';

export class CreateTenantWebhookDto {
  @ApiProperty({ example: 'SOAR intake' })
  name: string;

  @ApiPropertyOptional({ nullable: true, example: 'Escalations to the SOC' })
  description?: string | null;

  @ApiProperty({
    description:
      'Where events are POSTed. https, on a public address unless the operator allows private targets.',
    example: 'https://hooks.example.com/classifyre',
  })
  url: string;

  @ApiPropertyOptional({
    description: WORKSPACE_IDS_DESCRIPTION,
    type: [String],
    nullable: true,
  })
  workspaceIds?: string[] | null;

  @ApiProperty({
    description: EVENT_TYPES_DESCRIPTION,
    type: [String],
    example: ['scan.failed', 'cases.*'],
  })
  eventTypes: string[];

  @ApiPropertyOptional({
    description: 'False creates it paused: nothing is sent until resumed.',
    default: true,
  })
  enabled?: boolean;
}

export class UpdateTenantWebhookDto {
  @ApiPropertyOptional({ example: 'SOAR intake' })
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  description?: string | null;

  @ApiPropertyOptional({ example: 'https://hooks.example.com/classifyre' })
  url?: string;

  @ApiPropertyOptional({
    description: WORKSPACE_IDS_DESCRIPTION,
    type: [String],
    nullable: true,
  })
  workspaceIds?: string[] | null;

  @ApiPropertyOptional({ description: EVENT_TYPES_DESCRIPTION, type: [String] })
  eventTypes?: string[];
}

export class RotateTenantWebhookSecretDto {
  @ApiPropertyOptional({
    description:
      'Hours the old secret keeps signing next to the new one (0 to 168), so receivers can switch without missing a delivery.',
    default: 24,
  })
  graceHours?: number;
}

export class SendTenantWebhookTestDto {
  @ApiPropertyOptional({
    description:
      'Event type to send an example of; the first one the webhook takes when left out.',
    example: 'scan.failed',
  })
  eventType?: string;

  @ApiPropertyOptional({
    description:
      'Workspace the example claims to come from; the first one the webhook covers when left out.',
  })
  workspaceId?: string;
}

export class ReplayTenantWebhookDto {
  @ApiProperty({
    description:
      'Resend every delivery that failed or gave up since this moment (ISO 8601).',
    example: '2026-12-08T00:00:00Z',
  })
  since: string;
}

export class TenantWebhookWorkspaceDto {
  @ApiProperty() id: string;
  @ApiProperty() slug: string;
  @ApiProperty() name: string;
}

export class TenantWebhookHealthDto {
  @ApiProperty() succeeded24h: number;
  @ApiProperty() failed24h: number;
  @ApiProperty() succeeded7d: number;
  @ApiProperty() failed7d: number;
  @ApiProperty({ description: 'Deliveries waiting to be sent or retried.' })
  pending: number;
  @ApiPropertyOptional({ nullable: true, type: Date })
  lastDeliveryAt: Date | null;
}

export class TenantWebhookDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiPropertyOptional({ nullable: true }) description: string | null;

  @ApiProperty({
    description:
      'The URL. For people who cannot manage the webhook only its origin, since URLs often carry tokens.',
  })
  url: string;

  @ApiProperty({
    type: [String],
    nullable: true,
    description: WORKSPACE_IDS_DESCRIPTION,
  })
  workspaceIds: string[] | null;

  @ApiProperty({
    type: [TenantWebhookWorkspaceDto],
    description: 'The covered workspaces the caller can see.',
  })
  workspaces: TenantWebhookWorkspaceDto[];

  @ApiProperty({ type: [String] }) eventTypes: string[];

  @ApiProperty({ enum: ['active', 'paused', 'disabled'] })
  status: 'active' | 'paused' | 'disabled';

  @ApiPropertyOptional({
    nullable: true,
    description: 'Why it was disabled (a 410, or days of failures).',
  })
  disabledReason: string | null;

  @ApiProperty({ example: 'whsec_…k3Q=' }) secretPreview: string;

  @ApiPropertyOptional({
    nullable: true,
    type: Date,
    description: 'Until when the secret before the last rotation still signs.',
  })
  previousSecretExpiresAt: Date | null;

  @ApiProperty() payloadVersion: string;
  @ApiProperty({ type: TenantWebhookHealthDto }) health: TenantWebhookHealthDto;
  @ApiProperty() consecutiveFailures: number;
  @ApiPropertyOptional({ nullable: true, type: Date })
  failingSince: Date | null;
  @ApiPropertyOptional({ nullable: true, type: Date })
  lastSuccessAt: Date | null;
  @ApiPropertyOptional({ nullable: true, type: Date })
  lastFailureAt: Date | null;

  @ApiProperty({
    description: 'Whether the caller may change it, see its secret and resend.',
  })
  canManage: boolean;

  @ApiPropertyOptional({ nullable: true }) createdBy: string | null;
  @ApiPropertyOptional({ nullable: true }) createdByName: string | null;
  @ApiProperty({ type: Date }) createdAt: Date;
  @ApiProperty({ type: Date }) updatedAt: Date;
}

export class TenantWebhookSecretDto {
  @ApiProperty({ example: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw' })
  secret: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'The secret before the last rotation, while it still signs.',
  })
  previousSecret: string | null;

  @ApiPropertyOptional({ nullable: true, type: Date })
  previousSecretExpiresAt: Date | null;
}

export class TenantWebhookCreatedDto extends TenantWebhookDto {
  @ApiProperty({
    description:
      'The signing secret. It can be revealed again later by people who manage the webhook.',
  })
  secret: string;
}

export class TenantWebhookEventTypeDto {
  @ApiProperty({ example: 'source.updated' }) type: string;
  @ApiProperty({ example: 'sources' }) category: string;
  @ApiProperty() description: string;
  @ApiProperty({ example: 'source.view' }) viewCapability: string;
  @ApiProperty({ example: 'source' }) subjectType: string;
  @ApiProperty({ type: Object }) example: Record<string, unknown>;
}

export class TenantWebhookCategoryDto {
  @ApiProperty({ example: 'sources' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty() description: string;
}

export class TenantWebhookWorkspaceOptionDto extends TenantWebhookWorkspaceDto {
  @ApiProperty({
    description: 'Whether the caller may send its events (webhook.manage).',
  })
  canManage: boolean;

  @ApiProperty({
    type: [String],
    description: 'Event types the caller may send from it: those they can see.',
  })
  eventTypes: string[];
}

export class TenantWebhookOptionsDto {
  @ApiProperty({ type: [TenantWebhookCategoryDto] })
  categories: TenantWebhookCategoryDto[];

  @ApiProperty({ type: [TenantWebhookEventTypeDto] })
  eventTypes: TenantWebhookEventTypeDto[];

  @ApiProperty({ type: [TenantWebhookWorkspaceOptionDto] })
  workspaces: TenantWebhookWorkspaceOptionDto[];

  @ApiProperty({
    description:
      'Whether the caller may make webhooks for all workspaces and manage every webhook (tenant.webhooks.manage).',
  })
  canManageAll: boolean;

  @ApiProperty({
    description: 'Whether the caller may create a webhook at all.',
  })
  canCreate: boolean;

  @ApiProperty({
    enum: ['public-only', 'private-allowed'],
    description:
      'Where webhooks may point (WEBHOOK_TARGET_POLICY): https on public addresses, or also http and private ones.',
  })
  targetPolicy: 'public-only' | 'private-allowed';

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Base of absolute links in payloads; null: links are relative.',
  })
  publicUrl: string | null;
}

export class TenantWebhookDeliveryDto {
  @ApiProperty() id: string;
  @ApiProperty() endpointId: string;
  @ApiPropertyOptional({ nullable: true }) workspaceId: string | null;
  @ApiPropertyOptional({ nullable: true }) workspaceSlug: string | null;
  @ApiPropertyOptional({
    nullable: true,
    description: 'The event id, also the webhook-id header.',
  })
  eventId: string | null;
  @ApiProperty() eventType: string;
  @ApiProperty({
    enum: ['pending', 'sending', 'succeeded', 'failed', 'gave_up'],
  })
  status: 'pending' | 'sending' | 'succeeded' | 'failed' | 'gave_up';
  @ApiProperty() attempts: number;
  @ApiProperty({ type: Date }) nextAttemptAt: Date;
  @ApiProperty({ description: 'A test or a resend someone asked for.' })
  manual: boolean;
  @ApiPropertyOptional({ nullable: true }) requestedBy: string | null;
  @ApiPropertyOptional({ nullable: true }) lastStatus: number | null;
  @ApiPropertyOptional({ nullable: true }) lastError: string | null;
  @ApiProperty({ type: Date }) createdAt: Date;
  @ApiPropertyOptional({ nullable: true, type: Date }) finishedAt: Date | null;
}

export class TenantWebhookDeliveriesDto {
  @ApiProperty({ type: [TenantWebhookDeliveryDto] })
  deliveries: TenantWebhookDeliveryDto[];

  @ApiPropertyOptional({
    nullable: true,
    description: 'Pass as `before` for the next page.',
  })
  nextCursor: string | null;
}

export class TenantWebhookAttemptDto {
  @ApiProperty() attempt: number;
  @ApiProperty({ type: Date }) startedAt: Date;
  @ApiPropertyOptional({ nullable: true }) durationMs: number | null;
  @ApiProperty() url: string;
  @ApiProperty({
    type: Object,
    description: 'What was sent, without the signature.',
  })
  requestHeaders: Record<string, string>;
  @ApiPropertyOptional({ nullable: true }) responseStatus: number | null;
  @ApiPropertyOptional({ nullable: true, type: Object })
  responseHeaders: Record<string, string> | null;
  @ApiPropertyOptional({
    nullable: true,
    description: 'The first 4 KB of the answer.',
  })
  responseBody: string | null;
  @ApiPropertyOptional({ nullable: true }) error: string | null;
}

export class TenantWebhookDeliveryDetailDto extends TenantWebhookDeliveryDto {
  @ApiProperty({ type: Object, description: 'The body sent with every try.' })
  payload: Record<string, unknown>;

  @ApiProperty({ type: [TenantWebhookAttemptDto] })
  attemptLog: TenantWebhookAttemptDto[];
}

export class TenantWebhookReplayResultDto {
  @ApiProperty({ description: 'How many deliveries were queued again.' })
  queued: number;
}
