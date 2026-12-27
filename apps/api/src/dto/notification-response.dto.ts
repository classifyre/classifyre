import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Severity } from '@prisma/client';
import {
  NOTIFICATION_KIND_IDS,
  NOTIFICATION_REASONS,
  type NotificationKind,
  type NotificationReason,
} from '../notifications/notification-catalog';
import { NotificationType } from '../types/notification.types';

export class NotificationResponseDto {
  @ApiProperty()
  id: string;

  @ApiProperty({ enum: NotificationType })
  type: NotificationType;

  @ApiPropertyOptional()
  event?: string | null;

  @ApiPropertyOptional({
    enum: NOTIFICATION_KIND_IDS,
    enumName: 'NotificationKind',
    nullable: true,
    description: 'What you can switch on and off in your preferences.',
  })
  kind?: NotificationKind | null;

  @ApiPropertyOptional({
    enum: NOTIFICATION_REASONS,
    enumName: 'NotificationReason',
    nullable: true,
    description: 'Why you are told.',
  })
  reason?: NotificationReason | null;

  @ApiProperty({
    description: 'Somebody still has to act on it, and you can.',
  })
  needsAction: boolean;

  @ApiProperty({ enum: Severity })
  severity: Severity;

  @ApiProperty()
  title: string;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional()
  actionUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'What it is about: data_product, asset, source or workflow.',
  })
  subjectType?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  subjectId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  subjectName?: string | null;

  @ApiPropertyOptional()
  sourceId?: string | null;

  @ApiPropertyOptional()
  sourceName?: string | null;

  @ApiPropertyOptional()
  runnerId?: string | null;

  @ApiPropertyOptional()
  findingId?: string | null;

  @ApiPropertyOptional()
  triggeredBy?: string | null;

  @ApiProperty()
  read: boolean;

  @ApiPropertyOptional()
  readAt?: Date | null;

  @ApiProperty()
  important: boolean;

  @ApiPropertyOptional({ type: Object })
  metadata?: Record<string, any> | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}
