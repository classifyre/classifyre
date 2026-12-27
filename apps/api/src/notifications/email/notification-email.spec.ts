import { InMemoryMailTransport, Mailer, MailModule } from '@nestjs/mail';
import { Test } from '@nestjs/testing';
import { NOTIFICATION_KINDS, reasonSentence } from '../notification-catalog';
import { emailEnabled, readEmailConfig } from './email-config';
import { NotificationEmailService } from './notification-email.service';
import {
  renderNotificationEmail,
  type NotificationEmail,
} from './notification-email';

const MAIL: NotificationEmail = {
  firstName: 'Ines',
  title: 'Orders now gives version 2.0.0',
  message: 'Check the queries and dashboards that read it.',
  reason: 'You get this because you can read Orders.',
  needsAction: false,
  workspaceName: 'Finance',
  actionUrl: 'https://data.example.com/finance/data-products/p1?tab=versions',
  workspaceUrl: 'https://data.example.com/finance/dashboard',
  preferencesUrl:
    'https://data.example.com/finance/notifications?tab=preferences',
};
const render = (change: Partial<NotificationEmail> = {}) => {
  const { html, text, ...rest } = renderNotificationEmail({
    ...MAIL,
    ...change,
  });
  return { html: String(html), text: String(text), ...rest };
};

