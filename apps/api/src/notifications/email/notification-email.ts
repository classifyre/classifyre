import { html, unsafeHtml, type MailContent } from '@nestjs/mail';
import { MASCOT_CID, MASCOT_PNG } from './mascot';

/** What an email about one notification says. Links are absolute or null. */
export interface NotificationEmail {
  /** From the identity server; null greets without a name. */
  firstName: string | null;
  title: string;
  message: string;
  reason: string;
  needsAction: boolean;
  workspaceName: string;
  /** Where to act or look. */
  actionUrl: string | null;
  workspaceUrl: string | null;
  preferencesUrl: string | null;
}

const MAX_SUBJECT = 150;
const MAX_MESSAGE = 1500;

/** One line without control characters: safe as a subject, name or heading. */
export function oneLine(value: string, max: number): string {
  const line = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** Only a link into the app itself ever becomes one. */
function webUrl(url: string | null): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/**
 * The one email Classifyre sends. Tables and inline styles, because classic
 * Outlook lays emails out with Word; the style block only adds what clients
 * that read it can do better (dark mode, phones). Every colour also holds when
 * a client inverts it by itself. No remote pictures, fonts or tracking.
 */
export function renderNotificationEmail(mail: NotificationEmail): MailContent {
  const title = oneLine(mail.title, MAX_SUBJECT);
  const message =
    mail.message.length > MAX_MESSAGE
      ? `${mail.message.slice(0, MAX_MESSAGE - 1).trimEnd()}…`
      : mail.message.trim();
  const paragraphs = message.split(/\n\s*\n/).filter(Boolean);
  const name = mail.firstName ? oneLine(mail.firstName, 60) : '';
  const greeting = name ? `Hi ${name},` : 'Hello,';
  const action = webUrl(mail.actionUrl);
  const workspace = webUrl(mail.workspaceUrl);
  const preferences = webUrl(mail.preferencesUrl);
  const workspaceName = oneLine(mail.workspaceName, 80);
  const button = mail.needsAction ? 'Review the request' : 'Open in Classifyre';
  const preview = oneLine(paragraphs[0] ?? title, 120);

  const body = html`<!doctype html>
    <html lang="en" xmlns="http://www.w3.org/1999/xhtml">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="x-apple-disable-message-reformatting" />
        <meta
          name="format-detection"
          content="telephone=no, date=no, address=no, email=no, url=no"
        />
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <title>${title}</title>
        ${OUTLOOK_HEAD} ${STYLES}
      </head>
      <body
        class="page"
        style="margin:0;padding:0;width:100%;background-color:#f5f5f5;"
      >
        <div
          style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;"
        >
          ${preview}
        </div>
        <table
          role="presentation"
          class="page"
          width="100%"
          cellpadding="0"
          cellspacing="0"
          border="0"
          bgcolor="#f5f5f5"
          style="background-color:#f5f5f5;"
        >
          <tr>
            <td align="center" class="gutter" style="padding:32px 16px;">
              ${OUTLOOK_OPEN}
              <table
                role="presentation"
                width="100%"
                cellpadding="0"
                cellspacing="0"
                border="0"
                style="max-width:600px;"
              >
                <tr>
                  <td style="padding:0 0 16px 0;">
                    <table
                      role="presentation"
                      cellpadding="0"
                      cellspacing="0"
                      border="0"
                    >
                      <tr>
                        <td width="48" valign="middle" style="width:48px;">
                          <img
                            src="${`cid:${MASCOT_CID}`}"
                            width="48"
                            height="48"
                            alt=""
                            style="display:block;width:48px;height:48px;border:0;"
                          />
                        </td>
                        <td
                          valign="middle"
                          class="ink"
                          style="padding-left:12px;${FONT}font-size:16px;line-height:22px;color:#0a0a0a;"
                        >
                          <strong>Classifyre</strong><br /><span
                            class="quiet"
                            style="font-size:14px;line-height:20px;color:#3a3a3a;"
                            >${workspaceName}</span
                          >
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td
                    class="card"
                    bgcolor="#ffffff"
                    style="background-color:#ffffff;border:1px solid #0a0a0a;border-radius:4px;"
                  >
                    <table
                      role="presentation"
                      width="100%"
                      cellpadding="0"
                      cellspacing="0"
                      border="0"
                    >
                      <tr>
                        <td
                          height="6"
                          bgcolor="#b7ff00"
                          style="height:6px;line-height:6px;font-size:6px;background-color:#b7ff00;"
                        >
                          &nbsp;
                        </td>
                      </tr>
                      <tr>
                        <td class="pad" style="padding:28px 32px 32px 32px;">
                          <h1
                            class="ink"
                            style="margin:0 0 20px 0;${FONT}font-size:22px;line-height:30px;font-weight:bold;color:#0a0a0a;"
                          >
                            ${title}
                          </h1>
                          <p
                            class="ink"
                            style="margin:0 0 12px 0;${FONT}font-size:16px;line-height:24px;color:#0a0a0a;"
                          >
                            ${greeting}
                          </p>
                          ${paragraphs.map(
                            (text) =>
                              html`<p
                                class="ink"
                                style="margin:0 0 12px 0;${FONT}font-size:16px;line-height:24px;color:#0a0a0a;"
                              >
                                ${withBreaks(text)}
                              </p> `,
                          )}${
                            action &&
                            html`<table
                              role="presentation"
                              cellpadding="0"
                              cellspacing="0"
                              border="0"
                              style="margin:24px 0 0 0;"
                            >
                              <tr>
                                <td
                                  class="button"
                                  bgcolor="#0a0a0a"
                                  style="background-color:#0a0a0a;border-radius:4px;mso-padding-alt:13px 24px;"
                                >
                                  <a
                                    class="button-text"
                                    href="${action}"
                                    target="_blank"
                                    style="display:inline-block;padding:13px 24px;${FONT}font-size:16px;line-height:22px;font-weight:bold;color:#ffffff;text-decoration:none;"
                                    >${button}</a
                                  >
                                </td>
                              </tr>
                            </table>`
                          }
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td
                    class="quiet"
                    style="padding:20px 4px 0 4px;${FONT}font-size:13px;line-height:20px;color:#3a3a3a;"
                  >
                    ${mail.reason}${
                      preferences &&
                      html` <a
                          class="link"
                          href="${preferences}"
                          target="_blank"
                          style="color:#0a0a0a;text-decoration:underline;"
                          >Choose what you are told</a
                        >.`
                    }${
                      workspace &&
                      html`<br />Workspace:
                        <a
                          class="link"
                          href="${workspace}"
                          target="_blank"
                          style="color:#0a0a0a;text-decoration:underline;"
                          >${workspaceName}</a
                        >`
                    }
                  </td>
                </tr>
              </table>
              ${OUTLOOK_CLOSE}
            </td>
          </tr>
        </table>
      </body>
    </html>`;

  const text = [
    title,
    '',
    greeting,
    '',
    ...paragraphs.flatMap((paragraph) => [paragraph, '']),
    ...(action ? [`${button}: ${action}`, ''] : []),
    '--',
    mail.reason,
    ...(preferences ? [`Choose what you are told: ${preferences}`] : []),
    `Workspace: ${workspaceName}${workspace ? ` (${workspace})` : ''}`,
  ].join('\n');

  return {
    subject: title,
    html: body,
    text,
    attachments: [
      {
        filename: 'classifyre.png',
        content: MASCOT_PNG,
        contentType: 'image/png',
        cid: MASCOT_CID,
      },
    ],
    headers: {
      // Nobody's out-of-office reply answers a notification.
      'Auto-Submitted': 'auto-generated',
      'X-Auto-Response-Suppress': 'All',
      ...(preferences ? { 'List-Unsubscribe': `<${preferences}>` } : {}),
    },
  };
}

function withBreaks(text: string) {
  return text
    .split('\n')
    .map((line, index) => (index ? html`<br />${line}` : html`${line}`));
}

/** Fonts every system has; web fonts do not load in most mail clients. */
const FONT = `font-family:Arial,'Helvetica Neue',Helvetica,sans-serif;`;

/** Classic Outlook: real pixels on scaled screens, and a fixed width. */
const OUTLOOK_HEAD = unsafeHtml(
  '<!--[if mso]><noscript><xml><o:OfficeDocumentSettings xmlns:o="urn:schemas-microsoft-com:office:office"><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->',
);
const OUTLOOK_OPEN = unsafeHtml(
  '<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->',
);
const OUTLOOK_CLOSE = unsafeHtml('<!--[if mso]></td></tr></table><![endif]-->');

/** Dark mode: once for clients with the media query, once for Outlook's. */
const DARK: readonly [selector: string, rules: string][] = [
  ['.page', 'background-color:#0a0a0a !important;'],
  [
    '.card',
    'background-color:#121212 !important;border-color:#f5f5f5 !important;',
  ],
  ['.ink', 'color:#f5f5f5 !important;'],
  ['.quiet', 'color:#bfbfbf !important;'],
  ['.link', 'color:#f5f5f5 !important;'],
  ['.button', 'background-color:#b7ff00 !important;'],
  ['.button-text', 'color:#0a0a0a !important;'],
];
const STYLES = unsafeHtml(`<style>
:root { color-scheme: light dark; supported-color-schemes: light dark; }
@media (prefers-color-scheme: dark) {
${DARK.map(([selector, rules]) => `${selector} { ${rules} }`).join('\n')}
}
${DARK.map(([selector, rules]) => `[data-ogsc] ${selector} { ${rules} }`).join('\n')}
@media (max-width: 480px) {
.gutter { padding: 16px 12px !important; }
.pad { padding: 24px 20px 28px 20px !important; }
}
</style>`);
