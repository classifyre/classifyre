import { Inject, Injectable, Logger } from '@nestjs/common';
import { MailError, Mailer } from '@nestjs/mail';
import { ClsService } from 'nestjs-cls';
import { subOf } from '../../identity/actor-ref';
import type { IdentityService } from '../../identity/identity.service';
import { IDENTITY } from '../../identity/identity.tokens';
import { CLS_NAMESPACE_ID } from '../../namespace/namespace.constants';
import { PrismaService } from '../../prisma.service';
import { publicAppUrl } from '../../public-url';
import { NamespaceRegistryService } from '../../registry/namespace-registry.service';
import {
  isNotificationKind,
  isNotificationReason,
  kindDefinition,
  reasonSentence,
} from '../notification-catalog';
import { absoluteLink } from '../notification-links';
import type { EmailJob } from '../notification-queue';
import type { EmailConfig } from './email-config';
import { oneLine, renderNotificationEmail } from './notification-email';

/** The mail server's settings; null without one. */
export const EMAIL_CONFIG = Symbol('EMAIL_CONFIG');

/** News older than this is not news: a mail server down longer loses it. */
export const EMAIL_EXPIRES_MS = 24 * 60 * 60_000;

/**
 * Sends one person the email about one notification: addressed to them alone,
 * so nobody sees who else was told. Address and first name come from the
 * identity server at that moment and are kept nowhere else.
 */
@Injectable()
export class NotificationEmailService {
  private readonly logger = new Logger(NotificationEmailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cls: ClsService,
    private readonly mailer: Mailer,
    private readonly namespaces: NamespaceRegistryService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
    @Inject(EMAIL_CONFIG) private readonly config: EmailConfig | null,
  ) {}

  /** Whether this installation has a mail server. */
  get enabled(): boolean {
    return this.config !== null;
  }

  /** Throws when trying again later may work; the queue then does. */
  async send({ notificationId, actorRef }: EmailJob): Promise<void> {
    const key = { notificationId_actorRef: { notificationId, actorRef } };
    const row = await this.prisma.notificationRecipient.findUnique({
      where: key,
      include: { notification: true },
    });
    if (row?.emailStatus !== 'pending' || row.emailedAt) return;
    const { notification } = row;
    const finish = (
      emailStatus: 'sent' | 'skipped' | 'failed',
      emailError: string | null = null,
    ) =>
      this.prisma.notificationRecipient.update({
        where: key,
        data: {
          emailStatus,
          emailError,
          ...(emailStatus === 'sent' ? { emailedAt: new Date() } : {}),
        },
      });

    if (!this.config) return void (await finish('skipped', 'No mail server.'));
    if (notification.resolvedAt) {
      return void (await finish('skipped', 'Decided before it was sent.'));
    }
    if (Date.now() - +notification.createdAt > EMAIL_EXPIRES_MS) {
      return void (await finish(
        'failed',
        row.emailError ?? 'The mail server was not reachable for a day.',
      ));
    }
    const sub = subOf(actorRef);
    const person = sub ? await this.identity.membership.membership(sub) : null;
    if (!person?.enabled || !person.email?.trim()) {
      return void (await finish('skipped', 'No email address.'));
    }

    const workspace = await this.namespaces.get(
      this.cls.get<string>(CLS_NAMESPACE_ID),
    );
    const base = publicAppUrl();
    const link = (path: string | null) =>
      absoluteLink(path, workspace.slug, base);
    const kind = isNotificationKind(notification.kind)
      ? notification.kind
      : null;
    const reason = isNotificationReason(row.reason) ? row.reason : null;
    const name = person.displayName ? oneLine(person.displayName, 100) : '';
    try {
      await this.mailer.send({
        to: {
          address: person.email.trim(),
          ...(name ? { name } : {}),
        },
        ...renderNotificationEmail({
          firstName: person.firstName,
          title: notification.title,
          message: notification.emailMessage ?? notification.message,
          reason: reasonSentence(reason, notification.subjectName),
          needsAction: kind !== null && kindDefinition(kind).needsAction,
          workspaceName: workspace.name,
          actionUrl: link(notification.actionUrl),
          workspaceUrl: link('/dashboard'),
          preferencesUrl: link('/notifications?tab=preferences'),
        }),
        // The queue retries, so a worker is not held up by a slow server.
        retry: false,
        idempotencyKey: `${notificationId}:${actorRef}`,
      });
    } catch (error) {
      // What the server answered, without the address: it is not kept here.
      const problem = oneLine(
        String(error instanceof Error ? error.message : error).replaceAll(
          person.email.trim(),
          'the address',
        ),
        300,
      );
      if (error instanceof MailError && error.permanent) {
        this.logger.warn(`Email refused: ${problem}`);
        return void (await finish('failed', problem));
      }
      await this.prisma.notificationRecipient.update({
        where: key,
        data: { emailError: problem },
      });
      // Without the cause: it holds the address, and the queue keeps errors.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(`Email not sent: ${problem}`);
    }
    await finish('sent');
  }
}
