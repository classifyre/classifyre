import {
  BadRequestException,
  Controller,
  Get,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';
import { NotificationsService } from '../notifications/notifications.service';
import { QueryNotificationsDto } from '../dto/query-notifications.dto';
import { NotificationListResponseDto } from '../dto/notification-list-response.dto';
import { NotificationResponseDto } from '../dto/notification-response.dto';
import { MarkAllReadDto } from '../dto/mark-all-read.dto';
import { UpdateNotificationImportanceDto } from '../dto/update-notification-importance.dto';
import { Requires } from '../identity/access.decorators';
import {
  FOLLOWABLE_TYPES,
  NOTIFICATION_KIND_IDS,
} from '../notifications/notification-catalog';
import {
  FOLLOW_LEVELS,
  NotificationFollowStateDto,
  NotificationPreferencesDto,
  UpdateNotificationFollowDto,
  UpdateNotificationKindDto,
} from '../notifications/notification-preferences.dto';
import { NotificationPreferencesService } from '../notifications/notification-preferences.service';

/**
 * The caller's own notifications (docs/prd/NT-notifications.md): what they
 * were told, what they want to be told, and what they follow. All of it is
 * personal, so it needs only `notification.view`.
 */
@ApiTags('Notifications')
@Requires('notification.view')
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly preferences: NotificationPreferencesService,
  ) {}

  @Get('preferences')
  @ApiOperation({
    summary: 'What you are told, and what you follow',
    description:
      'The kinds of notification your permissions allow, each on or off in the app and by email, and the objects you follow or muted. Only ever your own.',
  })
  @ApiResponse({ status: 200, type: NotificationPreferencesDto })
  async getPreferences(): Promise<NotificationPreferencesDto> {
    return this.preferences.preferences();
  }

  @Put('preferences/:kind')
  @ApiOperation({ summary: 'Switch a kind of notification on or off for you' })
  @ApiParam({
    name: 'kind',
    enum: NOTIFICATION_KIND_IDS,
    enumName: 'NotificationKind',
  })
  @ApiBody({ type: UpdateNotificationKindDto })
  @ApiResponse({ status: 200, type: NotificationPreferencesDto })
  async setPreference(
    @Param('kind') kind: string,
    @Body() body: UpdateNotificationKindDto,
  ): Promise<NotificationPreferencesDto> {
    const { app, email } = body ?? {};
    for (const value of [app, email]) {
      if (value !== undefined && typeof value !== 'boolean') {
        throw new BadRequestException('app and email are true or false.');
      }
    }
    return this.preferences.setKind(kind, { app, email });
  }

  @Get('follows/:type/:id')
  @ApiOperation({ summary: 'Whether you hear about something, and why' })
  @ApiParam({
    name: 'type',
    enum: FOLLOWABLE_TYPES,
    enumName: 'FollowableType',
  })
  @ApiParam({ name: 'id' })
  @ApiResponse({ status: 200, type: NotificationFollowStateDto })
  async getFollow(
    @Param('type') type: string,
    @Param('id') id: string,
  ): Promise<NotificationFollowStateDto> {
    return this.preferences.followState(type, id);
  }

  @Put('follows/:type/:id')
  @ApiOperation({
    summary: 'Follow or mute something',
    description:
      'Following tells you about it although you have no part in it; muting ends what your part in it gives you, except what asks you to act.',
  })
  @ApiParam({
    name: 'type',
    enum: FOLLOWABLE_TYPES,
    enumName: 'FollowableType',
  })
  @ApiParam({ name: 'id' })
  @ApiBody({ type: UpdateNotificationFollowDto })
  @ApiResponse({ status: 200, type: NotificationFollowStateDto })
  async setFollow(
    @Param('type') type: string,
    @Param('id') id: string,
    @Body() body: UpdateNotificationFollowDto,
  ): Promise<NotificationFollowStateDto> {
    const level = body?.level;
    if (level !== null && !FOLLOW_LEVELS.includes(level)) {
      throw new BadRequestException("level is 'follow', 'mute' or null.");
    }
    return this.preferences.setFollow(type, id, level);
  }

  @Get()
  @ApiOperation({
    summary: 'List notifications',
    description: 'What you were told, newest first, with optional filters.',
  })
  @ApiResponse({
    status: 200,
    description: 'List of notifications',
    type: NotificationListResponseDto,
  })
  async listNotifications(@Query() query: QueryNotificationsDto) {
    return this.notificationsService.findAll(query);
  }

  @Patch('mark-all-read')
  @ApiOperation({
    summary: 'Mark all your notifications as read',
    description:
      'Marks every unread notification you get as read, for you. Optional filters can narrow the update.',
  })
  @ApiBody({
    type: MarkAllReadDto,
    examples: {
      all: {
        summary: 'Mark all unread as read',
        value: {},
      },
      scanOnly: {
        summary: 'Mark all scan notifications as read',
        value: { type: 'SCAN' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Notifications marked as read',
    schema: {
      type: 'object',
      properties: {
        updated: { type: 'number', example: 5 },
      },
    },
  })
  async markAllRead(@Body() body: MarkAllReadDto) {
    return this.notificationsService.markAllRead(body ?? {});
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  @ApiParam({
    name: 'id',
    description: 'Notification ID',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiResponse({
    status: 200,
    description: 'Notification marked as read',
    type: NotificationResponseDto,
  })
  async markRead(@Param('id') id: string) {
    return this.notificationsService.markRead(id);
  }

  @Patch(':id/important')
  @ApiOperation({ summary: 'Set notification importance' })
  @ApiParam({
    name: 'id',
    description: 'Notification ID',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiBody({ type: UpdateNotificationImportanceDto })
  @ApiResponse({
    status: 200,
    description: 'Notification importance updated',
    type: NotificationResponseDto,
  })
  async setImportant(
    @Param('id') id: string,
    @Body() body: UpdateNotificationImportanceDto,
  ) {
    if (typeof body?.important !== 'boolean') {
      throw new BadRequestException('important is true or false.');
    }
    return this.notificationsService.setImportant(id, body.important);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Dismiss a notification',
    description: 'Hides it for you only; everyone else told keeps it.',
  })
  @ApiParam({
    name: 'id',
    description: 'Notification ID',
    example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  })
  @ApiResponse({
    status: 200,
    description: 'Notification dismissed for you',
    schema: {
      type: 'object',
      properties: {
        deleted: { type: 'boolean', example: true },
      },
    },
  })
  async deleteNotification(@Param('id') id: string) {
    return this.notificationsService.dismiss(id);
  }
}
