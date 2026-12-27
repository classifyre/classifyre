import { Module } from '@nestjs/common';
import { MailError, MailTransport, SmtpTransport } from '@nestjs/mail';
import { runsBackgroundWorkers } from '../../service-role';

/**
 * The mail server, from the environment (Helm values `email.*`, docs:
 * Deployment -> Email). Any SMTP server or relay, with a password or without.
 */
export interface EmailConfig {
  host: string;
  port: number;
  /**
   * `starttls` (usually port 587) and `tls` (465) refuse to send unencrypted;
   * `none` is for a relay on the same network, without a password.
   */
  security: EmailSecurity;
  from: string;
  replyTo?: string;
  auth?: { user: string; pass: string };
  /** A private certificate authority, as PEM. */
  ca?: string;
}

export type EmailSecurity = 'starttls' | 'tls' | 'none';
const DEFAULT_PORT = { starttls: 587, tls: 465, none: 25 } as const;

/** Whether this installation has a mail server; every process knows. */
export function emailEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return ['true', '1'].includes(env.EMAIL_ENABLED?.trim().toLowerCase() ?? '');
}

/** Null when no mail server is set up: notifications then stay in the app. */
export function readEmailConfig(
  env: NodeJS.ProcessEnv = process.env,
): EmailConfig | null {
  const value = (key: string) => env[key]?.trim() || undefined;
  if (!emailEnabled(env)) return null;
  const host = value('EMAIL_HOST');
  const from = value('EMAIL_FROM');
  if (!host || !from) {
    throw new Error('EMAIL_ENABLED needs EMAIL_HOST and EMAIL_FROM.');
  }
  const security = (value('EMAIL_SECURITY') ?? 'starttls').toLowerCase();
  if (!Object.hasOwn(DEFAULT_PORT, security)) {
    throw new Error(
      `EMAIL_SECURITY must be starttls, tls or none (got "${security}").`,
    );
  }
  const port = Number(
    value('EMAIL_PORT') ?? DEFAULT_PORT[security as EmailSecurity],
  );
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('EMAIL_PORT must be a port number.');
  }
  const user = value('EMAIL_USERNAME');
  const pass = env.EMAIL_PASSWORD;
  if (user && !pass) throw new Error('EMAIL_USERNAME needs EMAIL_PASSWORD.');
  if (user && security === 'none') {
    throw new Error(
      'EMAIL_SECURITY=none would send the password unencrypted. Use starttls or tls, or a relay without a password.',
    );
  }
  const ca = value('EMAIL_CA');
  return {
    host,
    port,
    security: security as EmailSecurity,
    from,
    replyTo: value('EMAIL_REPLY_TO'),
    ...(user && pass ? { auth: { user, pass } } : {}),
    ...(ca ? { ca } : {}),
  };
}

export function smtpTransport(config: EmailConfig): SmtpTransport {
  return new SmtpTransport({
    host: config.host,
    port: config.port,
    secure: config.security === 'tls',
    startTls: config.security === 'none' ? 'never' : 'required',
    ...(config.auth ? { auth: config.auth } : {}),
    ...(config.ca ? { tls: { ca: config.ca } } : {}),
    // A worker slot is shared by every workspace: a mail server that hangs
    // must give it back soon. The queue tries again.
    timeouts: {
      connect: '10s',
      greeting: '10s',
      command: '20s',
      data: '30s',
    },
  });
}

/** Without a mail server: nothing is handed to it, and it says so if it is. */
export class NoMailTransport extends MailTransport {
  send(): never {
    throw new MailError('No mail server is set up.', { permanent: true });
  }
}

/** The mail server's settings; null without one. */
export const EMAIL_CONFIG = Symbol('EMAIL_CONFIG');

/**
 * Only the worker sends, so only it is given the server and the password
 * (Helm: `classifyre.api.env`). The API knows no more than that there is one.
 */
@Module({
  providers: [
    {
      provide: EMAIL_CONFIG,
      useFactory: () => (runsBackgroundWorkers() ? readEmailConfig() : null),
    },
  ],
  exports: [EMAIL_CONFIG],
})
export class EmailConfigModule {}