describe('the notification email', () => {
  it('says it in HTML and in plain text', () => {
    const { subject, html, text } = render();
    expect(subject).toBe('Orders now gives version 2.0.0');
    for (const part of [html, text]) {
      expect(part).toContain('Hi Ines,');
      expect(part).toContain(MAIL.message);
      expect(part).toContain(MAIL.actionUrl!.replace('&', '&amp;'));
      expect(part).toContain(MAIL.reason);
      expect(part).toContain('Finance');
    }
  });

  it('greets without a name when there is none', () => {
    for (const firstName of [null, '', ' \n ']) {
      expect(render({ firstName }).text).toContain('\nHello,\n');
    }
  });

  it('escapes what people wrote, and keeps the subject on one line', () => {
    const { subject, html } = render({
      firstName: '<b>x</b>',
      title: 'Orders\r\nBcc: all@example.com',
      message: '<img src=x onerror=alert(1)>',
      workspaceName: '"><script>',
    });
    expect(subject).toBe('Orders Bcc: all@example.com');
    expect(html).not.toMatch(/<img src=x|<script|<b>x/);
  });

  it('has no button to anything but a web page', () => {
    const { html, text } = render({
      actionUrl: 'javascript:alert(1)',
      preferencesUrl: null,
      workspaceUrl: null,
    });
    expect(html).not.toContain('<a ');
    expect(text).not.toContain('javascript');
  });

  it('is what mail clients can show', () => {
    const { html, attachments, headers } = render();
    // No remote pictures, scripts or fonts; Gmail cuts emails over 102 KB.
    expect(html).not.toMatch(/<script|<svg|@import|src="http/);
    expect(html.length).toBeLessThan(20_000);
    expect(html).toContain('prefers-color-scheme: dark');
    expect(html).toContain('[data-ogsc]');
    expect(html).toContain('src="cid:classifyre-icon"');
    expect(attachments).toEqual([
      expect.objectContaining({ cid: 'classifyre-icon' }),
    ]);
    expect(headers).toEqual({
      'Auto-Submitted': 'auto-generated',
      'X-Auto-Response-Suppress': 'All',
      'List-Unsubscribe': `<${MAIL.preferencesUrl}>`,
    });
  });
});

describe('readEmailConfig', () => {
  const env = {
    EMAIL_ENABLED: 'true',
    EMAIL_HOST: 'smtp.example.com',
    EMAIL_FROM: 'Classifyre <classifyre@example.com>',
  };
  it('is off unless switched on', () => {
    expect(readEmailConfig({})).toBeNull();
    expect(readEmailConfig({ ...env, EMAIL_ENABLED: 'false' })).toBeNull();
  });
  it('encrypts by default, on the usual port', () => {
    expect(readEmailConfig(env)).toMatchObject({
      security: 'starttls',
      port: 587,
    });
    expect(readEmailConfig({ ...env, EMAIL_SECURITY: 'tls' })?.port).toBe(465);
  });
  it.each([
    [{ EMAIL_HOST: '' }, /EMAIL_HOST/],
    [{ EMAIL_SECURITY: 'ssl' }, /EMAIL_SECURITY/],
    [{ EMAIL_PORT: 'x' }, /EMAIL_PORT/],
    [{ EMAIL_USERNAME: 'u' }, /EMAIL_PASSWORD/],
    [
      { EMAIL_USERNAME: 'u', EMAIL_PASSWORD: 'p', EMAIL_SECURITY: 'none' },
      /unencrypted/,
    ],
  ])('refuses %j', (change, message) => {
    expect(() => readEmailConfig({ ...env, ...change })).toThrow(message);
  });
});

describe('emailEnabled', () => {
  it('needs no address of the server: only the worker has it', () => {
    expect(emailEnabled({ EMAIL_ENABLED: 'true' })).toBe(true);
    expect(emailEnabled({})).toBe(false);
  });
});

describe('every kind of notification', () => {
  it.each(Object.entries(NOTIFICATION_KINDS))(
    '%s has an email that says why it came',
    (_, { needsAction }) => {
      const reason = reasonSentence('owner', 'Orders');
      const { html, text } = render({ needsAction, reason });
      for (const body of [html, text]) {
        expect(body).toContain(MAIL.title);
        expect(body).toContain(reason);
      }
    },
  );
});

describe('NotificationEmailService', () => {
  const box = new InMemoryMailTransport();
  let mailer: Mailer;
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        MailModule.forRoot({
          transport: box,
          from: 'classifyre@example.com',
        }),
      ],
    }).compile();
    mailer = module.get(Mailer);
  });
  const url = process.env.CLASSIFYRE_PUBLIC_URL;
  beforeEach(() => {
    box.clear();
    process.env.CLASSIFYRE_PUBLIC_URL = 'https://data.example.com';
  });
  afterAll(() => {
    if (url === undefined) delete process.env.CLASSIFYRE_PUBLIC_URL;
    else process.env.CLASSIFYRE_PUBLIC_URL = url;
  });

  function build({
    row = {},
    notification = {},
    person = {},
    claimed = true,
    canSee = true,
  } = {}) {
    const update = jest.fn().mockResolvedValue({});
    const service = new NotificationEmailService(
      {
        notificationRecipient: {
          update,
          updateMany: jest.fn().mockResolvedValue({ count: claimed ? 1 : 0 }),
          findUniqueOrThrow: jest.fn().mockResolvedValue({
            emailStatus: 'sending',
            emailError: null,
            reason: 'reader',
            ...row,
            notification: {
              kind: 'source_scans',
              title: 'Orders scan failed',
              message: 'password authentication failed for "root"',
              emailMessage: 'Open the scan.',
              actionUrl: '/scans/r1',
              subjectName: 'Orders',
              resolvedAt: null,
              createdAt: new Date(),
              ...notification,
            },
          }),
        },
      } as any,
      { get: () => 'ns-1' } as any,
      mailer,
      {
        get: jest.fn().mockResolvedValue({ name: 'Finance', slug: 'fin' }),
      } as any,
      {
        visibility: jest.fn().mockResolvedValue(() => Promise.resolve(canSee)),
      } as any,
      {
        membership: {
          membership: jest.fn().mockResolvedValue({
            enabled: true,
            displayName: 'Ines Example',
            firstName: 'Ines',
            email: 'ines@example.com',
            ...person,
          }),
        },
      } as any,
      { host: 'smtp' } as any,
    );
    const send = () =>
      service.send({ notificationId: 'n1', actorRef: 'user:ines' });
    const status = () => update.mock.calls.at(-1)?.[0].data;
    return { send, status, update };
  }

  it('goes to one person, with links into their workspace', async () => {
    const { send, status } = build();
    await send();
    const mail = box.assertSent({ to: 'ines@example.com' });
    expect(mail.to).toHaveLength(1);
    expect([...mail.cc, ...mail.bcc]).toEqual([]);
    expect(mail.link('/scans/r1').href).toBe(
      'https://data.example.com/fin/scans/r1',
    );
    // Error output stays in the app.
    expect(mail.raw).not.toContain('authentication');
    expect(status()).toMatchObject({ emailStatus: 'sent' });
  });

  it.each([
    ['sent, or being sent, by another worker', { claimed: false }],
    ['access taken away meanwhile', { canSee: false }],
    ['decided meanwhile', { notification: { resolvedAt: new Date() } }],
    ['no address', { person: { email: null } }],
    ['a closed account', { person: { enabled: false } }],
    ['news of two days ago', { notification: { createdAt: new Date(0) } }],
  ])('sends nothing: %s', async (_, world) => {
    await build(world).send();
    expect(box.mails).toHaveLength(0);
  });

  it('is tried again when the server is away, not when it refuses', async () => {
    const { MailError } = await import('@nestjs/mail');
    const away = build();
    box.failNext(new MailError('connection lost', { permanent: false }));
    await expect(away.send()).rejects.toThrow('connection lost');
    // Free again for the next try.
    expect(away.status()).toEqual({
      emailStatus: 'pending',
      emailError: 'Email not sent: connection lost',
    });

    const refused = build();
    box.failNext(
      new MailError('550 no mailbox Ines@Example.COM', {
        permanent: true,
        code: 550,
      }),
    );
    await refused.send();
    expect(refused.status()).toEqual({
      emailStatus: 'failed',
      emailError: '550 no mailbox the address',
    });
  });
});
