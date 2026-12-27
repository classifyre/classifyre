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
import { NotificationRecipientsService } from '../notification-recipients.service';
import { EMAIL_CONFIG, emailEnabled, type EmailConfig } from './email-config';
import { oneLine, renderNotificationEmail } from './notification-email';

/** News older than this is not news: a mail server down longer loses it. */
export const EMAIL_EXPIRES_MS = 24 * 60 * 60_000;

/**
 * An email still `sending` after this was left behind by a worker that died:
 * longer than its job may run (`NotificationQueue`), so nobody sends it now.
 */
export const EMAIL_STUCK_MS = 10 * 60_000;

type EmailStatus = 'pending' | 'sent' | 'skipped' | 'failed';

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
    private readonly recipients: NotificationRecipientsService,
    @Inject(IDENTITY) private readonly identity: IdentityService,
    @Inject(EMAIL_CONFIG) private readonly config: EmailConfig | null,
  ) {}

  /** Whether this installation has a mail server. */
  get enabled(): boolean {
    return emailEnabled();
  }

  /** Throws when trying again later may work; the queue then does. */
  async send(job: EmailJob): Promise<void> {
    if (!(await this.claim(job))) return;
    let outcome: [EmailStatus, string | null];
    try {
      outcome = await this.deliver(job);
    } catch (error) {
      const problem = oneLine(
        String(error instanceof Error ? error.message : error),
        300,
      );
      await this.finish(job, 'pending', problem);
      throw error;
    }
    await this.finish(job, ...outcome);
  }

  /** Takes it for this worker, so two that are asked at once send one email. */
  private async claim({ notificationId, actorRef }: EmailJob) {
    const { count } = await this.prisma.notificationRecipient.updateMany({
      where: {
        notificationId,
        actorRef,
        OR: [
          { emailStatus: 'pending' },
          {
            emailStatus: 'sending',
            updatedAt: { lt: new Date(Date.now() - EMAIL_STUCK_MS) },
          },
        ],
      },
      data: { emailStatus: 'sending' },
    });
    return count > 0;
  }

  private async finish(
    { notificationId, actorRef }: EmailJob,
    emailStatus: EmailStatus,
    emailError: string | null,
  ): Promise<void> {
    await this.prisma.notificationRecipient.update({
      where: { notificationId_actorRef: { notificationId, actorRef } },
      data: {
        emailStatus,
        emailError,
        ...(emailStatus === 'sent' ? { emailedAt: new Date() } : {}),
      },
    });
  }

  private async deliver({
    notificationId,
    actorRef,
  }: EmailJob): Promise<[EmailStatus, string | null]> {
    const row = await this.prisma.notificationRecipient.findUniqueOrThrow({
      where: { notificationId_actorRef: { notificationId, actorRef } },
      include: { notification: true },
    });
    const { notification } = row;
    const { kind, subjectType, subjectId } = notification;
    if (!this.config) return ['skipped', 'No mail server.'];
    if (!isNotificationKind(kind)) return ['skipped', 'Of no known kind.'];
    if (notification.resolvedAt) {
      return ['skipped', 'Decided before it was sent.'];
    }
    if (Date.now() - +notification.createdAt > EMAIL_EXPIRES_MS) {
      return [
        'failed',
        row.emailError ?? 'The mail server was not reachable for a day.',
      ];
    }
    const sub = subOf(actorRef);
    const person = sub ? await this.identity.membership.membership(sub) : null;
    const address = person?.email?.trim();
    if (!person?.enabled || !address) {
      return ['skipped', 'No email address.'];
    }
    // It may have waited for hours, and rights end meanwhile.
    const namespaceId = this.cls.get<string>(CLS_NAMESPACE_ID);
    const canSee = await this.recipients.visibility(
      { kind, subjectType, subjectId },
      namespaceId,
    );
    if (!(await canSee(actorRef))) {
      return ['skipped', 'No longer allowed to see it.'];
    }

    const workspace = await this.namespaces.get(namespaceId);
    const base = publicAppUrl();
    const link = (path: string | null) =>
      absoluteLink(path, workspace.slug, base);
    const reason = isNotificationReason(row.reason) ? row.reason : null;
    const name = person.displayName ? oneLine(person.displayName, 100) : '';
    try {
      await this.mailer.send({
        to: { address, ...(name ? { name } : {}) },
        ...renderNotificationEmail({
          firstName: person.firstName,
          title: notification.title,
          message: notification.emailMessage ?? notification.message,
          reason: reasonSentence(reason, notification.subjectName),
          needsAction: kindDefinition(kind).needsAction,
          workspaceName: workspace.name,
          actionUrl: link(notification.actionUrl),
          workspaceUrl: link('/dashboard'),
          preferencesUrl: link('/notifications?tab=preferences'),
        }),
        // The queue retries, so a worker is not held up by a slow server.
        retry: false,
        idempotencyKey: `${notificationId}:${actorRef}`,
      });
      return ['sent', null];
    } catch (error) {
      // What the server answered, without the address: it is not kept here.
      const problem = oneLine(
        withoutAddress(
          String(error instanceof Error ? error.message : error),
          address,
        ),
        300,
      );
      if (error instanceof MailError && error.permanent) {
        this.logger.warn(`Email refused: ${problem}`);
        return ['failed', problem];
      }
      // Without the cause: it holds the address, and the queue keeps errors.
      // eslint-disable-next-line preserve-caught-error
      throw new Error(`Email not sent: ${problem}`);
    }
  }
}

/** Mail servers answer with the address in whatever case they keep it. */
function withoutAddress(text: string, address: string): string {
  const pattern = address.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(pattern, 'gi'), 'the address');
}
