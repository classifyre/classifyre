import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, ValidateIf } from 'class-validator';
import {
  FOLLOWABLE_TYPES,
  NOTIFICATION_KIND_IDS,
  NOTIFICATION_REASONS,
  NOTIFICATION_TOPICS,
  type FollowableType,
  type NotificationKind,
  type NotificationReason,
  type NotificationTopic,
} from './notification-catalog';

export const FOLLOW_LEVELS = ['follow', 'mute'] as const;

export class NotificationKindPreferenceDto {
  @ApiProperty({ enum: NOTIFICATION_KIND_IDS, enumName: 'NotificationKind' })
  kind: NotificationKind;

  @ApiProperty({ enum: NOTIFICATION_TOPICS, enumName: 'NotificationTopic' })
  topic: NotificationTopic;

  @ApiProperty({ description: 'These ask you to do something.' })
  needsAction: boolean;

  @ApiProperty({ description: 'Shown to you in the app.' })
  app: boolean;

  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'Emailed to you; null for a kind that is never emailed.',
  })
  email: boolean | null;
}

export class NotificationFollowDto {
  @ApiProperty({ enum: FOLLOWABLE_TYPES, enumName: 'FollowableType' })
  subjectType: FollowableType;

  @ApiProperty()
  subjectId: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: FOLLOW_LEVELS, enumName: 'FollowLevel' })
  level: (typeof FOLLOW_LEVELS)[number];
}

export class NotificationPreferencesDto {
  @ApiProperty({
    description: 'Whether this installation has a mail server.',
  })
  emailEnabled: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Where your emails go: the address of your account in the identity server.',
  })
  email: string | null;

  @ApiProperty({ type: [NotificationKindPreferenceDto] })
  kinds: NotificationKindPreferenceDto[];

  @ApiProperty({ type: [NotificationFollowDto] })
  follows: NotificationFollowDto[];
}

export class UpdateNotificationKindDto {
  @ApiPropertyOptional({ description: 'Show these in the app.' })
  @IsOptional()
  @IsBoolean()
  app?: boolean;

  @ApiPropertyOptional({ description: 'Send these by email.' })
  @IsOptional()
  @IsBoolean()
  email?: boolean;
}

export class NotificationFollowStateDto {
  @ApiProperty({ enum: FOLLOWABLE_TYPES, enumName: 'FollowableType' })
  subjectType: FollowableType;

  @ApiProperty()
  subjectId: string;

  @ApiProperty({
    enum: FOLLOW_LEVELS,
    enumName: 'FollowLevel',
    nullable: true,
    description: 'What you chose; null: nothing.',
  })
  level: (typeof FOLLOW_LEVELS)[number] | null;

  @ApiProperty({
    enum: NOTIFICATION_REASONS,
    enumName: 'NotificationReason',
    nullable: true,
    description: 'Why you are told; null when you are not.',
  })
  reason: NotificationReason | null;

  @ApiProperty({
    description: 'You are told because of your part in it, without following.',
  })
  participant: boolean;

  @ApiProperty({ description: 'Whether you are told about it now.' })
  receiving: boolean;
}

export class UpdateNotificationFollowDto {
  @ApiProperty({
    enum: FOLLOW_LEVELS,
    enumName: 'FollowLevel',
    nullable: true,
    description:
      'Follow it, mute it, or null for what your part in it gives you.',
  })
  @ValidateIf((_, value) => value !== null)
  @IsIn(FOLLOW_LEVELS)
  level: (typeof FOLLOW_LEVELS)[number] | null;
}
