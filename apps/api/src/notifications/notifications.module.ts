import { Global, Module } from '@nestjs/common';
import { MailModule } from '@nestjs/mail';
import { NotificationsController } from '../controllers/notifications.controller';
import { PrismaService } from '../prisma.service';
import {
  EMAIL_CONFIG,
  EmailConfigModule,
  NoMailTransport,
  smtpTransport,
  type EmailConfig,
} from './email/email-config';
import { NotificationEmailService } from './email/notification-email.service';
import { NotificationAudienceService } from './notification-audience.service';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationQueue } from './notification-queue';
import { NotificationRecipientsService } from './notification-recipients.service';
import { NotificationWorker } from './notification.worker';
import { NotificationsService } from './notifications.service';
import { SourceChangesConsumer } from './source-changes.consumer';

/**
 * Who hears of what, in the app and by email (docs/prd/NT-notifications.md).
 * Everything here depends only on the core (database, identity, queue, event
 * log, sockets), so any module may notify without closing a dependency cycle:
 * under this runtime a cycle hangs the start silently.
 */
@Global()
@Module({
  imports: [
    EmailConfigModule,
    MailModule.forRootAsync({
      imports: [EmailConfigModule],
      inject: [EMAIL_CONFIG],
      useFactory: (config: EmailConfig | null) => {
        if (!config) return { transport: new NoMailTransport() };
        return {
          transport: smtpTransport(config),
          from: config.from,
          ...(config.replyTo ? { replyTo: config.replyTo } : {}),
        };
      },
    }),
  ],
  controllers: [NotificationsController],
  providers: [
    PrismaService,
    NotificationQueue,
    NotificationAudienceService,
    NotificationRecipientsService,
    NotificationsService,
    NotificationPreferencesService,
    NotificationEmailService,
    NotificationWorker,
    SourceChangesConsumer,
  ],
  exports: [
    NotificationAudienceService,
    NotificationsService,
    NotificationPreferencesService,
    NotificationWorker,
  ],
})
export class NotificationsModule {}
